'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  XCircle,
} from 'lucide-react'
import { ApiError, fetchJson, fetchMutation } from '@/lib/api'

interface QuizOption {
  key: 'a' | 'b' | 'c' | 'd'
  text: string
}

interface QuizQuestion {
  key: string
  prompt: string
  explanation: string
  correctOptionKey: QuizOption['key']
  options: QuizOption[]
}

interface QuizAttemptSummary {
  id: number
  professionalType: string
  status: string
  correctCount: number | null
  totalQuestions: number
  percentage: number | null
  passed: boolean | null
  completedAt?: string | null
}

interface ActiveQuizPayload {
  state: 'active'
  candidateName: string
  professionalType: string
  professionalTypeLabel: string
  quizAttempt: QuizAttemptSummary
  questions: QuizQuestion[]
}

interface CompletedQuizPayload {
  state: 'completed'
  candidateName: string
  professionalType: string
  professionalTypeLabel: string
  quizAttempt: QuizAttemptSummary
  result?: {
    correctCount: number
    totalQuestions: number
    percentage: number
    passed: boolean
  }
}

type QuizPayload = ActiveQuizPayload | CompletedQuizPayload

export default function CandidateQuizPage() {
  const params = useParams<{ token: string }>()
  const token = params.token

  const [data, setData] = useState<QuizPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [answers, setAnswers] = useState<Record<string, QuizOption['key']>>({})
  const [lockedQuestions, setLockedQuestions] = useState<Record<string, boolean>>({})

  useEffect(() => {
    let cancelled = false

    async function loadQuiz() {
      setLoading(true)
      setError('')

      try {
        const response = await fetchJson<QuizPayload>(`/api/candidate-quizzes/${token}`)
        if (!cancelled) {
          setData(response)
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : 'Erro ao carregar quiz')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    if (token) {
      loadQuiz()
    }

    return () => {
      cancelled = true
    }
  }, [token])

  const activeQuestions = data?.state === 'active' ? data.questions : []
  const answeredCount = useMemo(
    () => Object.keys(answers).length,
    [answers]
  )

  function handleAnswer(questionKey: string, optionKey: QuizOption['key']) {
    if (lockedQuestions[questionKey]) return

    setAnswers((current) => ({
      ...current,
      [questionKey]: optionKey,
    }))
    setLockedQuestions((current) => ({
      ...current,
      [questionKey]: true,
    }))
  }

  async function handleSubmit() {
    if (!data || data.state !== 'active') return
    if (answeredCount !== data.questions.length) {
      setError('Responda as 10 perguntas antes de finalizar o quiz')
      return
    }

    setSubmitting(true)
    setError('')

    try {
      const response = await fetchMutation<CompletedQuizPayload>(`/api/candidate-quizzes/${token}`, 'POST', {
        answers: data.questions.map((question) => ({
          questionKey: question.key,
          selectedOptionKey: answers[question.key],
        })),
      })
      setData(response)
    } catch (submitError) {
      if (submitError instanceof ApiError) {
        setError(submitError.message)
      } else {
        setError('Erro ao concluir quiz')
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-emerald-50 via-white to-teal-50">
        <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
      </div>
    )
  }

  if (error && !data) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-teal-50 px-4 py-12">
        <div className="mx-auto max-w-2xl rounded-3xl border border-red-200 bg-white p-8 shadow-lg">
          <div className="flex items-center gap-3 text-red-700">
            <ShieldAlert className="h-6 w-6" />
            <h1 className="text-xl font-bold">Quiz indisponível</h1>
          </div>
          <p className="mt-4 text-sm leading-relaxed text-slate-600">{error}</p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-teal-700 hover:text-teal-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar ao site
          </Link>
        </div>
      </div>
    )
  }

  if (!data) {
    return null
  }

  if (data.state === 'completed') {
    const result = data.result || {
      correctCount: data.quizAttempt.correctCount || 0,
      totalQuestions: data.quizAttempt.totalQuestions,
      percentage: data.quizAttempt.percentage || 0,
      passed: Boolean(data.quizAttempt.passed),
    }

    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-teal-50 px-4 py-12">
        <div className="mx-auto max-w-2xl rounded-3xl border border-slate-200 bg-white p-8 shadow-xl">
          <div className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${result.passed ? 'bg-emerald-100' : 'bg-rose-100'}`}>
            {result.passed ? (
              <CheckCircle2 className="h-8 w-8 text-emerald-600" />
            ) : (
              <XCircle className="h-8 w-8 text-rose-600" />
            )}
          </div>

          <h1 className="mt-6 text-center text-3xl font-bold text-slate-800">
            Quiz concluído
          </h1>
          <p className="mt-3 text-center text-sm text-slate-500">
            {data.candidateName} · {data.professionalTypeLabel}
          </p>

          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl bg-slate-50 p-4 text-center">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Acertos</div>
              <div className="mt-2 text-3xl font-bold text-slate-800">{result.correctCount}/{result.totalQuestions}</div>
            </div>
            <div className="rounded-2xl bg-slate-50 p-4 text-center">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Percentual</div>
              <div className="mt-2 text-3xl font-bold text-slate-800">{result.percentage}%</div>
            </div>
            <div className={`rounded-2xl p-4 text-center ${result.passed ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
              <div className="text-xs font-semibold uppercase tracking-wide">Resultado</div>
              <div className="mt-2 text-2xl font-bold">{result.passed ? 'Aprovado' : 'Reprovado'}</div>
            </div>
          </div>

          <div className={`mt-8 rounded-2xl border px-5 py-4 text-sm ${result.passed ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}>
            {result.passed
              ? 'Você foi aprovado no quiz. O time administrativo vai conduzir a próxima etapa de entrevista.'
              : 'Seu resultado ficou abaixo do mínimo de 70%. Caso o recrutamento opte por um novo envio, você receberá um novo link.'}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-teal-50 px-4 py-10">
      <div className="mx-auto max-w-4xl">
        <div className="rounded-3xl bg-slate-900 px-6 py-8 text-white shadow-xl sm:px-8">
          <p className="inline-flex rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-emerald-200">
            Quiz de avaliação
          </p>
          <h1 className="mt-4 text-3xl font-bold">{data.professionalTypeLabel}</h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-200">
            {data.candidateName}, responda as 10 perguntas. Cada pergunta fica travada após a sua escolha. A aprovação exige pelo menos 7 acertos.
          </p>
          <div className="mt-6 flex flex-wrap gap-3 text-xs font-medium text-slate-200">
            <span className="rounded-full bg-white/10 px-3 py-1">Perguntas respondidas: {answeredCount}/10</span>
            <span className="rounded-full bg-white/10 px-3 py-1">Nota mínima: 70%</span>
          </div>
        </div>

        {error && (
          <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="mt-8 space-y-6">
          {activeQuestions.map((question, index) => {
            const selectedOptionKey = answers[question.key]
            const answeredWrong = Boolean(selectedOptionKey) && selectedOptionKey !== question.correctOptionKey

            return (
              <div key={question.key} className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex items-start gap-4">
                  <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-teal-100 text-sm font-bold text-teal-700">
                    {index + 1}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-lg font-semibold text-slate-800">{question.prompt}</h2>
                    <div className="mt-5 grid gap-3">
                      {question.options.map((option) => {
                        const selected = selectedOptionKey === option.key

                        return (
                          <button
                            key={option.key}
                            type="button"
                            onClick={() => handleAnswer(question.key, option.key)}
                            disabled={Boolean(lockedQuestions[question.key])}
                            className={`rounded-2xl border px-4 py-3 text-left text-sm transition ${
                              selected
                                ? 'border-teal-500 bg-teal-50 text-teal-900'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                            } ${lockedQuestions[question.key] ? 'cursor-default' : ''}`}
                          >
                            <span className="font-semibold">{option.key.toUpperCase()})</span> {option.text}
                          </button>
                        )
                      })}
                    </div>

                    {answeredWrong && lockedQuestions[question.key] && (
                      <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                        <div className="flex items-center gap-2 font-semibold">
                          <AlertCircle className="h-4 w-4" />
                          Explicação
                        </div>
                        <p className="mt-2 leading-relaxed">{question.explanation}</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        <div className="mt-8 flex justify-end">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Finalizar quiz
          </button>
        </div>
      </div>
    </div>
  )
}
