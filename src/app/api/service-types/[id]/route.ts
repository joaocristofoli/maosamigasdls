import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { updateServiceTypeSchema } from '@/lib/schemas'
import {
  normalizeServiceCategory,
  normalizeServiceTypeRecord,
  normalizeAllowedProfessionalTypes,
  SERVICE_CATEGORY,
} from '@/lib/service-catalog'
import { syncProfessionalPayables } from '@/lib/professional-financial'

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
    const serviceType = await prisma.serviceType.findUnique({ where: { id: idRaw } })
    if (!serviceType) {
      return NextResponse.json({ error: 'Tipo de servico nao encontrado' }, { status: 404 })
    }

    return NextResponse.json(normalizeServiceTypeRecord(serviceType))
  } catch (error) {
    console.error('Erro ao buscar tipo de servico:', error)
    return NextResponse.json({ error: 'Erro ao buscar tipo de servico' }, { status: 500 })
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
    const validated = await parseAndValidate(request, updateServiceTypeSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data
    const existing = await prisma.serviceType.findUnique({ where: { id: idRaw } })

    if (!existing) {
      return NextResponse.json({ error: 'Tipo de servico nao encontrado' }, { status: 404 })
    }

    const category = payload.category !== undefined
      ? normalizeServiceCategory(payload.category) || SERVICE_CATEGORY.SERVICO
      : normalizeServiceCategory(existing.category) || SERVICE_CATEGORY.SERVICO

    const updated = await prisma.serviceType.update({
      where: { id: idRaw },
      data: {
        code: payload.code !== undefined ? payload.code : undefined,
        name: payload.name !== undefined ? payload.name : undefined,
        category: payload.category !== undefined ? category : undefined,
        baseHours:
          category === SERVICE_CATEGORY.PLANTAO
            ? payload.baseHours !== undefined
              ? payload.baseHours !== null ? payload.baseHours : null
              : existing.baseHours
            : null,
        defaultDurationHours:
          payload.defaultDurationHours !== undefined
            ? payload.defaultDurationHours !== null ? payload.defaultDurationHours : null
            : category === SERVICE_CATEGORY.PLANTAO
            ? payload.baseHours !== undefined
              ? payload.baseHours !== null ? payload.baseHours : null
              : existing.baseHours
            : ((existing as any).defaultDurationHours ?? existing.baseHours) ?? undefined,
        fixedValue:
          payload.fixedValue !== undefined
            ? payload.fixedValue !== null ? payload.fixedValue : null
            : undefined,
        usePricing:
          category === SERVICE_CATEGORY.PLANTAO &&
          (payload.usePricing !== undefined ? payload.usePricing : undefined),
        allowedProfessionalTypes:
          payload.allowedProfessionalTypes !== undefined
            ? JSON.stringify(normalizeAllowedProfessionalTypes(payload.allowedProfessionalTypes))
            : undefined,
        description:
          payload.description !== undefined ? payload.description || null : undefined,
        active: payload.active !== undefined ? payload.active : undefined,
      },
    })

    await syncProfessionalPayables({
      sourceType: 'SERVICE',
      actorUserId: Number(auth.session.user.id),
    })

    return NextResponse.json(normalizeServiceTypeRecord(updated))
  } catch (error) {
    console.error('Erro ao atualizar tipo de servico:', error)
    return NextResponse.json({ error: 'Erro ao atualizar tipo de servico' }, { status: 500 })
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
    const existing = await prisma.serviceType.findUnique({ where: { id: idRaw } })
    if (!existing) {
      return NextResponse.json({ error: 'Tipo de servico nao encontrado' }, { status: 404 })
    }

    await prisma.serviceType.delete({ where: { id: idRaw } })

    await syncProfessionalPayables({
      sourceType: 'SERVICE',
      actorUserId: Number(auth.session.user.id),
    })

    return NextResponse.json({ message: 'Tipo de servico excluido com sucesso' })
  } catch (error) {
    console.error('Erro ao excluir tipo de servico:', error)
    return NextResponse.json({ error: 'Erro ao excluir tipo de servico' }, { status: 500 })
  }
}
