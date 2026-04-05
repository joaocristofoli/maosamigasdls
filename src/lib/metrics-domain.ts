import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

export class MetricsDomainError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'MetricsDomainError'
    this.status = status
  }
}

export interface DashboardMetrics {
  patients: {
    total: number
    byStatus: Record<string, number>
    recentGrowth: number
  }
  evaluations: {
    total: number
    byStatus: Record<string, number>
    completedThisMonth: number
  }
  proposals: {
    total: number
    byStatus: Record<string, number>
    acceptedThisMonth: number
    acceptanceRate: number
  }
  contracts: {
    total: number
    active: number
    signedThisMonth: number
  }
  leads: {
    total: number
    byStatus: Record<string, number>
    convertedThisMonth: number
    conversionRate: number
  }
  revenue: {
    projectedMonthly: number
    actualThisMonth: number
  }
  generatedAt: string
}

export async function getDashboardMetrics(): Promise<DashboardMetrics> {
  const now = new Date()
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const endOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0)

  const [
    patientsByStatus,
    patientsCount,
    patientsLastMonthCount,
    evaluationsByStatus,
    evaluationsCompletedThisMonth,
    proposalsByStatus,
    proposalsAcceptedThisMonth,
    proposalsTotal,
    contractsCount,
    contractsSignedThisMonth,
    contractsActive,
    leadsByStatus,
    leadsConvertedThisMonth,
    leadsTotal,
  ] = await Promise.all([
    prisma.patient.groupBy({
      by: ['status'],
      _count: true,
    }),
    prisma.patient.count(),
    prisma.patient.count({
      where: {
        createdAt: {
          gte: startOfLastMonth,
          lte: endOfLastMonth,
        },
      },
    }),
    prisma.evaluation.groupBy({
      by: ['status'],
      _count: true,
    }),
    prisma.evaluation.count({
      where: {
        status: 'CONCLUIDA',
        updatedAt: { gte: startOfMonth },
      },
    }),
    prisma.proposal.groupBy({
      by: ['status'],
      _count: true,
    }),
    prisma.proposal.count({
      where: {
        status: 'ACEITA',
        createdAt: { gte: startOfMonth },
      },
    }),
    prisma.proposal.count(),
    prisma.contract.count(),
    prisma.contract.count({
      where: {
        status: 'ASSINADO',
        generatedAt: { gte: startOfMonth },
      },
    }),
    prisma.contract.count({
      where: {
        status: 'ASSINADO',
      },
    }),
    prisma.leadRequest.groupBy({
      by: ['status'],
      _count: true,
    }),
    prisma.leadRequest.count({
      where: {
        status: 'CONVERTIDO',
        createdAt: { gte: startOfMonth },
      },
    }),
    prisma.leadRequest.count(),
  ])

  const patientsByStatusMap = patientsByStatus.reduce((acc, item) => {
    acc[item.status] = item._count
    return acc
  }, {} as Record<string, number>)

  const evaluationsByStatusMap = evaluationsByStatus.reduce((acc, item) => {
    acc[item.status] = item._count
    return acc
  }, {} as Record<string, number>)

  const proposalsByStatusMap = proposalsByStatus.reduce((acc, item) => {
    acc[item.status] = item._count
    return acc
  }, {} as Record<string, number>)

  const leadsByStatusMap = leadsByStatus.reduce((acc, item) => {
    acc[item.status] = item._count
    return acc
  }, {} as Record<string, number>)

  const acceptedProposals = proposalsByStatusMap['ACEITA'] || 0
  const totalDecidedProposals = acceptedProposals + (proposalsByStatusMap['RECUSADA'] || 0)
  const acceptanceRate = totalDecidedProposals > 0 
    ? Math.round((acceptedProposals / totalDecidedProposals) * 100) 
    : 0

  const convertedLeads = leadsByStatusMap['CONVERTIDO'] || 0
  const totalClosedLeads = convertedLeads + (leadsByStatusMap['DESCARTADO'] || 0)
  const conversionRate = totalClosedLeads > 0 
    ? Math.round((convertedLeads / totalClosedLeads) * 100) 
    : 0

  const patientsWithMonthlyValue = await prisma.patient.aggregate({
    _sum: {
      monthlyValue: true,
    },
    where: {
      monthlyValue: { not: null },
      status: { in: ['CONTRATADO', 'ATIVO'] },
    },
  })

  const revenueProjected = patientsWithMonthlyValue._sum.monthlyValue || 0

  return {
    patients: {
      total: patientsCount,
      byStatus: patientsByStatusMap,
      recentGrowth: patientsCount - patientsLastMonthCount,
    },
    evaluations: {
      total: patientsByStatusMap['AVALIADO'] || 0,
      byStatus: evaluationsByStatusMap,
      completedThisMonth: evaluationsCompletedThisMonth,
    },
    proposals: {
      total: proposalsTotal,
      byStatus: proposalsByStatusMap,
      acceptedThisMonth: proposalsAcceptedThisMonth,
      acceptanceRate,
    },
    contracts: {
      total: contractsCount,
      active: contractsActive,
      signedThisMonth: contractsSignedThisMonth,
    },
    leads: {
      total: leadsTotal,
      byStatus: leadsByStatusMap,
      convertedThisMonth: leadsConvertedThisMonth,
      conversionRate,
    },
    revenue: {
      projectedMonthly: revenueProjected,
      actualThisMonth: revenueProjected,
    },
    generatedAt: new Date().toISOString(),
  }
}

export interface PatientTransitionLog {
  id: number
  patientId: number
  fromStatus: string
  toStatus: string
  reason: string
  triggeredBy: string
  createdAt: string
}

export async function getPatientTransitionLogs(patientId?: number, limit = 50) {
  const where = patientId ? { patientId } : {}

  const logs = await prisma.evaluation.findMany({
    where: {
      patientId: patientId || undefined,
    },
    select: {
      id: true,
      patientId: true,
      status: true,
      updatedAt: true,
    },
    orderBy: { updatedAt: 'desc' },
    take: limit,
  })

  return logs.map(log => ({
    id: log.id,
    patientId: log.patientId,
    fromStatus: 'UNKNOWN',
    toStatus: log.status,
    reason: 'evaluation_status_change',
    triggeredBy: 'system',
    createdAt: log.updatedAt.toISOString(),
  }))
}

export function isMetricsDomainError(error: unknown): error is MetricsDomainError {
  return error instanceof MetricsDomainError
}