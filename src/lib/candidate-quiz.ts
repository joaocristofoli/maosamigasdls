import { getQuizQuestionsForProfessionalType, type CandidateQuizOption, type CandidateQuizQuestion } from '@/lib/candidate-quiz-bank'

export type CandidateQuizAttemptStatus = 'SENT' | 'STARTED' | 'COMPLETED' | 'EXPIRED'

export interface CandidateQuizAttemptRecordLike {
  id?: number
  candidateId?: number
  professionalType?: string
  token?: string
  status?: string
  questionOrder?: string | string[]
  optionOrder?: string | Record<string, CandidateQuizOption['key'][]>
  sentAt?: string | Date
  startedAt?: string | Date | null
  completedAt?: string | Date | null
  expiredAt?: string | Date | null
  correctCount?: number | null
  totalQuestions?: number | null
  percentage?: number | null
  passed?: boolean | null
  createdAt?: string | Date
  updatedAt?: string | Date
}

export interface SerializedCandidateQuizAttempt {
  id?: number
  candidateId?: number
  professionalType: string
  token: string
  status: string
  questionOrder: string[]
  optionOrder: Record<string, CandidateQuizOption['key'][]>
  sentAt?: string | Date
  startedAt?: string | Date | null
  completedAt?: string | Date | null
  expiredAt?: string | Date | null
  correctCount: number | null
  totalQuestions: number
  percentage: number | null
  passed: boolean | null
  createdAt?: string | Date
  updatedAt?: string | Date
}

export interface CandidateQuizAnswerInput {
  questionKey: string
  selectedOptionKey: CandidateQuizOption['key']
}

export interface CandidateQuizGradeAnswer {
  questionKey: string
  prompt: string
  selectedOptionKey: CandidateQuizOption['key']
  selectedOptionText: string
  correctOptionKey: CandidateQuizOption['key']
  correctOptionText: string
  isCorrect: boolean
  explanation: string
}

function shuffle<T>(items: T[]) {
  const next = [...items]
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    ;[next[index], next[swapIndex]] = [next[swapIndex], next[index]]
  }
  return next
}

function parseQuestionOrder(raw?: string | string[] | null) {
  if (Array.isArray(raw)) {
    return raw.map(String)
  }

  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed.map(String) : []
    } catch {
      return []
    }
  }

  return []
}

function parseOptionOrder(raw?: string | Record<string, CandidateQuizOption['key'][]> | null) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw
  }

  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, CandidateQuizOption['key'][]>
      }
    } catch {
      return {}
    }
  }

  return {}
}

export function serializeCandidateQuizAttempt(
  attempt: CandidateQuizAttemptRecordLike
): SerializedCandidateQuizAttempt {
  return {
    id: attempt.id,
    candidateId: attempt.candidateId,
    professionalType: attempt.professionalType || '',
    token: attempt.token || '',
    status: attempt.status || 'SENT',
    questionOrder: parseQuestionOrder(attempt.questionOrder),
    optionOrder: parseOptionOrder(attempt.optionOrder),
    sentAt: attempt.sentAt,
    startedAt: attempt.startedAt || null,
    completedAt: attempt.completedAt || null,
    expiredAt: attempt.expiredAt || null,
    correctCount: attempt.correctCount ?? null,
    totalQuestions: attempt.totalQuestions ?? 10,
    percentage: attempt.percentage ?? null,
    passed: attempt.passed ?? null,
    createdAt: attempt.createdAt,
    updatedAt: attempt.updatedAt,
  }
}

export function createCandidateQuizAttemptPayload(professionalType: string) {
  const questions = getQuizQuestionsForProfessionalType(professionalType)
  if (!questions) {
    return null
  }

  const shuffledQuestions = shuffle(questions)
  const questionOrder = shuffledQuestions.map((question) => question.key)
  const optionOrder = Object.fromEntries(
    shuffledQuestions.map((question) => [
      question.key,
      shuffle(question.options).map((option) => option.key),
    ])
  )

  return {
    token: crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '').slice(0, 8),
    professionalType,
    questionOrder: JSON.stringify(questionOrder),
    optionOrder: JSON.stringify(optionOrder),
    totalQuestions: questions.length,
  }
}

