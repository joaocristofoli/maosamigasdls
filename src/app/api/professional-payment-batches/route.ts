import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { processPaymentBatchSchema } from '@/lib/schemas'
import { processProfessionalPaymentBatch } from '@/lib/professional-financial'

// The recovery schema validates:
// { payableIds: number[], paymentDate: string, notes?: string }

export async function GET(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const batches = await prisma.professionalPaymentBatch.findMany({
      include: {
        createdByUser: { select: { id: true, name: true } },
        payables: { select: { id: true, amount: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json(batches)
  } catch (error) {
    console.error('Erro ao buscar lotes:', error)
    return NextResponse.json({ error: 'Erro ao buscar lotes' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const validated = await parseAndValidate(request, processPaymentBatchSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data

    const result = await processProfessionalPaymentBatch({
      payableIds: payload.payableIds,
      paymentDate: payload.paymentDate,
      notes: payload.notes,
      actorUserId: Number(auth.session.user.id),
    })

    return NextResponse.json(result, { status: 201 })
  } catch (error) {
    console.error('Erro ao processar lote de pagamento:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao processar lote' },
      { status: 500 }
    )
  }
}
