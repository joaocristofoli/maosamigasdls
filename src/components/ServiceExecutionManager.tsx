'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Plus, Pencil, Trash2, Loader2, CheckCircle2, X, ChevronRight, Link2, Users } from 'lucide-react'
import { fetchJson, fetchMutation, ApiError } from '@/lib/api'
import { useToast } from '@/components/Toast'
import ConfirmDialog from '@/components/ConfirmDialog'
import {
  availabilityPriorityOrder,
  getAvailabilityPriorityResult,
  professionalMatchesPatientCity,
} from '@/lib/allocation-match'
import {
  defaultDurationHoursForServiceType,
} from '@/lib/service-catalog'
import {
  ACCEPTANCE_STATUS,
  COVERED_OPERATIONAL_STATUSES,
  OPERATIONAL_STATUS,
  OPERATIONAL_STATUS_LABELS,
  normalizeOperationalStatus,
} from '@/lib/operational-status'

interface ProfessionalOption {
  id: number
  name: string
  type: string
  city?: string | null
  cityLabel?: string
  acceptedCities?: string[] | string | null
  acceptedCitiesList?: string[]
  gender: string | null
  status: string
  availableHours: string | null
  preferredHours: string | null
  avoidHours: string | null
  unavailableDates: string | null
}

interface ServiceTypeOption {
  id: number
  code: string
  name: string
  category: string
  defaultDurationHours: number | null
  fixedValue: number | null
  usePricing: boolean
  allowedProfessionalTypes: string[]
  active: boolean
}

interface ServiceExecutionRecord {
  id: number
  patientId: number
  professionalId: number
  serviceType: string
  executionDate: string
  startTime: string | null
  endTime: string | null
  durationHours: number | null
  status: string
  acceptanceStatus: string | null
  acceptanceToken: string | null
  groupToken: string | null
  inviteSentAt: string | null
  respondedAt: string | null
  notes: string | null
  payOverrideAmount: number | null
  payOverrideReason: string | null
  patient: { id: number; name: string }
  professional: { id: number; name: string; type: string }
}

interface ServiceExecutionContext {
  id: number
  patientId: number
  professionalId: number
  executionDate: string
  startTime: string | null
  endTime: string | null
  status: string
  acceptanceStatus: string | null
}

interface ShiftRecord {
  id: number
  patientId: number
  professionalId: number
  date: string
  startTime: string
  endTime: string
  hours: number
  status: string
  acceptanceStatus: string | null
  patient?: { id: number; name: string }
}

interface EvaluationContext {
  recommendedProfType: string | null
  matchPreferences: string | null
}

interface MatchPreferencesData {
  preferredGender?: string
}

interface ProfessionalFlag {
  type: 'positive' | 'warning' | 'danger' | 'info'
  label: string
  detail?: string
}

interface ScoredProfessional {
  professional: ProfessionalOption
  score: number
  tier: 'ideal' | 'viable' | 'restricted' | 'blocked'
  flags: ProfessionalFlag[]
}

const STATUS_STYLES: Record<string, string> = {
  RASCUNHO: 'bg-amber-100 text-amber-700',
  AGUARDANDO_ACEITE: 'bg-blue-100 text-blue-700',
  CONFIRMADO: 'bg-blue-100 text-blue-700',
  RECUSADO: 'bg-rose-100 text-rose-700',
  NAO_REALIZADO: 'bg-orange-100 text-orange-700',
  REALIZADO: 'bg-emerald-100 text-emerald-700',
  REALIZADO_COM_DIVERGENCIA: 'bg-violet-100 text-violet-700',
  CANCELADO: 'bg-red-100 text-red-700',
}

const ACCEPTANCE_STYLES: Record<string, string> = {
  PENDENTE: 'bg-blue-50 text-blue-700',
  ACEITO: 'bg-emerald-50 text-emerald-700',
  RECUSADO: 'bg-rose-50 text-rose-700',
  EXPIRADO: 'bg-slate-100 text-slate-600',
}

const ACCEPTANCE_LABELS: Record<string, string> = {
  PENDENTE: 'Aguardando aceite',
  ACEITO: 'Aceito',
  RECUSADO: 'Recusado',
  EXPIRADO: 'Expirado',
}

const PROF_TYPE_SHORT: Record<string, string> = {
  CUIDADOR: 'Cuid.',
  TECNICO_ENFERMAGEM: 'Téc.',
  ENFERMEIRO: 'Enf.',
}

const PROF_TYPE_STYLES: Record<string, string> = {
  CUIDADOR: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  TECNICO_ENFERMAGEM: 'bg-violet-50 text-violet-700 border-violet-200',
  ENFERMEIRO: 'bg-blue-50 text-blue-700 border-blue-200',
}

const PROF_TYPE_LABELS: Record<string, string> = {
  ENFERMEIRO: 'Enfermeiro(a)',
  TECNICO_ENFERMAGEM: 'Tec. Enfermagem',
  CUIDADOR: 'Cuidador(a)',
}

const PROF_HIERARCHY: Record<string, number> = {
  CUIDADOR: 1,
  TECNICO_ENFERMAGEM: 2,
  ENFERMEIRO: 3,
}

const TIER_STYLES = {
  ideal: { dot: 'bg-emerald-500', label: 'Ideal', labelColor: 'text-emerald-700 bg-emerald-100' },
  viable: { dot: 'bg-blue-400', label: 'Viável', labelColor: 'text-blue-700 bg-blue-50' },
  restricted: { dot: 'bg-amber-500', label: 'Ressalva', labelColor: 'text-amber-700 bg-amber-100' },
  blocked: { dot: 'bg-red-400', label: 'Indisponível', labelColor: 'text-red-700 bg-red-100' },
} as const

const FLAG_ICON = {
  positive: '✓',
  warning: '⚠',
  danger: '✕',
  info: 'ℹ',
} as const

const FLAG_COLOR = {
  positive: 'text-emerald-600',
  warning: 'text-amber-600',
  danger: 'text-red-600',
  info: 'text-slate-500',
} as const

type ServiceSubmitAction = 'draft' | 'scheduled' | 'invite' | 'keep'