function findQuestionByKey(professionalType: string, questionKey: string) {
  const questions = getQuizQuestionsForProfessionalType(professionalType)
  if (!questions) return null
  return questions.find((question) => question.key === questionKey) || null
}

export function buildCandidateQuizPublicQuestions(attempt: CandidateQuizAttemptRecordLike) {
  const serialized = serializeCandidateQuizAttempt(attempt)
  const questions = getQuizQuestionsForProfessionalType(serialized.professionalType)
  if (!questions) {
    return []
  }

  const questionMap = new Map(questions.map((question) => [question.key, question]))

  return serialized.questionOrder
    .map((questionKey) => questionMap.get(questionKey))
    .filter((question): question is CandidateQuizQuestion => Boolean(question))
    .map((question) => {
      const optionOrder = serialized.optionOrder[question.key] || question.options.map((option) => option.key)
      const optionMap = new Map(question.options.map((option) => [option.key, option]))

      return {
        key: question.key,
        prompt: question.prompt,
        explanation: question.explanation,
        correctOptionKey: question.correctOptionKey,
        options: optionOrder
          .map((optionKey) => optionMap.get(optionKey))
          .filter((option): option is CandidateQuizOption => Boolean(option)),
      }
    })
}

export function gradeCandidateQuizAttempt(input: {
  professionalType: string
  questionOrder: string[]
  answers: CandidateQuizAnswerInput[]
}) {
  const questions = getQuizQuestionsForProfessionalType(input.professionalType)
  if (!questions) {
    return null
  }

  const orderedQuestions = input.questionOrder
    .map((questionKey) => findQuestionByKey(input.professionalType, questionKey))
    .filter((question): question is CandidateQuizQuestion => Boolean(question))

  if (orderedQuestions.length !== questions.length) {
    return null
  }

  const answersByQuestion = new Map(input.answers.map((answer) => [answer.questionKey, answer.selectedOptionKey]))
  const gradeAnswers: CandidateQuizGradeAnswer[] = orderedQuestions.map((question) => {
    const selectedOptionKey = answersByQuestion.get(question.key)
    if (!selectedOptionKey) {
      throw new Error(`Resposta ausente para ${question.key}`)
    }

    const selectedOption = question.options.find((option) => option.key === selectedOptionKey)
    if (!selectedOption) {
      throw new Error(`Alternativa inválida para ${question.key}`)
    }

    const correctOption = question.options.find((option) => option.key === question.correctOptionKey)
    if (!correctOption) {
      throw new Error(`Questão sem alternativa correta configurada: ${question.key}`)
    }

    return {
      questionKey: question.key,
      prompt: question.prompt,
      selectedOptionKey,
      selectedOptionText: selectedOption.text,
      correctOptionKey: correctOption.key,
      correctOptionText: correctOption.text,
      isCorrect: selectedOptionKey === question.correctOptionKey,
      explanation: question.explanation,
    }
  })

  const correctCount = gradeAnswers.filter((answer) => answer.isCorrect).length
  const totalQuestions = gradeAnswers.length
  const percentage = Math.round((correctCount / totalQuestions) * 10000) / 100
  const passed = correctCount >= 7

  return {
    answers: gradeAnswers,
    correctCount,
    totalQuestions,
    percentage,
    passed,
  }
}

export function getLatestCandidateQuizAttempt<T extends CandidateQuizAttemptRecordLike>(attempts: T[] | null | undefined) {
  if (!attempts || attempts.length === 0) return null
  return [...attempts].sort((left, right) => {
    const leftDate = new Date(left.createdAt || left.sentAt || 0).getTime()
    const rightDate = new Date(right.createdAt || right.sentAt || 0).getTime()
    return rightDate - leftDate
  })[0]
}

export function canGenerateCandidateQuiz(candidate: {
  professionalType: string
  status: string
}) {
  if (!getQuizQuestionsForProfessionalType(candidate.professionalType)) {
    return false
  }

  return ['NOVO', 'QUIZ_ENVIADO', 'REPROVADO_NO_QUIZ'].includes(candidate.status)
}

