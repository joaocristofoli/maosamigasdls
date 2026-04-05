import { NextRequest, NextResponse } from 'next/server'
import { parseId, requireAuth } from '@/lib/api-utils'
import { prisma } from '@/lib/prisma'
import {
  persistCandidateContractSignedFile,
  readCandidateContractSignedFile,
  removeCandidateContractSignedFile,
} from '@/lib/candidate-contract-files'
import { serializeCandidateContract } from '@/lib/candidate-contracts'

function buildParsedIds(params: { id: string; contractId: string }) {
  const candidateParsed = parseId({ id: params.id })
  if ('error' in candidateParsed) return candidateParsed

  const contractParsed = parseId({ id: params.contractId })
  if ('error' in contractParsed) return contractParsed

  return {
    candidateId: candidateParsed.id,
    contractId: contractParsed.id,
  }
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string; contractId: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsed = buildParsedIds(params)
  if ('error' in parsed) return parsed.error

  try {
    const contract = await prisma.candidateContract.findFirst({
      where: {
        id: parsed.contractId,
        candidateId: parsed.candidateId,
      },
      select: {
        id: true,
        signedFileOriginalName: true,
        signedFileStoragePath: true,
        signedFileMimeType: true,
      },
    })

    if (!contract || !contract.signedFileStoragePath || !contract.signedFileOriginalName) {
      return NextResponse.json(
        { error: 'Arquivo assinado nao encontrado' },
        { status: 404 }
      )
    }

    const fileData = await readCandidateContractSignedFile(contract.signedFileStoragePath)

    return new NextResponse(fileData.buffer, {
      status: 200,
      headers: {
        'Content-Type': contract.signedFileMimeType || 'application/octet-stream',
        'Content-Length': String(fileData.size),
        'Content-Disposition': `attachment; filename="${contract.signedFileOriginalName}"`,
      },
    })
  } catch (error) {
    console.error('Erro ao baixar contrato assinado do candidato:', error)
    return NextResponse.json(
      { error: 'Erro ao baixar contrato assinado do candidato' },
      { status: 500 }
    )
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string; contractId: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsed = buildParsedIds(params)
  if ('error' in parsed) return parsed.error

  try {
    const contract = await prisma.candidateContract.findFirst({
      where: {
        id: parsed.contractId,
        candidateId: parsed.candidateId,
      },
      select: {
        id: true,
        signedFileStoragePath: true,
      },
    })

    if (!contract) {
      return NextResponse.json(
        { error: 'Contrato do candidato nao encontrado' },
        { status: 404 }
      )
    }

    const formData = await request.formData()
    const file = formData.get('file')

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { error: 'Arquivo assinado e obrigatorio' },
        { status: 400 }
      )
    }

    const saved = await persistCandidateContractSignedFile(parsed.candidateId, parsed.contractId, file)

    if (contract.signedFileStoragePath) {
      await removeCandidateContractSignedFile(contract.signedFileStoragePath)
    }

    const updated = await prisma.candidateContract.update({
      where: { id: parsed.contractId },
      data: {
        signedFileOriginalName: saved.originalName,
        signedFileStoragePath: saved.storagePath,
        signedFileMimeType: saved.mimeType,
        signedFileSizeBytes: saved.sizeBytes,
        signedFileUploadedAt: new Date(),
      },
      include: {
        template: {
          select: { id: true, name: true, type: true, version: true },
        },
      },
    })

    return NextResponse.json(serializeCandidateContract(updated), { status: 201 })
  } catch (error) {
    console.error('Erro ao enviar contrato assinado do candidato:', error)
    return NextResponse.json(
      { error: 'Erro ao enviar contrato assinado do candidato' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string; contractId: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsed = buildParsedIds(params)
  if ('error' in parsed) return parsed.error

  try {
    const contract = await prisma.candidateContract.findFirst({
      where: {
        id: parsed.contractId,
        candidateId: parsed.candidateId,
      },
      select: {
        id: true,
        signedFileStoragePath: true,
      },
    })

    if (!contract) {
      return NextResponse.json(
        { error: 'Contrato do candidato nao encontrado' },
        { status: 404 }
      )
    }

    if (contract.signedFileStoragePath) {
      await removeCandidateContractSignedFile(contract.signedFileStoragePath)
    }

    await prisma.candidateContract.update({
      where: { id: parsed.contractId },
      data: {
        signedFileOriginalName: null,
        signedFileStoragePath: null,
        signedFileMimeType: null,
        signedFileSizeBytes: null,
        signedFileUploadedAt: null,
      },
    })

    return NextResponse.json({ message: 'Arquivo do contrato removido com sucesso' })
  } catch (error) {
    console.error('Erro ao remover contrato assinado do candidato:', error)
    return NextResponse.json(
      { error: 'Erro ao remover contrato assinado do candidato' },
      { status: 500 }
    )
  }
}
