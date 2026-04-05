import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { syncPatientOperationalStatus } from '@/lib/patient-status'
import { syncServiceExecutionPayable } from '@/lib/professional-financial'
import { resolvePatientContacts } from '@/lib/patient-contact-utils'
import { ACCEPTANCE_STATUS, OPERATIONAL_STATUS } from '@/lib/operational-status'

const EXECUTION_INCLUDE = {
  patient: {
    select: {
      id: true,
      name: true,
      address: true,
      neighborhood: true,
      city: true,
      state: true,
      emergencyContact: true,
      emergencyPhone: true,
      contacts: { orderBy: { sortOrder: 'asc' as const } },
    },
  },
  professional: {
    select: {
      id: true,
      name: true,
      type: true,
    },
  },
} as const

function mapExecutionResponse(execution: any) {
  const contactSnapshot = execution.patient
    ? resolvePatientContacts(execution.patient, execution.patient.contacts || [])
    : null

  return {
    id: execution.id,
    kind: 'SERVICE',
    date: execution.executionDate,
    startTime: execution.startTime,
    endTime: execution.endTime,
    hours: execution.durationHours,
    status: execution.status,
    acceptanceStatus: execution.acceptanceStatus,
    notes: execution.notes,
    serviceType: execution.serviceType,
    patient: execution.patient ? { ...execution.patient, contactSnapshot } : null,
    professional: execution.professional,
  }
}

async function fetchByToken(token: string) {
  const execution = await prisma.serviceExecution.findFirst({
    where: { acceptanceToken: token },
    include: EXECUTION_INCLUDE,
  })

  if (execution) return execution

  const grouped = await prisma.serviceExecution.findFirst({
    where: { groupToken: token },
    include: EXECUTION_INCLUDE,
  })

  return grouped
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const params = await context.params
  const token = params.token

  try {
    const execution = await fetchByToken(token)

    if (!execution) {
      return NextResponse.json({ error: 'Convite nao encontrado' }, { status: 404 })
    }

    if (execution.groupToken) {
      const grouped = await prisma.serviceExecution.findMany({
        where: { groupToken: execution.groupToken },
        include: EXECUTION_INCLUDE,
        orderBy: [{ executionDate: 'asc' }, { startTime: 'asc' }],
      })

      if (grouped.every((item) => item.acceptanceStatus !== ACCEPTANCE_STATUS.PENDENTE)) {
        return NextResponse.json(
          { error: 'Este convite ja foi respondido', type: 'group', kind: 'SERVICE', services: grouped.map(mapExecutionResponse) },
          { status: 410 },
        )
      }

      return NextResponse.json({
        type: 'group',
        kind: 'SERVICE',
        groupToken: execution.groupToken,
        services: grouped.map(mapExecutionResponse),
      })
    }

    if (execution.acceptanceStatus !== ACCEPTANCE_STATUS.PENDENTE) {
      return NextResponse.json(
        { error: 'Este convite ja foi respondido', type: 'individual', kind: 'SERVICE', service: mapExecutionResponse(execution) },
        { status: 410 },
      )
    }

    return NextResponse.json({ type: 'individual', ...mapExecutionResponse(execution) })
  } catch (error) {
    console.error('Erro ao buscar convite de serviço:', error)
    return NextResponse.json({ error: 'Erro ao buscar convite' }, { status: 500 })
  }
}

async function handleGroupPartial(groupToken: string, decisions: Record<string, string>) {
  const allExecutions = await prisma.serviceExecution.findMany({ where: { groupToken } })
  const pendingExecutions = allExecutions.filter(
    (execution) => execution.acceptanceStatus === ACCEPTANCE_STATUS.PENDENTE,
  )

  if (pendingExecutions.length === 0) {
    return NextResponse.json({ error: 'Este convite ja foi respondido' }, { status: 410 })
  }

  const ids = new Set(allExecutions.map((execution) => String(execution.id)))
  for (const id of Object.keys(decisions)) {
    if (!ids.has(id)) {
      return NextResponse.json({ error: `Servico ${id} nao pertence a este convite` }, { status: 400 })
    }
    if (decisions[id] !== ACCEPTANCE_STATUS.ACEITO && decisions[id] !== ACCEPTANCE_STATUS.RECUSADO) {
      return NextResponse.json({ error: `Decisao invalida para servico ${id}` }, { status: 400 })
    }
  }

  const respondedAt = new Date()
  let accepted = 0
  let refused = 0
  const patientIds = new Set<number>()

  await prisma.$transaction(async (tx) => {
    for (const execution of pendingExecutions) {
      const decision = decisions[String(execution.id)] || ACCEPTANCE_STATUS.ACEITO
      await tx.serviceExecution.update({
        where: { id: execution.id },
        data: {
          acceptanceStatus: decision,
          status: decision === ACCEPTANCE_STATUS.ACEITO
            ? OPERATIONAL_STATUS.CONFIRMADO
            : OPERATIONAL_STATUS.RECUSADO,
          respondedAt,
        },
      })

      if (execution.patientId) patientIds.add(execution.patientId)
      await syncServiceExecutionPayable(execution.id, null, { client: tx as any })
      if (decision === ACCEPTANCE_STATUS.ACEITO) accepted++
      else refused++
    }
  })

  for (const patientId of Array.from(patientIds)) {
    await syncPatientOperationalStatus(patientId)
  }

  const updated = await prisma.serviceExecution.findMany({
    where: { groupToken },
    include: EXECUTION_INCLUDE,
    orderBy: [{ executionDate: 'asc' }, { startTime: 'asc' }],
  })

  return NextResponse.json({
    type: 'group',
    kind: 'SERVICE',
    action: 'PARCIAL',
    accepted,
    refused,
    services: updated.map(mapExecutionResponse),
  })
}

