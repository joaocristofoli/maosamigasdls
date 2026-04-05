import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth } from '@/lib/api-utils'
import { createCandidateQuizAttemptPayload, serializeCandidateQuizAttempt } from '@/lib/candidate-quiz'
import { getQuizQuestionsForProfessionalType } from '@/lib/candidate-quiz-bank'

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
      },
    })

    if (!candidate) {
      return NextResponse.json({ error: 'Candidato nao encontrado' }, { status: 404 })
    }

    const hasQuizBank = Boolean(getQuizQuestionsForProfessionalType(candidate.professionalType))
    if (!hasQuizBank) {
      return NextResponse.json(
        { error: 'Nao existe quiz definido para o tipo deste candidato' },
        { status: 400 }
      )
    }

    if (!['APROVADO', 'NOVO', 'EM_AVALIACAO', 'ENTREVISTA_AGENDADA', 'ENTREVISTA_REAGENDADA', 'ENTREVISTADO', 'QUIZ_ENVIADO', 'REPROVADO_NO_QUIZ'].includes(candidate.status)) {
      return NextResponse.json(
        { error: 'O candidato nao esta em um status valido para receber ou reenviar o quiz' },
        { status: 400 }
      )
    }

    const quizPayload = createCandidateQuizAttemptPayload(candidate.professionalType)
    if (!quizPayload) {
      return NextResponse.json(
        { error: 'Nao foi possivel preparar o quiz para este tipo de profissional' },
        { status: 400 }
      )
    }

    const hasPrevious = candidate.quizAttempts.length > 0

    const createdAttempt = await prisma.$transaction(async (tx) => {
      await tx.candidateQuizAttempt.updateMany({
        where: {
          candidateId: candidate.id,
          status: { in: ['SENT', 'STARTED'] },
        },
        data: {
          status: 'EXPIRED',
          expiredAt: new Date(),
        },
      })

      const attempt = await tx.candidateQuizAttempt.create({
        data: {
          candidateId: candidate.id,
          professionalType: candidate.professionalType,
          token: quizPayload.token,
          status: 'SENT',
          questionOrder: quizPayload.questionOrder,
          optionOrder: quizPayload.optionOrder,
          totalQuestions: quizPayload.totalQuestions,
        },
      })

      await tx.candidate.update({
        where: { id: candidate.id },
        data: { status: 'QUIZ_ENVIADO' },
      })

      return attempt
    })

    const serialized = serializeCandidateQuizAttempt(createdAttempt)
    const linkPath = `/quiz/${serialized.token}`

    return NextResponse.json(
      {
        candidateId: candidate.id,
        candidateName: candidate.fullName,
        currentStatus: 'QUIZ_ENVIADO',
        message: hasPrevious ? 'Novo link de quiz gerado com sucesso' : 'Quiz enviado com sucesso',
        linkPath,
        token: serialized.token,
        quizAttempt: serialized,
      },
      { status: 201 }
    )
  } catch (error) {
    console.error('Erro ao preparar geracao de quiz:', error)
    return NextResponse.json(
      { error: 'Erro ao preparar geracao de quiz' },
      { status: 500 }
    )
  }
}
