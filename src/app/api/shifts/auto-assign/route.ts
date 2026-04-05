import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { logger } from '@/lib/logger'
import { syncPatientOperationalStatus } from '@/lib/patient-status'
import { buildCarePlanSnapshot } from '@/lib/care-plan'
import { z } from 'zod'
import { NON_BLOCKING_OPERATIONAL_STATUSES } from '@/lib/operational-status'
import {
  availabilityPriorityOrder,
  getAvailabilityPriorityResult,
  getPatientCityLabel,
  isPatientDateExcluded,
  professionalMatchesPatientCity,
} from '@/lib/allocation-match'
import {
  getDayOfWeek,
  timesOverlap,
  violatesRestRule,
  generateDateRange,
} from '@/lib/shift-rules'

const CONFIRM_MODE = 'confirm_preview'
const AUTOMATIC_SHIFT_LOCK_NAMESPACE = 4107

function isPostgresDatabase() {
  return process.env.DATABASE_URL?.startsWith('postgresql://') ?? false
}

async function acquireAutoAssignLocks(
  tx: Pick<typeof prisma, '$queryRaw'>,
  shifts: Array<{ patientId?: number | string }>
) {
  if (!isPostgresDatabase()) {
    return
  }
  const patientIds = Array.from(
    new Set(
      shifts
        .map((shift) => Number(shift.patientId))
        .filter((patientId) => Number.isInteger(patientId) && patientId > 0)
    )
  ).sort((a, b) => a - b)

  for (const patientId of patientIds) {
    await tx.$queryRaw`
      SELECT pg_advisory_xact_lock(${AUTOMATIC_SHIFT_LOCK_NAMESPACE}, ${patientId})
    `
  }
}

function dateOffset(date: string, days: number) {
  const parsed = new Date(`${date}T12:00:00Z`)
  parsed.setDate(parsed.getDate() + days)
  return parsed.toISOString().split('T')[0]
}

const autoAssignPayloadSchema = z.object({
  mode: z.enum([
    'fill_all',
    'fill_gaps',
    'fill_all_preview',
    'fill_gaps_preview',
    'confirm_preview',
  ]),
  patientId: z.union([z.string(), z.number()]).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  professionalType: z.string().optional(),
  preferredGender: z.string().optional(),
  shifts: z.array(z.any()).optional(),
})

