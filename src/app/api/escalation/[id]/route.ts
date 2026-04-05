import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { updateEscalationSchema } from '@/lib/schemas'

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
    const rule = await prisma.professionalEscalation.findUnique({
      where: { id: idRaw },
    })

    if (!rule) {
      return NextResponse.json({ error: 'Regra nao encontrada' }, { status: 404 })
    }

    return NextResponse.json(rule)
  } catch (error) {
    console.error('Erro ao buscar regra:', error)
    return NextResponse.json({ error: 'Erro ao buscar regra' }, { status: 500 })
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
    const validated = await parseAndValidate(request, updateEscalationSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data

    const existing = await prisma.professionalEscalation.findUnique({
      where: { id: idRaw },
    })

    if (!existing) {
      return NextResponse.json({ error: 'Regra nao encontrada' }, { status: 404 })
    }

    const updated = await prisma.professionalEscalation.update({
      where: { id: idRaw },
      data: {
        conditionCode: payload.conditionCode ?? existing.conditionCode,
        conditionName: payload.conditionName ?? existing.conditionName,
        category: payload.category ?? existing.category,
        minProfessional: payload.minProfessional ?? existing.minProfessional,
        notes: payload.notes !== undefined ? payload.notes : existing.notes,
      },
    })

    return NextResponse.json(updated)
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return NextResponse.json({ error: 'Ja existe uma regra com esse conditionCode' }, { status: 409 })
    }
    console.error('Erro ao atualizar regra:', error)
    return NextResponse.json({ error: 'Erro ao atualizar regra' }, { status: 500 })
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
    const existing = await prisma.professionalEscalation.findUnique({
      where: { id: idRaw },
    })

    if (!existing) {
      return NextResponse.json({ error: 'Regra nao encontrada' }, { status: 404 })
    }

    await prisma.professionalEscalation.delete({ where: { id: idRaw } })

    return NextResponse.json({ message: 'Regra excluida com sucesso' })
  } catch (error) {
    console.error('Erro ao excluir regra:', error)
    return NextResponse.json({ error: 'Erro ao excluir regra' }, { status: 500 })
  }
}
