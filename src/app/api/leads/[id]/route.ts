import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate, parseId } from '@/lib/api-utils'
import { z } from 'zod'

const LeadStatusTransitions: Record<string, string[]> = {
  NOVO: ['VISUALIZADO', 'CONTATADO', 'CONVERTIDO', 'DESCARTADO'],
  VISUALIZADO: ['CONTATADO', 'CONVERTIDO', 'DESCARTADO'],
  CONTATADO: ['CONVERTIDO', 'DESCARTADO'],
  CONVERTIDO: [],
  DESCARTADO: [],
}

const updateLeadStatusSchema = z.object({
  status: z.enum(['NOVO', 'VISUALIZADO', 'CONTATADO', 'CONVERTIDO', 'DESCARTADO']),
})

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsedId = parseId(params)
  if ('error' in parsedId) return parsedId.error

  const id = parsedId.id

  try {
    const lead = await prisma.leadRequest.findUnique({
      where: { id },
      include: { patient: true },
    })

    if (!lead) {
      return NextResponse.json(
        { error: 'Solicitação não encontrada' },
        { status: 404 }
      )
    }

    return NextResponse.json(lead)
  } catch (error) {
    console.error('[API] GET /api/leads/[id] error:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar solicitação' },
      { status: 500 }
    )
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsedId = parseId(params)
  if ('error' in parsedId) return parsedId.error

  const id = parsedId.id

  try {
    const validated = await parseAndValidate(request, updateLeadStatusSchema)
    if ('error' in validated) return validated.error

    const { status: targetStatus } = validated.data

    const lead = await prisma.leadRequest.findUnique({ where: { id } })
    if (!lead) {
      return NextResponse.json(
        { error: 'Solicitação não encontrada' },
        { status: 404 }
      )
    }

    const permittedTransitions = LeadStatusTransitions[lead.status] || []
    if (!permittedTransitions.includes(targetStatus)) {
      return NextResponse.json(
        { error: `Transição de status inválida: ${lead.status} → ${targetStatus}` },
        { status: 400 }
      )
    }

    if (targetStatus === 'VISUALIZADO' && lead.status !== 'NOVO') {
      return NextResponse.json(
        { error: 'Status VISUALIZADO só pode ser definido a partir de NOVO' },
        { status: 400 }
      )
    }

    const actorId = Number(auth.session.user.id)

    const updated = await prisma.$transaction(async (tx) => {
      const updatedLead = await tx.leadRequest.update({
        where: { id },
        data: { status: targetStatus },
        include: { patient: true },
      })

      if (targetStatus === 'DESCARTADO') {
        await tx.evaluationCase.updateMany({
          where: {
            leadId: id,
            status: { not: 'CONCLUIDO' },
          },
          data: {
            status: 'CANCELADO',
            cancelledAt: new Date(),
          },
        })
      }

      if (targetStatus === 'CONVERTIDO') {
        const evalCase = await tx.evaluationCase.findUnique({
          where: { leadId: id },
          select: {
            evaluationId: true,
            status: true,
            assignedEvaluatorId: true,
            assignedAt: true,
          },
        })

        if (evalCase) {
          const evaluatorIdToAssign = evalCase.assignedEvaluatorId ?? actorId
          await tx.evaluationCase.update({
             where: { leadId: id },
             data: {
                assignedEvaluatorId: evaluatorIdToAssign,
                assignedAt: evalCase.assignedAt ?? new Date(),
                status: evalCase.evaluationId ? 'EM_AVALIACAO' : 'ATRIBUIDO',
             }
          })
        }
      }

      return updatedLead
    })

    return NextResponse.json(updated)
  } catch (error) {
    console.error('[API] PATCH /api/leads/[id] error:', error)
    return NextResponse.json(
      { error: 'Erro ao atualizar solicitação' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsedId = parseId(params)
  if ('error' in parsedId) return parsedId.error

  const id = parsedId.id

  try {
    const lead = await prisma.leadRequest.findUnique({ where: { id } })
    if (!lead) {
      return NextResponse.json(
        { error: 'Solicitação não encontrada' },
        { status: 404 }
      )
    }

    await prisma.leadRequest.delete({ where: { id } })
    return NextResponse.json({ message: 'Solicitação excluída com sucesso' })
  } catch (error) {
    console.error('[API] DELETE /api/leads/[id] error:', error)
    return NextResponse.json(
      { error: 'Erro ao excluir solicitação' },
      { status: 500 }
    )
  }
}