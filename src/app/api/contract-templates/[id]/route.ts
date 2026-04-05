import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { updateContractTemplateSchema } from '@/lib/schemas'

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth() // No specific role in recovery GET
  if ('error' in auth) return auth.error

  const params = await context.params
  const idRaw = Number(params.id)

  if (isNaN(idRaw) || !Number.isInteger(idRaw) || idRaw <= 0) {
    return NextResponse.json({ error: 'ID invalido' }, { status: 400 })
  }

  try {
    const template = await prisma.contractTemplate.findUnique({
      where: { id: idRaw },
    })

    if (!template) {
      return NextResponse.json({ error: 'Modelo nao encontrado' }, { status: 404 })
    }

    return NextResponse.json(template)
  } catch (error) {
    console.error('Erro ao buscar modelo:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar modelo de contrato' },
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
  const idRaw = Number(params.id)

  if (isNaN(idRaw) || !Number.isInteger(idRaw) || idRaw <= 0) {
    return NextResponse.json({ error: 'ID invalido' }, { status: 400 })
  }

  try {
    const existing = await prisma.contractTemplate.findUnique({
      where: { id: idRaw },
    })

    if (!existing) {
      return NextResponse.json({ error: 'Modelo nao encontrado' }, { status: 404 })
    }

    const validated = await parseAndValidate(request, updateContractTemplateSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data

    const updated = await prisma.contractTemplate.update({
      where: { id: idRaw },
      data: {
        name: payload.name ?? existing.name,
        type: payload.type ?? existing.type,
        status: payload.status ?? existing.status,
        version: payload.version ?? existing.version,
        description: payload.description !== undefined ? (payload.description || null) : existing.description,
        content: payload.content ?? existing.content,
      },
    })

    return NextResponse.json(updated)
  } catch (error) {
    console.error('Erro ao atualizar modelo:', error)
    return NextResponse.json(
      { error: 'Erro ao atualizar modelo de contrato' },
      { status: 500 }
    )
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
    const existing = await prisma.contractTemplate.findUnique({
      where: { id: idRaw },
    })

    if (!existing) {
      return NextResponse.json({ error: 'Modelo nao encontrado' }, { status: 404 })
    }

    await prisma.contractTemplate.delete({
      where: { id: idRaw },
    })

    return NextResponse.json({ message: 'Modelo excluido com sucesso' })
  } catch (error) {
    console.error('Erro ao excluir modelo:', error)
    return NextResponse.json(
      { error: 'Erro ao excluir modelo de contrato' },
      { status: 500 }
    )
  }
}
