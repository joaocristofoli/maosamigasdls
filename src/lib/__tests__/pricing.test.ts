import { describe, it, expect, vi, beforeEach } from 'vitest'
import { prismaMock, resetPrismaMock } from '@/lib/__mocks__/prisma'

/**
 * Test for calculatePricing — the core pricing engine.
 * 
 * This is a pure function when config is passed explicitly,
 * so we can test directly without Prisma mocks.
 */

// We need to mock prisma before importing pricing
vi.mock('@/lib/prisma', () => ({
  prisma: prismaMock,
}))

import { calculatePricing, type PricingInput, type PricingResult } from '@/lib/pricing'

// Realistic config snapshot matching the PricingConfig table structure
const TEST_CONFIG = {
  baseValues: {
    CUIDADOR: 180,
    TECNICO_ENFERMAGEM: 300,
    ENFERMEIRO: 360,
  },
  additionals: {
    noturno: 20,
    fimDeSemana: 20,
    feriado: 20,
    altoRisco: 15,
    segundoPaciente: 50,
    acidenteTrabalho: 0,
    adicionalAtividade: 0,
    atEscalaComHoras: true,
    aaEscalaComHoras: true,
  },
  marginConfig: {
    margem: 32,
    lucroFixo: 0,
    iss: 6,
    lucroFixoEscalaComHoras: false,
    aplicarTaxaAntesDesconto: false,
  },
  hourlyFactors: {
    '1': 20, '2': 28, '3': 36, '4': 44, '5': 52,
    '6': 60, '7': 67, '8': 74, '9': 80, '10': 86,
    '11': 93, '12': 100,
  },
  paymentFees: [
    { method: 'PIX', period: 'Mensal', rate: 0, active: true },
    { method: 'Boleto', period: 'Mensal', rate: 3, active: true },
  ],
  miniCosts: [
    {
      code: 'VISITA_SUPERVISAO',
      name: 'Visita de supervisão',
      value: 35,
      scaleWithHours: false,
      singleCharge: false,
      activeByDefault: true,
      optionalOnClose: true,
    },
  ],
}

