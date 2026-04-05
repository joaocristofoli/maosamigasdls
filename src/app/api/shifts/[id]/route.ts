import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate, parseId } from '@/lib/api-utils'
import { updateShiftSchema } from '@/lib/schemas'
import { syncPatientOperationalStatus } from '@/lib/patient-status'
import { syncShiftPayable } from '@/lib/professional-financial'
import { getConfiguredEnv } from '@/lib/runtime-env'
import { Prisma } from '@prisma/client'
import {
  ACCEPTANCE_STATUS,
  NON_BLOCKING_OPERATIONAL_STATUSES,
  resolveOperationalTransition,
  OPERATIONAL_STATUS,
} from '@/lib/operational-status'
import {
  generateToken,
  getDayOfWeek,
  getRestRuleDescription,
  timesOverlap,
  violatesRestRule,
} from '@/lib/shift-rules'
import { buildCarePlanSnapshot } from '@/lib/care-plan'
import {
  getAvailabilityPriorityResult,
  getPatientCityLabel,
  isPatientDateExcluded,
  professionalMatchesPatientCity,
} from '@/lib/allocation-match'

const SHIFT_RELATION_INCLUDE = {
  patient: { select: { id: true, name: true } },
  professional: { select: { id: true, name: true, type: true } },
} satisfies Prisma.ShiftInclude

