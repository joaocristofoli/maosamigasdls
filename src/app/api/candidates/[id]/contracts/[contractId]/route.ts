import { NextRequest, NextResponse } from 'next/server'
import { parseAndValidate, parseId, requireAuth } from '@/lib/api-utils'
import { prisma } from '@/lib/prisma'
import { updateCandidateContractSchema } from '@/lib/schemas'
import { serializeCandidateContract } from '@/lib/candidate-contracts'

async function syncCandidateStatusFromContracts(candidateId: number) {
  const activeContracts = await prisma.candidateContract.findMany({
    where: {
      candidateId,
      status: {
        in: ['GERADO', 'ASSINADO'],
      },
    },
    select: {
      status: true,
      signedFileOriginalName: true,
      signedFileStoragePath: true,
    },
  })

  let nextStatus = 'APROVADO_NA_ENTREVISTA'

  const hasSignedContractWithFile = activeContracts.some(
    (contract) =>
      contract.status === 'ASSINADO'
      && contract.signedFileOriginalName
      && contract.signedFileStoragePath
  )

  if (hasSignedContractWithFile) {
    nextStatus = 'CONTRATO_ASSINADO'
  } else if (activeContracts.some((contract) => contract.status === 'GERADO')) {
    nextStatus = 'ASSINANDO_CONTRATO'
  }

  await prisma.candidate.update({
    where: { id: candidateId },
    data: { status: nextStatus },
  })
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string; contractId: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const candidateParsed = parseId({ id: params.id })
  if ('error' in candidateParsed) return candidateParsed.error

  const contractParsed = parseId({ id: params.contractId })
  if ('error' in contractParsed) return contractParsed.error

  try {
    const validated = await parseAndValidate(request, updateCandidateContractSchema)
    if ('error' in validated) return validated.error

    const existing = await prisma.candidateContract.findFirst({
      where: {
        id: contractParsed.id,
        candidateId: candidateParsed.id,
      },
      include: {
        template: {
          select: { id: true, name: true, type: true, version: true },
        },
      },
    })

    if (!existing) {
      return NextResponse.json(
        { error: 'Contrato do candidato nao encontrado' },
        { status: 404 }
      )
    }

    if (!validated.data.status) {
      return NextResponse.json(
        { error: 'Nenhum dado para atualizar' },
        { status: 400 }
      )
    }

    if (
      validated.data.status === 'ASSINADO'
      && (!existing.signedFileStoragePath || !existing.signedFileOriginalName)
    ) {
      return NextResponse.json(
        { error: 'Envie o arquivo do contrato assinado antes de marcar como assinado' },
        { status: 400 }
      )
    }

    const updated = await prisma.candidateContract.update({
      where: { id: existing.id },
      data: {
        status: validated.data.status,
        signedAt: validated.data.status === 'ASSINADO' ? new Date() : null,
        canceledAt: validated.data.status === 'CANCELADO' ? new Date() : null,
      },
      include: {
        template: {
          select: { id: true, name: true, type: true, version: true },
        },
      },
    })

    await syncCandidateStatusFromContracts(candidateParsed.id)

    return NextResponse.json(serializeCandidateContract(updated))
  } catch (error) {
    console.error('Erro ao atualizar contrato do candidato:', error)
    return NextResponse.json(
      { error: 'Erro ao atualizar contrato do candidato' },
      { status: 500 }
    )
  }
}
