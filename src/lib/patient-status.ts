import { prisma } from '@/lib/prisma'
import {
  CONFIRMED_OPERATIONAL_STATUSES,
  normalizeOperationalStatus,
} from '@/lib/operational-status'

function logPatientStatusChange(patientId: number, fromStatus: string, toStatus: string, reason: string) {
  console.log(`[PATIENT_STATUS] patientId=${patientId} ${fromStatus} -> ${toStatus} reason=${reason}`)
}

type PatientStatusClient = Pick<
  typeof prisma,
  'patient' | 'contract' | 'shift' | 'serviceExecution'
>

type NoSignedContractFallback = 'preserve' | 'ACEITO'

export async function syncPatientOperationalStatus(
  patientId: number,
  options?: {
    client?: PatientStatusClient
    noSignedContractFallback?: NoSignedContractFallback
  }
) {
  const client = options?.client ?? prisma
  const fallback = options?.noSignedContractFallback ?? 'preserve'

  const [patient, signedContracts, shifts, serviceExecutions] = await Promise.all([
    client.patient.findUnique({
      where: { id: patientId },
      select: { id: true, status: true },
    }),
    client.contract.count({
      where: { patientId, status: 'ASSINADO' },
    }),
    client.shift.findMany({
      where: {
        patientId,
        status: { not: 'CANCELADO' },
      },
      select: {
        status: true,
        acceptanceStatus: true,
      },
    }),
    client.serviceExecution.findMany({
      where: {
        patientId,
        status: { not: 'CANCELADO' },
      },
      select: {
        status: true,
        acceptanceStatus: true,
      },
    }),
  ])

  if (!patient) {
    return null
  }

  if (signedContracts === 0) {
    if (
      fallback === 'ACEITO' &&
      ['CONTRATADO', 'ALOCACAO_PENDENTE', 'ATIVO'].includes(patient.status)
    ) {
      if (patient.status !== 'ACEITO') {
        const fromStatus = patient.status
        await client.patient.update({
          where: { id: patientId },
          data: { status: 'ACEITO' },
        })
        logPatientStatusChange(patientId, fromStatus, 'ACEITO', 'no_signed_contract_fallback')
        return 'ACEITO'
      }
      return patient.status
    }

    return patient.status
  }

  const hasActiveAllocation = [...shifts, ...serviceExecutions].some((item) => {
    const normalized = normalizeOperationalStatus(item.status, item.acceptanceStatus)
    return normalized ? CONFIRMED_OPERATIONAL_STATUSES.has(normalized) : false
  })

  const nextStatus = hasActiveAllocation
    ? 'ATIVO'
    : 'CONTRATADO'

  if (patient.status !== nextStatus) {
    const fromStatus = patient.status
    await client.patient.update({
      where: { id: patientId },
      data: { status: nextStatus },
    })
    logPatientStatusChange(patientId, fromStatus, nextStatus, hasActiveAllocation ? 'active_allocation' : 'signed_contract_no_allocation')
  }

  return nextStatus
}
