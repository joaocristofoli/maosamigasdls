import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { parseAndValidate, parseId, requireAuth } from '@/lib/api-utils'
import { syncPatientOperationalStatus } from '@/lib/patient-status'
import { updateContractSchema } from '@/lib/schemas'

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsed = parseId(params)
  if ('error' in parsed) return parsed.error

  try {
    const contract = await prisma.contract.findUnique({
      where: { id: parsed.id },
      include: {
        patient: true,
        proposal: true,
        template: { select: { id: true, name: true } },
      },
    })

    if (!contract) {
      return NextResponse.json(
        { error: 'Contrato nao encontrado' },
        { status: 404 }
      )
    }

    return NextResponse.json(contract)
  } catch {
    return NextResponse.json(
      { error: 'Erro ao buscar contrato' },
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
  const parsed = parseId(params)
  if ('error' in parsed) return parsed.error

  const validated = await parseAndValidate(request, updateContractSchema)
  if ('error' in validated) return validated.error

  try {
    const existing = await prisma.contract.findUnique({
      where: { id: parsed.id },
      select: { id: true, status: true, patientId: true },
    })

    if (!existing) {
      return NextResponse.json(
        { error: 'Contrato nao encontrado' },
        { status: 404 }
      )
    }

    const payload = validated.data
    const updateData: {
      content?: string
      status?: 'GERADO' | 'ASSINADO' | 'CANCELADO'
      startDate?: string | null
      endDate?: string | null
    } = {}

    if (payload.status !== undefined) updateData.status = payload.status
    if (payload.content !== undefined) updateData.content = payload.content
    if (payload.startDate !== undefined) updateData.startDate = payload.startDate || null
    if (payload.endDate !== undefined) updateData.endDate = payload.endDate || null

    const updated = await prisma.contract.update({
      where: { id: parsed.id },
      data: updateData,
      include: {
        patient: { select: { id: true, name: true } },
        proposal: true,
        template: { select: { id: true, name: true } },
      },
    })

    await syncPatientOperationalStatus(existing.patientId, {
      noSignedContractFallback: 'ACEITO',
    })

    return NextResponse.json(updated)
  } catch {
    return NextResponse.json(
      { error: 'Erro ao atualizar contrato' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsed = parseId(params)
  if ('error' in parsed) return parsed.error

  try {
    const existing = await prisma.contract.findUnique({
      where: { id: parsed.id },
      select: { id: true, patientId: true },
    })

    if (!existing) {
      return NextResponse.json(
        { error: 'Contrato nao encontrado' },
        { status: 404 }
      )
    }

    await prisma.contract.delete({
      where: { id: parsed.id },
    })

    await syncPatientOperationalStatus(existing.patientId, {
      noSignedContractFallback: 'ACEITO',
    })

    return NextResponse.json({
      message: 'Contrato excluido com sucesso',
    })
  } catch {
    return NextResponse.json(
      { error: 'Erro ao excluir contrato' },
      { status: 500 }
    )
  }
}
