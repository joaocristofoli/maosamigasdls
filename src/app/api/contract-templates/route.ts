import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { createContractTemplateSchema } from '@/lib/schemas'

export async function GET(request: NextRequest) {
  const auth = await requireAuth() // No specific role in recovery GET
  if ('error' in auth) return auth.error

  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type')
  const status = searchParams.get('status')

  try {
    const where: any = {}
    if (type) where.type = type
    if (status) where.status = status

    const templates = await prisma.contractTemplate.findMany({
      where: Object.keys(where).length > 0 ? where : undefined,
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json(templates)
  } catch (error) {
    console.error('Erro ao buscar modelos:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar modelos de contrato' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const validated = await parseAndValidate(request, createContractTemplateSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data

    const created = await prisma.contractTemplate.create({
      data: {
        name: payload.name,
        type: payload.type,
        status: payload.status,
        version: payload.version,
        description: payload.description || null,
        content: payload.content,
      },
    })

    return NextResponse.json(created, { status: 201 })
  } catch (error) {
    console.error('Erro ao criar modelo:', error)
    return NextResponse.json(
      { error: 'Erro ao criar modelo de contrato' },
      { status: 500 }
    )
  }
}
