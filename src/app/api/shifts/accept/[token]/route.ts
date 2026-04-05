import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { syncPatientOperationalStatus } from '@/lib/patient-status'
import { syncShiftPayable } from '@/lib/professional-financial'
import { resolvePatientContacts } from '@/lib/patient-contact-utils'
import { OPERATIONAL_STATUS } from '@/lib/operational-status'

const SHIFT_INCLUDE = {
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
}

function mapShiftResponse(shift: any) {
  const contactSnapshot = shift.patient ? resolvePatientContacts(shift.patient, shift.patient.contacts || []) : null
  return {
    id: shift.id,
    date: shift.date,
    startTime: shift.startTime,
    endTime: shift.endTime,
    hours: shift.hours,
    status: shift.status,
    acceptanceStatus: shift.acceptanceStatus,
    notes: shift.notes,
    patient: shift.patient ? { ...shift.patient, contactSnapshot } : null,
    professional: shift.professional,
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const params = await context.params
  const token = params.token

  try {
    const shift = await prisma.shift.findFirst({
      where: { acceptanceToken: token },
      include: SHIFT_INCLUDE,
    })

    if (shift) {
      if (shift.groupToken) {
        const groupShifts = await prisma.shift.findMany({
          where: { groupToken: shift.groupToken },
          include: SHIFT_INCLUDE,
          orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
        })

        if (groupShifts.every((e) => e.acceptanceStatus !== 'PENDENTE')) {
          return NextResponse.json(
            { error: 'Este convite ja foi respondido', type: 'group', shifts: groupShifts.map(mapShiftResponse) },
            { status: 410 }
          )
        }
        return NextResponse.json({ type: 'group', groupToken: shift.groupToken, shifts: groupShifts.map(mapShiftResponse) })
      }

      if (shift.acceptanceStatus !== 'PENDENTE') {
        return NextResponse.json(
          { error: 'Este convite ja foi respondido', type: 'individual', shift: mapShiftResponse(shift) },
          { status: 410 }
        )
      }
      return NextResponse.json({ type: 'individual', ...mapShiftResponse(shift) })
    }

    const groupShiftsFallback = await prisma.shift.findMany({
      where: { groupToken: token },
      include: SHIFT_INCLUDE,
      orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
    })

    if (groupShiftsFallback.length > 0) {
      if (groupShiftsFallback.every((e) => e.acceptanceStatus !== 'PENDENTE')) {
        return NextResponse.json(
          { error: 'Este convite ja foi respondido', type: 'group', shifts: groupShiftsFallback.map(mapShiftResponse) },
          { status: 410 }
        )
      }
      return NextResponse.json({ type: 'group', groupToken: token, shifts: groupShiftsFallback.map(mapShiftResponse) })
    }

    return NextResponse.json({ error: 'Convite nao encontrado' }, { status: 404 })
  } catch (error) {
    console.error('Erro ao buscar convite:', error)
    return NextResponse.json({ error: 'Erro ao buscar convite' }, { status: 500 })
  }
}

async function handleGroupPartial(groupToken: string, decisions: Record<string, string>) {
  const allShifts = await prisma.shift.findMany({ where: { groupToken } })
  const pendingShifts = allShifts.filter((e) => e.acceptanceStatus === 'PENDENTE')

  if (pendingShifts.length === 0) {
    return NextResponse.json({ error: 'Este convite ja foi respondido' }, { status: 410 })
  }

  const shiftIdsSet = new Set(allShifts.map((e) => String(e.id)))
  for (const id of Object.keys(decisions)) {
    if (!shiftIdsSet.has(id)) {
      return NextResponse.json({ error: `Plantao ${id} nao pertence a este convite` }, { status: 400 })
    }
    if (decisions[id] !== 'ACEITO' && decisions[id] !== 'RECUSADO') {
      return NextResponse.json({ error: `Decisao invalida para plantao ${id}` }, { status: 400 })
    }
  }

  const respondedAt = new Date()
  let acceptedCount = 0
  let refusedCount = 0
  const patientIds = new Set<number>()

  await prisma.$transaction(async (tx) => {
    for (const shift of pendingShifts) {
      const decisionResult = decisions[String(shift.id)] || 'ACEITO'
      await tx.shift.update({
        where: { id: shift.id },
        data: {
          acceptanceStatus: decisionResult,
          status: decisionResult === 'ACEITO'
            ? OPERATIONAL_STATUS.CONFIRMADO
            : OPERATIONAL_STATUS.RECUSADO,
          respondedAt,
        },
      })
      if (shift.patientId) patientIds.add(shift.patientId)
      // Pass null as admin user for system-driven payables sync
      await syncShiftPayable(shift.id, null, { client: tx as any })
      if (decisionResult === 'ACEITO') acceptedCount++
      else refusedCount++
    }
  })

  for (const patientId of Array.from(patientIds)) {
    await syncPatientOperationalStatus(patientId)
  }

  const updatedGroupShifts = await prisma.shift.findMany({
    where: { groupToken },
    include: SHIFT_INCLUDE,
    orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
  })

  return NextResponse.json({
    type: 'group',
    action: 'PARCIAL',
    accepted: acceptedCount,
    refused: refusedCount,
    shifts: updatedGroupShifts.map(mapShiftResponse),
  })
}

async function handleGroupAction(groupToken: string, action: string) {
  const pendingShifts = await prisma.shift.findMany({
    where: { groupToken, acceptanceStatus: 'PENDENTE' },
  })

  if (pendingShifts.length === 0) {
    return NextResponse.json({ error: 'Este convite ja foi respondido' }, { status: 410 })
  }

  const respondedAt = new Date()
  let updatedCount = 0
  const patientIds = new Set<number>()

  await prisma.$transaction(async (tx) => {
    for (const shift of pendingShifts) {
      await tx.shift.update({
        where: { id: shift.id },
        data: {
          acceptanceStatus: action,
          status: action === 'ACEITO'
            ? OPERATIONAL_STATUS.CONFIRMADO
            : OPERATIONAL_STATUS.RECUSADO,
          respondedAt,
        },
      })
      if (shift.patientId) patientIds.add(shift.patientId)
      await syncShiftPayable(shift.id, null, { client: tx as any })
      updatedCount++
    }
  })

  for (const patientId of Array.from(patientIds)) {
    await syncPatientOperationalStatus(patientId)
  }

  const updatedGroupShifts = await prisma.shift.findMany({
    where: { groupToken },
    include: SHIFT_INCLUDE,
    orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
  })

  return NextResponse.json({
    type: 'group',
    action,
    updated: updatedCount,
    shifts: updatedGroupShifts.map(mapShiftResponse),
  })
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const params = await context.params
  const token = params.token

  try {
    let payloadStr = ''
    try {
      payloadStr = await request.text()
    } catch {
      return NextResponse.json({ error: 'JSON invalido ou corpo vazio' }, { status: 400 })
    }

    if (!payloadStr) {
      return NextResponse.json({ error: 'JSON invalido ou corpo vazio' }, { status: 400 })
    }

    let payload: any = {}
    try {
      payload = JSON.parse(payloadStr)
    } catch {
      return NextResponse.json({ error: 'Dados invalidos' }, { status: 400 })
    }

    const { action, decisions } = payload
    const isPartial = action === 'PARCIAL' && decisions && typeof decisions === 'object'

    if (!isPartial && action !== 'ACEITO' && action !== 'RECUSADO') {
      return NextResponse.json(
        { error: 'Acao invalida. Use "ACEITO", "RECUSADO" ou "PARCIAL".' },
        { status: 400 }
      )
    }

    const shiftByToken = await prisma.shift.findFirst({
      where: { acceptanceToken: token },
    })

    if (shiftByToken) {
      if (shiftByToken.groupToken) {
        if (isPartial) return handleGroupPartial(shiftByToken.groupToken, decisions)
        return handleGroupAction(shiftByToken.groupToken, action)
      }

      if (shiftByToken.acceptanceStatus !== 'PENDENTE') {
        return NextResponse.json(
          { error: 'Este convite ja foi respondido', status: shiftByToken.acceptanceStatus },
          { status: 410 }
        )
      }

      const decisionResult = isPartial ? decisions[String(shiftByToken.id)] || 'ACEITO' : action

      let updatedShift = null
      await prisma.$transaction(async (tx) => {
        updatedShift = await tx.shift.update({
          where: { id: shiftByToken.id },
          data: {
            acceptanceStatus: decisionResult,
            status: decisionResult === 'ACEITO'
              ? OPERATIONAL_STATUS.CONFIRMADO
              : OPERATIONAL_STATUS.RECUSADO,
            respondedAt: new Date(),
          },
          include: SHIFT_INCLUDE,
        })
        await syncShiftPayable(updatedShift.id, null, { client: tx as any })
      })

      if (updatedShift && (updatedShift as any).patientId) {
        await syncPatientOperationalStatus((updatedShift as any).patientId)
      }

      return NextResponse.json({
        type: 'individual',
        ...mapShiftResponse(updatedShift),
        respondedAt: (updatedShift as any).respondedAt,
      })
    }

    // Fallback: Check if token is actually a group token
    const groupShiftsQuery = await prisma.shift.findMany({
      where: { groupToken: token },
    })

    if (groupShiftsQuery.length > 0) {
      if (isPartial) return handleGroupPartial(token, decisions)
      return handleGroupAction(token, action)
    }

    return NextResponse.json({ error: 'Convite nao encontrado' }, { status: 404 })
  } catch (error) {
    console.error('Erro ao responder convite:', error)
    return NextResponse.json({ error: 'Erro ao processar resposta' }, { status: 500 })
  }
}
