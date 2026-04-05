import { vi } from 'vitest'

const createMockMethods = () => ({
  findUnique: vi.fn(),
  findFirst: vi.fn(),
  findMany: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  upsert: vi.fn(),
  delete: vi.fn(),
  deleteMany: vi.fn(),
  updateMany: vi.fn(),
  createMany: vi.fn(),
  count: vi.fn(),
  aggregate: vi.fn(),
  groupBy: vi.fn(),
})

export const prismaMock = {
  pricingConfig: createMockMethods(),
  serviceType: createMockMethods(),
  user: createMockMethods(),
  professional: createMockMethods(),
  shift: createMockMethods(),
  serviceExecution: createMockMethods(),
  contract: createMockMethods(),
  proposal: createMockMethods(),
  professionalFinancialAudit: createMockMethods(),
  professionalPayable: createMockMethods(),
  financialRecord: createMockMethods(),
  candidate: createMockMethods(),
  candidateQuizAttempt: createMockMethods(),
  candidateQuizAnswer: createMockMethods(),
  patient: createMockMethods(),
  $transaction: vi.fn().mockImplementation(async (callback) => {
    if (typeof callback === 'function') {
      return await callback(prismaMock)
    }
    // If it's an array for a sequential transaction
    return Promise.all(callback)
  })
}

export function resetPrismaMock() {
  Object.values(prismaMock).forEach((model) => {
    if (typeof model === 'function') {
      if ('mockReset' in model) (model as ReturnType<typeof vi.fn>).mockReset()
    } else {
      Object.values(model).forEach((mockFn) => {
        if (typeof mockFn === 'function' && 'mockReset' in mockFn) {
          ;(mockFn as ReturnType<typeof vi.fn>).mockReset()
        }
      })
    }
  })
  
  // Restore default transaction behavior after reset
  prismaMock.$transaction.mockImplementation(async (callback: any) => {
    if (typeof callback === 'function') return await callback(prismaMock)
    return Promise.all(callback)
  })
}
