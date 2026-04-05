import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { buildCarePlanSnapshot } from '@/lib/care-plan'
import { generateDateRange, getDayOfWeek, timesOverlap, timeToMinutes } from '@/lib/shift-rules'
import { normalizeAllowedProfessionalTypes } from '@/lib/service-catalog'
import {
  COVERED_OPERATIONAL_STATUSES,
  NON_BLOCKING_OPERATIONAL_STATUSES,
  normalizeOperationalStatus,
  OPERATIONAL_STATUS,
} from '@/lib/operational-status'
import {
  availabilityPriorityOrder,
  getAvailabilityPriorityResult,
  getPatientCityLabel,
  isPatientDateExcluded,
  professionalMatchesPatientCity,
} from '@/lib/allocation-match'

const payloadSchema = z.object({
  mode: z.enum(['fill_all', 'fill_gaps', 'fill_all_preview', 'fill_gaps_preview']),
  patientId: z.union([z.string(), z.number()]),
  startDate: z.string(),
  endDate: z.string(),
  professionalType: z.string().optional(),
  preferredGender: z.string().optional(),
})

function buildConflictKey(item: {
  professionalId: number
  executionDate: string
  startTime: string
  endTime: string
}) {
  return `${item.professionalId}:${item.executionDate}:${item.startTime}:${item.endTime}`
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const validated = await parseAndValidate(request, payloadSchema)
  if ('error' in validated) return validated.error

  const payload = validated.data
  const patientId = Number(payload.patientId)
  const isPreview = payload.mode.includes('preview')
  const fillGapsOnly = payload.mode.startsWith('fill_gaps')

  if (!patientId || !payload.startDate || !payload.endDate) {
    return NextResponse.json({ error: 'patientId, startDate e endDate são obrigatórios' }, { status: 400 })
  }

  const [patient, evaluation, contract] = await Promise.all([
    prisma.patient.findUnique({ where: { id: patientId } }),
    prisma.evaluation.findFirst({
      where: { patientId, status: 'CONCLUIDA' },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    }),
    prisma.contract.findFirst({
      where: { patientId, status: 'ASSINADO' },
      orderBy: { generatedAt: 'desc' },
    }),
  ])

  if (!patient) {
    return NextResponse.json({ error: 'Paciente não encontrado' }, { status: 404 })
  }

  if (contract?.startDate && payload.startDate < contract.startDate) {
    return NextResponse.json(
      { error: `Data de início (${payload.startDate}) é anterior ao início do contrato (${contract.startDate})` },
      { status: 400 },
    )
  }

  if (contract?.endDate && payload.endDate > contract.endDate) {
    return NextResponse.json(
      { error: `Data de término (${payload.endDate}) é posterior ao fim do contrato (${contract.endDate})` },
      { status: 400 },
    )
  }

  const snapshot = buildCarePlanSnapshot(evaluation?.careNeeds, evaluation?.careSchedule)
  const serviceSlots = snapshot.serviceDays.filter(
    (slot) => slot.start && slot.end && slot.serviceCode
  )
  const patientCityLabel = getPatientCityLabel(patient)

  if (serviceSlots.length === 0) {
    return NextResponse.json({ error: 'Paciente não possui agenda de serviços configurada' }, { status: 400 })
  }
  const dates = generateDateRange(payload.startDate, payload.endDate)

  const [professionals, existingExecutions, existingShifts, serviceTypes] = await Promise.all([
    prisma.professional.findMany({
      where: {
        status: 'ATIVO',
        ...(payload.professionalType ? { type: payload.professionalType } : {}),
      },
    }),
    prisma.serviceExecution.findMany({
      where: {
        executionDate: { gte: payload.startDate, lte: payload.endDate },
        status: { notIn: NON_BLOCKING_OPERATIONAL_STATUSES },
      },
      include: {
        professional: { select: { id: true, name: true, type: true } },
      },
    }),
    prisma.shift.findMany({
      where: {
        date: { gte: payload.startDate, lte: payload.endDate },
        status: { notIn: NON_BLOCKING_OPERATIONAL_STATUSES },
      },
    }),
    prisma.serviceType.findMany({
      where: {
        code: { in: Array.from(new Set(serviceSlots.map((slot) => slot.serviceCode))) },
      },
    }),
  ])

  const serviceTypeMap = new Map(
    serviceTypes.map((serviceType) => [serviceType.code, serviceType])
  )

  const preview: Array<{
    executionDate: string
    startTime: string
    endTime: string
    serviceType: string
    professionalId: number
    professionalName: string
    professionalType: string
  }> = []
  const errors: string[] = []
  let created = 0
  let skipped = 0

  const simulatedExecutions = new Map<string, true>()

  for (const dateStr of dates) {
    if (isPatientDateExcluded(snapshot, patient, dateStr)) {
      skipped++
      continue
    }

    const dayOfWeek = getDayOfWeek(dateStr)
    const daySlots = serviceSlots.filter((slot) => slot.day === dayOfWeek)
    if (daySlots.length === 0) continue

    for (const slot of daySlots) {
      const serviceType = serviceTypeMap.get(slot.serviceCode)
      if (!serviceType) {
        errors.push(`${dateStr}: serviço ${slot.serviceCode} não encontrado no catálogo`)
        continue
      }

      const alreadyExists = existingExecutions.some((execution) =>
        execution.patientId === patientId &&
        execution.executionDate === dateStr &&
        execution.serviceType === slot.serviceCode &&
        execution.startTime &&
        execution.endTime &&
        timesOverlap(slot.start, slot.end, execution.startTime, execution.endTime)
      )
      if (fillGapsOnly && alreadyExists) {
        skipped++
        continue
      }

      const allowedTypes = normalizeAllowedProfessionalTypes(serviceType.allowedProfessionalTypes)
      const candidates = professionals
        .filter((professional) => allowedTypes.includes(professional.type as any))
        .filter((professional) => professionalMatchesPatientCity(professional, patientCityLabel))
        .filter((professional) => {
          const availability = getAvailabilityPriorityResult(
            professional,
            dateStr,
            dayOfWeek,
            slot.start,
            slot.end
          )
          if (availability.priority === 'blocked') return false

          const conflictingShift = existingShifts.some((shift) =>
            shift.professionalId === professional.id &&
            shift.date === dateStr &&
            timesOverlap(slot.start, slot.end, shift.startTime, shift.endTime)
          )
          if (conflictingShift) return false

          const conflictingExecution = existingExecutions.some((execution) =>
            execution.professionalId === professional.id &&
            execution.executionDate === dateStr &&
            execution.startTime &&
            execution.endTime &&
            timesOverlap(slot.start, slot.end, execution.startTime, execution.endTime)
          )
          if (conflictingExecution) return false

          const simulatedKey = buildConflictKey({
            professionalId: professional.id,
            executionDate: dateStr,
            startTime: slot.start,
            endTime: slot.end,
          })

          return !simulatedExecutions.has(simulatedKey)
        })
        .sort((left, right) => {
          const leftAvailability = getAvailabilityPriorityResult(left, dateStr, dayOfWeek, slot.start, slot.end)
          const rightAvailability = getAvailabilityPriorityResult(right, dateStr, dayOfWeek, slot.start, slot.end)
          const priorityDiff =
            availabilityPriorityOrder(leftAvailability.priority) -
            availabilityPriorityOrder(rightAvailability.priority)
          if (priorityDiff !== 0) return priorityDiff

          const leftGenderMatch =
            payload.preferredGender &&
            payload.preferredGender !== 'INDIFERENTE' &&
            left.gender === payload.preferredGender
          const rightGenderMatch =
            payload.preferredGender &&
            payload.preferredGender !== 'INDIFERENTE' &&
            right.gender === payload.preferredGender
          if (leftGenderMatch !== rightGenderMatch) return leftGenderMatch ? -1 : 1

          const leftContinuity =
            existingExecutions.filter(
              (execution) =>
                execution.patientId === patientId &&
                execution.professionalId === left.id &&
                COVERED_OPERATIONAL_STATUSES.has(
                  normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO,
                )
            ).length +
            existingShifts.filter(
              (shift) =>
                shift.patientId === patientId &&
                shift.professionalId === left.id &&
                COVERED_OPERATIONAL_STATUSES.has(shift.status as any)
            ).length
          const rightContinuity =
            existingExecutions.filter(
              (execution) =>
                execution.patientId === patientId &&
                execution.professionalId === right.id &&
                COVERED_OPERATIONAL_STATUSES.has(
                  normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO,
                )
            ).length +
            existingShifts.filter(
              (shift) =>
                shift.patientId === patientId &&
                shift.professionalId === right.id &&
                COVERED_OPERATIONAL_STATUSES.has(shift.status as any)
            ).length
          if (leftContinuity !== rightContinuity) return rightContinuity - leftContinuity

          return left.name.localeCompare(right.name, 'pt-BR')
        })

      const selectedProfessional = candidates[0]
      if (!selectedProfessional) {
        errors.push(`${dateStr}: nenhum profissional disponível para ${serviceType.name} (${slot.start}-${slot.end})`)
        continue
      }

      simulatedExecutions.set(
        buildConflictKey({
          professionalId: selectedProfessional.id,
          executionDate: dateStr,
          startTime: slot.start,
          endTime: slot.end,
        }),
        true,
      )

      if (isPreview) {
        preview.push({
          executionDate: dateStr,
          startTime: slot.start,
          endTime: slot.end,
          serviceType: slot.serviceCode,
          professionalId: selectedProfessional.id,
          professionalName: selectedProfessional.name,
          professionalType: selectedProfessional.type,
        })
        continue
      }

      const durationHours = Math.max(
        0,
        Math.round(((timeToMinutes(slot.end) - timeToMinutes(slot.start)) / 60) * 100) / 100,
      )

      await prisma.serviceExecution.create({
        data: {
          patientId,
          professionalId: selectedProfessional.id,
          serviceType: slot.serviceCode,
          executionDate: dateStr,
          startTime: slot.start,
          endTime: slot.end,
          durationHours,
          status: OPERATIONAL_STATUS.RASCUNHO,
          notes: 'Criado automaticamente pela alocação',
        },
      })
      created++
    }
  }

  return NextResponse.json({
    preview: isPreview,
    executions: preview,
    created,
    skipped,
    errors,
  })
}
