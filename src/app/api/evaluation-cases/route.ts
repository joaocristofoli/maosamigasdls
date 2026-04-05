import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth } from '@/lib/api-utils'
import {
  EVALUATION_CASE_STATUS,
  filterCasesByCoverage,
  getAuthUserRecord,
  getCoverageCities,
} from '@/lib/evaluation-case-utils'
import { canonicalizeCityLabel } from '@/lib/city-utils'

const evaluationCaseInclude = {
  lead: {
    select: {
      id: true,
      isUrgent: true,
      requesterName: true,
      requesterPhone: true,
      requesterEmail: true,
      requesterCpf: true,
      relationship: true,
      patientCity: true,
      patientAge: true,
      healthCondition: true,
      careType: true,
      desiredPeriod: true,
      customPeriod: true,
      urgency: true,
      notes: true,
      status: true,
      patientId: true,
      createdAt: true,
      updatedAt: true,
    },
  },
  patient: {
    select: {
      id: true,
      name: true,
      city: true,
      phone: true,
      status: true,
    },
  },
  assignedEvaluator: {
    select: {
      id: true,
      name: true,
      city: true,
    },
  },
  evaluation: {
    select: {
      id: true,
      status: true,
      currentStep: true,
      createdAt: true,
    },
  },
} as const

async function backfillMissingEvaluationCases() {
  const leads = await prisma.leadRequest.findMany({
    where: { evaluationCase: null },
    orderBy: { createdAt: 'asc' },
    include: {
      patient: {
        select: {
          id: true,
          evaluations: {
            take: 1,
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              status: true,
              evaluatorId: true,
            },
          },
        },
      },
    },
  })

  const reusedEvaluationIds = new Set<number>()

  for (const lead of leads) {
    const cityLabel = canonicalizeCityLabel(lead.patientCity)?.label || lead.patientCity.trim()
    const latestEvaluation = lead.patient?.evaluations?.[0] || null
    const canAttachEvaluation =
      Boolean(latestEvaluation?.id) && !reusedEvaluationIds.has(latestEvaluation!.id)

    if (canAttachEvaluation && latestEvaluation?.id) {
      reusedEvaluationIds.add(latestEvaluation.id)
    }

    const createData = {
      leadId: lead.id,
      patientId: lead.patientId,
      city: cityLabel,
      assignedEvaluatorId: canAttachEvaluation ? latestEvaluation?.evaluatorId || null : null,
      evaluationId: canAttachEvaluation ? latestEvaluation?.id || null : null,
      status:
        lead.status === 'DESCARTADO'
          ? EVALUATION_CASE_STATUS.CANCELADO
          : latestEvaluation?.status === 'CONCLUIDA'
            ? EVALUATION_CASE_STATUS.CONCLUIDO
            : canAttachEvaluation
              ? EVALUATION_CASE_STATUS.EM_AVALIACAO
              : EVALUATION_CASE_STATUS.DISPONIVEL,
      assignedAt: canAttachEvaluation ? lead.updatedAt : null,
      startedAt: canAttachEvaluation ? lead.updatedAt : null,
      completedAt: latestEvaluation?.status === 'CONCLUIDA' ? lead.updatedAt : null,
      cancelledAt: lead.status === 'DESCARTADO' ? lead.updatedAt : null,
      createdAt: lead.createdAt,
      updatedAt: lead.updatedAt,
    }

    try {
      await prisma.evaluationCase.create({ data: createData })
    } catch {
      // Ignore already-created or legacy-conflicting rows during backfill.
    }
  }
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth()
  if ('error' in auth) return auth.error

  try {
    const user = await getAuthUserRecord(Number(auth.session.user.id))
    if (!user) {
      return NextResponse.json({ error: 'Usuário não encontrado' }, { status: 401 })
    }

    await backfillMissingEvaluationCases()

    const { searchParams } = new URL(request.url)
    const scopeParam = searchParams.get('scope')
    const statusParam = searchParams.get('status')
    const scope = scopeParam || (user.role === 'ADMIN' ? 'all' : 'queue')

    const where: Record<string, unknown> = {}
    if (statusParam) {
      where.status = statusParam
    } else if (scope === 'queue') {
      where.status = EVALUATION_CASE_STATUS.DISPONIVEL
    } else if (scope === 'mine') {
      where.assignedEvaluatorId = user.id
    }

    const cases = await prisma.evaluationCase.findMany({
      where,
      include: evaluationCaseInclude,
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
    })

    if (user.role === 'ADMIN') {
      return NextResponse.json(cases)
    }

    if (scope === 'mine') {
      return NextResponse.json(cases.filter((item) => item.assignedEvaluatorId === user.id))
    }

    const coverageCities = getCoverageCities(user)
    if (coverageCities.length === 0) {
      return NextResponse.json([])
    }

    const availableCases = cases.filter(
      (item) =>
        item.status === EVALUATION_CASE_STATUS.DISPONIVEL &&
        !item.assignedEvaluatorId &&
        !item.evaluationId
    )

    return NextResponse.json(filterCasesByCoverage(availableCases, coverageCities))
  } catch (error) {
    console.error('Erro ao buscar casos de avaliação:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar casos de avaliação' },
      { status: 500 }
    )
  }
}