async function runAutoAllocation(payload: z.infer<typeof autoAssignPayloadSchema>) {
  const { mode, startDate, endDate, professionalType, preferredGender } = payload
  const patientIdRaw = payload.patientId
  const patientId = Number(patientIdRaw)

  if (!patientId || !startDate || !endDate) {
    return NextResponse.json(
      { error: 'patientId, startDate, endDate e mode sao obrigatorios' },
      { status: 400 }
    )
  }

  const patient = await prisma.patient.findUnique({ where: { id: patientId } })
  const evaluation = await prisma.evaluation.findFirst({
    where: { patientId, status: 'CONCLUIDA' },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
  })
  if (!patient) {
    return NextResponse.json({ error: 'Paciente nao encontrado' }, { status: 404 })
  }
  const snapshot = buildCarePlanSnapshot(evaluation?.careNeeds, evaluation?.careSchedule)
  const scheduleDays = snapshot.shiftDays.filter((slot) => slot.start && slot.end)

  const contract = await prisma.contract.findFirst({
    where: { patientId, status: 'ASSINADO' },
    orderBy: { generatedAt: 'desc' },
  })

  if (contract) {
    if (contract.startDate && startDate < contract.startDate) {
      return NextResponse.json(
        {
          error: `Data de inicio (${startDate}) e anterior ao inicio do contrato (${contract.startDate}). Alocacao fora da vigencia nao e permitida.`,
        },
        { status: 400 }
      )
    }
    if (contract.endDate && endDate > contract.endDate) {
      return NextResponse.json(
        {
          error: `Data de fim (${endDate}) e posterior ao fim do contrato (${contract.endDate}). Alocacao fora da vigencia nao e permitida.`,
        },
        { status: 400 }
      )
    }
  }

  if (scheduleDays.length === 0) {
    return NextResponse.json(
      { error: 'Paciente nao possui dias de agenda configurados' },
      { status: 400 }
    )
  }
  const patientCityLabel = getPatientCityLabel(patient)

  const profFilter: any = { status: 'ATIVO' }
  if (professionalType) {
    profFilter.type = professionalType
  }
  const professionals = await prisma.professional.findMany({ where: profFilter })

  const isPreview = mode.includes('preview')
  const baseMode = mode.replace('_preview', '')

  const dates = generateDateRange(startDate, endDate)
  let createdCount = 0
  let skippedCount = 0
  const errors: string[] = []
  const previewShifts: any[] = []

  const existingShifts = await prisma.shift.findMany({
    where: {
      date: { gte: startDate, lte: endDate },
      status: { notIn: NON_BLOCKING_OPERATIONAL_STATUSES },
    },
  })
  const serviceExecutions = await prisma.serviceExecution.findMany({
    where: {
      executionDate: { gte: startDate, lte: endDate },
      status: { notIn: NON_BLOCKING_OPERATIONAL_STATUSES },
    },
    select: {
      patientId: true,
      professionalId: true,
      executionDate: true,
      startTime: true,
      endTime: true,
    },
  })

  // Extended bounds for rest rules calculation (look 3 days before and 3 days after)
  const extendedStart = dateOffset(startDate, -3)
  const extendedEnd = dateOffset(endDate, 3)
  const extendedShifts = await prisma.shift.findMany({
    where: {
      date: { gte: extendedStart, lte: extendedEnd },
      status: { notIn: NON_BLOCKING_OPERATIONAL_STATUSES },
    },
  })

  const simulatedShifts: Array<{
    professionalId: number
    date: string
    startTime: string
    endTime: string
    hours: number
  }> = []

  for (const dateStr of dates) {
    const dayOfWeek = getDayOfWeek(dateStr)
    const schedule = scheduleDays.find((s) => s.day === dayOfWeek)
    if (!schedule) continue

    if (
      isPatientDateExcluded(snapshot, patient, dateStr) ||
      (baseMode === 'fill_gaps' &&
        existingShifts.some(
          (t) => t.patientId === patientId && t.date === dateStr
        ))
    ) {
      skippedCount++
      continue
    }

    const { start: startTime, end: endTime, hours } = schedule
    const candidates: Array<{
      professional: typeof professionals[0]
      availabilityPriority: ReturnType<typeof getAvailabilityPriorityResult>['priority']
      genderMatch: boolean
      continuityCount: number
    }> = []

    for (const prof of professionals) {
      if (!professionalMatchesPatientCity(prof, patientCityLabel)) {
        continue
      }

      const availability = getAvailabilityPriorityResult(
        prof,
        dateStr,
        dayOfWeek,
        startTime,
        endTime
      )
      if (availability.priority === 'blocked') continue

      let hasOverlap = false

      // Check overlapping shifts
      const myShifts = [
        ...extendedShifts.filter(
          (s) => s.professionalId === prof.id && s.date === dateStr
        ),
        ...simulatedShifts.filter(
          (s) => s.professionalId === prof.id && s.date === dateStr
        ),
      ]
      for (const s of myShifts) {
        if (timesOverlap(startTime, endTime, s.startTime, s.endTime)) {
          hasOverlap = true
          break
        }
      }
      if (hasOverlap) continue

      // Check overlapping service executions
      const myExecutions = serviceExecutions.filter(
        (s) =>
          s.professionalId === prof.id &&
          s.executionDate === dateStr &&
          s.startTime &&
          s.endTime
      )
      for (const s of myExecutions) {
        if (timesOverlap(startTime, endTime, s.startTime as string, s.endTime as string)) {
          hasOverlap = true
          break
        }
      }
      if (hasOverlap) continue

      // Check Rest Rule Violations
      let violatesRest = false
      const myExtendedShifts = [
        ...extendedShifts.filter((s) => s.professionalId === prof.id),
        ...simulatedShifts.filter((s) => s.professionalId === prof.id),
      ]
      for (const s of myExtendedShifts) {
        if (
          violatesRestRule(
            dateStr,
            startTime,
            endTime,
            hours,
            s.date,
            s.startTime,
            s.endTime,
            s.hours
          )
        ) {
          violatesRest = true
          break
        }
      }
      if (violatesRest) continue

      let genderMatch = false
      if (
        preferredGender &&
        preferredGender !== 'INDIFERENTE' &&
        prof.gender === preferredGender
      ) {
        genderMatch = true
      }

      const continuityCount =
        existingShifts.filter(
          (shift) =>
            shift.patientId === patientId &&
            shift.professionalId === prof.id &&
            shift.status !== 'CANCELADO'
        ).length +
        serviceExecutions.filter(
          (execution) =>
            execution.patientId === patientId &&
            execution.professionalId === prof.id &&
            execution.executionDate >= startDate &&
            execution.executionDate <= endDate
        ).length

      candidates.push({
        professional: prof,
        availabilityPriority: availability.priority,
        genderMatch,
        continuityCount,
      })
    }

    candidates.sort((a, b) => {
      const priorityDiff =
        availabilityPriorityOrder(a.availabilityPriority) -
        availabilityPriorityOrder(b.availabilityPriority)
      if (priorityDiff !== 0) return priorityDiff
      if (a.genderMatch !== b.genderMatch) return a.genderMatch ? -1 : 1
      if (a.continuityCount !== b.continuityCount) return b.continuityCount - a.continuityCount
      return a.professional.name.localeCompare(b.professional.name, 'pt-BR')
    })

    if (candidates.length === 0) {
      errors.push(`Nenhum profissional disponivel para ${dateStr} (${startTime} - ${endTime})`)
      skippedCount++
      continue
    }

    const bestProf = candidates[0].professional

    if (isPreview) {
      previewShifts.push({
        patientId,
        professionalId: bestProf.id,
        professionalName: bestProf.name,
        professionalType: bestProf.type,
        date: dateStr,
        startTime,
        endTime,
        hours,
      })
      simulatedShifts.push({
        professionalId: bestProf.id,
        date: dateStr,
        startTime,
        endTime,
        hours,
      })
    } else {
      await prisma.shift.create({
        data: {
          patientId,
          professionalId: bestProf.id,
          date: dateStr,
          startTime,
          endTime,
          hours,
          status: 'RASCUNHO',
          allocationType: 'AUTO',
        },
      })
      simulatedShifts.push({
        professionalId: bestProf.id,
        date: dateStr,
        startTime,
        endTime,
        hours,
      })
    }
    createdCount++
  }

  if (isPreview) {
    return NextResponse.json({
      preview: true,
      shifts: previewShifts,
      created: createdCount,
      skipped: skippedCount,
      errors,
    })
  } else {
    return NextResponse.json({
      created: createdCount,
      skipped: skippedCount,
      errors,
    })
  }
}

