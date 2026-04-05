/**
 * MOTOR DE PRECIFICAÇÃO — Fonte de verdade canônica
 *
 * Este módulo contém:
 * 1. DEFAULT_CONFIG — valores padrão canônicos (únicos no sistema, sem duplicatas)
 * 2. calculatePricing() — função pura de cálculo reutilizável
 * 3. getPricingConfig() — busca config do DB com fallback para DEFAULT_CONFIG
 *
 * Fluxo de fonte de verdade:
 *   PricingConfig (DB) → calculatePricing() → proposal.value (valor comercial)
 *   → contract (valor contratual) → payments (valor financeiro)
 */

import { prisma } from '@/lib/prisma'
import {
  CARE_TYPE,
  normalizeCareType,
  normalizeServiceCategory,
  SERVICE_CATEGORY,
} from '@/lib/service-catalog'

/* ══════════════════════════════════════════════════════════════════
   DEFAULT_CONFIG — CANÔNICO (única fonte de defaults no sistema)
   ══════════════════════════════════════════════════════════════════ */

export const DEFAULT_CONFIG = {
  baseValues: JSON.stringify({ CUIDADOR: 180, TECNICO_ENFERMAGEM: 300, ENFERMEIRO: 360 }),
  additionals: JSON.stringify({
    segundoPaciente: 50, noturno: 20, fimDeSemana: 20, feriado: 20,
    altoRisco: 15, acidenteTrabalho: 0, adicionalAtividade: 0,
    atEscalaComHoras: true, aaEscalaComHoras: true,
  }),
  marginConfig: JSON.stringify({
    margem: 32, lucroFixo: 0, iss: 6,
    lucroFixoEscalaComHoras: false, aplicarTaxaAntesDesconto: false,
  }),
  hourlyFactors: JSON.stringify({
    '1': 20, '2': 28, '3': 36, '4': 44, '5': 52, '6': 60,
    '7': 67, '8': 74, '9': 80, '10': 86, '11': 93, '12': 100,
  }),
  paymentFees: JSON.stringify([
    { method: 'PIX', period: 'Semanal', rate: 0, active: true },
    { method: 'PIX', period: 'Mensal', rate: 0, active: true },
    { method: 'Boleto', period: 'Semanal', rate: 2, active: true },
    { method: 'Boleto', period: 'Mensal', rate: 2, active: true },
    { method: 'Cartão', period: 'Semanal', rate: 5, active: true },
    { method: 'Cartão', period: 'Mensal', rate: 5, active: true },
  ]),
  miniCosts: JSON.stringify([
    {
      code: 'VISITA_SUPERVISAO', name: 'Visita de supervisão', value: 35,
      scaleWithHours: false, singleCharge: false, activeByDefault: true, optionalOnClose: true,
    },
    {
      code: 'RESERVA_TECNICA', name: 'Reserva técnica', value: 22,
      scaleWithHours: false, singleCharge: false, activeByDefault: true, optionalOnClose: true,
    },
  ]),
}

/* ══════════════════════════════════════════════════════════════════
   HELPERS
   ══════════════════════════════════════════════════════════════════ */

export function round2(n: number): number {
  return Math.round(n * 100) / 100
}

/* ══════════════════════════════════════════════════════════════════
   getPricingConfig — busca do DB com auto-criação
   ══════════════════════════════════════════════════════════════════ */

export interface ParsedPricingConfig {
  baseValues: Record<string, number>
  additionals: Record<string, any>
  marginConfig: Record<string, any>
  hourlyFactors: Record<string, number>
  paymentFees: any[]
  miniCosts: any[]
}

// DECISÃO DE AUDITORIA: Cache em memória para config de precificação
let _cachedConfig: ParsedPricingConfig | null = null
let _cacheTimestamp = 0
const CACHE_TTL = 5 * 60 * 1000 // 5 minutos

export function invalidatePricingCache() {
  _cachedConfig = null
  _cacheTimestamp = 0
}

