import { Prisma } from '@prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import { parseAndValidate, requireAuth, safeJsonParse } from '@/lib/api-utils'
import { syncPatientOperationalStatus } from '@/lib/patient-status'
import { syncShiftPayable } from '@/lib/professional-financial'
import { prisma } from '@/lib/prisma'
import { getConfiguredEnv } from '@/lib/runtime-env'
import { createShiftSchema } from '@/lib/schemas'
import { buildCarePlanSnapshot } from '@/lib/care-plan'
import {
  generateToken,
  getDayOfWeek,
  getRestRuleDescription,
  timesOverlap,
  violatesRestRule,
} from '@/lib/shift-rules'
import {
  ACCEPTANCE_STATUS,
  NON_BLOCKING_OPERATIONAL_STATUSES,
  resolveOperationalTransition,
} from '@/lib/operational-status'
import {
  getAvailabilityPriorityResult,
  getPatientCityLabel,
  isPatientDateExcluded,
  professionalMatchesPatientCity,
} from '@/lib/allocation-match'

const SHIFT_RELATION_INCLUDE = {
  patient: {
    select: {
      id: true,
      name: true,
    },
  },
  professional: {
    select: {
      id: true,
      name: true,
      type: true,
    },
  },
} satisfies Prisma.ShiftInclude

function dateOffset(date: string, days: number) {
  const parsed = new Date(date)
  parsed.setDate(parsed.getDate() + days)
  return parsed.toISOString().split('T')[0]
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const { searchParams } = new URL(request.url)
  const patientIdParam = searchParams.get('patientId')
  const professionalIdParam = searchParams.get('professionalId')
  const startDate = searchParams.get('startDate')
  const endDate = searchParams.get('endDate')
  const month = searchParams.get('month')

  try {
    const where: Prisma.ShiftWhereInput = {}

    if (patientIdParam) {
      where.patientId = Number.parseInt(patientIdParam, 10)
    }

    if (professionalIdParam) {
      where.professionalId = Number.parseInt(professionalIdParam, 10)
    }

    const dateFilter: Prisma.StringFilter = {}
    if (startDate) dateFilter.gte = startDate
    if (endDate) dateFilter.lte = endDate
    if (month) {
      dateFilter.gte = `${month}-01`
      dateFilter.lte = `${month}-31`
    }
    if (Object.keys(dateFilter).length > 0) {
      where.date = dateFilter
    }

    const shifts = await prisma.shift.findMany({
      where: Object.keys(where).length > 0 ? where : undefined,
      include: SHIFT_RELATION_INCLUDE,
      orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
    })

    return NextResponse.json(shifts)
  } catch (error) {
    console.error('Erro ao buscar plantoes:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar plantoes' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const validated = await parseAndValidate(request, createShiftSchema)
  if ('error' in validated) return validated.error

  const payload = validated.data
  const {
    patientId,
    professionalId,
    date,
    startTime,
    endTime,
    hours,
    status,
    notes,
  } = payload
  const overridePassword = payload.overridePassword || null
  const transition = resolveOperationalTransition({
    existingStatus: status,
    requestedStatus: status,
    requestedAcceptanceStatus: payload.acceptanceStatus,
  })

  if (hours > 12) {
    return NextResponse.json(
      { error: 'Plantao nao pode exceder 12 horas' },
      { status: 400 }
    )
  }

  try {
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

    const latestSignedContract = await prisma.contract.findFirst({
      where: {
        patientId,
        status: 'ASSINADO',
      },
      orderBy: {
        generatedAt: 'desc',
      },
    })

    if (
      latestSignedContract?.startDate &&
      date < latestSignedContract.startDate
    ) {
      return NextResponse.json(
        {
          error: `Data do plantao (${date}) e anterior ao inicio do contrato (${latestSignedContract.startDate}). Alocacao fora da vigencia contratual nao e permitida.`,
        },
        { status: 400 }
      )
    }

    if (
      latestSignedContract?.endDate &&
      date > latestSignedContract.endDate
    ) {
      return NextResponse.json(
        {
          error: `Data do plantao (${date}) e posterior ao fim do contrato (${latestSignedContract.endDate}). Alocacao fora da vigencia contratual nao e permitida.`,
        },
        { status: 400 }
      )
    }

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

    const createdShift = await prisma.$transaction(async (tx) => {
      const created = await tx.shift.create({
        data: {
          patientId,
          professionalId,
          date,
          startTime,
          endTime,
          hours,
          status: transition.nextStatus,
          notes: notes || null,
          acceptanceStatus: transition.nextAcceptanceStatus,
          acceptanceToken: transition.opensInvite ? generateToken() : null,
          inviteSentAt: transition.opensInvite ? new Date() : null,
          respondedAt:
            transition.nextAcceptanceStatus &&
            transition.nextAcceptanceStatus !== ACCEPTANCE_STATUS.PENDENTE
              ? new Date()
              : null,
          allocationType: payload.allocationType || 'MANUAL',
          overrideApplied: violations.length > 0,
          overrideReason: violations.length > 0 ? violations.join('; ') : null,
          payOverrideAmount: payload.payOverrideAmount ?? null,
          payOverrideReason: payload.payOverrideReason || null,
        },
        include: SHIFT_RELATION_INCLUDE,
      })

      await syncShiftPayable(
        created.id,
        Number(auth.session.user.id),
        { client: tx }
      )

      return created
    })

    await syncPatientOperationalStatus(patientId)
    return NextResponse.json(createdShift, { status: 201 })
  } catch (error) {
    console.error('Erro ao criar plantao:', error)
    return NextResponse.json(
      { error: 'Erro ao criar plantao' },
      { status: 500 }
    )
  }
}