function dateOffset(date: string, days: number) {
  const parsed = new Date(date)
  parsed.setDate(parsed.getDate() + days)
  return parsed.toISOString().split('T')[0]
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsedId = parseId(params)
  if ('error' in parsedId) return parsedId.error

  const id = parsedId.id

  try {
    const shift = await prisma.shift.findUnique({
      where: { id },
      include: SHIFT_RELATION_INCLUDE,
    })

    if (!shift) {
      return NextResponse.json(
        { error: 'Plantao nao encontrado' },
        { status: 404 }
      )
    }

    return NextResponse.json(shift)
  } catch (error) {
    console.error('Erro ao buscar plantao:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar plantao' },
      { status: 500 }
    )
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsedId = parseId(params)
  if ('error' in parsedId) return parsedId.error

  const id = parsedId.id

  try {
    const existing = await prisma.shift.findUnique({
      where: { id },
    })

    if (!existing) {
      return NextResponse.json(
        { error: 'Plantao nao encontrado' },
        { status: 404 }
      )
    }

    const validated = await parseAndValidate(request, updateShiftSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data
    
    const date = payload.date ?? existing.date
    const startTime = payload.startTime ?? existing.startTime
    const endTime = payload.endTime ?? existing.endTime
    const hours = payload.hours !== undefined ? payload.hours : existing.hours
    const professionalId = payload.professionalId ?? existing.professionalId
    const patientId = payload.patientId ?? existing.patientId
    const overridePassword = payload.overridePassword || null
    const transition = resolveOperationalTransition({
      existingStatus: existing.status,
      existingAcceptanceStatus: existing.acceptanceStatus,
      requestedStatus: payload.status,
      requestedAcceptanceStatus: payload.acceptanceStatus,
    })
    const nextAcceptanceToken = transition.opensInvite
      ? existing.acceptanceToken || generateToken()
      : transition.clearsInviteState
        ? null
        : existing.acceptanceToken
    const nextInviteSentAt = transition.opensInvite
      ? new Date()
      : transition.clearsInviteState
        ? null
        : existing.inviteSentAt
    const nextRespondedAt = transition.opensInvite
      ? null
      : transition.nextAcceptanceStatus &&
          transition.nextAcceptanceStatus !== ACCEPTANCE_STATUS.PENDENTE &&
          (
            existing.acceptanceStatus !== transition.nextAcceptanceStatus ||
            transition.nextStatus === OPERATIONAL_STATUS.RECUSADO
          )
        ? new Date()
        : transition.clearsInviteState
          ? null
          : existing.respondedAt
    const nextGroupToken = transition.clearsInviteState ? null : existing.groupToken

    if (hours > 12) {
      return NextResponse.json(
        { error: 'Plantao nao pode exceder 12 horas' },
        { status: 400 }
      )
    }

    const [professional, patient, latestEvaluation] = await Promise.all([
      prisma.professional.findUnique({
        where: { id: professionalId },
      }),
      prisma.patient.findUnique({
        where: { id: patientId },
      }),
      prisma.evaluation.findFirst({
        where: { patientId, status: 'CONCLUIDA' },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      }),
    ])
    if (!professional) {
      return NextResponse.json(
        { error: 'Profissional nao encontrado' },
        { status: 404 }
      )
    }
    if (!patient) {
      return NextResponse.json(
        { error: 'Paciente nao encontrado' },
        { status: 404 }
      )
    }
    const carePlanSnapshot = buildCarePlanSnapshot(latestEvaluation?.careNeeds, latestEvaluation?.careSchedule)

    const violations: string[] = []
    const weekDay = getDayOfWeek(date)
    const availability = getAvailabilityPriorityResult(
      professional,
      date,
      weekDay,
      startTime,
      endTime
    )
    if (availability.unavailableDate) {
      violations.push(`Profissional ${professional.name} esta indisponivel na data ${date}`)
    } else if (availability.priority === 'blocked') {
      if (availability.outsideWindow) {
        const windows = availability.availableDescriptions.length > 0
          ? availability.availableDescriptions.join(', ')
          : availability.preferredDescriptions.length > 0
            ? availability.preferredDescriptions.join(', ')
            : availability.avoidDescriptions.join(', ')
        violations.push(
          windows
            ? `Horario do plantao fora das janelas semanais do profissional (${windows})`
            : `Profissional ${professional.name} nao possui janela semanal compativel para este plantao`
        )
      } else if (availability.missingWeeklyWindows) {
        violations.push(`Profissional ${professional.name} nao possui disponibilidade semanal configurada`)
      }
    }

    if (!professionalMatchesPatientCity(professional, getPatientCityLabel(patient))) {
      violations.push(`Profissional ${professional.name} nao atende a cidade do paciente`)
    }

    if (isPatientDateExcluded(carePlanSnapshot, patient, date)) {
      return NextResponse.json(
        {
          error: `Paciente ${patient.name} nao precisa de atendimento nesta data`,
        },
        { status: 400 }
      )
    }

    const [sameDayShifts, sameDayServiceExecutions] = await Promise.all([
      prisma.shift.findMany({
        where: {
          professionalId,
          date,
          status: { notIn: NON_BLOCKING_OPERATIONAL_STATUSES },
          id: { not: id } // exclude self
        },
      }),
      prisma.serviceExecution.findMany({
        where: {
          professionalId,
          executionDate: date,
          status: { notIn: NON_BLOCKING_OPERATIONAL_STATUSES },
        },
        select: {
          id: true,
          startTime: true,
          endTime: true,
          serviceType: true,
        },
      }),
    ])

    for (const shift of sameDayShifts) {
      if (timesOverlap(startTime, endTime, shift.startTime, shift.endTime)) {
        violations.push(
          `Profissional ja possui um plantao neste horario (${shift.startTime} - ${shift.endTime}) na data ${date}`
        )
      }
    }

    for (const serviceExecution of sameDayServiceExecutions) {
      if (
        serviceExecution.startTime &&
        serviceExecution.endTime &&
        timesOverlap(
          startTime,
          endTime,
          serviceExecution.startTime,
          serviceExecution.endTime
        )
      ) {
        violations.push(
          `Profissional ja possui um servico operacional neste horario (${serviceExecution.startTime} - ${serviceExecution.endTime}) na data ${date}`
        )
      }
    }

    const nearbyShifts = await prisma.shift.findMany({
      where: {
        professionalId,
        status: { notIn: NON_BLOCKING_OPERATIONAL_STATUSES },
        id: { not: id }, // exclude self
        date: {
          gte: dateOffset(date, -3),
          lte: dateOffset(date, 3),
        },
      },
    })

    for (const nearbyShift of nearbyShifts) {
      if (
        violatesRestRule(
          date,
          startTime,
          endTime,
          hours,
          nearbyShift.date,
          nearbyShift.startTime,
          nearbyShift.endTime,
          nearbyShift.hours
        )
      ) {
        const restRule = getRestRuleDescription(
          Math.max(hours, nearbyShift.hours)
        )
        violations.push(
          `Violacao da regra de descanso de ${restRule} (plantao em ${nearbyShift.date} ${nearbyShift.startTime}-${nearbyShift.endTime})`
        )
      }
    }

    const configuredOverridePassword =
      getConfiguredEnv('SHIFT_OVERRIDE_PASSWORD') ?? ''
    if (violations.length > 0) {
      if (!overridePassword) {
        return NextResponse.json(
          { error: 'OVERRIDE_REQUIRED', violations },
          { status: 409 }
        )
      }

      if (overridePassword !== configuredOverridePassword) {
        return NextResponse.json(
          { error: 'Senha de override incorreta' },
          { status: 403 }
        )
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
       const u = await tx.shift.update({
         where: { id },
         data: {
            patientId,
            professionalId,
            date,
            startTime,
            endTime,
            hours,
            status: transition.nextStatus,
            notes: payload.notes !== undefined ? payload.notes : existing.notes,
            acceptanceStatus: transition.nextAcceptanceStatus,
            acceptanceToken: nextAcceptanceToken,
            groupToken: nextGroupToken,
            inviteSentAt: nextInviteSentAt,
            respondedAt: nextRespondedAt,
            allocationType: payload.allocationType !== undefined ? payload.allocationType : existing.allocationType,
            overrideApplied: violations.length > 0 || existing.overrideApplied || false,
            overrideReason: violations.length > 0 ? violations.join('; ') : existing.overrideReason || null,
            payOverrideAmount: payload.payOverrideAmount !== undefined ? payload.payOverrideAmount : existing.payOverrideAmount,
            payOverrideReason: payload.payOverrideReason !== undefined ? payload.payOverrideReason : existing.payOverrideReason
         },
         include: SHIFT_RELATION_INCLUDE
       })
       
       await syncShiftPayable(
          u.id,
          Number(auth.session.user.id),
          { client: tx as any }
       )

       return u
    })
    
    // Sync patient statuses
    const patientIds = new Set<number>()
    if (existing.patientId) patientIds.add(existing.patientId)
    if (patientId) patientIds.add(patientId)

    for (const pid of Array.from(patientIds)) {
       await syncPatientOperationalStatus(pid)
    }

    return NextResponse.json(updated)
  } catch (error) {
    console.error('Erro ao atualizar plantao:', error)
    return NextResponse.json(
      { error: 'Erro ao atualizar plantao' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsedId = parseId(params)
  if ('error' in parsedId) return parsedId.error

  const id = parsedId.id

  try {
    const existing = await prisma.shift.findUnique({
      where: { id },
    })

    if (!existing) {
      return NextResponse.json(
        { error: 'Plantao nao encontrado' },
        { status: 404 }
      )
    }

    await prisma.$transaction(async (tx) => {
       await tx.shift.delete({ where: { id } })
       
       // Note: when a shift is deleted, the payables logic syncs to handle cancelling/removing.
       await syncShiftPayable(id, Number(auth.session.user.id), { client: tx as any })
    })

    await syncPatientOperationalStatus(existing.patientId)

    return NextResponse.json({ message: 'Plantao excluido com sucesso' })
  } catch (error) {
    console.error('Erro ao excluir plantao:', error)
    return NextResponse.json(
      { error: 'Erro ao excluir plantao' },
      { status: 500 }
    )
  }
}