export function canMoveCandidateToInterview(candidate: {
  status: string
}, latestAttempt?: CandidateQuizAttemptRecordLike | null) {
  const serialized = latestAttempt ? serializeCandidateQuizAttempt(latestAttempt) : null
  return candidate.status === 'APROVADO_NO_QUIZ' && Boolean(serialized?.passed)
}

export function canApproveCandidateAfterInterview(candidate: {
  status: string
  professionalType?: string
}, latestAttempt?: CandidateQuizAttemptRecordLike | null) {
  if (candidate.status !== 'EM_ENTREVISTA') {
    return false
  }

  if (!candidate.professionalType || !getQuizQuestionsForProfessionalType(candidate.professionalType)) {
    return false
  }

  const serialized = latestAttempt ? serializeCandidateQuizAttempt(latestAttempt) : null
  return Boolean(serialized?.passed)
}

export function canGenerateCandidateContract(candidate: {
  professionalType: string
  status: string
}, latestAttempt?: CandidateQuizAttemptRecordLike | null) {
  if (!getQuizQuestionsForProfessionalType(candidate.professionalType)) {
    return false
  }

  const serialized = latestAttempt ? serializeCandidateQuizAttempt(latestAttempt) : null
  return candidate.status === 'APROVADO_NA_ENTREVISTA' && Boolean(serialized?.passed)
}

export function canConvertCandidateToProfessional(candidate: {
  professionalType: string
  status: string
}, latestAttempt?: CandidateQuizAttemptRecordLike | null, candidateContracts?: Array<{
  status?: string | null
  signedFileOriginalName?: string | null
  signedFileStoragePath?: string | null
}> | null) {
  if (!getQuizQuestionsForProfessionalType(candidate.professionalType)) {
    return false
  }

  const serialized = latestAttempt ? serializeCandidateQuizAttempt(latestAttempt) : null
  const hasSignedContractFile = Boolean(
    candidateContracts?.some(
      (contract) =>
        contract.status === 'ASSINADO'
        && contract.signedFileOriginalName
        && contract.signedFileStoragePath
    )
  )

  return (
    candidate.status === 'CONTRATO_ASSINADO'
    && Boolean(serialized?.passed)
    && hasSignedContractFile
  )
}

export function getAllowedManualCandidateStatuses(candidate: {
  status: string
  professionalType?: string
}, latestAttempt?: CandidateQuizAttemptRecordLike | null) {
  const allowed = new Set<string>([candidate.status, 'REPROVADO', 'ARQUIVADO'])

  if (canMoveCandidateToInterview(candidate, latestAttempt)) {
    allowed.add('EM_ENTREVISTA')
  }

  if (canApproveCandidateAfterInterview(candidate, latestAttempt)) {
    allowed.add('APROVADO_NA_ENTREVISTA')
  }

  return Array.from(allowed)
}

export function validateCandidateManualStatusTransition(input: {
  currentStatus: string
  nextStatus: string
  professionalType: string
  latestAttempt?: CandidateQuizAttemptRecordLike | null
}) {
  const { currentStatus, nextStatus, professionalType, latestAttempt } = input

  if (currentStatus === nextStatus) {
    return { ok: true as const }
  }

  if (['QUIZ_ENVIADO', 'APROVADO_NO_QUIZ', 'REPROVADO_NO_QUIZ', 'ASSINANDO_CONTRATO', 'CONTRATO_ASSINADO', 'CONVERTIDO_EM_PROFISSIONAL'].includes(nextStatus)) {
    return {
      ok: false as const,
      error: 'Este status é controlado pelo fluxo do quiz, contrato ou conversao e nao pode ser definido manualmente',
    }
  }

  const allowed = getAllowedManualCandidateStatuses(
    { status: currentStatus, professionalType },
    latestAttempt
  )

  if (!allowed.includes(nextStatus)) {
    return {
      ok: false as const,
      error: 'Transição de status inválida para o fluxo atual do candidato',
    }
  }

  if (nextStatus === 'APROVADO_NA_ENTREVISTA' && !canApproveCandidateAfterInterview({ professionalType, status: currentStatus }, latestAttempt)) {
    return {
      ok: false as const,
      error: 'Só é possível aprovar na entrevista quando o candidato já tiver sido aprovado no quiz',
    }
  }

  return { ok: true as const }
}
