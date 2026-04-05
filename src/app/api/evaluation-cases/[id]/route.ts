import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { parseAndValidate, parseId, requireAuth } from '@/lib/api-utils'
import { updateEvaluationCaseSchema } from '@/lib/schemas'
import {
  cityMatchesCoverage,
  EVALUATION_CASE_STATUS,
  getAuthUserRecord,
  getCoverageCities,
} from '@/lib/evaluation-case-utils'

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
      evaluatorId: true,
    },
  },
} as const

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth()
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsedId = parseId(params)
  if ('error' in parsedId) return parsedId.error

  try {
    const user = await getAuthUserRecord(Number(auth.session.user.id))
    if (!user) {
      return NextResponse.json({ error: 'Usuário não encontrado' }, { status: 401 })
    }

    const evaluationCase = await prisma.evaluationCase.findUnique({
      where: { id: parsedId.id },
      include: evaluationCaseInclude,
    })

    if (!evaluationCase) {
      return NextResponse.json({ error: 'Caso de avaliação não encontrado' }, { status: 404 })
    }

    if (user.role !== 'ADMIN') {
      const coverageCities = getCoverageCities(user)
      const canClaimFromQueue =
        evaluationCase.status === EVALUATION_CASE_STATUS.DISPONIVEL &&
        !evaluationCase.assignedEvaluatorId &&
        !evaluationCase.evaluationId &&
        cityMatchesCoverage(evaluationCase.city, coverageCities)
      const isOwnCase = evaluationCase.assignedEvaluatorId === user.id

      if (!canClaimFromQueue && !isOwnCase) {
        return NextResponse.json({ error: 'Acesso negado' }, { status: 403 })
      }
    }

    return NextResponse.json(evaluationCase)
  } catch (error) {
    console.error('Erro ao buscar caso de avaliação:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar caso de avaliação' },
      { status: 500 }
    )
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth()
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsedId = parseId(params)
  if ('error' in parsedId) return parsedId.error

  const parsedBody = await parseAndValidate(request, updateEvaluationCaseSchema)
  if ('error' in parsedBody) return parsedBody.error

  try {
    const user = await getAuthUserRecord(Number(auth.session.user.id))
    if (!user) {
      return NextResponse.json({ error: 'Usuário não encontrado' }, { status: 401 })
    }

    const evaluationCase = await prisma.evaluationCase.findUnique({
      where: { id: parsedId.id },
      include: {
        evaluation: {
          select: {
            id: true,
            evaluatorId: true,
          },
        },
      },
    })

    if (!evaluationCase) {
      return NextResponse.json({ error: 'Caso de avaliação não encontrado' }, { status: 404 })
    }

    const payload = parsedBody.data

    if (user.role !== 'ADMIN') {
      const coverageCities = getCoverageCities(user)
      const canAssignSelf =
        payload.action === 'ASSIGN_SELF' &&
        evaluationCase.status === EVALUATION_CASE_STATUS.DISPONIVEL &&
        !evaluationCase.assignedEvaluatorId &&
        !evaluationCase.evaluationId &&
        cityMatchesCoverage(evaluationCase.city, coverageCities)

      if (!canAssignSelf) {
        return NextResponse.json({ error: 'Acesso negado' }, { status: 403 })
      }

      const claimed = await prisma.evaluationCase.updateMany({
        where: {
          id: parsedId.id,
          assignedEvaluatorId: null,
          evaluationId: null,
          status: EVALUATION_CASE_STATUS.DISPONIVEL,
        },
        data: {
          assignedEvaluatorId: user.id,
          assignedAt: new Date(),
          status: EVALUATION_CASE_STATUS.ATRIBUIDO,
        },
      })

      if (claimed.count === 0) {
        return NextResponse.json(
          { error: 'Este caso já foi assumido por outro usuário' },
          { status: 409 }
        )
      }

      const updated = await prisma.evaluationCase.findUnique({
        where: { id: parsedId.id },
        include: evaluationCaseInclude,
      })

      return NextResponse.json(updated)
    }

    const nextAssignedEvaluatorId =
      payload.action === 'ASSIGN_SELF'
        ? user.id
        : payload.assignedEvaluatorId !== undefined
          ? payload.assignedEvaluatorId
          : evaluationCase.assignedEvaluatorId

    if (nextAssignedEvaluatorId) {
      const assignedUser = await prisma.user.findUnique({
        where: { id: nextAssignedEvaluatorId },
        select: { id: true, role: true },
      })

      if (!assignedUser || !['ADMIN', 'AVALIADOR'].includes(assignedUser.role)) {
        return NextResponse.json(
          { error: 'Usuário de atribuição inválido' },
          { status: 400 }
        )
      }
    }

    if (!nextAssignedEvaluatorId && evaluationCase.evaluationId) {
      return NextResponse.json(
        {
          error: 'Não é possível remover o responsável de um caso com avaliação iniciada',
        },
        { status: 400 }
      )
    }

    const nextStatus =
      payload.status ||
      ((evaluationCase.status === EVALUATION_CASE_STATUS.CONCLUIDO ||
        evaluationCase.status === EVALUATION_CASE_STATUS.CANCELADO)
        ? evaluationCase.status
        : evaluationCase.evaluationId
          ? EVALUATION_CASE_STATUS.EM_AVALIACAO
          : nextAssignedEvaluatorId
            ? EVALUATION_CASE_STATUS.ATRIBUIDO
            : EVALUATION_CASE_STATUS.DISPONIVEL)

    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.evaluationCase.update({
        where: { id: parsedId.id },
        data: {
          assignedEvaluatorId: nextAssignedEvaluatorId ?? null,
          assignedAt: nextAssignedEvaluatorId
            ? evaluationCase.assignedAt ?? new Date()
            : null,
          status: nextStatus,
          cancelledAt: nextStatus === EVALUATION_CASE_STATUS.CANCELADO ? new Date() : null,
          completedAt: nextStatus === EVALUATION_CASE_STATUS.CONCLUIDO ? new Date() : null,
        },
        include: evaluationCaseInclude,
      })

      if (
        evaluationCase.evaluationId &&
        nextAssignedEvaluatorId &&
        evaluationCase.evaluation?.evaluatorId !== nextAssignedEvaluatorId
      ) {
        await tx.evaluation.update({
          where: { id: evaluationCase.evaluationId },
          data: { evaluatorId: nextAssignedEvaluatorId },
        })
      }

      return saved
    })

    return NextResponse.json(updated)
  } catch (error) {
    console.error('Erro ao atualizar caso de avaliação:', error)
    return NextResponse.json(
      { error: 'Erro ao atualizar caso de avaliação' },
      { status: 500 }
    )
  }
}
