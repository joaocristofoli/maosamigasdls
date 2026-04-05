import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { syncPatientOperationalStatus } from '@/lib/patient-status'
import { syncServiceExecutionPayable } from '@/lib/professional-financial'
import { generateToken } from '@/lib/shift-rules'
import {
  ACCEPTANCE_STATUS,
  OPERATIONAL_STATUS,
  normalizeOperationalStatus,
} from '@/lib/operational-status'

const inviteGroupSchema = z.object({
  executionIds: z.array(z.number().positive()),
})

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const validated = await parseAndValidate(request, inviteGroupSchema)
    if ('error' in validated) return validated.error

    const { executionIds } = validated.data
    const executions = await prisma.serviceExecution.findMany({
      where: { id: { in: executionIds } },
      include: {
        patient: { select: { id: true, name: true } },
        professional: { select: { id: true, name: true, type: true } },
      },
    })

    if (executions.length === 0) {
      return NextResponse.json({ error: 'Nenhum serviço encontrado' }, { status: 404 })
    }

    const professionalIds = new Set(executions.map((execution) => execution.professionalId))
    if (professionalIds.size > 1) {
      return NextResponse.json(
        { error: 'Convite agrupado so pode ser para um unico profissional' },
        { status: 400 },
      )
    }

    const patientIds = new Set(executions.map((execution) => execution.patientId))
    if (patientIds.size > 1) {
      return NextResponse.json(
        { error: 'Convite agrupado so pode ser para um unico paciente' },
        { status: 400 },
      )
    }

    const invalidExecutions = executions.filter((execution) => {
      const normalized = normalizeOperationalStatus(execution.status, execution.acceptanceStatus)
      return normalized === OPERATIONAL_STATUS.CANCELADO ||
        normalized === OPERATIONAL_STATUS.REALIZADO ||
        normalized === OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA
    })

    if (invalidExecutions.length > 0) {
      return NextResponse.json(
        { error: `${invalidExecutions.length} serviço(s) ja foram concluídos ou cancelados` },
        { status: 400 },
      )
    }

    const groupToken = generateToken()
    const inviteSentAt = new Date()
    let updatedCount = 0

    await prisma.$transaction(async (tx) => {
      for (const execution of executions) {
        await tx.serviceExecution.update({
          where: { id: execution.id },
          data: {
            groupToken,
            acceptanceToken: execution.acceptanceToken || generateToken(),
            acceptanceStatus: ACCEPTANCE_STATUS.PENDENTE,
            status: OPERATIONAL_STATUS.AGUARDANDO_ACEITE,
            inviteSentAt,
            respondedAt: null,
          },
        })

        await syncServiceExecutionPayable(execution.id, Number(auth.session.user.id), { client: tx as any })
        updatedCount++
      }
    })

    await syncPatientOperationalStatus(executions[0].patientId)

    return NextResponse.json({
      groupToken,
      updated: updatedCount,
      professionalName: executions[0].professional.name,
      patientName: executions[0].patient.name,
      executionCount: executions.length,
    })
  } catch (error) {
    console.error('Erro ao criar convite agrupado de serviço:', error)
    return NextResponse.json(
      { error: 'Erro ao criar convite agrupado de serviço' },
      { status: 500 },
    )
  }
}