async function handleGroupAction(groupToken: string, action: string) {
  const pendingExecutions = await prisma.serviceExecution.findMany({
    where: { groupToken, acceptanceStatus: ACCEPTANCE_STATUS.PENDENTE },
  })

  if (pendingExecutions.length === 0) {
    return NextResponse.json({ error: 'Este convite ja foi respondido' }, { status: 410 })
  }

  const respondedAt = new Date()
  const patientIds = new Set<number>()

  await prisma.$transaction(async (tx) => {
    for (const execution of pendingExecutions) {
      await tx.serviceExecution.update({
        where: { id: execution.id },
        data: {
          acceptanceStatus: action,
          status: action === ACCEPTANCE_STATUS.ACEITO
            ? OPERATIONAL_STATUS.CONFIRMADO
            : OPERATIONAL_STATUS.RECUSADO,
          respondedAt,
        },
      })
      if (execution.patientId) patientIds.add(execution.patientId)
      await syncServiceExecutionPayable(execution.id, null, { client: tx as any })
    }
  })

  for (const patientId of Array.from(patientIds)) {
    await syncPatientOperationalStatus(patientId)
  }

  const updated = await prisma.serviceExecution.findMany({
    where: { groupToken },
    include: EXECUTION_INCLUDE,
    orderBy: [{ executionDate: 'asc' }, { startTime: 'asc' }],
  })

  return NextResponse.json({
    type: 'group',
    kind: 'SERVICE',
    action,
    updated: pendingExecutions.length,
    services: updated.map(mapExecutionResponse),
  })
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const params = await context.params
  const token = params.token

  try {
    const raw = await request.text()
    if (!raw) {
      return NextResponse.json({ error: 'JSON invalido ou corpo vazio' }, { status: 400 })
    }

    let payload: any
    try {
      payload = JSON.parse(raw)
    } catch {
      return NextResponse.json({ error: 'Dados invalidos' }, { status: 400 })
    }

    const { action, decisions } = payload
    const isPartial = action === 'PARCIAL' && decisions && typeof decisions === 'object'

    if (!isPartial && action !== ACCEPTANCE_STATUS.ACEITO && action !== ACCEPTANCE_STATUS.RECUSADO) {
      return NextResponse.json(
        { error: 'Acao invalida. Use "ACEITO", "RECUSADO" ou "PARCIAL".' },
        { status: 400 },
      )
    }

    const executionByToken = await prisma.serviceExecution.findFirst({
      where: { acceptanceToken: token },
    })

    if (executionByToken) {
      if (executionByToken.groupToken) {
        if (isPartial) return handleGroupPartial(executionByToken.groupToken, decisions)
        return handleGroupAction(executionByToken.groupToken, action)
      }

      if (executionByToken.acceptanceStatus !== ACCEPTANCE_STATUS.PENDENTE) {
        return NextResponse.json(
          { error: 'Este convite ja foi respondido', status: executionByToken.acceptanceStatus },
          { status: 410 },
        )
      }

      const decision = isPartial
        ? decisions[String(executionByToken.id)] || ACCEPTANCE_STATUS.ACEITO
        : action

      let updatedExecution = null
      await prisma.$transaction(async (tx) => {
        updatedExecution = await tx.serviceExecution.update({
          where: { id: executionByToken.id },
          data: {
            acceptanceStatus: decision,
            status: decision === ACCEPTANCE_STATUS.ACEITO
              ? OPERATIONAL_STATUS.CONFIRMADO
              : OPERATIONAL_STATUS.RECUSADO,
            respondedAt: new Date(),
          },
          include: EXECUTION_INCLUDE,
        })
        await syncServiceExecutionPayable(updatedExecution.id, null, { client: tx as any })
      })

      if (updatedExecution && (updatedExecution as any).patientId) {
        await syncPatientOperationalStatus((updatedExecution as any).patientId)
      }

      return NextResponse.json({
        type: 'individual',
        ...mapExecutionResponse(updatedExecution),
        respondedAt: (updatedExecution as any).respondedAt,
      })
    }

    const groupExecutions = await prisma.serviceExecution.findMany({
      where: { groupToken: token },
    })

    if (groupExecutions.length > 0) {
      if (isPartial) return handleGroupPartial(token, decisions)
      return handleGroupAction(token, action)
    }

    return NextResponse.json({ error: 'Convite nao encontrado' }, { status: 404 })
  } catch (error) {
    console.error('Erro ao responder convite de serviço:', error)
    return NextResponse.json({ error: 'Erro ao processar resposta' }, { status: 500 })
  }
}
