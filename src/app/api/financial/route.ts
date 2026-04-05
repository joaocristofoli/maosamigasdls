import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { createFinancialRecordSchema } from '@/lib/schemas'

export async function GET(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type')
  const startDate = searchParams.get('startDate')
  const endDate = searchParams.get('endDate')
  const category = searchParams.get('category')

  try {
    const where: any = {}
    if (type) where.type = type
    if (category) where.category = category

    if (startDate || endDate) {
      where.date = {}
      if (startDate) where.date.gte = new Date(startDate)
      if (endDate) where.date.lte = new Date(endDate)
    }

    const records = await prisma.financialRecord.findMany({
      where: Object.keys(where).length > 0 ? where : undefined,
      include: {
        patient: { select: { id: true, name: true } },
      },
      orderBy: { date: 'desc' },
    })

    return NextResponse.json(records)
  } catch (error) {
    console.error('Erro ao buscar registros financeiros:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar registros financeiros' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const validated = await parseAndValidate(request, createFinancialRecordSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data

    const created = await prisma.financialRecord.create({
      data: {
        description: payload.description,
        type: payload.type,
        value: payload.amount,
        date: new Date(payload.date),
        category: payload.type,
        notes: payload.description || null,
        patientId: payload.patientId || null,
      },
      include: {
        patient: { select: { id: true, name: true } },
      },
    })

    return NextResponse.json(created, { status: 201 })
  } catch (error) {
    console.error('Erro ao criar registro financeiro:', error)
    return NextResponse.json(
      { error: 'Erro ao criar registro financeiro' },
      { status: 500 }
    )
  }
}