export async function getPricingConfig(): Promise<ParsedPricingConfig> {
  const now = Date.now()
  if (_cachedConfig && now - _cacheTimestamp < CACHE_TTL) {
    return _cachedConfig
  }

  let configRow = await prisma.pricingConfig.findUnique({ where: { id: 1 } })
  if (!configRow) {
    configRow = await prisma.pricingConfig.create({ data: { id: 1, ...DEFAULT_CONFIG } })
  }

  _cachedConfig = {
    baseValues: JSON.parse(configRow.baseValues || '{}'),
    additionals: JSON.parse(configRow.additionals || '{}'),
    marginConfig: JSON.parse(configRow.marginConfig || '{}'),
    hourlyFactors: JSON.parse(configRow.hourlyFactors || '{}'),
    paymentFees: JSON.parse(configRow.paymentFees || '[]'),
    miniCosts: JSON.parse(configRow.miniCosts || '[]'),
  }
  _cacheTimestamp = now

  return _cachedConfig
}

/* ══════════════════════════════════════════════════════════════════
   TIPOS DO RESULTADO
   ══════════════════════════════════════════════════════════════════ */

export interface PricingInput {
  careType?: string
  professionalType: string
  hours: number
  shiftsPerMonth: number
  isNight?: boolean
  isWeekend?: boolean
  isHoliday?: boolean
  isHighRisk?: boolean
  hasSecondPatient?: boolean
  isWorkAccident?: boolean
  isAdditionalActivity?: boolean
  paymentMethod?: string
  paymentPeriod?: string
  contractType?: string
  discount?: number
  selectedMiniCosts?: string[]
  includeMargin?: boolean
  includeLucroFixo?: boolean
  includeISS?: boolean
  includePaymentFee?: boolean
  additionalServices?: Array<{ code: string; quantity?: number; durationHours?: number | null }>
}

export interface PricingResult {
  careType: string
  perShift: {
    baseValue: number
    hourFactor: number
    hourFactoredValue: number
    additionals: Record<string, number>
    additionalsTotal: number
    subtotal: number
    margin: number
    lucroFixo: number
    iss: number
    miniCosts: Record<string, number>
    miniCostsTotal: number
    total: number
  }
  monthly: {
    shiftsTotal: number
    additionalServices: Array<{ name: string; qty: number; unitValue: number; total: number }>
    servicesTotal: number
    subtotal: number
    paymentFee: { method: string; period: string; rate: number; value: number }
    discount: { percent: number; value: number }
    total: number
  }
  shiftsPerMonth: number
  contractType: string
  configSnapshot: {
    baseValues: Record<string, number>
    marginConfig: Record<string, any>
    hourlyFactors: Record<string, number>
    appliedControls: {
      includeMargin: boolean
      includeLucroFixo: boolean
      includeISS: boolean
      includePaymentFee: boolean
    }
    timestamp: string
  }
}

/* ══════════════════════════════════════════════════════════════════
   calculatePricing — Motor de cálculo puro
   ══════════════════════════════════════════════════════════════════ */

