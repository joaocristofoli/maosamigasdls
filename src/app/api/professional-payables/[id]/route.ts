import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { updatePayableSchema } from '@/lib/schemas'
import { updateProfessionalPayableManually } from '@/lib/professional-financial'

// Payload validated by updatePayableSchema:
// { status, amount, notes, paidAt, adjustmentReason, cancellationReason, contestReason }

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
    const payableRecord = await prisma.professionalPayable.findUnique({
      where: { id: idRaw },
      include: {
        professional: true,
        patient: true,
        proposal: true,
        contract: true,
        shift: true,
        serviceExecution: true,
        paymentBatch: true,
        paidByUser: { select: { id: true, name: true } },
        audits: {
          include: { actorUser: { select: { id: true, name: true } } },
          orderBy: { createdAt: 'desc' },
        },
      },
    })

    if (!payableRecord) {
      return NextResponse.json({ error: 'Lancamento nao encontrado' }, { status: 404 })
    }

    return NextResponse.json(payableRecord)
  } catch (error) {
    console.error('Erro ao buscar lancamento:', error)
    return NextResponse.json({ error: 'Erro ao buscar lancamento' }, { status: 500 })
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
    const validated = await parseAndValidate(request, updatePayableSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data

    const result = await updateProfessionalPayableManually({
      payableId: idRaw,
      actorUserId: Number(auth.session.user.id),
      status: payload.status,
      amount: payload.amount,
      notes: payload.notes,
      paidAt: payload.paidAt,
      adjustmentReason: payload.adjustmentReason,
      cancellationReason: payload.cancellationReason,
      contestReason: payload.contestReason,
    })

    return NextResponse.json(result)
  } catch (error) {
    console.error('Erro ao atualizar lancamento:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao atualizar lancamento' },
      { status: 500 }
    )
  }
}
