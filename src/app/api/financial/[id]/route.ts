import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { updateFinancialRecordSchema } from '@/lib/schemas'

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
    const record = await prisma.financialRecord.findUnique({
      where: { id: idRaw },
      include: {
        patient: { select: { id: true, name: true } },
      },
    })

    if (!record) {
      return NextResponse.json({ error: 'Registro financeiro nao encontrado' }, { status: 404 })
    }

    return NextResponse.json(record)
  } catch (error) {
    console.error('Erro ao buscar registro financeiro:', error)
    return NextResponse.json({ error: 'Erro ao buscar registro financeiro' }, { status: 500 })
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
    const existing = await prisma.financialRecord.findUnique({ where: { id: idRaw } })
    if (!existing) {
      return NextResponse.json({ error: 'Registro financeiro nao encontrado' }, { status: 404 })
    }

    const validated = await parseAndValidate(request, updateFinancialRecordSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data

    const updated = await prisma.financialRecord.update({
      where: { id: idRaw },
      data: {
        description: payload.description !== undefined ? payload.description : existing.description,
        type: payload.type !== undefined ? payload.type : existing.type,
        value: payload.amount !== undefined ? payload.amount : existing.value,
        date: payload.date !== undefined ? new Date(payload.date) : existing.date,
        category: payload.type !== undefined ? payload.type : existing.category,
        notes: payload.description !== undefined ? payload.description : existing.notes,
        patientId: payload.patientId !== undefined ? payload.patientId : existing.patientId,
      },
      include: {
        patient: { select: { id: true, name: true } },
      },
    })

    return NextResponse.json(updated)
  } catch (error) {
    console.error('Erro ao atualizar registro financeiro:', error)
    return NextResponse.json({ error: 'Erro ao atualizar registro financeiro' }, { status: 500 })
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
    const existing = await prisma.financialRecord.findUnique({ where: { id: idRaw } })
    if (!existing) {
      return NextResponse.json({ error: 'Registro financeiro nao encontrado' }, { status: 404 })
    }

    await prisma.financialRecord.delete({ where: { id: idRaw } })

    return NextResponse.json({ message: 'Registro financeiro excluido com sucesso' })
  } catch (error) {
    console.error('Erro ao excluir registro financeiro:', error)
    return NextResponse.json({ error: 'Erro ao excluir registro financeiro' }, { status: 500 })
  }
}
