import { NextRequest, NextResponse } from 'next/server'
import { parseAndValidate, parseId, requireAuth } from '@/lib/api-utils'
import { prisma } from '@/lib/prisma'
import { createCandidateContractSchema } from '@/lib/schemas'
import {
  generateCandidateContractFromTemplate,
  isCandidateContractGenerationError,
  serializeCandidateContract,
} from '@/lib/candidate-contracts'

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
    const contracts = await prisma.candidateContract.findMany({
      where: { candidateId: parsed.id },
      include: {
        template: {
          select: { id: true, name: true, type: true, version: true },
        },
      },
      orderBy: { generatedAt: 'desc' },
    })

    return NextResponse.json(contracts.map(serializeCandidateContract))
  } catch (error) {
    console.error('Erro ao buscar contratos do candidato:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar contratos do candidato' },
      { status: 500 }
    )
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsed = parseId(params)
  if ('error' in parsed) return parsed.error

  try {
    const validated = await parseAndValidate(request, createCandidateContractSchema)
    if ('error' in validated) return validated.error

    const contract = await generateCandidateContractFromTemplate({
      candidateId: parsed.id,
      signatureDate: validated.data.signatureDate || null,
      signatureLocation: validated.data.signatureLocation || null,
    })

    return NextResponse.json(contract, { status: 201 })
  } catch (error) {
    if (isCandidateContractGenerationError(error)) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      )
    }

    console.error('Erro ao gerar contrato do candidato:', error)
    return NextResponse.json(
      { error: 'Erro ao gerar contrato do candidato' },
      { status: 500 }
    )
  }
}
