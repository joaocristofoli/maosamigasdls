import { describe, it, expect, vi, beforeEach } from 'vitest'
import { syncShiftPayable, syncServiceExecutionPayable } from '../professional-financial'
import { prismaMock, resetPrismaMock } from '../__mocks__/prisma'
import * as pricingModule from '../pricing'

vi.mock('@/lib/prisma', async () => {
  const { prismaMock: mock } = await import('../__mocks__/prisma')
  return { prisma: mock }
})

vi.mock('../pricing', async (importOriginal) => {
  const mod = await importOriginal<typeof pricingModule>()
  return {
    ...mod,
    getPricingConfig: vi.fn(),
  }
})

describe('Professional Financial Domain', () => {
  beforeEach(() => {
    resetPrismaMock()
    vi.clearAllMocks()

    // Default pricing config mock
    vi.mocked(pricingModule.getPricingConfig).mockResolvedValue({
      baseValues: {
        CUIDADOR: 100,
        TECNICO_ENFERMAGEM: 150,
        ENFERMEIRO: 250,
      },
      paymentFees: [],
      miniCosts: [],
      additionals: {},
      marginConfig: {},
      hourlyFactors: {
        '12': 100,
        '24': 200,
        '6': 50,
      },
    })
  })

  describe('syncShiftPayable', () => {
    it('should cancel payable if shift does not exist', async () => {
      prismaMock.shift.findUnique.mockResolvedValue(null)
      
      await syncShiftPayable(999, 1)

      expect(prismaMock.professionalPayable.findFirst).toHaveBeenCalledWith({
        where: { shiftId: 999 }
      })
      // If payable doesn't exist either, cancelPayableBySource will silently return.
      expect(prismaMock.professionalPayable.update).not.toHaveBeenCalled()
    })

    it('should cancel existing payable if shift is cancelled', async () => {
      prismaMock.shift.findUnique.mockResolvedValue({
        id: 1,
        status: 'CANCELADO',
        patient: { id: 1, name: 'Patient' },
        professional: { id: 2, type: 'CUIDADOR', profileData: '{}' },
      })
      
      prismaMock.professionalPayable.findFirst.mockResolvedValue({
        id: 10,
        shiftId: 1,
        status: 'PREVISTO',
        amount: 100,
      })

      prismaMock.professionalPayable.update.mockResolvedValue({ id: 10 })

      await syncShiftPayable(1, 1)

      expect(prismaMock.professionalPayable.update).toHaveBeenCalledWith({
        where: { id: 10 },
        data: {
          status: 'CANCELADO',
          cancellationReason: 'Plantao cancelado na operacao',
        }
      })
      expect(prismaMock.professionalFinancialAudit.create).toHaveBeenCalled()
    })

    it('should create a payable for an applicable shift calculating amount based on hours', async () => {
      // 12 hours Cuidador shift -> factor 100 -> amount 100
      prismaMock.shift.findUnique.mockResolvedValue({
        id: 1,
        date: '2026-03-20',
        hours: 12,
        status: 'REALIZADO',
        professionalId: 2,
        patientId: 1,
        professional: { id: 2, type: 'CUIDADOR', profileData: '{}' },
        patient: { id: 1, name: 'Patient' },
      })

      prismaMock.professionalPayable.findFirst.mockResolvedValue(null)

      prismaMock.contract.findFirst.mockResolvedValue(null)
      prismaMock.proposal.findFirst.mockResolvedValue(null)

      prismaMock.professionalPayable.create.mockResolvedValue({
        id: 1,
        status: 'ELEGIVEL',
        amount: 100,
      })

      await syncShiftPayable(1, 1)

      expect(prismaMock.professionalPayable.create).toHaveBeenCalled()
      const createCallArgs = prismaMock.professionalPayable.create.mock.calls[0][0]
      expect(createCallArgs.data.amount).toBe(100)
      expect(createCallArgs.data.status).toBe('ELEGIVEL')
      expect(createCallArgs.data.sourceType).toBe('SHIFT')
    })

    it('should respect professional custom base override resolving payable correctly', async () => {
      // Professional has custom compensation base rate of 130
      prismaMock.shift.findUnique.mockResolvedValue({
        id: 1,
        date: '2026-03-20',
        hours: 12,
        status: 'CONFIRMADO',
        professionalId: 2,
        patientId: 1,
        professional: { 
          id: 2, 
          type: 'CUIDADOR', 
          profileData: JSON.stringify({ operational: { compensation: { baseRateOverride: 130 } } }) 
        },
        patient: { id: 1, name: 'Patient' },
      })

      prismaMock.professionalPayable.findFirst.mockResolvedValue(null)
      prismaMock.professionalPayable.create.mockResolvedValue({ id: 1 })

      await syncShiftPayable(1, 1)

      expect(prismaMock.professionalPayable.create).toHaveBeenCalled()
      const createCallArgs = prismaMock.professionalPayable.create.mock.calls[0][0]
      expect(createCallArgs.data.amount).toBe(130)
      expect(createCallArgs.data.status).toBe('PREVISTO') // Scheduled/Confirmed is PREVISTO
    })

    it('should respect shift specific pay override above all pricing resolutions', async () => {
      prismaMock.shift.findUnique.mockResolvedValue({
        id: 1,
        date: '2026-03-20',
        hours: 12,
        status: 'REALIZADO',
        professionalId: 2,
        patientId: 1,
        payOverrideAmount: 550,
        professional: { id: 2, type: 'CUIDADOR', profileData: '{}' },
        patient: { id: 1, name: 'Patient' },
      })

      prismaMock.professionalPayable.findFirst.mockResolvedValue(null)
      prismaMock.professionalPayable.create.mockResolvedValue({ id: 1 })

      await syncShiftPayable(1, 1)

      const createCallArgs = prismaMock.professionalPayable.create.mock.calls[0][0]
      expect(createCallArgs.data.amount).toBe(550)
      // verify the calculation mode was recorded correctly
      const baseLog = JSON.parse(createCallArgs.data.calculationBase)
      expect(baseLog.priorityApplied).toBe('SOURCE_OVERRIDE')
    })
  })
})
