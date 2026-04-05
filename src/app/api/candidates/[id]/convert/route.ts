import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth } from '@/lib/api-utils'
import { buildProfessionalCreateDataFromCandidate } from '@/lib/candidate-conversion'
import { serializeProfessional } from '@/lib/professional-domain'
import { canConvertCandidateToProfessional, getLatestCandidateQuizAttempt, serializeCandidateQuizAttempt } from '@/lib/candidate-quiz'
import { readCandidateContractSignedFile, removeCandidateContractSignedFile } from '@/lib/candidate-contract-files'
import { persistProfessionalDocumentFromBuffer, removeProfessionalDocument } from '@/lib/professional-documents'

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const idRaw = Number(params.id)

  if (isNaN(idRaw) || !Number.isInteger(idRaw) || idRaw <= 0) {
    return NextResponse.json({ error: 'ID invalido' }, { status: 400 })
  }

  try {
    const candidate = await prisma.candidate.findUnique({
      where: { id: idRaw },
      include: {
        quizAttempts: {
          orderBy: { createdAt: 'desc' },
        },
        candidateContracts: {
          orderBy: { generatedAt: 'desc' },
        },
      },
    })

    if (!candidate) {
      return NextResponse.json({ error: 'Candidato nao encontrado' }, { status: 404 })
    }

    if (!['CUIDADOR', 'TECNICO_ENFERMAGEM', 'ENFERMEIRO'].includes(candidate.professionalType)) {
      return NextResponse.json(
        { error: 'Este tipo de candidato nao pode ser convertido diretamente em profissional' },
        { status: 400 }
      )
    }

    const latestQuizAttempt = getLatestCandidateQuizAttempt(
      candidate.quizAttempts.map(serializeCandidateQuizAttempt)
    )

    if (!canConvertCandidateToProfessional(candidate, latestQuizAttempt, candidate.candidateContracts)) {
      return NextResponse.json(
        { error: 'O candidato so pode ser convertido depois de aprovado no quiz, aprovado na entrevista e com contrato assinado' },
        { status: 400 }
      )
    }

    const duplicate = await prisma.professional.findFirst({
      where: {
        OR: [{ cpf: candidate.cpf }, { phone: candidate.phone }, { email: candidate.email }],
      },
    })

    if (duplicate) {
      if (duplicate.cpf === candidate.cpf) {
        return NextResponse.json({ error: 'Ja existe um profissional com este CPF' }, { status: 409 })
      }
      if (duplicate.phone === candidate.phone) {
        return NextResponse.json({ error: 'Ja existe um profissional com este telefone' }, { status: 409 })
      }
      return NextResponse.json({ error: 'Ja existe um profissional com este email' }, { status: 409 })
    }

    const professionalData = buildProfessionalCreateDataFromCandidate({
      fullName: candidate.fullName,
      professionalType: candidate.professionalType,
      cpf: candidate.cpf,
      phone: candidate.phone,
      email: candidate.email,
      professionalRegistration: candidate.professionalRegistration,
      city: candidate.city,
      neighborhoods: candidate.neighborhoods,
      weeklyAvailability: candidate.weeklyAvailability,
      preferredHours: candidate.preferredHours,
      avoidHours: candidate.avoidHours,
      unavailableDates: candidate.unavailableDates,
      notes: candidate.notes,
      interviewDate: candidate.interviewDate,
      interviewNotes: candidate.interviewNotes,
      interviewData: candidate.interviewData,
    })

    const signedContractsWithFile = candidate.candidateContracts.filter(
      (contract) =>
        contract.status === 'ASSINADO'
        && contract.signedFileStoragePath
        && contract.signedFileOriginalName
    )

    if (signedContractsWithFile.length === 0) {
      return NextResponse.json(
        { error: 'E obrigatorio enviar o arquivo do contrato assinado antes da conversao' },
        { status: 400 }
      )
    }

    const createdProfessional = await prisma.professional.create({ data: professionalData })
    const copiedProfessionalDocumentPaths: string[] = []

    try {
      for (const contract of signedContractsWithFile) {
        const fileData = await readCandidateContractSignedFile(contract.signedFileStoragePath!)
        const saved = await persistProfessionalDocumentFromBuffer({
          professionalId: createdProfessional.id,
          originalName: contract.signedFileOriginalName!,
          mimeType: contract.signedFileMimeType || 'application/octet-stream',
          buffer: fileData.buffer,
        })
        copiedProfessionalDocumentPaths.push(saved.storagePath)

        await prisma.professionalDocument.create({
          data: {
            professionalId: createdProfessional.id,
            kind: 'SIGNED_CONTRACT',
            originalName: saved.originalName,
            storagePath: saved.storagePath,
            mimeType: saved.mimeType,
            sizeBytes: saved.sizeBytes,
            description: `Contrato profissional assinado importado do candidato (contrato #${contract.id})`,
          },
        })
      }

      await prisma.candidate.delete({ where: { id: candidate.id } })

      for (const contract of signedContractsWithFile) {
        await removeCandidateContractSignedFile(contract.signedFileStoragePath!)
      }
    } catch (error) {
      for (const path of copiedProfessionalDocumentPaths) {
        await removeProfessionalDocument(path)
      }

      await prisma.professionalDocument.deleteMany({
        where: { professionalId: createdProfessional.id },
      })
      await prisma.professional.delete({
        where: { id: createdProfessional.id },
      })
      throw error
    }

    return NextResponse.json({
      message: 'Candidato convertido em profissional com sucesso',
      professional: serializeProfessional(createdProfessional),
    })
  } catch (error) {
    console.error('Erro ao converter candidato em profissional:', error)
    return NextResponse.json(
      { error: 'Erro ao converter candidato em profissional' },
      { status: 500 }
    )
  }
}
