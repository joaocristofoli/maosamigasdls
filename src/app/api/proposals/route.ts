import { NextRequest, NextResponse } from 'next/server'
import { createProposalSchema } from '@/lib/schemas'
import { requireAuth, safeJsonParse } from '@/lib/api-utils'
import {
  createProposal,
  isProposalDomainError,
  listProposals,
  normalizeCreateProposalInput,
} from '@/lib/proposal-domain'

export async function GET(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const status = new URL(request.url).searchParams.get('status')

  try {
    const proposals = await listProposals(status)
    return NextResponse.json(proposals)
  } catch {
    return NextResponse.json(
      { error: 'Erro ao buscar propostas' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const parsed = await safeJsonParse<Record<string, unknown>>(request)
  if ('error' in parsed) return parsed.error

  const normalized = normalizeCreateProposalInput(
    parsed.data,
    Number(auth.session.user.id)
  )
  const validated = createProposalSchema.safeParse(normalized)

  if (!validated.success) {
    return NextResponse.json(
      { error: 'Dados invalidos' },
      { status: 400 }
    )
  }

  try {
    const proposal = await createProposal({
      ...validated.data,
      adminId: Number(auth.session.user.id),
    })
    return NextResponse.json(proposal, { status: 201 })
  } catch (error) {
    if (isProposalDomainError(error)) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      )
    }

    return NextResponse.json(
      { error: 'Erro ao criar proposta' },
      { status: 500 }
    )
  }
}
