import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { createServiceTypeSchema } from '@/lib/schemas'
import {
  normalizeServiceCategory,
  normalizeServiceTypeRecord,
  normalizeAllowedProfessionalTypes,
  SERVICE_CATEGORY,
} from '@/lib/service-catalog'
import { syncProfessionalPayables } from '@/lib/professional-financial'

// ...
export async function GET(request: NextRequest) {
  const auth = await requireAuth()
  if ('error' in auth) return auth.error

  const { searchParams } = new URL(request.url)
  const categoryParam = searchParams.get('category')
  const activeParam = searchParams.get('active')

  try {
    const where: any = {}
    if (categoryParam) {
      where.category = normalizeServiceCategory(categoryParam) || categoryParam
    }

    if (activeParam !== null && activeParam !== '') {
      where.active = activeParam === 'true'
    }

    const serviceTypes = await prisma.serviceType.findMany({
      where,
      orderBy: { name: 'asc' },
    })

    return NextResponse.json(serviceTypes.map((e) => normalizeServiceTypeRecord(e)))
  } catch (error) {
    console.error('Erro ao buscar tipos de servico:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar tipos de servico' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const validated = await parseAndValidate(request, createServiceTypeSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data

    const existing = await prisma.serviceType.findUnique({
      where: { code: payload.code },
    })
    
    if (existing) {
      return NextResponse.json(
        { error: 'Ja existe um tipo de servico com este codigo' },
        { status: 409 }
      )
    }

    const category = normalizeServiceCategory(payload.category) || SERVICE_CATEGORY.SERVICO

    const createdServiceType = await prisma.serviceType.create({
      data: {
        code: payload.code,
        name: payload.name,
        category,
        baseHours:
          category === SERVICE_CATEGORY.PLANTAO && payload.baseHours != null
            ? payload.baseHours
            : null,
        defaultDurationHours:
          payload.defaultDurationHours != null
            ? payload.defaultDurationHours
            : category === SERVICE_CATEGORY.PLANTAO && payload.baseHours != null
            ? payload.baseHours
            : null,
        fixedValue: payload.fixedValue != null ? payload.fixedValue : null,
        usePricing: category === SERVICE_CATEGORY.PLANTAO && !!payload.usePricing,
        allowedProfessionalTypes: JSON.stringify(
          normalizeAllowedProfessionalTypes(payload.allowedProfessionalTypes)
        ),
        description: payload.description || null,
        active: payload.active,
      },
    })

    await syncProfessionalPayables({
      sourceType: 'SERVICE',
      actorUserId: Number(auth.session.user.id),
    })

    return NextResponse.json(normalizeServiceTypeRecord(createdServiceType), {
      status: 201,
    })
  } catch (error) {
    console.error('Erro ao criar tipo de servico:', error)
    return NextResponse.json(
      { error: 'Erro ao criar tipo de servico' },
      { status: 500 }
    )
  }
}
