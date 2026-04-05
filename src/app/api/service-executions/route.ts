import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { createServiceExecutionSchema } from '@/lib/schemas'
import { generateToken, getDayOfWeek, timeToMinutes, timesOverlap } from '@/lib/shift-rules'
import { buildCarePlanSnapshot } from '@/lib/care-plan'
import { normalizeServiceCategory, SERVICE_CATEGORY, normalizeCareType, CARE_TYPE, normalizeAllowedProfessionalTypes } from '@/lib/service-catalog'
import { syncServiceExecutionPayable } from '@/lib/professional-financial'
import { syncPatientOperationalStatus } from '@/lib/patient-status'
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

// Type extraction helper
function getCareTypeFromProposal(proposal: any) {
  if (!proposal) return null
  const base = normalizeCareType(proposal.careType)
  let evalCareType = null
  if (proposal.evaluation?.careNeeds) {
    try {
      const parsed = JSON.parse(proposal.evaluation.careNeeds)
      evalCareType = normalizeCareType(parsed.careType)
    } catch {}
  }
  return base || evalCareType
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const { searchParams } = new URL(request.url)
  const patientId = searchParams.get('patientId')
  const professionalId = searchParams.get('professionalId')
  const month = searchParams.get('month')
  const status = searchParams.get('status')

  try {
    const where: any = {}
    if (patientId) where.patientId = Number(patientId)
    if (professionalId) where.professionalId = Number(professionalId)
    if (status) where.status = status
    if (month) {
      where.executionDate = { gte: `${month}-01`, lte: `${month}-31` }
    }

    const executions = await prisma.serviceExecution.findMany({
      where,
      include: {
        patient: { select: { id: true, name: true } },
        professional: { select: { id: true, name: true, type: true } },
      },
      orderBy: [{ executionDate: 'asc' }, { createdAt: 'desc' }],
    })

    return NextResponse.json(executions)
  } catch (error) {
    console.error('Erro ao buscar execucoes de servico:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar execucoes de servico' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const validated = await parseAndValidate(request, createServiceExecutionSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data
    const transition = resolveOperationalTransition({
      existingStatus: payload.status,
      requestedStatus: payload.status,
      requestedAcceptanceStatus: payload.acceptanceStatus,
    })

    const [patient, professional, serviceType] = await Promise.all([
      prisma.patient.findUnique({ where: { id: payload.patientId } }),
      prisma.professional.findUnique({ where: { id: payload.professionalId } }),
      prisma.serviceType.findUnique({ where: { code: payload.serviceType } }),
    ])

    if (!patient) return NextResponse.json({ error: 'Paciente nao encontrado' }, { status: 404 })
    if (!professional) return NextResponse.json({ error: 'Profissional nao encontrado' }, { status: 404 })
    if (!serviceType) return NextResponse.json({ error: 'Tipo de servico nao encontrado' }, { status: 404 })

    if (normalizeServiceCategory(serviceType.category) !== SERVICE_CATEGORY.SERVICO) {
      return NextResponse.json({ error: 'Somente servicos principais podem gerar execucao operacional propria' }, { status: 400 })
    }

    const allowedProfTypes = normalizeAllowedProfessionalTypes(serviceType.allowedProfessionalTypes)
    if (!allowedProfTypes.includes(professional.type as any)) {
      return NextResponse.json({ error: 'Este profissional nao esta habilitado para executar este servico' }, { status: 400 })
    }

    const computedDuration = Math.max(0, Math.round(((timeToMinutes(payload.endTime!) - timeToMinutes(payload.startTime!)) / 60) * 100) / 100)
    const durationHours = payload.durationHours ?? computedDuration

    if (durationHours <= 0) {
      return NextResponse.json({ error: 'Horario final deve ser posterior ao inicial' }, { status: 400 })
    }

    const activeProposal = await prisma.proposal.findFirst({
      where: { patientId: payload.patientId, status: 'ACEITA' },
      include: { evaluation: { select: { careNeeds: true } } },
      orderBy: [{ respondedAt: 'desc' }, { createdAt: 'desc' }],
    })
    const latestEvaluation = await prisma.evaluation.findFirst({
      where: { patientId: payload.patientId, status: 'CONCLUIDA' },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    })

    const finalCareType = getCareTypeFromProposal(activeProposal)
    if (finalCareType && finalCareType !== CARE_TYPE.SERVICO && finalCareType !== CARE_TYPE.HIBRIDO) {
      return NextResponse.json({ error: 'Execucao operacional de servico so pode ser criada para casos do tipo SERVICO ou HIBRIDO' }, { status: 400 })
    }

    const contract = await prisma.contract.findFirst({
      where: { patientId: payload.patientId, status: 'ASSINADO' },
      orderBy: { generatedAt: 'desc' },
    })

    if (contract?.startDate && payload.executionDate < contract.startDate) {
      return NextResponse.json({ error: `Data do servico (${payload.executionDate}) e anterior ao inicio do contrato (${contract.startDate})` }, { status: 400 })
    }
    if (contract?.endDate && payload.executionDate > contract.endDate) {
      return NextResponse.json({ error: `Data do servico (${payload.executionDate}) e posterior ao fim do contrato (${contract.endDate})` }, { status: 400 })
    }

    const carePlanSnapshot = buildCarePlanSnapshot(latestEvaluation?.careNeeds, latestEvaluation?.careSchedule)
    if (isPatientDateExcluded(carePlanSnapshot, patient, payload.executionDate)) {
      return NextResponse.json({ error: `Paciente ${patient.name} nao precisa de atendimento nesta data` }, { status: 400 })
    }

    if (!professionalMatchesPatientCity(professional, getPatientCityLabel(patient))) {
      return NextResponse.json({ error: `Profissional ${professional.name} nao atende a cidade do paciente` }, { status: 400 })
    }

    const availability = getAvailabilityPriorityResult(
      professional,
      payload.executionDate,
      getDayOfWeek(payload.executionDate),
      payload.startTime,
      payload.endTime
    )
    if (availability.unavailableDate) {
      return NextResponse.json({ error: `Profissional ${professional.name} esta indisponivel nesta data` }, { status: 400 })
    }
    if (availability.priority === 'blocked') {
      if (availability.outsideWindow) {
        const windows = availability.availableDescriptions.length > 0
          ? availability.availableDescriptions.join(', ')
          : availability.preferredDescriptions.length > 0
            ? availability.preferredDescriptions.join(', ')
            : availability.avoidDescriptions.join(', ')
        return NextResponse.json({ error: windows ? `Horario do servico fora das janelas semanais do profissional (${windows})` : 'Profissional nao possui janela semanal compativel para este servico' }, { status: 400 })
      }
      return NextResponse.json({ error: 'Profissional nao possui disponibilidade semanal configurada' }, { status: 400 })
    }

    const [shifts, executions] = await Promise.all([
      prisma.shift.findMany({
        where: {
          professionalId: payload.professionalId,
          date: payload.executionDate,
          status: { notIn: NON_BLOCKING_OPERATIONAL_STATUSES },
        },
        select: { id: true, startTime: true, endTime: true },
      }),
      prisma.serviceExecution.findMany({
        where: {
          professionalId: payload.professionalId,
          executionDate: payload.executionDate,
          status: { notIn: NON_BLOCKING_OPERATIONAL_STATUSES },
        },
        select: { id: true, startTime: true, endTime: true, serviceType: true },
      }),
    ])

    const conflictingShift = shifts.find(s => s.startTime && s.endTime && timesOverlap(payload.startTime, payload.endTime, s.startTime, s.endTime))
    if (conflictingShift) {
      return NextResponse.json({ error: `Profissional ja possui um plantao neste horario (${conflictingShift.startTime}-${conflictingShift.endTime})` }, { status: 400 })
    }

    const conflictingExec = executions.find(e => e.startTime && e.endTime && timesOverlap(payload.startTime, payload.endTime, e.startTime, e.endTime))
    if (conflictingExec) {
      return NextResponse.json({ error: `Profissional ja possui um servico neste horario (${conflictingExec.startTime}-${conflictingExec.endTime})` }, { status: 400 })
    }

    const createdExecution = await prisma.serviceExecution.create({
      data: {
        patientId: payload.patientId,
        professionalId: payload.professionalId,
        serviceType: payload.serviceType,
        executionDate: payload.executionDate,
        startTime: payload.startTime,
        endTime: payload.endTime,
        durationHours: durationHours,
        status: transition.nextStatus,
        acceptanceStatus: transition.nextAcceptanceStatus,
        acceptanceToken: transition.opensInvite ? generateToken() : null,
        inviteSentAt: transition.opensInvite ? new Date() : null,
        respondedAt:
          transition.nextAcceptanceStatus &&
          transition.nextAcceptanceStatus !== ACCEPTANCE_STATUS.PENDENTE
            ? new Date()
            : null,
        notes: payload.notes || null,
        payOverrideAmount: payload.payOverrideAmount ?? null,
        payOverrideReason: payload.payOverrideReason || null,
      },
      include: {
        patient: { select: { id: true, name: true } },
        professional: { select: { id: true, name: true, type: true } },
      },
    })

    await syncServiceExecutionPayable(createdExecution.id, Number(auth.session.user.id))
    await syncPatientOperationalStatus(createdExecution.patientId)

    return NextResponse.json(createdExecution, { status: 201 })
  } catch (error) {
    console.error('Erro ao criar execucao de servico:', error)
    return NextResponse.json({ error: 'Erro ao criar execucao de servico' }, { status: 500 })
  }
}