async function handleConfirmPreview(payload: z.infer<typeof autoAssignPayloadSchema>) {
  const shifts = Array.isArray(payload.shifts) ? payload.shifts : []
  if (shifts.length === 0) {
    return NextResponse.json(
      { error: 'shifts (array) e obrigatorio para confirm_preview' },
      { status: 400 }
    )
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      await acquireAutoAssignLocks(tx, shifts)

      let created = 0
      const errors: string[] = []

      for (const shift of shifts) {
        try {
          await tx.shift.create({
            data: {
              patientId: Number(shift.patientId),
              professionalId: Number(shift.professionalId),
              date: shift.date,
              startTime: shift.startTime,
              endTime: shift.endTime,
              hours: Number(shift.hours),
              status: 'RASCUNHO',
              allocationType: 'AUTO',
            },
          })
          created += 1
        } catch {
          errors.push(
            `Erro ao alocar profissional ${shift.professionalId} em ${shift.date}`
          )
        }
      }

      return { created, errors }
    })

    const patientIds = Array.from(
      new Set<number>(
        shifts
          .map((shift: { patientId?: number | string }) => Number(shift.patientId))
          .filter((patientId: number) => Number.isInteger(patientId) && patientId > 0)
      )
    )

    for (const patientId of patientIds) {
      await syncPatientOperationalStatus(patientId)
    }

    return NextResponse.json(result)
  } catch (error) {
    logger.error({ err: error }, 'Erro na confirmacao de alocacao')
    return NextResponse.json(
      { error: 'Erro ao confirmar alocacao em lote' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const validated = await parseAndValidate(request, autoAssignPayloadSchema)
  if ('error' in validated) return validated.error

  const payload = validated.data

  try {
    if (payload.mode === CONFIRM_MODE) {
      return await handleConfirmPreview(payload)
    }

    const response = await runAutoAllocation(payload)
    
    if (
      response.ok &&
      (payload.mode === 'fill_all' || payload.mode === 'fill_gaps')
    ) {
      const patientId = Number(payload.patientId)
      if (patientId > 0) {
        await syncPatientOperationalStatus(patientId)
      }
    }

    return response
  } catch (error) {
     logger.error({ err: error }, 'Erro na alocacao automatica')
     return NextResponse.json(
       { error: 'Erro na alocacao automatica' },
       { status: 500 }
     )
  }
}
