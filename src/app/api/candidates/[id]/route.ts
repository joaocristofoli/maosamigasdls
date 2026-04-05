import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate, parseId } from '@/lib/api-utils'
import { updateCandidateSchema } from '@/lib/schemas'
import { findIdentityConflict, serializeCandidate } from '@/lib/candidate-domain'
import { parseCandidateInterviewData, serializeCandidateInterviewData } from '@/lib/candidate-interview'
import { serializeCandidateWeeklyAvailability } from '@/lib/candidate-availability'
import { serializeProfessionalAvailabilitySlots } from '@/lib/professional-availability'
import {
  serializeCandidateQuizAttempt,
  getLatestCandidateQuizAttempt,
  getAllowedManualCandidateStatuses,
  canGenerateCandidateQuiz,
  canGenerateCandidateContract,
  canMoveCandidateToInterview,
  canApproveCandidateAfterInterview,
  canConvertCandidateToProfessional,
  validateCandidateManualStatusTransition,
} from '@/lib/candidate-quiz'
import { normalizeCPF, normalizeEmail, normalizePhone } from '@/lib/validation'
import { serializeCandidateContract } from '@/lib/candidate-contracts'

const fieldMap: Record<string, string> = {
  cpf: 'CPF',
  phone: 'telefone',
  email: 'email',
}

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
    const candidate = await prisma.candidate.findUnique({
      where: { id },
      include: {
        quizAttempts: { orderBy: { createdAt: 'desc' } },
        candidateContracts: {
          include: {
            template: { select: { id: true, name: true, type: true, version: true } },
          },
          orderBy: { generatedAt: 'desc' },
        },
      },
    })

    if (!candidate) {
      return NextResponse.json(
        { error: 'Candidato não encontrado' },
        { status: 404 }
      )
    }

    const quizAttempts = candidate.quizAttempts.map(serializeCandidateQuizAttempt)
    const latestQuizAttempt = getLatestCandidateQuizAttempt(quizAttempts)

    return NextResponse.json({
      ...serializeCandidate(candidate),
      interviewData: parseCandidateInterviewData(candidate.interviewData),
      candidateContracts: candidate.candidateContracts.map(serializeCandidateContract),
      quizAttempts,
      latestQuizAttempt,
      allowedManualStatuses: getAllowedManualCandidateStatuses(candidate, latestQuizAttempt),
      canGenerateQuiz: canGenerateCandidateQuiz(candidate),
      canGenerateContract: canGenerateCandidateContract(candidate, latestQuizAttempt),
      canStartInterview: canMoveCandidateToInterview(candidate, latestQuizAttempt),
      canApproveInterview: canApproveCandidateAfterInterview(candidate, latestQuizAttempt),
      canConvertToProfessional: canConvertCandidateToProfessional(candidate, latestQuizAttempt, candidate.candidateContracts),
    })
  } catch (error) {
    console.error('Erro ao buscar candidato:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar candidato' },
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
  const parsedId = parseId(params)
  if ('error' in parsedId) return parsedId.error

  const id = parsedId.id

  try {
    const validated = await parseAndValidate(request, updateCandidateSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data

    const candidate = await prisma.candidate.findUnique({
      where: { id },
      include: {
        quizAttempts: { orderBy: { createdAt: 'desc' } },
        candidateContracts: {
          include: {
            template: { select: { id: true, name: true, type: true, version: true } },
          },
          orderBy: { generatedAt: 'desc' },
        },
      },
    })

    if (!candidate) {
      return NextResponse.json(
        { error: 'Candidato não encontrado' },
        { status: 404 }
      )
    }

    let parsedInterviewDate: Date | null | undefined = undefined
    const nextIdentity = {
      cpf: payload.cpf ?? candidate.cpf,
      phone: payload.phone ?? candidate.phone,
      email: payload.email ?? candidate.email,
    }

    if (payload.status) {
      const transition = validateCandidateManualStatusTransition({
        currentStatus: candidate.status,
        nextStatus: payload.status,
        professionalType: candidate.professionalType,
        latestAttempt: getLatestCandidateQuizAttempt(candidate.quizAttempts)
      })

      if (!transition.ok) {
        return NextResponse.json(
           { error: transition.error },
           { status: 400 }
        )
      }
    }

    if (payload.interviewDate !== undefined) {
      if (payload.interviewDate) {
        const d = new Date(payload.interviewDate)
        if (Number.isNaN(d.getTime())) {
          return NextResponse.json(
            { error: 'Data de entrevista inválida' },
            { status: 400 }
          )
        }
        parsedInterviewDate = d
      } else {
        parsedInterviewDate = null
      }
    }

    if (
      payload.cpf !== undefined
      || payload.phone !== undefined
      || payload.email !== undefined
    ) {
      const [candidates, professionals] = await Promise.all([
        prisma.candidate.findMany({
          select: { id: true, cpf: true, phone: true, email: true },
        }),
        prisma.professional.findMany({
          select: { id: true, cpf: true, phone: true, email: true },
        }),
      ])

      const duplicateCandidate = findIdentityConflict(candidates, nextIdentity, {
        excludeId: candidate.id,
      })

      if (duplicateCandidate) {
        const fieldName = fieldMap[duplicateCandidate.field] || duplicateCandidate.field
        return NextResponse.json(
          { error: `Ja existe um candidato com este ${fieldName} no banco de talentos` },
          { status: 409 }
        )
      }

      const duplicateProfessional = findIdentityConflict(professionals, nextIdentity)
      if (duplicateProfessional) {
        const fieldName = fieldMap[duplicateProfessional.field] || duplicateProfessional.field
        return NextResponse.json(
          { error: `Ja existe um profissional com este ${fieldName}` },
          { status: 409 }
        )
      }
    }

    const updated = await prisma.candidate.update({
      where: { id },
      data: {
        fullName: payload.fullName !== undefined ? payload.fullName.trim() : candidate.fullName,
        cpf: payload.cpf !== undefined ? normalizeCPF(payload.cpf) : candidate.cpf,
        phone: payload.phone !== undefined ? normalizePhone(payload.phone) : candidate.phone,
        email: payload.email !== undefined ? normalizeEmail(payload.email) : candidate.email,
        professionalRegistration: payload.professionalRegistration !== undefined
          ? payload.professionalRegistration?.trim() || null
          : candidate.professionalRegistration,
        weeklyAvailability: payload.weeklyAvailability !== undefined
          ? serializeCandidateWeeklyAvailability(payload.weeklyAvailability)
          : candidate.weeklyAvailability,
        preferredHours: payload.preferredHours !== undefined
          ? (payload.preferredHours.length > 0
            ? serializeProfessionalAvailabilitySlots(payload.preferredHours)
            : null)
          : candidate.preferredHours,
        avoidHours: payload.avoidHours !== undefined
          ? (payload.avoidHours.length > 0
            ? serializeProfessionalAvailabilitySlots(payload.avoidHours)
            : null)
          : candidate.avoidHours,
        unavailableDates: payload.unavailableDates !== undefined
          ? (payload.unavailableDates.length > 0
            ? JSON.stringify(
              Array.from(
                new Set(
                  payload.unavailableDates
                    .map((item) => item.trim())
                    .filter(Boolean)
                )
              ).sort()
            )
            : null)
          : candidate.unavailableDates,
        status: payload.status ?? candidate.status,
        notes: payload.notes !== undefined ? payload.notes?.trim() || null : candidate.notes,
        interviewDate: parsedInterviewDate !== undefined ? parsedInterviewDate : candidate.interviewDate,
        interviewNotes: payload.interviewNotes !== undefined ? payload.interviewNotes?.trim() || null : candidate.interviewNotes,
        interviewData: payload.interviewData !== undefined
          ? serializeCandidateInterviewData(payload.interviewData)
          : candidate.interviewData,
      },
      include: {
        quizAttempts: { orderBy: { createdAt: 'desc' } },
        candidateContracts: {
          include: {
            template: { select: { id: true, name: true, type: true, version: true } },
          },
          orderBy: { generatedAt: 'desc' },
        },
      },
    })

    const quizAttempts = updated.quizAttempts.map(serializeCandidateQuizAttempt)
    const latestQuizAttempt = getLatestCandidateQuizAttempt(quizAttempts)

    return NextResponse.json({
      ...serializeCandidate(updated),
      interviewData: parseCandidateInterviewData(updated.interviewData),
      candidateContracts: updated.candidateContracts.map(serializeCandidateContract),
      quizAttempts,
      latestQuizAttempt,
      allowedManualStatuses: getAllowedManualCandidateStatuses(updated, latestQuizAttempt),
      canGenerateQuiz: canGenerateCandidateQuiz(updated),
      canGenerateContract: canGenerateCandidateContract(updated, latestQuizAttempt),
      canStartInterview: canMoveCandidateToInterview(updated, latestQuizAttempt),
      canApproveInterview: canApproveCandidateAfterInterview(updated, latestQuizAttempt),
      canConvertToProfessional: canConvertCandidateToProfessional(updated, latestQuizAttempt, updated.candidateContracts),
    })
  } catch (error) {
    console.error('Erro ao atualizar candidato:', error)
    return NextResponse.json(
      { error: 'Erro ao atualizar candidato' },
      { status: 500 }
    )
  }
}
