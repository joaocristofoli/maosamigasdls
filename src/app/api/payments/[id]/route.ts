import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { updatePaymentSchema } from '@/lib/schemas'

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
    const paymentRecord = await prisma.payment.findUnique({
      where: { id: idRaw },
      include: {
        patient: { select: { id: true, name: true } },
      },
    })

    if (!paymentRecord) {
      return NextResponse.json({ error: 'Pagamento nao encontrado' }, { status: 404 })
    }

    return NextResponse.json(paymentRecord)
  } catch (error) {
    console.error('Erro ao buscar pagamento:', error)
    return NextResponse.json({ error: 'Erro ao buscar pagamento' }, { status: 500 })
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
    const existing = await prisma.payment.findUnique({ where: { id: idRaw } })
    if (!existing) {
      return NextResponse.json({ error: 'Pagamento nao encontrado' }, { status: 404 })
    }

    const validated = await parseAndValidate(request, updatePaymentSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data as any

    const updated = await prisma.payment.update({
      where: { id: idRaw },
      data: {
        dueDate: payload.dueDate ?? existing.dueDate,
        value: payload.value !== undefined ? payload.value : existing.value,
        status: payload.status ?? existing.status,
        paidAt: payload.paidAt !== undefined ? payload.paidAt : existing.paidAt,
        notes: payload.notes !== undefined ? payload.notes : existing.notes,
      },
      include: {
        patient: { select: { id: true, name: true } },
      },
    })

    return NextResponse.json(updated)
  } catch (error) {
    console.error('Erro ao atualizar pagamento:', error)
    return NextResponse.json({ error: 'Erro ao atualizar pagamento' }, { status: 500 })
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
    const existing = await prisma.payment.findUnique({ where: { id: idRaw } })
    if (!existing) {
      return NextResponse.json({ error: 'Pagamento nao encontrado' }, { status: 404 })
    }

    await prisma.payment.delete({ where: { id: idRaw } })

    return NextResponse.json({ message: 'Pagamento excluido com sucesso' })
  } catch (error) {
    console.error('Erro ao excluir pagamento:', error)
    return NextResponse.json({ error: 'Erro ao excluir pagamento' }, { status: 500 })
  }
}