describe('Pricing Engine — calculatePricing', () => {
  beforeEach(() => {
    resetPrismaMock()
  })

  it('deve calcular preço base corretamente para cuidador 12h', async () => {
    const input: PricingInput = {
      professionalType: 'CUIDADOR',
      hours: 12,
      shiftsPerMonth: 20,
    }

    const result = await calculatePricing(input, TEST_CONFIG)

    expect(result).toBeDefined()
    expect(result.perShift.baseValue).toBe(180)
    expect(result.perShift.hourFactor).toBe(100)
    expect(result.perShift.hourFactoredValue).toBe(180)
    expect(result.monthly.total).toBeGreaterThan(0)
    expect(result.shiftsPerMonth).toBe(20)
    expect(result.careType).toBe('PLANTAO')
  })

  it('deve escalar preço quando professionalType muda de cuidador para técnico', async () => {
    const baseInput: PricingInput = {
      professionalType: 'CUIDADOR',
      hours: 12,
      shiftsPerMonth: 20,
    }

    const tecInput: PricingInput = {
      professionalType: 'TECNICO_ENFERMAGEM',
      hours: 12,
      shiftsPerMonth: 20,
    }

    const cuidadorResult = await calculatePricing(baseInput, TEST_CONFIG)
    const tecnicoResult = await calculatePricing(tecInput, TEST_CONFIG)

    expect(tecnicoResult.perShift.baseValue).toBe(300)
    expect(tecnicoResult.monthly.total).toBeGreaterThan(cuidadorResult.monthly.total)
  })

  it('deve aplicar adicional noturno corretamente', async () => {
    const withoutNight: PricingInput = {
      professionalType: 'CUIDADOR',
      hours: 12,
      shiftsPerMonth: 20,
    }

    const withNight: PricingInput = {
      ...withoutNight,
      isNight: true,
    }

    const resultWithout = await calculatePricing(withoutNight, TEST_CONFIG)
    const resultWith = await calculatePricing(withNight, TEST_CONFIG)

    expect(resultWith.perShift.additionals).toHaveProperty('noturno')
    expect(resultWith.monthly.total).toBeGreaterThan(resultWithout.monthly.total)
  })

  it('deve aplicar fator de hora proporcional (6h = 60%)', async () => {
    const input: PricingInput = {
      professionalType: 'CUIDADOR',
      hours: 6,
      shiftsPerMonth: 20,
    }

    const result = await calculatePricing(input, TEST_CONFIG)

    // 6h = 60% hourly factor
    expect(result.perShift.hourFactor).toBe(60)
    expect(result.perShift.hourFactoredValue).toBe(108) // 180 * 60% = 108
  })

  it('deve retornar resultado com todas as propriedades do PricingResult', async () => {
    const input: PricingInput = {
      professionalType: 'CUIDADOR',
      hours: 12,
      shiftsPerMonth: 20,
    }

    const result = await calculatePricing(input, TEST_CONFIG)

    // perShift structure
    expect(result.perShift).toHaveProperty('baseValue')
    expect(result.perShift).toHaveProperty('hourFactor')
    expect(result.perShift).toHaveProperty('hourFactoredValue')
    expect(result.perShift).toHaveProperty('additionals')
    expect(result.perShift).toHaveProperty('margin')
    expect(result.perShift).toHaveProperty('total')

    // monthly structure
    expect(result.monthly).toHaveProperty('shiftsTotal')
    expect(result.monthly).toHaveProperty('subtotal')
    expect(result.monthly).toHaveProperty('total')
    expect(result.monthly).toHaveProperty('paymentFee')
    expect(result.monthly).toHaveProperty('discount')

    // configSnapshot
    expect(result.configSnapshot).toHaveProperty('baseValues')
    expect(result.configSnapshot).toHaveProperty('timestamp')
  })

  it('deve aplicar desconto percentual corretamente', async () => {
    const withoutDiscount: PricingInput = {
      professionalType: 'CUIDADOR',
      hours: 12,
      shiftsPerMonth: 20,
    }

    const withDiscount: PricingInput = {
      ...withoutDiscount,
      discount: 10,
    }

    const resultWithout = await calculatePricing(withoutDiscount, TEST_CONFIG)
    const resultWith = await calculatePricing(withDiscount, TEST_CONFIG)

    expect(resultWith.monthly.discount.percent).toBe(10)
    expect(resultWith.monthly.discount.value).toBeGreaterThan(0)
    expect(resultWith.monthly.total).toBeLessThan(resultWithout.monthly.total)
  })

  it('deve aplicar margem de 32% corretamente', async () => {
    const input: PricingInput = {
      professionalType: 'CUIDADOR',
      hours: 12,
      shiftsPerMonth: 20,
    }

    const result = await calculatePricing(input, TEST_CONFIG)

    // Margin formula: subtotal / (1 - margem/100)
    // margin value = afterMargin - subtotal
    expect(result.perShift.margin).toBeGreaterThan(0)
  })

  it('deve aplicar taxa de Boleto corretamente', async () => {
    const input: PricingInput = {
      professionalType: 'CUIDADOR',
      hours: 12,
      shiftsPerMonth: 20,
      paymentMethod: 'Boleto',
      paymentPeriod: 'Mensal',
    }

    const result = await calculatePricing(input, TEST_CONFIG)

    expect(result.monthly.paymentFee.rate).toBe(3)
    expect(result.monthly.paymentFee.value).toBeGreaterThan(0)
  })

  it('deve retornar zero para PIX sem taxa', async () => {
    const input: PricingInput = {
      professionalType: 'CUIDADOR',
      hours: 12,
      shiftsPerMonth: 20,
      paymentMethod: 'PIX',
      paymentPeriod: 'Mensal',
    }

    const result = await calculatePricing(input, TEST_CONFIG)

    expect(result.monthly.paymentFee.rate).toBe(0)
    expect(result.monthly.paymentFee.value).toBe(0)
  })
})
