import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import {
  serializeCandidateQuizAttempt,
  buildCandidateQuizPublicQuestions,
  gradeCandidateQuizAttempt,
} from '@/lib/candidate-quiz'

const TYPE_LABELS: Record<string, string> = {
  CUIDADOR: 'Cuidador(a)',
  TECNICO_ENFERMAGEM: 'Técnico(a) de Enfermagem',
  ENFERMEIRO: 'Enfermeiro(a)'
}

function getCompletedResponse(attemptRaw: any) {
  const serialized = serializeCandidateQuizAttempt(attemptRaw)
  return {
    state: 'completed',
    candidateName: attemptRaw.candidate.fullName,
    professionalType: attemptRaw.professionalType,
    professionalTypeLabel: TYPE_LABELS[attemptRaw.professionalType] || attemptRaw.professionalType,
    quizAttempt: serialized,
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const params = await context.params
  const { token } = params

  try {
    const attempt = await prisma.candidateQuizAttempt.findUnique({
      where: { token },
      include: { candidate: true },
    })

    if (!attempt) {
      return NextResponse.json({ error: 'Link de quiz nao encontrado' }, { status: 404 })
    }

    if (attempt.status === 'COMPLETED') {
      return NextResponse.json(getCompletedResponse(attempt))
    }

    if (attempt.status === 'EXPIRED') {
      return NextResponse.json(
        { error: 'Este link do quiz expirou. Solicite um novo envio ao recrutamento.' },
        { status: 410 }
      )
    }

    if (attempt.candidate.status !== 'QUIZ_ENVIADO') {
      return NextResponse.json(
        { error: 'Este quiz nao esta mais disponivel para resposta.' },
        { status: 409 }
      )
    }

    const currentAttempt =
      attempt.status === 'SENT'
        ? await prisma.candidateQuizAttempt.update({
            where: { id: attempt.id },
            data: { status: 'STARTED', startedAt: attempt.startedAt || new Date() },
            include: { candidate: true },
          })
        : attempt

    const serialized = serializeCandidateQuizAttempt(currentAttempt)

    return NextResponse.json({
      state: 'active',
      candidateName: currentAttempt.candidate.fullName,
      professionalType: currentAttempt.professionalType,
      professionalTypeLabel: TYPE_LABELS[currentAttempt.professionalType] || currentAttempt.professionalType,
      quizAttempt: serialized,
      questions: buildCandidateQuizPublicQuestions(currentAttempt),
    })
  } catch (error) {
    console.error('Erro ao carregar quiz do candidato:', error)
    return NextResponse.json(
      { error: 'Erro ao carregar quiz do candidato' },
      { status: 500 }
    )
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const params = await context.params
  const { token } = params

  try {
    const body = await request.json()
    const answers = body?.answers

    if (!answers || !Array.isArray(answers)) {
      return NextResponse.json({ error: 'Dados invalidos' }, { status: 400 })
    }

    const attempt = await prisma.candidateQuizAttempt.findUnique({
      where: { token },
      include: { candidate: true },
    })

    if (!attempt) {
      return NextResponse.json({ error: 'Link de quiz nao encontrado' }, { status: 404 })
    }

    if (attempt.status === 'COMPLETED') {
      return NextResponse.json(getCompletedResponse(attempt), { status: 409 })
    }

    if (attempt.status === 'EXPIRED') {
      return NextResponse.json(
        { error: 'Este link do quiz expirou. Solicite um novo envio ao recrutamento.' },
        { status: 410 }
      )
    }

    if (attempt.candidate.status !== 'QUIZ_ENVIADO') {
      return NextResponse.json(
        { error: 'Este quiz nao esta mais disponivel para resposta.' },
        { status: 409 }
      )
    }

    const submittedQuestionKeys = answers.map((a: any) => a.questionKey)
    if (new Set(submittedQuestionKeys).size !== answers.length) {
      return NextResponse.json(
        { error: 'Ha perguntas respondidas mais de uma vez' },
        { status: 400 }
      )
    }

    const serialized = serializeCandidateQuizAttempt(attempt)

    if (
      serialized.questionOrder.length !== answers.length ||
      !serialized.questionOrder.every((key) => submittedQuestionKeys.includes(key))
    ) {
      return NextResponse.json(
        { error: 'As respostas enviadas nao correspondem ao quiz esperado' },
        { status: 400 }
      )
    }

    const graded = gradeCandidateQuizAttempt({
      professionalType: attempt.professionalType,
      questionOrder: serialized.questionOrder,
      answers,
    })

    if (!graded) {
      return NextResponse.json({ error: 'Nao foi possivel corrigir este quiz' }, { status: 400 })
    }

    const updatedAttempt = await prisma.$transaction(async (tx) => {
      await tx.candidateQuizAnswer.deleteMany({
        where: { attemptId: attempt.id },
      })

      await tx.candidateQuizAnswer.createMany({
        data: graded.answers.map((ans) => ({
          attemptId: attempt.id,
          questionKey: ans.questionKey,
          prompt: ans.prompt,
          selectedOptionKey: ans.selectedOptionKey,
          selectedOptionText: ans.selectedOptionText,
          correctOptionKey: ans.correctOptionKey,
          correctOptionText: ans.correctOptionText,
          isCorrect: ans.isCorrect,
          explanation: ans.explanation,
        })),
      })

      const attemptCompleted = await tx.candidateQuizAttempt.update({
        where: { id: attempt.id },
        data: {
          status: 'COMPLETED',
          completedAt: new Date(),
          correctCount: graded.correctCount,
          totalQuestions: graded.totalQuestions,
          percentage: graded.percentage,
          passed: graded.passed,
        },
        include: { candidate: true },
      })

      await tx.candidate.update({
        where: { id: attempt.candidateId },
        data: {
          status: graded.passed ? 'APROVADO_NO_QUIZ' : 'REPROVADO_NO_QUIZ',
        },
      })

      return attemptCompleted
    })

    return NextResponse.json({
      state: 'completed',
      candidateName: updatedAttempt.candidate.fullName,
      professionalType: updatedAttempt.professionalType,
      professionalTypeLabel: TYPE_LABELS[updatedAttempt.professionalType] || updatedAttempt.professionalType,
      quizAttempt: serializeCandidateQuizAttempt(updatedAttempt),
      result: {
        correctCount: graded.correctCount,
        totalQuestions: graded.totalQuestions,
        percentage: graded.percentage,
        passed: graded.passed,
      },
    })
  } catch (error) {
    console.error('Erro ao enviar quiz do candidato:', error)
    return NextResponse.json(
      { error: 'Erro ao enviar quiz do candidato' },
      { status: 500 }
    )
  }
}
