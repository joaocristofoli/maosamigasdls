import { NextRequest, NextResponse } from 'next/server'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { calculatePricingSchema } from '@/lib/schemas'
import { calculatePricing } from '@/lib/pricing'

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const validated = await parseAndValidate(request, calculatePricingSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data

    const result = await calculatePricing({
      careType: payload.careType ?? 'PLANTAO',
      professionalType: payload.professionalType,
      hours: payload.hours,
      shiftsPerMonth: payload.shiftsPerMonth,
      isNight: payload.isNight ?? false,
      isWeekend: payload.isWeekend ?? false,
      isHoliday: payload.isHoliday ?? false,
      isHighRisk: payload.isHighRisk ?? false,
      hasSecondPatient: payload.hasSecondPatient ?? false,
      isWorkAccident: payload.isWorkAccident ?? false,
      isAdditionalActivity: payload.isAdditionalActivity ?? false,
      paymentMethod: payload.paymentMethod ?? 'PIX',
      paymentPeriod: payload.paymentPeriod ?? 'Mensal',
      contractType: payload.contractType ?? 'MENSAL',
      discount: payload.discount ?? 0,
      selectedMiniCosts: payload.selectedMiniCosts ?? [],
      includeMargin: payload.includeMargin ?? true,
      includeLucroFixo: payload.includeLucroFixo ?? true,
      includeISS: payload.includeISS ?? true,
      includePaymentFee: payload.includePaymentFee ?? true,
      additionalServices: payload.additionalServices ?? [],
    })

    return NextResponse.json(result)
  } catch (error) {
    console.error('Erro ao calcular preco:', error)
    return NextResponse.json({ error: 'Erro ao calcular preco' }, { status: 500 })
  }
}
