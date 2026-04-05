import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { createEscalationSchema } from '@/lib/schemas'

export async function GET(request: NextRequest) {
  const auth = await requireAuth() // Note: No role specified in recovery GET
  if ('error' in auth) return auth.error

  const { searchParams } = new URL(request.url)
  const category = searchParams.get('category')

  try {
    const rules = await prisma.professionalEscalation.findMany({
      where: category ? { category } : undefined,
      orderBy: [{ category: 'asc' }, { conditionName: 'asc' }],
    })
    return NextResponse.json(rules)
  } catch (error) {
    console.error('Erro ao buscar regras de escalonamento:', error)
    return NextResponse.json({ error: 'Erro ao buscar regras de escalonamento' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const validated = await parseAndValidate(request, createEscalationSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data

    const rule = await prisma.professionalEscalation.create({
      data: {
        conditionCode: payload.conditionCode,
        conditionName: payload.conditionName,
        category: payload.category,
        minProfessional: payload.minProfessional,
        notes: payload.notes || null,
      },
    })

    return NextResponse.json(rule, { status: 201 })
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return NextResponse.json({ error: 'Ja existe uma regra com esse conditionCode' }, { status: 409 })
    }
    console.error('Erro ao criar regra de escalonamento:', error)
    return NextResponse.json({ error: 'Erro ao criar regra de escalonamento' }, { status: 500 })
  }
}
