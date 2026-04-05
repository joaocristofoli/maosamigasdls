import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { updateServiceExecutionSchema } from '@/lib/schemas'
import { generateToken, getDayOfWeek, timeToMinutes, timesOverlap } from '@/lib/shift-rules'
import { buildCarePlanSnapshot } from '@/lib/care-plan'
import { normalizeServiceCategory, SERVICE_CATEGORY, normalizeCareType, CARE_TYPE, normalizeAllowedProfessionalTypes } from '@/lib/service-catalog'
import { syncServiceExecutionPayable } from '@/lib/professional-financial'
import { syncPatientOperationalStatus } from '@/lib/patient-status'
import {
  ACCEPTANCE_STATUS,
  NON_BLOCKING_OPERATIONAL_STATUSES,
  OPERATIONAL_STATUS,
  resolveOperationalTransition,
} from '@/lib/operational-status'
import {
  getAvailabilityPriorityResult,
  getPatientCityLabel,
  isPatientDateExcluded,
  professionalMatchesPatientCity,
} from '@/lib/allocation-match'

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

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const idRaw = Number(params.id)
  if (isNaN(idRaw) || !Number.isInteger(idRaw) || idRaw <= 0) {
    return NextResponse.json({ error: 'ID invalido' }, { status: 400 })
  }

  try {
    const execution = await prisma.serviceExecution.findUnique({
      where: { id: idRaw },
      include: {
        patient: { select: { id: true, name: true } },
        professional: { select: { id: true, name: true, type: true } },
      },
    })

    if (!execution) return NextResponse.json({ error: 'Execucao nao encontrada' }, { status: 404 })
    return NextResponse.json(execution)
  } catch (error) {
    console.error('Erro ao buscar execucao:', error)
    return NextResponse.json({ error: 'Erro ao buscar execucao' }, { status: 500 })
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const idRaw = Number(params.id)
  if (isNaN(idRaw) || !Number.isInteger(idRaw) || idRaw <= 0) {
    return NextResponse.json({ error: 'ID invalido' }, { status: 400 })
  }

  try {
    const existing = await prisma.serviceExecution.findUnique({ where: { id: idRaw } })
    if (!existing) return NextResponse.json({ error: 'Execucao nao encontrada' }, { status: 404 })

    const validated = await parseAndValidate(request, updateServiceExecutionSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data
    const patientId = payload.patientId ?? existing.patientId
    const professionalId = payload.professionalId ?? existing.professionalId
    const serviceTypeRaw = payload.serviceType ?? existing.serviceType
    const executionDate = payload.executionDate ?? existing.executionDate
    const startTime = payload.startTime ?? existing.startTime
    const endTime = payload.endTime ?? existing.endTime
    const transition = resolveOperationalTransition({
      existingStatus: existing.status,
      existingAcceptanceStatus: (existing as any).acceptanceStatus,
      requestedStatus: payload.status,
      requestedAcceptanceStatus: payload.acceptanceStatus,
    })

    if (!startTime || !endTime) {
      return NextResponse.json({ error: 'Horario de inicio e fim do servico sao obrigatorios' }, { status: 400 })
    }

    const computedDuration = Math.max(0, Math.round(((timeToMinutes(endTime) - timeToMinutes(startTime)) / 60) * 100) / 100)
    const durationHours = payload.durationHours ?? computedDuration

    if (durationHours <= 0) {
      return NextResponse.json({ error: 'Horario final deve ser posterior ao inicial' }, { status: 400 })
    }

    const [patient, professional, serviceType, activeProposal, contract] = await Promise.all([
      prisma.patient.findUnique({ where: { id: patientId } }),
      prisma.professional.findUnique({ where: { id: professionalId } }),
      prisma.serviceType.findUnique({ where: { code: serviceTypeRaw } }),
      prisma.proposal.findFirst({
        where: { patientId, status: 'ACEITA' },
        include: { evaluation: { select: { careNeeds: true } } },
        orderBy: [{ respondedAt: 'desc' }, { createdAt: 'desc' }],
      }),
      prisma.contract.findFirst({
        where: { patientId, status: 'ASSINADO' },
        orderBy: { generatedAt: 'desc' },
      }),
    ])
    const latestEvaluation = await prisma.evaluation.findFirst({
      where: { patientId, status: 'CONCLUIDA' },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    })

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

    const finalCareType = getCareTypeFromProposal(activeProposal)
    if (finalCareType && finalCareType !== CARE_TYPE.SERVICO && finalCareType !== CARE_TYPE.HIBRIDO) {
      return NextResponse.json({ error: 'Execucao operacional de servico so pode ser usada em casos do tipo SERVICO ou HIBRIDO' }, { status: 400 })
    }

    if (contract?.startDate && executionDate < contract.startDate) {
      return NextResponse.json({ error: `Data do servico (${executionDate}) e anterior ao inicio do contrato (${contract.startDate})` }, { status: 400 })
    }
    if (contract?.endDate && executionDate > contract.endDate) {
      return NextResponse.json({ error: `Data do servico (${executionDate}) e posterior ao fim do contrato (${contract.endDate})` }, { status: 400 })
    }

    const carePlanSnapshot = buildCarePlanSnapshot(latestEvaluation?.careNeeds, latestEvaluation?.careSchedule)
    if (isPatientDateExcluded(carePlanSnapshot, patient, executionDate)) {
      return NextResponse.json({ error: `Paciente ${patient.name} nao precisa de atendimento nesta data` }, { status: 400 })
    }

    if (!professionalMatchesPatientCity(professional, getPatientCityLabel(patient))) {
      return NextResponse.json({ error: `Profissional ${professional.name} nao atende a cidade do paciente` }, { status: 400 })
    }

    const availability = getAvailabilityPriorityResult(
      professional,
      executionDate,
      getDayOfWeek(executionDate),
      startTime,
      endTime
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
          professionalId,
          date: executionDate,
          status: { notIn: NON_BLOCKING_OPERATIONAL_STATUSES },
        },
        select: { id: true, startTime: true, endTime: true },
      }),
      prisma.serviceExecution.findMany({
        where: {
          professionalId,
          executionDate,
          status: { notIn: NON_BLOCKING_OPERATIONAL_STATUSES },
          id: { not: existing.id },
        },
        select: { id: true, startTime: true, endTime: true },
      }),
    ])

    const conflictingShift = shifts.find(s => s.startTime && s.endTime && timesOverlap(startTime, endTime, s.startTime, s.endTime))
    if (conflictingShift) {
      return NextResponse.json({ error: `Profissional ja possui um plantao neste horario (${conflictingShift.startTime}-${conflictingShift.endTime})` }, { status: 400 })
    }

    const conflictingExec = executions.find(e => e.startTime && e.endTime && timesOverlap(startTime, endTime, e.startTime, e.endTime))
    if (conflictingExec) {
      return NextResponse.json({ error: `Profissional ja possui um servico neste horario (${conflictingExec.startTime}-${conflictingExec.endTime})` }, { status: 400 })
    }

    const updatedExecution = await prisma.serviceExecution.update({
      where: { id: existing.id },
      data: {
        patientId,
        professionalId,
        serviceType: serviceTypeRaw,
        executionDate,
        startTime,
        endTime,
        durationHours,
        status: transition.nextStatus,
        acceptanceStatus: transition.nextAcceptanceStatus,
        acceptanceToken: transition.opensInvite
          ? (existing as any).acceptanceToken || generateToken()
          : transition.clearsInviteState
            ? null
            : (existing as any).acceptanceToken,
        groupToken: transition.clearsInviteState ? null : (existing as any).groupToken,
        inviteSentAt: transition.opensInvite
          ? new Date()
          : transition.clearsInviteState
            ? null
            : (existing as any).inviteSentAt,
        respondedAt: transition.opensInvite
          ? null
          : transition.nextAcceptanceStatus &&
              transition.nextAcceptanceStatus !== ACCEPTANCE_STATUS.PENDENTE &&
              (
                (existing as any).acceptanceStatus !== transition.nextAcceptanceStatus ||
                transition.nextStatus === OPERATIONAL_STATUS.RECUSADO
              )
            ? new Date()
            : transition.clearsInviteState
              ? null
              : (existing as any).respondedAt,
        notes: payload.notes !== undefined ? (payload.notes || null) : existing.notes,
        payOverrideAmount: payload.payOverrideAmount !== undefined ? (payload.payOverrideAmount ?? null) : existing.payOverrideAmount,
        payOverrideReason: payload.payOverrideReason !== undefined ? (payload.payOverrideReason || null) : existing.payOverrideReason,
      },
      include: {
        patient: { select: { id: true, name: true } },
        professional: { select: { id: true, name: true, type: true } },
      },
    })

    await syncServiceExecutionPayable(updatedExecution.id, Number(auth.session.user.id))
    await syncPatientOperationalStatus(updatedExecution.patientId)

    return NextResponse.json(updatedExecution)
  } catch (error) {
    console.error('Erro ao atualizar execucao:', error)
    return NextResponse.json({ error: 'Erro ao atualizar execucao' }, { status: 500 })
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const idRaw = Number(params.id)
  if (isNaN(idRaw) || !Number.isInteger(idRaw) || idRaw <= 0) {
    return NextResponse.json({ error: 'ID invalido' }, { status: 400 })
  }

  try {
    const existing = await prisma.serviceExecution.findUnique({ where: { id: idRaw } })
    if (!existing) return NextResponse.json({ error: 'Execucao nao encontrada' }, { status: 404 })

    await prisma.serviceExecution.delete({ where: { id: idRaw } })

    await syncServiceExecutionPayable(idRaw, Number(auth.session.user.id))
    await syncPatientOperationalStatus(existing.patientId)

    return NextResponse.json({ message: 'Execucao removida com sucesso' })
  } catch (error) {
    console.error('Erro ao excluir execucao:', error)
    return NextResponse.json({ error: 'Erro ao excluir execucao' }, { status: 500 })
  }
}