export async function calculatePricing(
  input: PricingInput,
  config?: ParsedPricingConfig,
): Promise<PricingResult> {
  const cfg = config || await getPricingConfig()

  const {
    careType = CARE_TYPE.PLANTAO,
    professionalType,
    hours,
    shiftsPerMonth,
    isNight = false,
    isWeekend = false,
    isHoliday = false,
    isHighRisk = false,
    hasSecondPatient = false,
    isWorkAccident = false,
    isAdditionalActivity = false,
    paymentMethod = 'PIX',
    paymentPeriod = 'Mensal',
    contractType = 'MENSAL',
    discount = 0,
    selectedMiniCosts = [],
    includeMargin = true,
    includeLucroFixo = true,
    includeISS = true,
    includePaymentFee = true,
    additionalServices = [],
  } = input

  const normalizedCareType = normalizeCareType(careType) || CARE_TYPE.PLANTAO
  const isServiceCase = normalizedCareType === CARE_TYPE.SERVICO
  const { baseValues, additionals, marginConfig, hourlyFactors, paymentFees, miniCosts } = cfg

  // Step 1: Get base value for professional type
  const baseValue = isServiceCase ? 0 : (baseValues[professionalType] || 0)

  // Step 2: Apply hourly factor
  const hourFactor = isServiceCase ? 0 : (hourlyFactors[String(hours)] || 100)
  const hourFactoredValue = isServiceCase ? 0 : round2(baseValue * hourFactor / 100)

  // Step 3: Calculate additionals
  const additionalsBreakdown: Record<string, number> = {}
  let additionalsTotal = 0

  const standardAdditionals = [
    { key: 'noturno', flag: isNight, configKey: 'noturno' },
    { key: 'fimDeSemana', flag: isWeekend, configKey: 'fimDeSemana' },
    { key: 'feriado', flag: isHoliday, configKey: 'feriado' },
    { key: 'altoRisco', flag: isHighRisk, configKey: 'altoRisco' },
    { key: 'segundoPaciente', flag: hasSecondPatient, configKey: 'segundoPaciente' },
  ]

  for (const item of standardAdditionals) {
    if (!isServiceCase && item.flag) {
      const pct = additionals[item.configKey] || 0
      const value = round2(hourFactoredValue * pct / 100)
      additionalsBreakdown[item.key] = value
      additionalsTotal += value
    }
  }

  // AT (Acidente de Trabalho) - may scale with hours
  if (!isServiceCase && isWorkAccident) {
    const pct = additionals.acidenteTrabalho || 0
    const atBase = additionals.atEscalaComHoras ? hourFactoredValue : baseValue
    const value = round2(atBase * pct / 100)
    additionalsBreakdown['acidenteTrabalho'] = value
    additionalsTotal += value
  }

  // AA (Adicional de Atividade) - may scale with hours
  if (!isServiceCase && isAdditionalActivity) {
    const pct = additionals.adicionalAtividade || 0
    const aaBase = additionals.aaEscalaComHoras ? hourFactoredValue : baseValue
    const value = round2(aaBase * pct / 100)
    additionalsBreakdown['adicionalAtividade'] = value
    additionalsTotal += value
  }

  additionalsTotal = round2(additionalsTotal)

  // Step 4: subtotal = hourFactoredBase + additionals
  const subtotal = isServiceCase ? 0 : round2(hourFactoredValue + additionalsTotal)

  // Step 5: Apply margin (guard against >= 100 which would cause Infinity)
  const margem = includeMargin ? Math.min(marginConfig.margem || 0, 99.99) : 0
  const afterMargin = isServiceCase ? 0 : round2(subtotal / (1 - margem / 100))
  const marginValue = isServiceCase ? 0 : round2(afterMargin - subtotal)

  // Step 6: Add fixed profit
  let lucroFixo = !includeLucroFixo || isServiceCase ? 0 : (marginConfig.lucroFixo || 0)
  if (!isServiceCase && marginConfig.lucroFixoEscalaComHoras && lucroFixo > 0) {
    lucroFixo = round2(lucroFixo * hourFactor / 100)
  }
  const afterLucro = isServiceCase ? 0 : round2(afterMargin + lucroFixo)

  // Step 7: Apply ISS
  const issRate = includeISS ? (marginConfig.iss || 0) : 0
  const issValue = isServiceCase ? 0 : round2(afterLucro * issRate / 100)
  const afterISS = isServiceCase ? 0 : round2(afterLucro + issValue)

  // Step 8: Per shift total before mini costs
  let perShiftTotal = isServiceCase ? 0 : afterISS

  // Step 9: Mini costs - handle singleCharge correctly
  const miniCostsBreakdown: Record<string, number> = {}
  let miniCostsPerShift = 0
  let miniCostsSingleTotal = 0

  for (const selectedCode of isServiceCase ? [] : selectedMiniCosts) {
    const miniCost = miniCosts.find((mc: any) => mc.code === selectedCode)
    if (miniCost) {
      let value = miniCost.value || 0
      if (miniCost.scaleWithHours) {
        value = round2(value * hourFactor / 100)
      }
      value = round2(value)
      miniCostsBreakdown[selectedCode] = value

      if (miniCost.singleCharge) {
        // singleCharge: cobrado uma vez por mês, não por plantão
        miniCostsSingleTotal += value
      } else {
        miniCostsPerShift += value
      }
    }
  }

  miniCostsPerShift = round2(miniCostsPerShift)
  miniCostsSingleTotal = round2(miniCostsSingleTotal)
  const miniCostsTotal = round2(miniCostsPerShift + miniCostsSingleTotal)

  perShiftTotal = isServiceCase ? 0 : round2(perShiftTotal + miniCostsPerShift)

  // Step 10: Monthly total = perShiftTotal * shiftsPerMonth + singleCharge minicosts
  const shiftsTotal = isServiceCase ? 0 : round2(perShiftTotal * shiftsPerMonth + miniCostsSingleTotal)

  // Step 11: Additional services - lookup ServiceType by code
  const additionalServicesBreakdown: Array<{ name: string; qty: number; unitValue: number; total: number }> = []
  let servicesTotal = 0

  for (const svc of additionalServices) {
    const serviceType = await prisma.serviceType.findUnique({ where: { code: svc.code } })
    if (serviceType) {
      const normalizedCategory = normalizeServiceCategory(serviceType.category)
      if (normalizedCategory === SERVICE_CATEGORY.PLANTAO) continue

      // Serviço e adicional de plantão usam preço próprio do catálogo.
      const unitValue = round2(serviceType.fixedValue || 0)

      if (unitValue > 0) {
        const qty = svc.quantity || 1
        const total = round2(unitValue * qty)
        additionalServicesBreakdown.push({
          name: serviceType.name,
          qty,
          unitValue,
          total,
          code: serviceType.code,
          category: normalizedCategory,
          durationHours: (svc as any).durationHours ?? null,
        } as any)
        servicesTotal += total
      }
    }
  }
  servicesTotal = round2(servicesTotal)

  const monthlySubtotal = round2(shiftsTotal + servicesTotal)

  // Step 12: Payment fee
  const feeConfig = paymentFees.find(
    (f: any) => f.method === paymentMethod && f.period === paymentPeriod
  )
  const feeRate = includePaymentFee ? (feeConfig?.rate || 0) : 0

  // Step 13: Discount + fee (order based on config)
  const discountPercent = discount || 0
  let monthlyTotal: number
  let discountValue: number
  let finalFeeValue: number

  if (marginConfig.aplicarTaxaAntesDesconto) {
    const feeValue = round2(monthlySubtotal * feeRate / 100)
    const afterFee = round2(monthlySubtotal + feeValue)
    discountValue = round2(afterFee * discountPercent / 100)
    monthlyTotal = round2(afterFee - discountValue)
    finalFeeValue = feeValue
  } else {
    discountValue = round2(monthlySubtotal * discountPercent / 100)
    const afterDiscount = round2(monthlySubtotal - discountValue)
    finalFeeValue = round2(afterDiscount * feeRate / 100)
    monthlyTotal = round2(afterDiscount + finalFeeValue)
  }

  return {
    careType: normalizedCareType,
    perShift: {
      baseValue,
      hourFactor,
      hourFactoredValue,
      additionals: additionalsBreakdown,
      additionalsTotal,
      subtotal,
      margin: marginValue,
      lucroFixo,
      iss: issValue,
      miniCosts: miniCostsBreakdown,
      miniCostsTotal,
      total: perShiftTotal,
    },
    monthly: {
      shiftsTotal,
      additionalServices: additionalServicesBreakdown,
      servicesTotal,
      subtotal: monthlySubtotal,
      paymentFee: {
        method: paymentMethod,
        period: paymentPeriod,
        rate: feeRate,
        value: finalFeeValue,
      },
      discount: {
        percent: discountPercent,
        value: discountValue,
      },
      total: monthlyTotal,
    },
    shiftsPerMonth,
    contractType,
    configSnapshot: {
      baseValues: cfg.baseValues,
      marginConfig: cfg.marginConfig,
      hourlyFactors: cfg.hourlyFactors,
      appliedControls: {
        includeMargin,
        includeLucroFixo,
        includeISS,
        includePaymentFee,
      },
      timestamp: new Date().toISOString(),
    },
  }
}