function formatCurrency(value: number | null | undefined) {
  if (value == null || Number.isNaN(value)) return '—'
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function formatDateBR(value: string) {
  return value.split('-').reverse().join('/')
}

function parseJSON<T>(str: string | null | undefined, fallback: T): T {
  if (!str) return fallback
  try {
    return JSON.parse(str)
  } catch {
    return fallback
  }
}

function formatCurrencyInput(value: number | null | undefined) {
  if (value == null || Number.isNaN(value)) return ''
  return value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function parseCurrencyInput(rawValue: string) {
  const digits = rawValue.replace(/\D/g, '')
  if (!digits) return 0
  return Number(digits) / 100
}

function timeToMinutes(value: string) {
  const [hours, minutes] = value.split(':').map(Number)
  return hours * 60 + minutes
}

function calculateDurationHours(startTime: string, endTime: string) {
  const diff = timeToMinutes(endTime) - timeToMinutes(startTime)
  return Math.max(0, Math.round((diff / 60) * 100) / 100)
}

function addDurationToTime(startTime: string, durationHours: number) {
  const startMinutes = timeToMinutes(startTime)
  const totalMinutes = startMinutes + Math.round(durationHours * 60)
  const hours = String(Math.floor(totalMinutes / 60)).padStart(2, '0')
  const minutes = String(totalMinutes % 60).padStart(2, '0')
  return `${hours}:${minutes}`
}

function getDayOfWeek(dateStr: string): number {
  const [year, month, day] = dateStr.split('-').map(Number)
  return new Date(year, month - 1, day).getDay()
}

function timesOverlap(startA: string, endA: string, startB: string, endB: string) {
  return timeToMinutes(startA) < timeToMinutes(endB) && timeToMinutes(startB) < timeToMinutes(endA)
}

function scoreProfessionalsForService({
  professionals,
  executionDate,
  startTime,
  endTime,
  patientId,
  allShifts,
  allServiceExecutions,
  evaluation,
  serviceType,
  editingExecutionId,
  patientCityLabel,
}: {
  professionals: ProfessionalOption[]
  executionDate: string
  startTime: string
  endTime: string
  patientId: number
  allShifts: ShiftRecord[]
  allServiceExecutions: ServiceExecutionContext[]
  evaluation: EvaluationContext | null | undefined
  serviceType: ServiceTypeOption | null
  editingExecutionId: number | null
  patientCityLabel: string
}): ScoredProfessional[] {
  const activeProfessionals = professionals.filter((professional) => professional.status === 'ATIVO')

  if (!executionDate || !startTime || !endTime) {
    return activeProfessionals
      .map((professional) => ({
        professional,
        score: 50,
        tier: 'viable' as const,
        flags: [{ type: 'info' as const, label: 'Preencha data e horário para ver compatibilidade' }],
      }))
      .sort((left, right) => left.professional.name.localeCompare(right.professional.name))
  }

  if (!serviceType) {
    return activeProfessionals
      .map((professional) => ({
        professional,
        score: 50,
        tier: 'viable' as const,
        flags: [{ type: 'info' as const, label: 'Selecione o serviço para ver executores compatíveis' }],
      }))
      .sort((left, right) => left.professional.name.localeCompare(right.professional.name))
  }

  const executionDow = getDayOfWeek(executionDate)
  const dayNames = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
  const dayName = dayNames[executionDow]
  const recommendedType = evaluation?.recommendedProfType || null
  const matchPrefs = parseJSON<MatchPreferencesData>(evaluation?.matchPreferences, {})
  const preferredGender = matchPrefs.preferredGender || 'INDIFERENTE'
  const allowedTypes = serviceType.allowedProfessionalTypes || []

  const dateShifts = allShifts.filter(
    (shift) =>
      shift.date === executionDate &&
      COVERED_OPERATIONAL_STATUSES.has(normalizeOperationalStatus(shift.status, shift.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO),
  )
  const dateServiceExecutions = allServiceExecutions.filter(
    (execution) =>
      execution.executionDate === executionDate &&
      execution.id !== editingExecutionId &&
      COVERED_OPERATIONAL_STATUSES.has(normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO),
  )

  const results: ScoredProfessional[] = []

  for (const professional of activeProfessionals) {
    let score = 50
    let blocked = false
    const flags: ProfessionalFlag[] = []
    const availability = getAvailabilityPriorityResult(
      professional,
      executionDate,
      executionDow,
      startTime,
      endTime
    )

    if (availability.unavailableDate) {
      flags.push({
        type: 'danger',
        label: 'Data indisponível',
        detail: `Profissional marcou ${formatDateBR(executionDate)} como indisponível`,
      })
      score -= 100
      blocked = true
    } else if (availability.priority === 'preferred') {
      flags.push({ type: 'positive', label: 'Horário preferido' })
      score += 18
    } else if (availability.priority === 'available') {
      flags.push({ type: 'positive', label: 'Horário compatível' })
      score += 10
    } else if (availability.priority === 'avoid') {
      flags.push({
        type: 'warning',
        label: 'Horário a evitar',
        detail: availability.avoidDescriptions.join(', ') || `Faixa marcada como a evitar em ${dayName}`,
      })
      score -= 12
    } else if (availability.outsideWindow) {
      const windows = availability.availableDescriptions.length > 0
        ? availability.availableDescriptions.join(', ')
        : availability.preferredDescriptions.length > 0
          ? availability.preferredDescriptions.join(', ')
          : availability.avoidDescriptions.join(', ')
      flags.push({
        type: 'danger',
        label: windows ? 'Fora da janela' : `Indisponível ${dayName}`,
        detail: windows ? `Faixas registradas: ${windows}` : `Não tem disponibilidade configurada para ${dayName}`,
      })
      score -= 80
      blocked = true
    } else if (availability.missingWeeklyWindows) {
      flags.push({
        type: 'danger',
        label: 'Sem agenda semanal',
        detail: 'Profissional não possui horários semanais configurados',
      })
      score -= 80
      blocked = true
    }

    if (!professionalMatchesPatientCity(professional, patientCityLabel)) {
      flags.push({
        type: 'danger',
        label: 'Fora da cidade',
        detail: 'Profissional não atende a cidade do paciente',
      })
      score -= 100
      blocked = true
    } else if (patientCityLabel) {
      flags.push({ type: 'positive', label: 'Cidade compatível' })
      score += 6
    }

    const sameDayShifts = dateShifts.filter((shift) => shift.professionalId === professional.id)
    const conflictingShift = sameDayShifts.find((shift) => timesOverlap(startTime, endTime, shift.startTime, shift.endTime))
    if (conflictingShift) {
      flags.push({
        type: 'danger',
        label: 'Conflito de agenda',
        detail: `Já tem plantão ${conflictingShift.startTime}-${conflictingShift.endTime} com ${conflictingShift.patient?.name || 'outro paciente'}`,
      })
      score -= 100
      blocked = true
    } else if (sameDayShifts.length > 0) {
      flags.push({
        type: 'info',
        label: 'Outro plantão no dia',
        detail: `Já tem ${sameDayShifts.length} plantão(ões) neste dia`,
      })
    }

    const sameDayServices = dateServiceExecutions.filter((execution) => execution.professionalId === professional.id)
    const conflictingService = sameDayServices.find(
      (execution) => execution.startTime && execution.endTime && timesOverlap(startTime, endTime, execution.startTime, execution.endTime),
    )
    if (conflictingService) {
      flags.push({
        type: 'danger',
        label: 'Conflito com serviço',
        detail: `Já tem serviço ${conflictingService.startTime}-${conflictingService.endTime}`,
      })
      score -= 100
      blocked = true
    }

    if (allowedTypes.length > 0) {
      if (!allowedTypes.includes(professional.type)) {
        flags.push({
          type: 'danger',
          label: 'Tipo não habilitado',
          detail: `${PROF_TYPE_LABELS[professional.type] || professional.type} não executa ${serviceType.name}`,
        })
        score -= 100
        blocked = true
      } else if (!recommendedType) {
        flags.push({
          type: 'positive',
          label: 'Tipo compatível',
          detail: `${PROF_TYPE_LABELS[professional.type] || professional.type} habilitado no catálogo`,
        })
        score += 12
      }
    }

    if (recommendedType) {
      const recLevel = PROF_HIERARCHY[recommendedType] || 0
      const profLevel = PROF_HIERARCHY[professional.type] || 0
      if (professional.type === recommendedType) {
        flags.push({
          type: 'positive',
          label: 'Tipo recomendado',
          detail: `${PROF_TYPE_LABELS[recommendedType]} conforme avaliação`,
        })
        score += 12
      } else if (profLevel > recLevel) {
        flags.push({
          type: 'info',
          label: 'Acima do recomendado',
          detail: `${PROF_TYPE_LABELS[professional.type] || professional.type} (recomendado: ${PROF_TYPE_LABELS[recommendedType] || recommendedType})`,
        })
        score += 3
      } else if (allowedTypes.includes(professional.type)) {
        flags.push({
          type: 'warning',
          label: 'Tipo inferior',
          detail: `${PROF_TYPE_LABELS[professional.type] || professional.type} mas recomendado ${PROF_TYPE_LABELS[recommendedType] || recommendedType}`,
        })
        score -= 20
      }
    }

    const patientShifts = allShifts.filter(
      (shift) =>
        shift.patientId === patientId &&
        shift.professionalId === professional.id &&
        COVERED_OPERATIONAL_STATUSES.has(normalizeOperationalStatus(shift.status, shift.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO),
    )
    const patientServices = allServiceExecutions.filter(
      (execution) =>
        execution.patientId === patientId &&
        execution.professionalId === professional.id &&
        execution.id !== editingExecutionId &&
        COVERED_OPERATIONAL_STATUSES.has(normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO),
    )
    const patientAssignments = patientShifts.length + patientServices.length
    if (patientAssignments > 0) {
      flags.push({
        type: 'positive',
        label: 'Já atende este paciente',
        detail: `${patientAssignments} atendimento(s) deste paciente neste mês`,
      })
      score += 15
    }

    if (preferredGender && preferredGender !== 'INDIFERENTE' && professional.gender) {
      if (professional.gender === preferredGender) {
        flags.push({
          type: 'positive',
          label: 'Gênero preferido',
          detail: `Paciente prefere ${preferredGender === 'M' ? 'masculino' : 'feminino'}`,
        })
        score += 10
      } else {
        flags.push({
          type: 'warning',
          label: 'Gênero divergente',
          detail: `Paciente prefere ${preferredGender === 'M' ? 'masculino' : 'feminino'}`,
        })
        score -= 10
      }
    }

    let tier: ScoredProfessional['tier'] = 'ideal'
    if (blocked) {
      tier = 'blocked'
    } else if (availability.priority === 'avoid') {
      tier = 'restricted'
    } else if (availability.priority === 'available') {
      tier = 'viable'
    }

    results.push({ professional, score, tier, flags })
  }

  const tierOrder = { ideal: 0, viable: 1, restricted: 2, blocked: 3 }
  results.sort((left, right) => {
    if (tierOrder[left.tier] !== tierOrder[right.tier]) {
      return tierOrder[left.tier] - tierOrder[right.tier]
    }
    const priorityDiff =
      availabilityPriorityOrder(
        getAvailabilityPriorityResult(left.professional, executionDate, executionDow, startTime, endTime).priority
      ) -
      availabilityPriorityOrder(
        getAvailabilityPriorityResult(right.professional, executionDate, executionDow, startTime, endTime).priority
      )
    if (priorityDiff !== 0) return priorityDiff
    return right.score - left.score
  })

  return results
}

async function copyTextWithFallback(text: string): Promise<'copied' | 'manual'> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return 'copied'
  }

  if (typeof window !== 'undefined') {
    window.prompt('Copie o link abaixo:', text)
  }
  return 'manual'
}

export default function ServiceExecutionManager({
  patientId,
  month,
  professionals,
  allShifts = [],
  allServiceExecutions = [],
  evaluation = null,
  patientCityLabel = '',
  createRequest,
  editRequest,
  variant = 'full',
  onChanged,
}: {
  patientId: number
  month: string
  professionals: ProfessionalOption[]
  allShifts?: ShiftRecord[]
  allServiceExecutions?: ServiceExecutionContext[]
  evaluation?: EvaluationContext | null
  patientCityLabel?: string
  createRequest?: {
    token: number
    executionDate: string
    serviceCode?: string
  } | null
  editRequest?: {
    token: number
    executionId: number
  } | null
  variant?: 'full' | 'sidebar'
  onChanged?: () => void
}) {
  const { showToast } = useToast()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [serviceTypes, setServiceTypes] = useState<ServiceTypeOption[]>([])
  const [executions, setExecutions] = useState<ServiceExecutionRecord[]>([])
  const [modalOpen, setModalOpen] = useState(false)
  const [panelOpen, setPanelOpen] = useState(true)
  const [deleteTarget, setDeleteTarget] = useState<ServiceExecutionRecord | null>(null)
  const [editing, setEditing] = useState<ServiceExecutionRecord | null>(null)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [useOverride, setUseOverride] = useState(false)
  const [profDropdownOpen, setProfDropdownOpen] = useState(false)
  const [profSearchQuery, setProfSearchQuery] = useState('')
  const [expandedProfFlags, setExpandedProfFlags] = useState<number | null>(null)
  const [form, setForm] = useState<{
    professionalId: string
    serviceType: string
    executionDate: string
    startTime: string
    endTime: string
    status: string
    notes: string
    payOverrideAmount: number
    payOverrideReason: string
  }>({
    professionalId: '',
    serviceType: '',
    executionDate: '',
    startTime: '08:00',
    endTime: '09:00',
    status: OPERATIONAL_STATUS.RASCUNHO,
    notes: '',
    payOverrideAmount: 0,
    payOverrideReason: '',
  })
  const profDropdownRef = useRef<HTMLDivElement | null>(null)

  const isSidebar = variant === 'sidebar'

  const selectedServiceType = useMemo(
    () => serviceTypes.find((serviceType) => serviceType.code === form.serviceType) || null,
    [form.serviceType, serviceTypes],
  )
  const serviceScoredProfessionals = useMemo(
    () =>
      scoreProfessionalsForService({
        professionals,
        executionDate: form.executionDate,
        startTime: form.startTime,
        endTime: form.endTime,
        patientId,
        allShifts,
        allServiceExecutions,
        evaluation,
        serviceType: selectedServiceType,
        editingExecutionId: editing?.id || null,
        patientCityLabel,
      }),
    [
      professionals,
      form.executionDate,
      form.startTime,
      form.endTime,
      patientId,
      allShifts,
      allServiceExecutions,
      evaluation,
      selectedServiceType,
      editing,
      patientCityLabel,
    ],
  )
  const filteredServiceScoredProfessionals = useMemo(() => {
    const query = profSearchQuery.trim().toLowerCase()
    if (!query) return serviceScoredProfessionals
    return serviceScoredProfessionals.filter((item) =>
      item.professional.name.toLowerCase().includes(query) ||
      (PROF_TYPE_LABELS[item.professional.type] || item.professional.type).toLowerCase().includes(query) ||
      item.flags.some((flag) => flag.label.toLowerCase().includes(query)),
    )
  }, [serviceScoredProfessionals, profSearchQuery])
  const selectedProfessionalScore = useMemo(
    () => serviceScoredProfessionals.find((item) => item.professional.id === Number(form.professionalId)) || null,
    [form.professionalId, serviceScoredProfessionals],
  )

  const sidebarSummary = useMemo(() => {
    return executions.reduce(
      (summary, execution) => {
        const normalized = normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO

        if (normalized === OPERATIONAL_STATUS.RASCUNHO) {
          summary.drafts += 1
        } else if (normalized === OPERATIONAL_STATUS.AGUARDANDO_ACEITE) {
          summary.pending += 1
        } else if (normalized === OPERATIONAL_STATUS.CONFIRMADO) {
          summary.confirmed += 1
        } else if (
          normalized === OPERATIONAL_STATUS.REALIZADO ||
          normalized === OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA
        ) {
          summary.done += 1
        }

        return summary
      },
      { drafts: 0, pending: 0, confirmed: 0, done: 0 },
    )
  }, [executions])

  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      const [executionData, serviceTypeData] = await Promise.all([
        fetchJson<ServiceExecutionRecord[]>(`/api/service-executions?patientId=${patientId}&month=${month}`),
        fetchJson<ServiceTypeOption[]>('/api/service-types?category=SERVICO&active=true'),
      ])
      setExecutions(executionData)
      setServiceTypes(serviceTypeData)
    } catch (error) {
      console.error('Erro ao carregar serviços executados:', error)
      showToast('Erro ao carregar serviços operacionais', 'error')
    } finally {
      setLoading(false)
    }
  }, [month, patientId, showToast])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  useEffect(() => {
    if (!createRequest) return

    const preferredCode =
      (createRequest.serviceCode && serviceTypes.some((serviceType) => serviceType.code === createRequest.serviceCode)
        ? createRequest.serviceCode
        : '')
      || serviceTypes[0]?.code
      || ''
    const preferredServiceType =
      serviceTypes.find((serviceType) => serviceType.code === preferredCode) || serviceTypes[0] || null
    const startTime = '08:00'
    const endTime = preferredServiceType
      ? addDurationToTime(startTime, defaultDurationHoursForServiceType(preferredServiceType))
      : '09:00'

    setEditing(null)
    setUseOverride(false)
    setForm({
      professionalId: '',
      serviceType: preferredCode,
      executionDate: createRequest.executionDate,
      startTime,
      endTime,
      status: OPERATIONAL_STATUS.RASCUNHO,
      notes: '',
      payOverrideAmount: 0,
      payOverrideReason: '',
    })
    setModalOpen(true)
  }, [createRequest, serviceTypes])

  useEffect(() => {
    if (!editRequest) return

    const execution = executions.find((item) => item.id === editRequest.executionId)
    if (!execution) return

    openEdit(execution)
  }, [editRequest, executions])

  useEffect(() => {
    function handleClick(event: MouseEvent) {
      if (profDropdownRef.current && !profDropdownRef.current.contains(event.target as Node)) {
        setProfDropdownOpen(false)
        setExpandedProfFlags(null)
      }
    }

    if (profDropdownOpen) {
      document.addEventListener('mousedown', handleClick)
    }

    return () => {
      document.removeEventListener('mousedown', handleClick)
    }
  }, [profDropdownOpen])

  function openCreate() {
    setEditing(null)
    setShowDeleteConfirm(false)
    setUseOverride(false)
    setProfDropdownOpen(false)
    setProfSearchQuery('')
    setExpandedProfFlags(null)
    setForm({
      professionalId: '',
      serviceType: serviceTypes[0]?.code || '',
      executionDate: `${month}-01`,
      startTime: '08:00',
      endTime: serviceTypes[0] ? addDurationToTime('08:00', defaultDurationHoursForServiceType(serviceTypes[0])) : '09:00',
      status: OPERATIONAL_STATUS.RASCUNHO,
      notes: '',
      payOverrideAmount: 0,
      payOverrideReason: '',
    })
    setModalOpen(true)
  }

  function openEdit(execution: ServiceExecutionRecord) {
    setEditing(execution)
    setShowDeleteConfirm(false)
    setUseOverride(execution.payOverrideAmount != null)
    setProfDropdownOpen(false)
    setProfSearchQuery('')
    setExpandedProfFlags(null)
    setForm({
      professionalId: String(execution.professionalId),
      serviceType: execution.serviceType,
      executionDate: execution.executionDate,
      startTime: execution.startTime || '08:00',
      endTime: execution.endTime || '09:00',
      status: normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO,
      notes: execution.notes || '',
      payOverrideAmount: execution.payOverrideAmount ?? 0,
      payOverrideReason: execution.payOverrideReason || '',
    })
    setModalOpen(true)
  }

  async function handleSave(submitAction: ServiceSubmitAction = 'keep') {
    if (!form.professionalId || !form.serviceType || !form.executionDate || !form.startTime || !form.endTime) {
      showToast('Preencha profissional, serviço, data e horário', 'error')
      return
    }

    setSaving(true)
    try {
      const effectiveStatus =
        submitAction === 'draft'
          ? OPERATIONAL_STATUS.RASCUNHO
          : submitAction === 'scheduled'
            ? OPERATIONAL_STATUS.CONFIRMADO
            : submitAction === 'invite'
              ? OPERATIONAL_STATUS.AGUARDANDO_ACEITE
              : form.status
      const payload = {
        patientId,
        professionalId: Number(form.professionalId),
        serviceType: form.serviceType,
        executionDate: form.executionDate,
        startTime: form.startTime,
        endTime: form.endTime,
        durationHours: calculateDurationHours(form.startTime, form.endTime),
        status: effectiveStatus,
        notes: form.notes || null,
        payOverrideAmount: useOverride ? form.payOverrideAmount : null,
        payOverrideReason: useOverride ? form.payOverrideReason || null : null,
      }
      const url = editing ? `/api/service-executions/${editing.id}` : '/api/service-executions'
      const method = editing ? 'PUT' : 'POST'
      const savedExecution = await fetchMutation<ServiceExecutionRecord>(url, method, payload)

      if (submitAction === 'invite') {
        await fetchMutation(`/api/service-executions/${savedExecution.id}`, 'PUT', {
          status: OPERATIONAL_STATUS.AGUARDANDO_ACEITE,
          acceptanceStatus: ACCEPTANCE_STATUS.PENDENTE,
        })
      }

      setModalOpen(false)
      const toastMessage = submitAction === 'invite'
        ? editing
          ? 'Serviço atualizado e convite gerado'
          : 'Serviço criado e convite gerado'
        : submitAction === 'scheduled'
          ? editing
            ? 'Serviço atualizado e mantido agendado'
            : 'Serviço criado e já agendado'
          : editing
            ? 'Serviço atualizado'
            : 'Serviço criado como rascunho'
      showToast(toastMessage, 'success')
      fetchData()
      onChanged?.()
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Erro ao salvar serviço', 'error')
    } finally {
      setSaving(false)
    }
  }

  async function handleSendInvite(execution: ServiceExecutionRecord) {
    try {
      await fetchMutation(`/api/service-executions/${execution.id}`, 'PUT', {
        acceptanceStatus: ACCEPTANCE_STATUS.PENDENTE,
      })
      showToast('Convite do serviço gerado', 'success')
      await fetchData()
      onChanged?.()
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Erro ao gerar convite do serviço', 'error')
    }
  }

  async function handleCopyInvite(execution: ServiceExecutionRecord) {
    if (!execution.acceptanceToken) {
      showToast('Este serviço ainda não possui link de aceite', 'info')
      return
    }

    try {
      const result = await copyTextWithFallback(`${window.location.origin}/aceite/${execution.acceptanceToken}`)
      showToast(result === 'copied' ? 'Link do convite copiado.' : 'Link exibido para cópia manual.', 'success')
    } catch {
      showToast('Não foi possível copiar o link do convite', 'error')
    }
  }

  async function handleCopyGroupedInvite(execution: ServiceExecutionRecord) {
    try {
      const eligibleExecutions = executions.filter((item) =>
        item.professionalId === execution.professionalId &&
        (() => {
          const normalized = normalizeOperationalStatus(item.status, item.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO
          return normalized !== OPERATIONAL_STATUS.CANCELADO &&
            normalized !== OPERATIONAL_STATUS.REALIZADO &&
            normalized !== OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA
        })(),
      )

      if (eligibleExecutions.length < 2) {
        showToast('Não há serviços suficientes para convite agrupado.', 'info')
        return
      }

      let groupToken = execution.groupToken
      if (!groupToken) {
        const result = await fetchMutation<{ groupToken: string }>(
          '/api/service-executions/invite-group',
          'POST',
          { executionIds: eligibleExecutions.map((item) => item.id) },
        )
        groupToken = result.groupToken
        await fetchData()
        onChanged?.()
      }

      const copyResult = await copyTextWithFallback(`${window.location.origin}/aceite/${groupToken}`)
      showToast(
        copyResult === 'copied'
          ? `Link agrupado copiado (${eligibleExecutions.length} serviços).`
          : `Link agrupado exibido para cópia manual (${eligibleExecutions.length} serviços).`,
        'success',
      )
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Erro ao gerar convite agrupado', 'error')
    }
  }

  async function handleMarkRealized(execution: ServiceExecutionRecord) {
    try {
      await fetchMutation(`/api/service-executions/${execution.id}`, 'PUT', { status: 'REALIZADO' })
      showToast('Serviço marcado como realizado', 'success')
      fetchData()
      onChanged?.()
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Erro ao marcar serviço', 'error')
    }
  }

  async function handleDeleteExecution(execution: ServiceExecutionRecord) {
    setSaving(true)
    try {
      await fetchMutation(`/api/service-executions/${execution.id}`, 'DELETE')
      setDeleteTarget(null)
      setShowDeleteConfirm(false)
      setModalOpen(false)
      showToast('Serviço excluído', 'success')
      fetchData()
      onChanged?.()
    } catch (error) {
      showToast(error instanceof ApiError ? error.message : 'Erro ao excluir serviço', 'error')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return
    await handleDeleteExecution(deleteTarget)
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className={`flex items-center justify-between ${isSidebar ? 'p-4' : 'border-b border-slate-200 px-4 py-3'}`}>
        <button
          type="button"
          onClick={() => setPanelOpen((current) => !current)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <ChevronRight className={`h-4 w-4 flex-shrink-0 text-slate-400 transition-transform ${panelOpen ? 'rotate-90' : ''}`} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-800">
                {isSidebar ? 'Serviços do mês' : 'Serviços Operacionais'}
              </h3>
              <span className="inline-flex rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                {executions.length}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {isSidebar ? 'Atendimentos operacionais ligados a este paciente.' : 'Origem operacional para serviços avulsos realizados.'}
            </p>
          </div>
        </button>
        <button
          onClick={openCreate}
          className={`inline-flex items-center gap-1.5 rounded-lg bg-teal-600 text-xs font-medium text-white hover:bg-teal-700 ${isSidebar ? 'px-2.5 py-1.5' : 'px-3 py-1.5'}`}
        >
          <Plus className="h-3.5 w-3.5" />
          {isSidebar ? 'Novo' : 'Novo serviço'}
        </button>
      </div>

      {panelOpen && (
      <div className={isSidebar ? 'px-4 pb-4' : 'p-4'}>
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
          </div>
        ) : executions.length === 0 ? (
          <div className={`${isSidebar ? 'rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3 py-4 text-center' : ''}`}>
            <p className={`${isSidebar ? 'text-xs' : 'text-sm'} text-slate-400`}>Nenhum serviço operacional registrado neste mês.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {isSidebar && (
              <div className="grid grid-cols-4 gap-2">
                <div className="rounded-lg border border-amber-100 bg-amber-50/70 px-2 py-2 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-700">Rasc.</p>
                  <p className="mt-0.5 text-sm font-semibold text-amber-900">{sidebarSummary.drafts}</p>
                </div>
                <div className="rounded-lg border border-blue-100 bg-blue-50/70 px-2 py-2 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-blue-700">Aceite</p>
                  <p className="mt-0.5 text-sm font-semibold text-blue-900">{sidebarSummary.pending}</p>
                </div>
                <div className="rounded-lg border border-sky-100 bg-sky-50/70 px-2 py-2 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-sky-700">Conf.</p>
                  <p className="mt-0.5 text-sm font-semibold text-sky-900">{sidebarSummary.confirmed}</p>
                </div>
                <div className="rounded-lg border border-emerald-100 bg-emerald-50/70 px-2 py-2 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">Feitos</p>
                  <p className="mt-0.5 text-sm font-semibold text-emerald-900">{sidebarSummary.done}</p>
                </div>
              </div>
            )}
            {executions.map((execution) => {
              const serviceType = serviceTypes.find((item) => item.code === execution.serviceType)
              const normalizedStatus = normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || execution.status
              const isDraft = normalizedStatus === OPERATIONAL_STATUS.RASCUNHO
              const dateLabel = formatDateBR(execution.executionDate)
              const timeLabel = `${execution.startTime || '--:--'}-${execution.endTime || '--:--'}`
              const groupedExecutionsCount = executions.filter((item) => item.professionalId === execution.professionalId).length
              const profTypeStyle = PROF_TYPE_STYLES[execution.professional.type] || 'bg-slate-50 text-slate-600 border-slate-200'
              const cardTone =
                isDraft
                  ? 'border-dashed border-slate-300 bg-slate-50'
                  : execution.professional.type === 'ENFERMEIRO'
                    ? 'border-solid border-blue-200 bg-blue-50/40'
                    : execution.professional.type === 'TECNICO_ENFERMAGEM'
                      ? 'border-solid border-purple-200 bg-purple-50/40'
                      : 'border-solid border-green-200 bg-green-50/40'
              return (
                <div
                  key={execution.id}
                  className={`rounded-xl border ${cardTone} ${isSidebar ? 'px-3 py-3' : 'px-3 py-2'}`}
                >
                  {isSidebar ? (
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`text-sm font-semibold ${isDraft ? 'text-slate-500' : 'text-slate-800'}`}>
                              {isDraft && <span className="text-amber-500 mr-0.5">*</span>}
                              {execution.acceptanceStatus === ACCEPTANCE_STATUS.PENDENTE && <span className="text-blue-500 mr-0.5">!</span>}
                              {execution.acceptanceStatus === ACCEPTANCE_STATUS.ACEITO && <span className="text-emerald-600 mr-0.5">&#10003;</span>}
                              {execution.acceptanceStatus === ACCEPTANCE_STATUS.RECUSADO && <span className="text-red-500 mr-0.5">✕</span>}
                              {execution.professional.name}
                            </span>
                            <span className={`inline-flex rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${profTypeStyle}`}>
                              {PROF_TYPE_SHORT[execution.professional.type] || execution.professional.type}
                            </span>
                            <span className="inline-flex rounded-full border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
                              {serviceType?.name || execution.serviceType}
                            </span>
                            <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${STATUS_STYLES[normalizedStatus] || 'bg-slate-100 text-slate-600'}`}>
                              {OPERATIONAL_STATUS_LABELS[normalizedStatus as keyof typeof OPERATIONAL_STATUS_LABELS] || normalizedStatus}
                            </span>
                            {execution.acceptanceStatus ? (
                              <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${ACCEPTANCE_STYLES[execution.acceptanceStatus] || 'bg-slate-100 text-slate-600'}`}>
                                {execution.acceptanceStatus === ACCEPTANCE_STATUS.PENDENTE ? 'Aguardando aceite' : execution.acceptanceStatus}
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-600">{dateLabel}</span>
                            <span>{timeLabel}</span>
                            {execution.durationHours != null ? <span>{execution.durationHours}h</span> : null}
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => openEdit(execution)}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-600"
                            title="Editar"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => setDeleteTarget(execution)}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                            title="Excluir"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {(serviceType?.fixedValue != null || execution.payOverrideAmount != null) && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          <span>Base: {serviceType?.fixedValue != null ? formatCurrency(serviceType.fixedValue) : 'precificação'}</span>
                          {execution.payOverrideAmount != null ? <span>Override: {formatCurrency(execution.payOverrideAmount)}</span> : null}
                        </div>
                      )}

                      {execution.notes ? (
                        <p className="rounded-lg bg-slate-100/80 px-2 py-1 text-[11px] leading-4 text-slate-500">{execution.notes}</p>
                      ) : null}

                      <div className="flex flex-wrap items-center gap-1.5">
                        {normalizedStatus !== OPERATIONAL_STATUS.REALIZADO &&
                          normalizedStatus !== OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA &&
                          normalizedStatus !== OPERATIONAL_STATUS.CANCELADO && (
                          <button
                            onClick={() => handleMarkRealized(execution)}
                            className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-medium text-emerald-700 transition-colors hover:bg-emerald-100"
                            title="Marcar realizado"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Realizado
                          </button>
                        )}
                        {normalizedStatus !== OPERATIONAL_STATUS.CANCELADO &&
                          normalizedStatus !== OPERATIONAL_STATUS.REALIZADO &&
                          normalizedStatus !== OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA && (
                          <button
                            onClick={() => handleSendInvite(execution)}
                            className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px] font-medium text-indigo-700 transition-colors hover:bg-indigo-100"
                            title="Enviar convite unitário"
                          >
                            <Link2 className="h-3 w-3" />
                            Convite unitário
                          </button>
                        )}
                        {execution.acceptanceToken && (
                          <button
                            onClick={() => handleCopyInvite(execution)}
                            className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-1 text-[10px] font-medium text-sky-700 transition-colors hover:bg-sky-100"
                            title="Copiar link"
                          >
                            <Link2 className="h-3 w-3" />
                            Copiar
                          </button>
                        )}
                        {groupedExecutionsCount > 1 && (
                          <button
                            onClick={() => handleCopyGroupedInvite(execution)}
                            className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2 py-1 text-[10px] font-medium text-violet-700 transition-colors hover:bg-violet-100"
                            title="Copiar convite agrupado"
                          >
                            <Users className="h-3 w-3" />
                            Agrupado ({groupedExecutionsCount})
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className={`${isSidebar ? 'text-xs' : 'text-sm'} font-semibold ${isDraft ? 'text-slate-500' : 'text-slate-800'}`}>
                            {isDraft && <span className="text-amber-500 mr-0.5">*</span>}
                            {execution.acceptanceStatus === ACCEPTANCE_STATUS.PENDENTE && <span className="text-blue-500 mr-0.5">!</span>}
                            {execution.acceptanceStatus === ACCEPTANCE_STATUS.ACEITO && <span className="text-emerald-600 mr-0.5">&#10003;</span>}
                            {execution.acceptanceStatus === ACCEPTANCE_STATUS.RECUSADO && <span className="text-red-500 mr-0.5">✕</span>}
                            {execution.professional.name}
                          </span>
                          <span className={`inline-flex rounded-full border px-1.5 py-0.5 text-[10px] font-medium ${profTypeStyle}`}>
                            {PROF_TYPE_SHORT[execution.professional.type] || execution.professional.type}
                          </span>
                          <span className="inline-flex rounded-full border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
                            {serviceType?.name || execution.serviceType}
                          </span>
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${STATUS_STYLES[normalizedStatus] || 'bg-slate-100 text-slate-600'}`}>
                            {OPERATIONAL_STATUS_LABELS[normalizedStatus as keyof typeof OPERATIONAL_STATUS_LABELS] || normalizedStatus}
                          </span>
                          {execution.acceptanceStatus ? (
                            <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${ACCEPTANCE_STYLES[execution.acceptanceStatus] || 'bg-slate-100 text-slate-600'}`}>
                              {execution.acceptanceStatus === ACCEPTANCE_STATUS.PENDENTE ? 'Aguardando aceite' : execution.acceptanceStatus}
                            </span>
                            ) : null}
                        </div>
                        <p className={`mt-1 ${isSidebar ? 'text-[11px]' : 'text-xs'} text-slate-500`}>
                          {dateLabel} · {timeLabel}{execution.durationHours != null ? ` · ${execution.durationHours}h` : ''}
                        </p>
                        <p className="mt-1 text-[11px] text-slate-500">
                          Base do serviço: {serviceType?.fixedValue != null ? formatCurrency(serviceType.fixedValue) : 'usa precificação'}
                          {execution.payOverrideAmount != null ? ` · Override: ${formatCurrency(execution.payOverrideAmount)}` : ''}
                        </p>
                        {execution.notes ? <p className="mt-1 text-[11px] text-slate-500">{execution.notes}</p> : null}
                      </div>
                      <div className="flex items-center gap-1">
                        {normalizedStatus !== OPERATIONAL_STATUS.REALIZADO &&
                          normalizedStatus !== OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA &&
                          normalizedStatus !== OPERATIONAL_STATUS.CANCELADO && (
                          <button
                            onClick={() => handleMarkRealized(execution)}
                            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-emerald-50 hover:text-emerald-600"
                            title="Marcar realizado"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                          </button>
                        )}
                        {normalizedStatus !== OPERATIONAL_STATUS.CANCELADO &&
                          normalizedStatus !== OPERATIONAL_STATUS.REALIZADO &&
                          normalizedStatus !== OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA && (
                          <button
                            onClick={() => handleSendInvite(execution)}
                            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-indigo-50 hover:text-indigo-600"
                            title="Gerar convite"
                          >
                            <Link2 className="h-4 w-4" />
                          </button>
                        )}
                        {execution.acceptanceToken && (
                          <button
                            onClick={() => handleCopyInvite(execution)}
                            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-sky-50 hover:text-sky-600"
                            title="Copiar link"
                          >
                            <Link2 className="h-4 w-4" />
                          </button>
                        )}
                        {groupedExecutionsCount > 1 && (
                          <button
                            onClick={() => handleCopyGroupedInvite(execution)}
                            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-violet-50 hover:text-violet-600"
                            title="Copiar link agrupado"
                          >
                            <Users className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          onClick={() => openEdit(execution)}
                          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-blue-50 hover:text-blue-600"
                          title="Editar"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setDeleteTarget(execution)}
                          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                          title="Excluir"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-lg font-semibold text-slate-800">{editing ? 'Editar Serviço' : 'Novo Serviço'}</h3>
              <button onClick={() => setModalOpen(false)} className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 p-6">
              <div ref={profDropdownRef} className="relative">
                <label className="mb-1 block text-sm font-medium text-slate-700">Profissional *</label>
                <button
                  type="button"
                  onClick={() => {
                    setProfDropdownOpen((current) => !current)
                    setProfSearchQuery('')
                    setExpandedProfFlags(null)
                  }}
                  className={`w-full px-3 py-2 border rounded-lg text-sm text-left flex items-center justify-between transition-colors ${
                    profDropdownOpen ? 'border-teal-500 ring-2 ring-teal-500/20' : 'border-slate-300 hover:border-slate-400'
                  }`}
                >
                  {selectedProfessionalScore ? (
                    <span className="flex min-w-0 items-center gap-2">
                      <span className={`h-2 w-2 rounded-full flex-shrink-0 ${TIER_STYLES[selectedProfessionalScore.tier].dot}`} />
                      <span className="truncate">{selectedProfessionalScore.professional.name}</span>
                      <span className="text-xs text-slate-400 flex-shrink-0">({PROF_TYPE_SHORT[selectedProfessionalScore.professional.type] || selectedProfessionalScore.professional.type})</span>
                    </span>
                  ) : (
                    <span className="text-slate-400">Selecione um profissional...</span>
                  )}
                  <svg className={`w-4 h-4 text-slate-400 transition-transform flex-shrink-0 ${profDropdownOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                </button>

                {profDropdownOpen && (
                  <div className="absolute z-50 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl max-h-[420px] flex flex-col overflow-hidden">
                    <div className="p-2 border-b border-slate-100">
                      <input
                        type="text"
                        value={profSearchQuery}
                        onChange={(event) => setProfSearchQuery(event.target.value)}
                        placeholder="Buscar profissional..."
                        className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:ring-1 focus:ring-teal-500 focus:border-teal-500 outline-none"
                        autoFocus
                      />
                    </div>
                    <div className="px-3 py-1.5 border-b border-slate-100 flex items-center gap-3 text-[10px] text-slate-400">
                      <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />Ideal</span>
                      <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-blue-400" />Viável</span>
                      <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-amber-500" />Ressalva</span>
                      <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-red-400" />Indisponível</span>
                    </div>
                    <div className="overflow-y-auto flex-1">
                      {filteredServiceScoredProfessionals.length === 0 ? (
                        <div className="px-4 py-6 text-center text-sm text-slate-400">Nenhum profissional encontrado</div>
                      ) : (
                        filteredServiceScoredProfessionals.map((item, index) => {
                          const styles = TIER_STYLES[item.tier]
                          const isSelected = Number(form.professionalId) === item.professional.id
                          const isExpanded = expandedProfFlags === item.professional.id
                          const positiveFlags = item.flags.filter((flag) => flag.type === 'positive')
                          const negativeFlags = item.flags.filter((flag) => flag.type === 'danger' || flag.type === 'warning')
                          const infoFlags = item.flags.filter((flag) => flag.type === 'info')
                          const previousTier = index > 0 ? filteredServiceScoredProfessionals[index - 1].tier : null
                          const showSeparator = previousTier && previousTier !== item.tier

                          return (
                            <div key={item.professional.id}>
                              {showSeparator && <div className="border-t border-slate-200 mx-3" />}
                              <button
                                type="button"
                                onClick={() => {
                                  setForm((current) => ({ ...current, professionalId: String(item.professional.id) }))
                                  setProfDropdownOpen(false)
                                  setProfSearchQuery('')
                                }}
                                className={`w-full text-left px-3 py-2.5 transition-colors ${
                                  isSelected ? 'bg-teal-50 border-l-2 border-l-teal-500' :
                                  item.tier === 'blocked' ? 'opacity-60 hover:opacity-80 hover:bg-slate-50' :
                                  'hover:bg-slate-50'
                                }`}
                              >
                                <div className="flex items-start gap-2">
                                  <span className={`w-2 h-2 rounded-full mt-1.5 flex-shrink-0 ${styles.dot}`} />
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2">
                                      <span className={`text-sm font-medium truncate ${item.tier === 'blocked' ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                                        {item.professional.name}
                                      </span>
                                      <span className={`text-[10px] px-1.5 py-0.5 rounded border flex-shrink-0 ${PROF_TYPE_STYLES[item.professional.type] || 'bg-slate-50 text-slate-600 border-slate-200'}`}>
                                        {PROF_TYPE_SHORT[item.professional.type] || item.professional.type}
                                      </span>
                                      {item.professional.gender && (
                                        <span className="text-[10px] text-slate-400 flex-shrink-0">{item.professional.gender === 'M' ? '♂' : '♀'}</span>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1 mt-1">
                                      {positiveFlags.slice(0, 3).map((flag, flagIndex) => (
                                        <span key={flagIndex} className="inline-flex items-center gap-0.5 text-[10px] text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded-full">
                                          <span>✓</span> {flag.label}
                                        </span>
                                      ))}
                                      {negativeFlags.slice(0, 2).map((flag, flagIndex) => (
                                        <span
                                          key={flagIndex}
                                          className={`inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full ${
                                            flag.type === 'danger' ? 'text-red-600 bg-red-50' : 'text-amber-600 bg-amber-50'
                                          }`}
                                        >
                                          <span>{flag.type === 'danger' ? '✕' : '⚠'}</span> {flag.label}
                                        </span>
                                      ))}
                                      {infoFlags.slice(0, 1).map((flag, flagIndex) => (
                                        <span key={flagIndex} className="inline-flex items-center gap-0.5 text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-full">
                                          {flag.label}
                                        </span>
                                      ))}
                                      {item.flags.length > 3 && (
                                        <button
                                          type="button"
                                          onClick={(event) => {
                                            event.stopPropagation()
                                            setExpandedProfFlags(isExpanded ? null : item.professional.id)
                                          }}
                                          className="text-[10px] text-teal-600 hover:text-teal-700 font-medium px-1"
                                        >
                                          {isExpanded ? 'menos' : `+${item.flags.length - 3}`}
                                        </button>
                                      )}
                                    </div>
                                    {isExpanded && (
                                      <div className="mt-1.5 space-y-0.5 text-[10px] bg-slate-50 rounded-lg p-2">
                                        {item.flags.map((flag, flagIndex) => (
                                          <div key={flagIndex} className={`flex items-start gap-1 ${FLAG_COLOR[flag.type]}`}>
                                            <span className="flex-shrink-0 mt-0.5">{FLAG_ICON[flag.type]}</span>
                                            <span><strong>{flag.label}</strong>{flag.detail ? `: ${flag.detail}` : ''}</span>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                  <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-medium flex-shrink-0 mt-0.5 ${styles.labelColor}`}>
                                    {styles.label}
                                  </span>
                                </div>
                              </button>
                            </div>
                          )
                        })
                      )}
                    </div>
                    <div className="px-3 py-1.5 border-t border-slate-100 text-[10px] text-slate-400 flex items-center justify-between">
                      <span>
                        {filteredServiceScoredProfessionals.filter((item) => item.tier === 'ideal').length} ideais · {filteredServiceScoredProfessionals.filter((item) => item.tier === 'viable').length} viáveis · {filteredServiceScoredProfessionals.filter((item) => item.tier === 'restricted').length} com ressalva · {filteredServiceScoredProfessionals.filter((item) => item.tier === 'blocked').length} indisponíveis
                      </span>
                      <span>{filteredServiceScoredProfessionals.length} total</span>
                    </div>
                  </div>
                )}

                {selectedProfessionalScore && selectedProfessionalScore.tier !== 'ideal' && selectedProfessionalScore.tier !== 'viable' && (
                  <div className={`mt-2 rounded-lg p-2.5 text-xs space-y-1 ${selectedProfessionalScore.tier === 'blocked' ? 'bg-red-50 border border-red-200' : 'bg-amber-50 border border-amber-200'}`}>
                    <p className={`font-semibold ${selectedProfessionalScore.tier === 'blocked' ? 'text-red-700' : 'text-amber-700'}`}>
                      {selectedProfessionalScore.tier === 'blocked' ? '⚠ Profissional com restrições graves' : '⚠ Profissional com ressalvas'}
                    </p>
                    {selectedProfessionalScore.flags
                      .filter((flag) => flag.type === 'danger' || flag.type === 'warning')
                      .map((flag, flagIndex) => (
                        <p key={flagIndex} className={flag.type === 'danger' ? 'text-red-600' : 'text-amber-600'}>
                          {flag.type === 'danger' ? '✕' : '⚠'} {flag.label}{flag.detail ? ` — ${flag.detail}` : ''}
                        </p>
                      ))}
                    {selectedProfessionalScore.tier === 'blocked' && (
                      <p className="text-red-500 text-[10px] mt-1">Você pode continuar, mas o servidor poderá rejeitar este serviço.</p>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600">Serviço</span>
                  <select value={form.serviceType} onChange={(e) => {
                    const nextCode = e.target.value
                    const nextServiceType = serviceTypes.find((serviceType) => serviceType.code === nextCode)
                    const duration = nextServiceType ? defaultDurationHoursForServiceType(nextServiceType) : 1
                    setForm((current) => ({
                      ...current,
                      serviceType: nextCode,
                      endTime: addDurationToTime(current.startTime, duration),
                      professionalId: '',
                    }))
                  }} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500">
                    <option value="">Selecione</option>
                    {serviceTypes.map((serviceType) => (
                      <option key={serviceType.id} value={serviceType.code}>
                        {serviceType.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600">Data</span>
                  <input type="date" value={form.executionDate} onChange={(e) => setForm((current) => ({ ...current, executionDate: e.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600">Início</span>
                  <input type="time" value={form.startTime} onChange={(e) => {
                    const nextStart = e.target.value
                    const duration = selectedServiceType ? defaultDurationHoursForServiceType(selectedServiceType) : calculateDurationHours(form.startTime, form.endTime) || 1
                    setForm((current) => ({
                      ...current,
                      startTime: nextStart,
                      endTime: addDurationToTime(nextStart, current.endTime ? calculateDurationHours(current.startTime, current.endTime) || duration : duration),
                    }))
                  }} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600">Fim</span>
                  <input type="time" value={form.endTime} onChange={(e) => setForm((current) => ({ ...current, endTime: e.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500" />
                </label>
              </div>

              {editing && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Status</label>
                  <select value={form.status} onChange={(e) => setForm((current) => ({ ...current, status: e.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500">
                    <option value="RASCUNHO">Rascunho</option>
                    <option value="AGUARDANDO_ACEITE">Aguardando aceite</option>
                    <option value="CONFIRMADO">Confirmado</option>
                    <option value="RECUSADO">Recusado</option>
                    <option value="NAO_REALIZADO">Não realizado</option>
                    <option value="REALIZADO">Realizado</option>
                    <option value="REALIZADO_COM_DIVERGENCIA">Realizado com divergência</option>
                    <option value="CANCELADO">Cancelado</option>
                  </select>
                </div>
              )}

              <div className="bg-slate-50 rounded-lg px-3 py-2 flex items-start gap-2">
                <svg className="w-4 h-4 text-slate-400 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                <span className="text-sm text-slate-600">
                  Duração: <strong>{calculateDurationHours(form.startTime, form.endTime)}h</strong>
                  {selectedServiceType && (
                    <span className="block text-xs text-slate-500 mt-1">
                      Catálogo: {defaultDurationHoursForServiceType(selectedServiceType)}h · Executores: {selectedServiceType.allowedProfessionalTypes.join(', ')}
                    </span>
                  )}
                </span>
              </div>

              {editing && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                  {editing.acceptanceStatus ? (
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-slate-600">Status do Aceite</p>
                      <div className="flex items-center gap-2">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${ACCEPTANCE_STYLES[editing.acceptanceStatus] || 'bg-slate-100 text-slate-500'}`}>
                          {ACCEPTANCE_LABELS[editing.acceptanceStatus] || editing.acceptanceStatus}
                        </span>
                        {editing.acceptanceToken && (
                          <button
                            type="button"
                            onClick={() => handleCopyInvite(editing)}
                            className="text-[10px] font-medium text-teal-600 hover:text-teal-700"
                          >
                            Copiar link
                          </button>
                        )}
                        {editing.groupToken && (
                          <span className="rounded-full bg-blue-50 px-1.5 py-0.5 text-[10px] text-blue-600">Agrupado</span>
                        )}
                      </div>
                    </div>
                  ) : (
                    editing.status !== OPERATIONAL_STATUS.CANCELADO &&
                    editing.status !== OPERATIONAL_STATUS.REALIZADO &&
                    editing.status !== OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA &&
                    !editing.acceptanceToken && (
                      <div className="flex items-center justify-between">
                        <p className="text-xs text-slate-500">Nenhum convite enviado</p>
                        <button
                          type="button"
                          onClick={async () => {
                            await handleSendInvite(editing)
                            setModalOpen(false)
                          }}
                          disabled={saving}
                          className="rounded border border-blue-200 bg-blue-50 px-2 py-1 text-[10px] font-medium text-blue-600 hover:bg-blue-100 disabled:opacity-50"
                        >
                          Enviar Convite Unitário
                        </button>
                      </div>
                    )
                  )}

                  {editing.payOverrideAmount != null && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-2">
                      <p className="text-[10px] font-semibold text-amber-700">⚡ OVERRIDE APLICADO</p>
                      {editing.payOverrideReason && (
                        <p className="mt-0.5 text-[10px] text-amber-600">{editing.payOverrideReason}</p>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={useOverride}
                    onChange={(e) => setUseOverride(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  Definir valor excepcional para este serviço
                </label>
                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600">Valor excepcional (R$)</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formatCurrencyInput(form.payOverrideAmount)}
                      onChange={(e) => setForm((current) => ({ ...current, payOverrideAmount: parseCurrencyInput(e.target.value) }))}
                      disabled={!useOverride}
                      className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-1 ${useOverride ? 'border-slate-300 text-slate-700 focus:border-teal-500 focus:ring-teal-500' : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'}`}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600">Motivo do override</span>
                    <input
                      type="text"
                      value={form.payOverrideReason}
                      onChange={(e) => setForm((current) => ({ ...current, payOverrideReason: e.target.value }))}
                      disabled={!useOverride}
                      className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-1 ${useOverride ? 'border-slate-300 text-slate-700 focus:border-teal-500 focus:ring-teal-500' : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'}`}
                      placeholder="Urgência, cobertura crítica..."
                    />
                  </label>
                </div>
              </div>

              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">Observações</span>
                <textarea value={form.notes} onChange={(e) => setForm((current) => ({ ...current, notes: e.target.value }))} rows={3} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500" />
              </label>

              <div className="flex items-center justify-between gap-3">
                <div>
                  {editing && !showDeleteConfirm && (
                    <button
                      type="button"
                      onClick={() => setShowDeleteConfirm(true)}
                      className="text-sm font-medium text-red-600 hover:text-red-700"
                    >
                      Deixar vaga
                    </button>
                  )}
                  {editing && showDeleteConfirm && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-red-600">Remover este serviço e deixar o dia sem cobertura?</span>
                      <button
                        type="button"
                        onClick={() => {
                          handleDeleteExecution(editing)
                        }}
                        disabled={saving}
                        className="rounded bg-red-600 px-2 py-1 text-xs text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        Sim
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowDeleteConfirm(false)}
                        className="rounded bg-slate-200 px-2 py-1 text-xs text-slate-700 hover:bg-slate-300"
                      >
                        Não
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap justify-end gap-3">
                  <button onClick={() => { setModalOpen(false); setShowDeleteConfirm(false) }} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                    Cancelar
                  </button>
                  {!editing && (
                    <button onClick={() => handleSave('draft')} disabled={saving} className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200 disabled:opacity-50">
                      {saving ? 'Salvando...' : 'Salvar rascunho'}
                    </button>
                  )}
                  {!editing && (
                    <button onClick={() => handleSave('scheduled')} disabled={saving} className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-2 text-sm font-medium text-teal-700 hover:bg-teal-100 disabled:opacity-50">
                      {saving ? 'Salvando...' : 'Salvar agendado'}
                    </button>
                  )}
                  {editing &&
                    editing.status !== OPERATIONAL_STATUS.CANCELADO &&
                    editing.status !== OPERATIONAL_STATUS.REALIZADO &&
                    editing.status !== OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA &&
                    !editing.acceptanceToken && (
                      <button onClick={() => handleSave('invite')} disabled={saving} className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50">
                        {saving ? 'Salvando...' : 'Salvar e gerar convite'}
                      </button>
                    )}
                  <button onClick={() => handleSave(editing ? 'keep' : 'invite')} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50">
                    {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                    {editing ? 'Salvar alterações' : 'Salvar e gerar convite'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Excluir serviço operacional"
        message="Tem certeza que deseja excluir esta execução de serviço?"
        confirmLabel="Excluir"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
        variant="danger"
        loading={saving}
      />
    </div>
  )
}
