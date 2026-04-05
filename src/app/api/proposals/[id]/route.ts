import { NextRequest, NextResponse } from 'next/server'
import { parseId, requireAuth, safeJsonParse } from '@/lib/api-utils'
import { updateProposalSchema } from '@/lib/schemas'
import {
  deleteProposal,
  getProposalById,
  isProposalDomainError,
  normalizeUpdateProposalInput,
  updateProposal,
} from '@/lib/proposal-domain'

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsed = parseId(params)
  if ('error' in parsed) return parsed.error

  try {
    const proposal = await getProposalById(parsed.id)
    return NextResponse.json(proposal)
  } catch (error) {
    if (isProposalDomainError(error)) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      )
    }

    return NextResponse.json(
      { error: 'Erro ao buscar proposta' },
      { status: 500 }
    )
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsed = parseId(params)
  if ('error' in parsed) return parsed.error

  const raw = await safeJsonParse<Record<string, unknown>>(request)
  if ('error' in raw) return raw.error

  const normalized = normalizeUpdateProposalInput(raw.data)
  const validated = updateProposalSchema.safeParse(normalized)

  if (!validated.success) {
    return NextResponse.json(
      { error: 'Dados invalidos' },
      { status: 400 }
    )
  }

  try {
    const proposal = await updateProposal(parsed.id, validated.data)
    return NextResponse.json(proposal)
  } catch (error) {
    if (isProposalDomainError(error)) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      )
    }

    return NextResponse.json(
      { error: 'Erro ao atualizar proposta' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsed = parseId(params)
  if ('error' in parsed) return parsed.error

  try {
    await deleteProposal(parsed.id)
    return NextResponse.json({
      message: 'Proposta excluida com sucesso',
    })
  } catch (error) {
    if (isProposalDomainError(error)) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      )
    }

    return NextResponse.json(
      { error: 'Erro ao excluir proposta' },
      { status: 500 }
    )
  }
}
