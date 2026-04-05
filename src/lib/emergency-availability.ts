import { prisma } from '@/lib/prisma'
import { compareCityLabels, formatPatientCityLabel, canonicalizeCityLabel } from '@/lib/city-utils'
import { serializeProfessional } from '@/lib/professional-domain'
import { resolvePatientContacts } from '@/lib/patient-contact-utils'
import { timeToMinutes, getDayOfWeek, getRequiredRestMs } from '@/lib/shift-rules'
import {
  normalizeProfessionalAvailabilitySlots,
  slotCoversTimePoint,
} from '@/lib/professional-availability'

type EmergencyMode = 'GENERAL' | 'PATIENT'
type ReasonType = 'positive' | 'warning' | 'danger' | 'info'

export type EmergencyOperationalStatus =
  | 'PREFERRED'
  | 'AVAILABLE'
  | 'AVAILABLE_WITH_CAVEATS'
  | 'BLOCKED'
  | 'REST'
  | 'OUT_OF_HOURS'

export type EmergencyCaseRecommendation =
  | 'MOST_RECOMMENDED'
  | 'RECOMMENDED'
  | 'WITH_REMARKS'
  | 'LOW_PRIORITY'

interface MatchPreferencesData {
  preferredGender?: string
  requirements?: string[]
  avoidTraits?: string[]
  notes?: string
}

export interface EmergencyReason {
  type: ReasonType
  label: string
  detail?: string
}

export interface EmergencyPatientOption {
  id: number
  name: string
  status: string
  cityLabel: string
}

export interface EmergencyPatientContext {
  id: number
  name: string
  status: string
  cityLabel: string
  caseContactPhone: string
  caseContactName: string
  riskLevel: string | null
  recommendedProfType: string | null
  preferredGender: string
  scheduleSummary: string
}

export interface EmergencyProfessionalResult {
  id: number
  name: string
  type: string
  gender: string | null
  phone: string
  phoneDigits: string
  city: string
  acceptedCitiesList: string[]
  operationalStatus: EmergencyOperationalStatus
  generalOrder: number
  caseRecommendation: EmergencyCaseRecommendation | null
  caseScore: number
  generalScore: number
  finalSortScore: number
  preferredHoursMatch: boolean
  availableHoursMatch: boolean
  restActive: boolean
  outOfHours: boolean
  shiftConflict: boolean
  serviceConflict: boolean
  unavailableDate: boolean
  sameDayServiceExecution: boolean
  sameDayShiftCount: number
  sameDayServiceExecutionCount: number
  continuityCount: number
  reasons: EmergencyReason[]
}

export interface EmergencyAvailabilityResponse {
  query: {
    mode: EmergencyMode
    date: string
    time: string
    professionalType: string
    city: string
    gender: string
    patientId: number | null
  }
  patients: EmergencyPatientOption[]
  selectedPatient: EmergencyPatientContext | null
  professionals: EmergencyProfessionalResult[]
  summary: {
    total: number
    preferred: number
    available: number
    caveats: number
    blocked: number
    resting: number
    outOfHours: number
  }
}

const PROF_HIERARCHY: Record<string, number> = {
  CUIDADOR: 1,
  TECNICO_ENFERMAGEM: 2,
  ENFERMEIRO: 3,
}

const DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

function parseJSON<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

function createDateTime(date: string, time: string) {
  const [year, month, day] = date.split('-').map(Number)
  const [hours, minutes] = time.split(':').map(Number)
  return new Date(year, month - 1, day, hours, minutes, 0, 0)
}

function formatDateBR(date: string) {
  const [year, month, day] = date.split('-')
  return `${day}/${month}/${year}`
}

function monthBounds(date: string) {
  const [year, month] = date.split('-').map(Number)
  const start = `${year}-${String(month).padStart(2, '0')}-01`
  const lastDay = new Date(year, month, 0).getDate()
  const end = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
  return { start, end }
}

function formatDaySummary(days: { day: number; start: string; end: string; hours?: number }[] = []) {
  if (!days.length) return 'Sem agenda configurada'
  return days
    .map((item) => `${DAY_NAMES[item.day]} ${item.start}-${item.end}`)
    .join(', ')
}

