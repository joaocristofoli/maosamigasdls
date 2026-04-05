import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { updatePricingSchema } from '@/lib/schemas'
import { DEFAULT_CONFIG, getPricingConfig } from '@/lib/pricing'
import { syncProfessionalPayables } from '@/lib/professional-financial'

// Helper to parse stored JSON strings back into objects exactly like the shim did
function mapStoredConfig(row: any) {
  return {
    ...row,
    baseValues: JSON.parse(row.baseValues || '{}'),
    additionals: JSON.parse(row.additionals || '{}'),
    marginConfig: JSON.parse(row.marginConfig || '{}'),
    hourlyFactors: JSON.parse(row.hourlyFactors || '{}'),
    paymentFees: JSON.parse(row.paymentFees || '[]'),
    miniCosts: JSON.parse(row.miniCosts || '[]'),
  }
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    let configRow = await prisma.pricingConfig.findUnique({ where: { id: 1 } })
    if (!configRow) {
      configRow = await prisma.pricingConfig.create({
        data: { id: 1, ...DEFAULT_CONFIG },
      })
    }

    // According to the recovery minified logic, it aggressively synced payables on read
    await syncProfessionalPayables({ actorUserId: Number(auth.session.user.id) })

    return NextResponse.json(mapStoredConfig(configRow))
  } catch (error) {
    console.error('Erro ao buscar configuracao de precos:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar configuracao de precos' },
      { status: 500 }
    )
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const validated = await parseAndValidate(request, updatePricingSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data
    const dataToUpdate: any = {}

    if (payload.baseValues !== undefined) {
      dataToUpdate.baseValues =
        typeof payload.baseValues === 'string'
          ? payload.baseValues
          : JSON.stringify(payload.baseValues)
    }
    if (payload.additionals !== undefined) {
      dataToUpdate.additionals =
        typeof payload.additionals === 'string'
          ? payload.additionals
          : JSON.stringify(payload.additionals)
    }
    if (payload.marginConfig !== undefined) {
      dataToUpdate.marginConfig =
        typeof payload.marginConfig === 'string'
          ? payload.marginConfig
          : JSON.stringify(payload.marginConfig)
    }
    if (payload.hourlyFactors !== undefined) {
      dataToUpdate.hourlyFactors =
        typeof payload.hourlyFactors === 'string'
          ? payload.hourlyFactors
          : JSON.stringify(payload.hourlyFactors)
    }
    if (payload.paymentFees !== undefined) {
      dataToUpdate.paymentFees =
        typeof payload.paymentFees === 'string'
          ? payload.paymentFees
          : JSON.stringify(payload.paymentFees)
    }
    if (payload.miniCosts !== undefined) {
      dataToUpdate.miniCosts =
        typeof payload.miniCosts === 'string'
          ? payload.miniCosts
          : JSON.stringify(payload.miniCosts)
    }

    const existing = await prisma.pricingConfig.findUnique({ where: { id: 1 } })
    
    let configRow
    if (existing) {
      configRow = await prisma.pricingConfig.update({
        where: { id: 1 },
        data: dataToUpdate,
      })
    } else {
      configRow = await prisma.pricingConfig.create({
        data: { id: 1, ...DEFAULT_CONFIG, ...dataToUpdate },
      })
    }

    return NextResponse.json(mapStoredConfig(configRow))
  } catch (error) {
    console.error('Erro ao atualizar configuracao de precos:', error)
    return NextResponse.json(
      { error: 'Erro ao atualizar configuracao de precos' },
      { status: 500 }
    )
  }
}
