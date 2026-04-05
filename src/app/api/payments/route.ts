import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { createPaymentSchema } from '@/lib/schemas'

export async function GET(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const { searchParams } = new URL(request.url)
  const patientId = searchParams.get('patientId')
  const status = searchParams.get('status')
  const month = searchParams.get('month')

  try {
    const where: any = {}
    if (patientId) where.patientId = parseInt(patientId, 10)
    if (status) where.status = status
    if (month) {
      where.dueDate = {
        gte: `${month}-01`,
        lte: `${month}-31`,
      }
    }

    const payments = await prisma.payment.findMany({
      where: Object.keys(where).length > 0 ? where : undefined,
      include: {
        patient: { select: { id: true, name: true } },
      },
      orderBy: { dueDate: 'asc' },
    })

    return NextResponse.json(payments)
  } catch (error) {
    console.error('Erro ao buscar pagamentos:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar pagamentos' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const validated = await parseAndValidate(request, createPaymentSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data

    const patientExists = await prisma.patient.findUnique({
      where: { id: payload.patientId },
    })

    if (!patientExists) {
      return NextResponse.json({ error: 'Paciente nao encontrado' }, { status: 404 })
    }

    const created = await prisma.payment.create({
      data: {
        patientId: payload.patientId,
        dueDate: payload.dueDate,
        value: payload.value,
        status: payload.status || 'PENDENTE',
        notes: payload.notes || null,
      },
      include: {
        patient: { select: { id: true, name: true } },
      },
    })

    return NextResponse.json(created, { status: 201 })
  } catch (error) {
    console.error('Erro ao criar pagamento:', error)
    return NextResponse.json(
      { error: 'Erro ao criar pagamento' },
      { status: 500 }
    )
  }
}