function normalizePhoneDigits(value: string) {
  const digits = String(value || '').replace(/\D/g, '')
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    return digits
  }
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`
  }
  return digits
}

function findConflictAtTime(
  shifts: {
    date: string
    startTime: string
    endTime: string
    status: string
  }[],
  date: string,
  queryMinutes: number
) {
  return shifts.find((shift) => {
    if (shift.status === 'CANCELADO' || shift.date !== date) return false
    const start = timeToMinutes(shift.startTime)
    const end = timeToMinutes(shift.endTime)
    return queryMinutes >= start && queryMinutes < end
  }) || null
}

function hasRestWindowActive(
  shifts: {
    date: string
    startTime: string
    endTime: string
    hours: number
    status: string
  }[],
  queryDateTime: Date
) {
  for (const shift of shifts) {
    if (shift.status === 'CANCELADO') continue
    const shiftEnd = createDateTime(shift.date, shift.endTime)
    if (queryDateTime <= shiftEnd) continue

    const restEndsAt = new Date(shiftEnd.getTime() + getRequiredRestMs(shift.hours))
    if (queryDateTime < restEndsAt) {
      return {
        shift,
        restEndsAt,
      }
    }
  }

  return null
}

function parseMatchPreferences(raw: string | null | undefined): MatchPreferencesData {
  return parseJSON<MatchPreferencesData>(raw, {
    preferredGender: 'INDIFERENTE',
    requirements: [],
    avoidTraits: [],
    notes: '',
  })
}

function deriveCaseRecommendation(caseScore: number): EmergencyCaseRecommendation {
  if (caseScore >= 35) return 'MOST_RECOMMENDED'
  if (caseScore >= 15) return 'RECOMMENDED'
  if (caseScore >= 0) return 'WITH_REMARKS'
  return 'LOW_PRIORITY'
}

function computeCaseScore(input: {
  professionalType: string
  professionalGender: string | null
  recommendedProfType: string | null
  preferredGender: string
  continuityCount: number
  reasons: EmergencyReason[]
}) {
  let score = 0

  if (input.recommendedProfType) {
    const recommendedLevel = PROF_HIERARCHY[input.recommendedProfType] || 0
    const professionalLevel = PROF_HIERARCHY[input.professionalType] || 0

    if (input.professionalType === input.recommendedProfType) {
      score += 30
      input.reasons.push({
        type: 'positive',
        label: 'Tipo exato do caso',
        detail: input.recommendedProfType,
      })
    } else if (professionalLevel > recommendedLevel) {
      score += 18
      input.reasons.push({
        type: 'info',
        label: 'Acima do tipo mínimo',
        detail: `${input.professionalType} acima de ${input.recommendedProfType}`,
      })
    } else {
      score -= 30
      input.reasons.push({
        type: 'warning',
        label: 'Tipo inferior ao recomendado',
        detail: `${input.professionalType} abaixo de ${input.recommendedProfType}`,
      })
    }
  }

  if (input.preferredGender && input.preferredGender !== 'INDIFERENTE' && input.professionalGender) {
    if (input.professionalGender === input.preferredGender) {
      score += 12
      input.reasons.push({
        type: 'positive',
        label: 'Gênero preferido',
      })
    } else {
      score -= 10
      input.reasons.push({
        type: 'warning',
        label: 'Gênero divergente',
      })
    }
  }

  if (input.continuityCount > 0) {
    score += Math.min(18, 8 + input.continuityCount * 2)
    input.reasons.push({
      type: 'positive',
      label: 'Já atende este paciente',
      detail: `${input.continuityCount} plantão(ões) no mês consultado`,
    })
  }

  return score
}

function computeOperationalStatus(input: {
  preferredMatch: boolean
  availableMatch: boolean
  noAvailabilityConfigured: boolean
  restInfo: { shift: { date: string }; restEndsAt: Date } | null
  hardBlock: boolean
  strongAlerts: boolean
}) {
  if (input.hardBlock) return { status: 'BLOCKED' as const, order: 3 }
  if (input.preferredMatch) return { status: 'PREFERRED' as const, order: 0 }
  if (input.availableMatch) return { status: 'AVAILABLE' as const, order: 1 }
  if (input.restInfo) return { status: 'REST' as const, order: 4 }
  if (input.noAvailabilityConfigured || input.strongAlerts) return { status: 'AVAILABLE_WITH_CAVEATS' as const, order: 2 }
  return { status: 'OUT_OF_HOURS' as const, order: 5 }
}

export async function getEmergencyAvailability(params: {
  date: string
  time: string
  mode: EmergencyMode
  patientId?: number | null
  professionalType?: string
  city?: string
  gender?: string
}): Promise<EmergencyAvailabilityResponse> {
  const queryDate = params.date
  const queryTime = params.time
  const queryMinutes = timeToMinutes(queryTime)
  const queryDay = getDayOfWeek(queryDate)
  const queryDateTime = createDateTime(queryDate, queryTime)
  const { start: monthStart, end: monthEnd } = monthBounds(queryDate)
  const cityFilter = canonicalizeCityLabel(params.city || '')?.label || params.city || ''

  const professionalWhere: any = { status: 'ATIVO' }
  if (params.professionalType) {
    professionalWhere.type = params.professionalType
  }
  if (params.gender) {
    professionalWhere.gender = params.gender
  }

  const [patients, professionalsRaw, nearbyShifts, monthlyPatientShifts, sameDayServiceExecutions, selectedPatientRaw] = await Promise.all([
    prisma.patient.findMany({
      where: {
        status: { in: ['CONTRATADO', 'ALOCACAO_PENDENTE', 'ATIVO'] },
      },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        status: true,
        city: true,
        state: true,
      },
    }),
    prisma.professional.findMany({
      where: professionalWhere,
      orderBy: { name: 'asc' },
    }),
    prisma.shift.findMany({
      where: {
        date: {
          gte: (() => {
            const base = new Date(queryDateTime)
            base.setDate(base.getDate() - 3)
            return base.toISOString().split('T')[0]
          })(),
          lte: queryDate,
        },
        status: { not: 'CANCELADO' },
      },
      select: {
        id: true,
        patientId: true,
        professionalId: true,
        date: true,
        startTime: true,
        endTime: true,
        hours: true,
        status: true,
      },
    }),
    params.patientId
      ? prisma.shift.findMany({
          where: {
            patientId: params.patientId,
            status: { not: 'CANCELADO' },
            date: {
              gte: monthStart,
              lte: monthEnd,
            },
          },
          select: {
            professionalId: true,
          },
        })
      : Promise.resolve([]),
    prisma.serviceExecution.findMany({
      where: {
        executionDate: queryDate,
        status: { not: 'CANCELADO' },
      },
      select: {
        id: true,
        professionalId: true,
        patientId: true,
        status: true,
        serviceType: true,
        startTime: true,
        endTime: true,
        durationHours: true,
      },
    }),
    params.patientId
      ? prisma.patient.findUnique({
          where: { id: params.patientId },
          include: {
            contacts: {
              orderBy: { sortOrder: 'asc' },
            },
            evaluations: {
              where: { status: 'CONCLUIDA' },
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: {
                recommendedProfType: true,
                matchPreferences: true,
                riskLevel: true,
              },
            },
          },
        })
      : Promise.resolve(null),
  ])

  const patientOptions: EmergencyPatientOption[] = patients.map((patient) => ({
    id: patient.id,
    name: patient.name,
    status: patient.status,
    cityLabel: formatPatientCityLabel(patient.city, patient.state),
  }))

  const selectedEvaluation = selectedPatientRaw?.evaluations?.[0] || null
  const selectedMatchPreferences = parseMatchPreferences(selectedEvaluation?.matchPreferences)
  const selectedPatientContacts = selectedPatientRaw
    ? resolvePatientContacts(selectedPatientRaw, selectedPatientRaw.contacts || [])
    : null
  const selectedPatient = selectedPatientRaw
    ? {
        id: selectedPatientRaw.id,
        name: selectedPatientRaw.name,
        status: selectedPatientRaw.status,
        cityLabel: formatPatientCityLabel(selectedPatientRaw.city, selectedPatientRaw.state),
        caseContactPhone: selectedPatientContacts?.caseContactPhone || '',
        caseContactName: selectedPatientContacts?.caseContactName || '',
        riskLevel: selectedEvaluation?.riskLevel || null,
        recommendedProfType: selectedEvaluation?.recommendedProfType || null,
        preferredGender: selectedMatchPreferences.preferredGender || 'INDIFERENTE',
        scheduleSummary: formatDaySummary(parseJSON(selectedPatientRaw.scheduleDays, [])),
      }
    : null

  const continuityByProfessional = new Map<number, number>()
  monthlyPatientShifts.forEach((shift) => {
    continuityByProfessional.set(
      shift.professionalId,
      (continuityByProfessional.get(shift.professionalId) || 0) + 1
    )
  })

  const results = professionalsRaw
    .map((professional) => {
      const serialized = serializeProfessional(professional)
      const availableSlots = normalizeProfessionalAvailabilitySlots(professional.availableHours)
      const preferredSlots = normalizeProfessionalAvailabilitySlots(professional.preferredHours)
      const unavailableDates = parseJSON<string[]>(professional.unavailableDates, [])
      const professionalShifts = nearbyShifts.filter((shift) => shift.professionalId === professional.id)
      const sameDayConflict = findConflictAtTime(professionalShifts, queryDate, queryMinutes)
      const restInfo = hasRestWindowActive(professionalShifts, queryDateTime)
      const sameDayServices = sameDayServiceExecutions.filter((execution) => execution.professionalId === professional.id)
      const sameDayServiceConflict = findConflictAtTime(
        sameDayServices
          .filter((execution) => execution.startTime && execution.endTime)
          .map((execution) => ({
            date: queryDate,
            startTime: execution.startTime!,
            endTime: execution.endTime!,
            status: execution.status,
          })),
        queryDate,
        queryMinutes
      )
      const noAvailabilityConfigured = availableSlots.length === 0
      const availableMatch = slotCoversTimePoint(availableSlots, queryDay, queryMinutes)
      const preferredMatch = slotCoversTimePoint(preferredSlots, queryDay, queryMinutes)
      const unavailableDate = unavailableDates.includes(queryDate)
      const hardBlock = Boolean(sameDayConflict || sameDayServiceConflict || unavailableDate)
      const strongAlerts = sameDayServices.length > 0

      const reasons: EmergencyReason[] = []

      if (preferredMatch) {
        reasons.push({
          type: 'positive',
          label: 'Horário preferido compatível',
          detail: `Preferência compatível com ${queryTime}`,
        })
      } else if (preferredSlots.some((slot) => slot.day === queryDay)) {
        reasons.push({
          type: 'info',
          label: 'Tem preferência neste dia',
          detail: 'Mas não exatamente neste horário',
        })
      }

      if (availableMatch) {
        reasons.push({
          type: 'positive',
          label: 'Horário disponível',
          detail: `Disponibilidade funcional cobre ${queryTime}`,
        })
      } else if (noAvailabilityConfigured) {
        reasons.push({
          type: 'warning',
          label: 'Disponibilidade não cadastrada',
          detail: 'O sistema não tem janela funcional preenchida para este profissional',
        })
      } else {
        reasons.push({
          type: 'warning',
          label: 'Fora do horário disponível',
          detail: `Sem janela funcional compatível com ${queryTime}`,
        })
      }

      if (unavailableDate) {
        reasons.push({
          type: 'danger',
          label: 'Data indisponível',
          detail: `Marcado como indisponível em ${formatDateBR(queryDate)}`,
        })
      }

      if (sameDayConflict) {
        reasons.push({
          type: 'danger',
          label: 'Conflito de plantão',
          detail: `${sameDayConflict.startTime}-${sameDayConflict.endTime}`,
        })
      }

      if (sameDayServiceConflict) {
        reasons.push({
          type: 'danger',
          label: 'Conflito de serviço',
          detail: `${sameDayServiceConflict.startTime}-${sameDayServiceConflict.endTime}`,
        })
      }

      if (restInfo) {
        reasons.push({
          type: 'warning',
          label: 'Em descanso',
          detail: `Bloqueio de descanso após plantão em ${formatDateBR(restInfo.shift.date)}`,
        })
      }

      if (sameDayServices.length > 0) {
        reasons.push({
          type: 'warning',
          label: 'Serviço operacional no dia',
          detail: `${sameDayServices.length} serviço(s) no dia consultado`,
        })
      }

      const { status: operationalStatus, order: generalOrder } = computeOperationalStatus({
        preferredMatch: preferredMatch && (availableMatch || noAvailabilityConfigured),
        availableMatch,
        noAvailabilityConfigured,
        restInfo,
        hardBlock,
        strongAlerts,
      })

      let generalScore = 0
      if (preferredMatch) generalScore += 30
      else if (availableMatch) generalScore += 20
      else if (noAvailabilityConfigured) generalScore += 8
      else generalScore -= 15
      if (restInfo) generalScore -= 12
      if (hardBlock) generalScore -= 35
      if (sameDayServices.length > 0) generalScore -= 8

      let caseScore = 0
      let caseRecommendation: EmergencyCaseRecommendation | null = null
      if (params.mode === 'PATIENT' && selectedPatient) {
        caseScore = computeCaseScore({
          professionalType: professional.type,
          professionalGender: professional.gender,
          recommendedProfType: selectedPatient.recommendedProfType,
          preferredGender: selectedPatient.preferredGender,
          continuityCount: continuityByProfessional.get(professional.id) || 0,
          reasons,
        })
        caseRecommendation = deriveCaseRecommendation(caseScore)
      }

      const finalSortScore = generalScore + caseScore

      return {
        id: professional.id,
        name: professional.name,
        type: professional.type,
        gender: professional.gender,
        phone: professional.phone,
        phoneDigits: normalizePhoneDigits(professional.phone),
        city: serialized.cityLabel || '',
        acceptedCitiesList: serialized.acceptedCitiesList || [],
        operationalStatus,
        generalOrder,
        caseRecommendation,
        caseScore,
        generalScore,
        finalSortScore,
        preferredHoursMatch: preferredMatch,
        availableHoursMatch: availableMatch,
        restActive: Boolean(restInfo),
        outOfHours: !availableMatch && !noAvailabilityConfigured,
        shiftConflict: Boolean(sameDayConflict),
        serviceConflict: Boolean(sameDayServiceConflict),
        unavailableDate,
        sameDayServiceExecution: sameDayServices.length > 0,
        sameDayShiftCount: professionalShifts.filter((shift) => shift.date === queryDate).length,
        sameDayServiceExecutionCount: sameDayServices.length,
        continuityCount: continuityByProfessional.get(professional.id) || 0,
        reasons,
      } satisfies EmergencyProfessionalResult
    })
    .filter((professional) => {
      if (!cityFilter) return true
      if (compareCityLabels(professional.city, cityFilter)) return true
      return professional.acceptedCitiesList.some((city) => compareCityLabels(city, cityFilter))
    })

  results.sort((left, right) => {
    if (left.generalOrder !== right.generalOrder) {
      return left.generalOrder - right.generalOrder
    }
    if (params.mode === 'PATIENT' && left.caseScore !== right.caseScore) {
      return right.caseScore - left.caseScore
    }
    if (left.finalSortScore !== right.finalSortScore) {
      return right.finalSortScore - left.finalSortScore
    }
    return left.name.localeCompare(right.name)
  })

  return {
    query: {
      mode: params.mode,
      date: queryDate,
      time: queryTime,
      professionalType: params.professionalType || '',
      city: cityFilter,
      gender: params.gender || '',
      patientId: params.patientId ?? null,
    },
    patients: patientOptions,
    selectedPatient,
    professionals: results,
    summary: {
      total: results.length,
      preferred: results.filter((professional) => professional.operationalStatus === 'PREFERRED').length,
      available: results.filter((professional) => professional.operationalStatus === 'AVAILABLE').length,
      caveats: results.filter((professional) => professional.operationalStatus === 'AVAILABLE_WITH_CAVEATS').length,
      blocked: results.filter((professional) => professional.operationalStatus === 'BLOCKED').length,
      resting: results.filter((professional) => professional.operationalStatus === 'REST').length,
      outOfHours: results.filter((professional) => professional.operationalStatus === 'OUT_OF_HOURS').length,
    },
  }
}
