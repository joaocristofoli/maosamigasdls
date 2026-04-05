import { beforeEach, describe, expect, it, vi } from 'vitest'
import { syncPatientOperationalStatus } from '@/lib/patient-status'

function buildClient(input?: {
  patient?: { id: number; status: string } | null
  signedContracts?: number
  shifts?: Array<{ status: string; acceptanceStatus: string | null }>
  serviceExecutions?: Array<{ status: string; acceptanceStatus: string | null }>
}) {
  const hasPatientField = Boolean(
    input && Object.prototype.hasOwnProperty.call(input, 'patient')
  )
  const patient = hasPatientField ? input?.patient : { id: 1, status: 'LEAD' }
  const signedContracts = input?.signedContracts ?? 0
  const shifts = input?.shifts ?? []
  const serviceExecutions = input?.serviceExecutions ?? []

  const update = vi.fn().mockResolvedValue(undefined)

  const client = {
    patient: {
      findUnique: vi.fn().mockResolvedValue(patient),
      update,
    },
    contract: {
      count: vi.fn().mockResolvedValue(signedContracts),
    },
    shift: {
      findMany: vi.fn().mockResolvedValue(shifts),
    },
    serviceExecution: {
      findMany: vi.fn().mockResolvedValue(serviceExecutions),
    },
  }

  return { client, update }
}

describe('syncPatientOperationalStatus', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns null when patient does not exist', async () => {
    const { client, update } = buildClient({ patient: null })

    const result = await syncPatientOperationalStatus(1, {
      client: client as any,
    })

    expect(result).toBeNull()
    expect(update).not.toHaveBeenCalled()
  })

  it('preserves status when there is no signed contract and fallback is preserve', async () => {
    const { client, update } = buildClient({
      patient: { id: 1, status: 'LEAD' },
      signedContracts: 0,
      shifts: [],
    })

    const result = await syncPatientOperationalStatus(1, {
      client: client as any,
      noSignedContractFallback: 'preserve',
    })

    expect(result).toBe('LEAD')
    expect(update).not.toHaveBeenCalled()
  })

  it('applies ACEITO fallback when no signed contract and patient is in contracted flow', async () => {
    const { client, update } = buildClient({
      patient: { id: 1, status: 'CONTRATADO' },
      signedContracts: 0,
      shifts: [],
    })

    const result = await syncPatientOperationalStatus(1, {
      client: client as any,
      noSignedContractFallback: 'ACEITO',
    })

    expect(result).toBe('ACEITO')
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { status: 'ACEITO' },
    })
  })

  it('moves patient to ATIVO when there is a signed contract and active allocation', async () => {
    const { client, update } = buildClient({
      patient: { id: 1, status: 'CONTRATADO' },
      signedContracts: 1,
      shifts: [{ status: 'AGENDADO', acceptanceStatus: 'ACEITO' }],
    })

    const result = await syncPatientOperationalStatus(1, {
      client: client as any,
    })

    expect(result).toBe('ATIVO')
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { status: 'ATIVO' },
    })
  })

  it('moves patient to CONTRATADO when there is a signed contract without active allocation', async () => {
    const { client, update } = buildClient({
      patient: { id: 1, status: 'ACEITO' },
      signedContracts: 1,
      shifts: [{ status: 'AGENDADO', acceptanceStatus: 'PENDENTE' }],
    })

    const result = await syncPatientOperationalStatus(1, {
      client: client as any,
    })

    expect(result).toBe('CONTRATADO')
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { status: 'CONTRATADO' },
    })
  })

  it('does not write when patient already has the computed status', async () => {
    const { client, update } = buildClient({
      patient: { id: 1, status: 'ATIVO' },
      signedContracts: 1,
      shifts: [{ status: 'CONFIRMADO', acceptanceStatus: null }],
    })

    const result = await syncPatientOperationalStatus(1, {
      client: client as any,
    })

    expect(result).toBe('ATIVO')
    expect(update).not.toHaveBeenCalled()
  })
})
