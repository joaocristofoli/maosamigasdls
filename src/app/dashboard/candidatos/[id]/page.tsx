'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import {
  ArrowLeft,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  FileQuestion,
  MessageCircle,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Save,
  ShieldAlert,
  Trash2,
  UserCheck,
  Upload,
  XCircle,
} from 'lucide-react'
import { ApiError, fetchFormData, fetchJson, fetchMutation } from '@/lib/api'
import { useToast } from '@/components/Toast'
import CandidateWeeklyAvailabilityEditor from '@/components/CandidateWeeklyAvailabilityEditor'
import WeeklyTimeSlotsEditor, { type WeeklyTimeSlot } from '@/components/WeeklyTimeSlotsEditor'
import UnavailableDatesEditor from '@/components/UnavailableDatesEditor'
import {
  CANDIDATE_PROFESSIONAL_TYPE_LABELS,
  CANDIDATE_SOURCE_LABELS,
  CANDIDATE_STATUS_COLORS,
  CANDIDATE_STATUS_LABELS,
  CANDIDATE_STATUS_OPTIONS,
  CANDIDATE_TYPE_COLORS,
  type SerializedCandidate,
} from '@/lib/candidate-domain'
import {
  createDefaultWeeklyAvailability,
  summarizeCandidateWeeklyAvailability,
  type CandidateAvailabilityDay,
} from '@/lib/candidate-availability'
import { renderTemplatePdf } from '@/lib/template-pdf'
import { renderContractPdf } from '@/lib/contract-pdf'

interface QuizAttempt {
  id: number
  candidateId: number
  professionalType: string
  token: string
  status: string
  sentAt: string
  startedAt: string | null
  completedAt: string | null
  expiredAt: string | null
  correctCount: number | null
  totalQuestions: number
  percentage: number | null
  passed: boolean | null
}

interface Candidate extends SerializedCandidate {
  id: number
  createdAt: string
  updatedAt: string
  interviewDate: string | null
  interviewNotes: string | null
  candidateContracts: CandidateContract[]
  quizAttempts: QuizAttempt[]
  latestQuizAttempt: QuizAttempt | null
  allowedManualStatuses: string[]
  canGenerateQuiz: boolean
  canGenerateContract: boolean
  canStartInterview: boolean
  canApproveInterview: boolean
  canConvertToProfessional: boolean
}

interface CandidateContract {
  id: number
  candidateId: number
  templateId: number
  content: string
  status: string
  signatureDate: string | null
  signatureLocation: string | null
  signedFileOriginalName: string | null
  signedFileMimeType: string | null
  signedFileSizeBytes: number | null
  signedFileUploadedAt: string | null
  signedFileDownloadUrl: string | null
  generatedAt: string
  signedAt: string | null
  canceledAt: string | null
  template: {
    id: number
    name: string
    type: string
    version: number
  } | null
}

const QUIZ_ATTEMPT_STATUS_LABELS: Record<string, string> = {
  SENT: 'Enviado',
  STARTED: 'Em andamento',
  COMPLETED: 'Concluído',
  EXPIRED: 'Expirado',
}

const QUIZ_ATTEMPT_STATUS_COLORS: Record<string, string> = {
  SENT: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200',
  STARTED: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  EXPIRED: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200',
}

const CANDIDATE_CONTRACT_STATUS_LABELS: Record<string, string> = {
  GERADO: 'Gerado',
  ASSINADO: 'Assinado',
  CANCELADO: 'Cancelado',
}

const CANDIDATE_CONTRACT_STATUS_COLORS: Record<string, string> = {
  GERADO: 'bg-violet-50 text-violet-700 ring-1 ring-violet-200',
  ASSINADO: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  CANCELADO: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
}

export default function CandidateDetailPage() {
  const { data: session, status } = useSession()
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const candidateId = Number(params.id)
  const { showToast } = useToast()

  const [candidate, setCandidate] = useState<Candidate | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [statusValue, setStatusValue] = useState('NOVO')
  const [notesValue, setNotesValue] = useState('')
  const [interviewDateValue, setInterviewDateValue] = useState('')
  const [interviewNotesValue, setInterviewNotesValue] = useState('')
  const [weeklyAvailability, setWeeklyAvailability] = useState<CandidateAvailabilityDay[]>(
    createDefaultWeeklyAvailability()
  )
  const [preferredHours, setPreferredHours] = useState<WeeklyTimeSlot[]>([])
  const [avoidHours, setAvoidHours] = useState<WeeklyTimeSlot[]>([])
  const [unavailableDates, setUnavailableDates] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [preparingQuiz, setPreparingQuiz] = useState(false)
  const [generatingContract, setGeneratingContract] = useState(false)
  const [updatingContractId, setUpdatingContractId] = useState<number | null>(null)
  const [uploadingSignedContractId, setUploadingSignedContractId] = useState<number | null>(null)
  const [signedContractFiles, setSignedContractFiles] = useState<Record<number, File | null>>({})
  const [selectedContractContent, setSelectedContractContent] = useState<string>('')
  const [converting, setConverting] = useState(false)

  const loadCandidate = useCallback(async () => {
    if (!Number.isInteger(candidateId) || candidateId <= 0) {
      setError('ID de candidato inválido')
      setLoading(false)
      return
    }

    setLoading(true)
    setError('')

    try {
      const data = await fetchJson<Candidate>(`/api/candidates/${candidateId}`)
      setCandidate(data)
      setStatusValue(data.status)
      setNotesValue(data.notes || '')
      setInterviewDateValue(
        data.interviewDate ? new Date(data.interviewDate).toISOString().slice(0, 16) : ''
      )
      setInterviewNotesValue(data.interviewNotes || '')
      setWeeklyAvailability(data.weeklyAvailability || createDefaultWeeklyAvailability())
      setPreferredHours(data.preferredHours || [])
      setAvoidHours(data.avoidHours || [])
      setUnavailableDates(data.unavailableDates || [])
    } catch (loadError: any) {
      setError(loadError.message || 'Erro ao carregar candidato')
    } finally {
      setLoading(false)
    }
  }, [candidateId])

  useEffect(() => {
    loadCandidate()
  }, [loadCandidate])

  function buildCandidateUpdatePayload(nextStatus?: string) {
    return {
      status: nextStatus ?? statusValue,
      notes: notesValue,
      interviewDate: interviewDateValue,
      interviewNotes: interviewNotesValue,
      weeklyAvailability,
      preferredHours,
      avoidHours,
      unavailableDates,
    }
  }

  async function handleSave() {
    if (!candidate) return

    setSaving(true)
    try {
      const updated = await fetchMutation<Candidate>(
        `/api/candidates/${candidate.id}`,
        'PUT',
        buildCandidateUpdatePayload()
      )
      setCandidate(updated)
      setStatusValue(updated.status)
      setNotesValue(updated.notes || '')
      setInterviewDateValue(
        updated.interviewDate ? new Date(updated.interviewDate).toISOString().slice(0, 16) : ''
      )
      setInterviewNotesValue(updated.interviewNotes || '')
      setWeeklyAvailability(updated.weeklyAvailability || createDefaultWeeklyAvailability())
      setPreferredHours(updated.preferredHours || [])
      setAvoidHours(updated.avoidHours || [])
      setUnavailableDates(updated.unavailableDates || [])
      showToast('Candidato atualizado com sucesso')
    } catch (saveError: any) {
      showToast(saveError.message || 'Erro ao atualizar candidato', 'error')
    } finally {
      setSaving(false)
    }
  }

  async function handlePrepareQuiz() {
    if (!candidate) return

    setPreparingQuiz(true)
    try {
      const response = await fetchMutation<{ message: string; linkPath: string }>(
        `/api/candidates/${candidate.id}/generate-quiz`,
        'POST'
      )
      await loadCandidate()
      showToast(response.message, 'success')
      if (typeof window !== 'undefined' && response.linkPath) {
        await navigator.clipboard.writeText(`${window.location.origin}${response.linkPath}`)
        showToast('Link do quiz copiado para a área de transferência', 'info')
      }
    } catch (quizError) {
      if (quizError instanceof ApiError) {
        showToast(quizError.message, 'error')
      } else {
        showToast('Erro ao preparar geração de quiz', 'error')
      }
    } finally {
      setPreparingQuiz(false)
    }
  }

  async function handleQuickStatus(status: string) {
    if (!candidate) return

    setSaving(true)
    try {
      const updated = await fetchMutation<Candidate>(
        `/api/candidates/${candidate.id}`,
        'PUT',
        buildCandidateUpdatePayload(status)
      )
      setCandidate(updated)
      setStatusValue(updated.status)
      setWeeklyAvailability(updated.weeklyAvailability || createDefaultWeeklyAvailability())
      setPreferredHours(updated.preferredHours || [])
      setAvoidHours(updated.avoidHours || [])
      setUnavailableDates(updated.unavailableDates || [])
      showToast('Status atualizado com sucesso')
    } catch (statusError: any) {
      showToast(statusError.message || 'Erro ao atualizar status', 'error')
    } finally {
      setSaving(false)
    }
  }

  async function handleConvert() {
    if (!candidate) return

    setConverting(true)
    try {
      await fetchMutation<Candidate>(
        `/api/candidates/${candidate.id}`,
        'PUT',
        buildCandidateUpdatePayload()
      )
      await fetchMutation(`/api/candidates/${candidate.id}/convert`, 'POST')
      showToast('Candidato convertido em profissional com sucesso', 'success')
      router.push('/dashboard/profissionais')
    } catch (convertError: any) {
      showToast(convertError.message || 'Erro ao converter candidato', 'error')
    } finally {
      setConverting(false)
    }
  }

  async function handleGenerateContract() {
    if (!candidate) return

    setGeneratingContract(true)
    try {
      await fetchMutation<Candidate>(
        `/api/candidates/${candidate.id}`,
        'PUT',
        buildCandidateUpdatePayload()
      )

      const createdContract = await fetchMutation<CandidateContract>(
        `/api/candidates/${candidate.id}/contracts`,
        'POST',
        {}
      )
      await handleCandidateContractPdf(createdContract)
      await loadCandidate()
      showToast('Contrato do candidato gerado e baixado com sucesso', 'success')
    } catch (generateError: any) {
      showToast(generateError.message || 'Erro ao gerar contrato do candidato', 'error')
    } finally {
      setGeneratingContract(false)
    }
  }

  async function handleCandidateContractStatus(contractId: number, nextStatus: 'ASSINADO' | 'CANCELADO') {
    if (!candidate) return

    setUpdatingContractId(contractId)
    try {
      await fetchMutation(`/api/candidates/${candidate.id}/contracts/${contractId}`, 'PATCH', {
        status: nextStatus,
      })
      await loadCandidate()
      showToast(
        nextStatus === 'ASSINADO'
          ? 'Contrato marcado como assinado'
          : 'Contrato cancelado',
        'success'
      )
    } catch (contractError: any) {
      showToast(contractError.message || 'Erro ao atualizar contrato do candidato', 'error')
    } finally {
      setUpdatingContractId(null)
    }
  }

  async function handleCandidateContractPdf(contract: CandidateContract) {
    try {
      const { default: jsPDF } = await import('jspdf')
      const doc = new jsPDF({ unit: 'pt', format: 'a4' })
      try {
        await renderContractPdf(doc as any, { content: contract.content })
      } catch {
        await renderTemplatePdf(doc as any, {
          content: contract.content,
        })
      }
      doc.save(`contrato-candidato-${candidate?.fullName.replace(/\s+/g, '-').toLowerCase() || 'profissional'}.pdf`)
    } catch (pdfError: any) {
      showToast(pdfError.message || 'Erro ao gerar PDF do contrato', 'error')
    }
  }

  async function handleSignedContractUpload(contractId: number) {
    if (!candidate) return

    const file = signedContractFiles[contractId]
    if (!file) {
      showToast('Selecione um arquivo assinado antes de enviar', 'error')
      return
    }

    setUploadingSignedContractId(contractId)
    try {
      const formData = new FormData()
      formData.append('file', file)
      await fetchFormData(`/api/candidates/${candidate.id}/contracts/${contractId}/signed-file`, formData)
      setSignedContractFiles((prev) => ({
        ...prev,
        [contractId]: null,
      }))
      await loadCandidate()
      showToast('Contrato assinado enviado com sucesso', 'success')
    } catch (uploadError: any) {
      showToast(uploadError.message || 'Erro ao enviar contrato assinado', 'error')
    } finally {
      setUploadingSignedContractId(null)
    }
  }

  async function handleSignedContractDelete(contractId: number) {
    if (!candidate) return

    setUploadingSignedContractId(contractId)
    try {
      await fetchMutation(`/api/candidates/${candidate.id}/contracts/${contractId}/signed-file`, 'DELETE')
      await loadCandidate()
      showToast('Arquivo do contrato assinado removido', 'success')
    } catch (deleteError: any) {
      showToast(deleteError.message || 'Erro ao remover contrato assinado', 'error')
    } finally {
      setUploadingSignedContractId(null)
    }
  }

  const activeQuizAttempt = useMemo(() => {
    return candidate?.quizAttempts.find((attempt) => attempt.status === 'SENT' || attempt.status === 'STARTED') || null
  }, [candidate])

  const quizLink = useMemo(() => {
    if (!activeQuizAttempt || typeof window === 'undefined') return ''
    return `${window.location.origin}/quiz/${activeQuizAttempt.token}`
  }, [activeQuizAttempt])

  const whatsappLink = useMemo(() => {
    if (!candidate || !quizLink) return ''
    const digits = candidate.phone.replace(/\D/g, '')
    const phoneDigits = digits.length === 10 || digits.length === 11 ? `55${digits}` : digits
    const text = `Olá, ${candidate.fullName}. Obrigado pelo seu interesse em trabalhar conosco. Segue seu link do quiz de avaliação: ${quizLink}`
    return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(text)}`
  }, [candidate, quizLink])

  if (status === 'loading') {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
      </div>
    )
  }

  if (session && session.user?.role !== 'ADMIN') {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2">
        <ShieldAlert className="h-10 w-10 text-slate-400" />
        <div className="text-lg font-semibold text-slate-700">Acesso Negado</div>
        <p className="text-sm text-slate-500">Você não tem permissão para acessar o detalhe do candidato.</p>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-200 bg-white">
        <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
      </div>
    )
  }

  if (error || !candidate) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
        {error || 'Candidato não encontrado'}
      </div>
    )
  }

  const availabilitySummary = summarizeCandidateWeeklyAvailability(weeklyAvailability)
  const latestCompletedQuizAttempt = candidate.quizAttempts.find((attempt) => attempt.status === 'COMPLETED') || null
  const activeCandidateContract = candidate.candidateContracts.find((contract) => contract.status !== 'CANCELADO') || null

  function formatBytes(bytes: number | null) {
    if (!bytes) return '--'
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <Link
            href="/dashboard/candidatos"
            className="inline-flex items-center gap-2 text-sm font-medium text-teal-700 transition hover:text-teal-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar para candidatos
          </Link>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-800">{candidate.fullName}</h1>
            <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${CANDIDATE_TYPE_COLORS[candidate.professionalType] || 'bg-slate-100 text-slate-700 ring-1 ring-slate-200'}`}>
              {CANDIDATE_PROFESSIONAL_TYPE_LABELS[candidate.professionalType] || candidate.professionalType}
            </span>
            <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${CANDIDATE_STATUS_COLORS[candidate.status] || 'bg-slate-100 text-slate-700 ring-1 ring-slate-200'}`}>
              {CANDIDATE_STATUS_LABELS[candidate.status] || candidate.status}
            </span>
          </div>
          <p className="mt-2 text-sm text-slate-500">
            Cadastro vindo de {CANDIDATE_SOURCE_LABELS[candidate.source] || candidate.source}. Este registro continua separado do domínio de profissionais ativos.
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <Link
            href={`/dashboard/candidatos/${candidate.id}/entrevista`}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-teal-300 px-4 py-2.5 text-sm font-medium text-teal-700 transition hover:bg-teal-50"
          >
            <FileText className="h-4 w-4" />
            Ficha de entrevista
          </Link>
          {candidate.canGenerateQuiz && (
            <button
              type="button"
              onClick={handlePrepareQuiz}
              disabled={preparingQuiz}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {preparingQuiz ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileQuestion className="h-4 w-4" />}
              {candidate.status === 'QUIZ_ENVIADO' ? 'Reenviar quiz' : 'Gerar quiz'}
            </button>
          )}
          {candidate.canStartInterview && (
            <button
              type="button"
              onClick={() => handleQuickStatus('EM_ENTREVISTA')}
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-violet-300 px-4 py-2.5 text-sm font-medium text-violet-700 transition hover:bg-violet-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <CalendarDays className="h-4 w-4" />
              Marcar entrevista
            </button>
          )}
          {candidate.canApproveInterview && (
            <button
              type="button"
              onClick={() => handleQuickStatus('APROVADO_NA_ENTREVISTA')}
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-300 px-4 py-2.5 text-sm font-medium text-emerald-700 transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <UserCheck className="h-4 w-4" />
              Aprovar entrevista
            </button>
          )}
          {candidate.canGenerateContract && !activeCandidateContract && (
            <button
              type="button"
              onClick={handleGenerateContract}
              disabled={generatingContract}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-300 px-4 py-2.5 text-sm font-medium text-indigo-700 transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {generatingContract ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
              Gerar contrato
            </button>
          )}
          {candidate.canConvertToProfessional && (
            <button
              type="button"
              onClick={handleConvert}
              disabled={converting}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {converting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Converter em profissional
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[2fr,1fr]">
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-800">Dados do candidato</h2>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <div className="rounded-xl bg-slate-50 p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">CPF</div>
                <div className="mt-1 text-sm font-medium text-slate-800">{candidate.cpf}</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Registro profissional</div>
                <div className="mt-1 text-sm font-medium text-slate-800">
                  {candidate.professionalRegistration || 'Não informado'}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <Phone className="h-3.5 w-3.5" />
                  Telefone
                </div>
                <div className="mt-1 text-sm font-medium text-slate-800">{candidate.phone}</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <Mail className="h-3.5 w-3.5" />
                  Email
                </div>
                <div className="mt-1 text-sm font-medium text-slate-800">{candidate.email}</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 md:col-span-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <MapPin className="h-3.5 w-3.5" />
                  Cidade e bairros
                </div>
                <div className="mt-1 text-sm font-medium text-slate-800">{candidate.city}</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {candidate.neighborhoodsList.map((neighborhood) => (
                    <span
                      key={neighborhood}
                      className="rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-700"
                    >
                      {neighborhood}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-teal-600" />
              <h2 className="text-lg font-semibold text-slate-800">Disponibilidade semanal</h2>
            </div>
            <div className="mt-5 grid gap-3 md:grid-cols-2">
              {availabilitySummary.map((item) => (
                <div key={item.day} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="text-sm font-semibold text-slate-800">{item.label}</div>
                  <div className="mt-1 text-sm text-slate-600">{item.description}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-teal-600" />
              <h2 className="text-lg font-semibold text-slate-800">Disponibilidade para match</h2>
            </div>
            <p className="mt-2 text-sm text-slate-500">
              Esses dados ainda no candidato ja alimentam a futura conversao para profissional e serao usados depois na alocacao.
            </p>

            <div className="mt-5 space-y-5">
              <CandidateWeeklyAvailabilityEditor
                value={weeklyAvailability}
                onChange={setWeeklyAvailability}
              />

              <WeeklyTimeSlotsEditor
                label="Horarios preferidos na semana"
                description="Preferencia do candidato. Ajuda no match, mas nao bloqueia a alocacao."
                slots={preferredHours}
                onChange={setPreferredHours}
                emptyLabel="Sem horario preferido cadastrado para este dia."
              />

              <WeeklyTimeSlotsEditor
                label="Horarios a evitar na semana"
                description="Faixas que devem entrar por ultimo no match automatico."
                slots={avoidHours}
                onChange={setAvoidHours}
                emptyLabel="Sem horarios a evitar cadastrados para este dia."
              />

              <UnavailableDatesEditor
                dates={unavailableDates}
                onChange={setUnavailableDates}
              />
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2">
              <FileQuestion className="h-5 w-5 text-teal-600" />
              <h2 className="text-lg font-semibold text-slate-800">Quiz e resultado</h2>
            </div>

            {activeQuizAttempt ? (
              <div className="mt-5 space-y-4">
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${QUIZ_ATTEMPT_STATUS_COLORS[activeQuizAttempt.status] || 'bg-slate-100 text-slate-700 ring-1 ring-slate-200'}`}>
                      {QUIZ_ATTEMPT_STATUS_LABELS[activeQuizAttempt.status] || activeQuizAttempt.status}
                    </span>
                    <span className="text-xs text-slate-500">
                      Enviado em {new Date(activeQuizAttempt.sentAt).toLocaleString('pt-BR')}
                    </span>
                  </div>

                  {quizLink && (
                    <div className="mt-4 space-y-3">
                      <input
                        readOnly
                        value={quizLink}
                        className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-700"
                      />
                      <div className="flex flex-col gap-3 sm:flex-row">
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(quizLink)
                            showToast('Link copiado', 'success')
                          }}
                          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                        >
                          <Copy className="h-4 w-4" />
                          Copiar link
                        </button>
                        <a
                          href={quizLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                        >
                          <ArrowLeft className="h-4 w-4 rotate-180" />
                          Abrir quiz
                        </a>
                        {whatsappLink && (
                          <a
                            href={whatsappLink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
                          >
                            <MessageCircle className="h-4 w-4" />
                            Enviar no WhatsApp
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : latestCompletedQuizAttempt ? (
              <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${latestCompletedQuizAttempt.passed ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'}`}>
                    {latestCompletedQuizAttempt.passed ? 'Aprovado' : 'Reprovado'}
                  </span>
                  <span className="text-xs text-slate-500">
                    Concluído em {latestCompletedQuizAttempt.completedAt ? new Date(latestCompletedQuizAttempt.completedAt).toLocaleString('pt-BR') : '--'}
                  </span>
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl bg-white p-4">
                    <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Acertos</div>
                    <div className="mt-1 text-lg font-bold text-slate-800">
                      {latestCompletedQuizAttempt.correctCount ?? 0}/{latestCompletedQuizAttempt.totalQuestions}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white p-4">
                    <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Percentual</div>
                    <div className="mt-1 text-lg font-bold text-slate-800">
                      {latestCompletedQuizAttempt.percentage ?? 0}%
                    </div>
                  </div>
                  <div className="rounded-xl bg-white p-4">
                    <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Próxima etapa</div>
                    <div className="mt-1 text-sm font-semibold text-slate-800">
                      {latestCompletedQuizAttempt.passed ? 'Entrevista' : 'Encerrar ou reenviar'}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-5 text-sm text-slate-500">
                Nenhum quiz gerado para este candidato ainda.
              </p>
            )}

            {candidate.quizAttempts.length > 0 && (
              <div className="mt-6">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Histórico de tentativas</h3>
                <div className="mt-3 space-y-3">
                  {candidate.quizAttempts.map((attempt) => (
                    <div key={attempt.id} className="rounded-xl border border-slate-200 bg-white p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${QUIZ_ATTEMPT_STATUS_COLORS[attempt.status] || 'bg-slate-100 text-slate-700 ring-1 ring-slate-200'}`}>
                          {QUIZ_ATTEMPT_STATUS_LABELS[attempt.status] || attempt.status}
                        </span>
                        <span className="text-xs text-slate-500">
                          {new Date(attempt.sentAt).toLocaleString('pt-BR')}
                        </span>
                      </div>
                      {attempt.status === 'COMPLETED' && (
                        <p className="mt-2 text-sm text-slate-600">
                          Resultado: <strong>{attempt.correctCount ?? 0}/{attempt.totalQuestions}</strong> · <strong>{attempt.percentage ?? 0}%</strong> · {attempt.passed ? 'Aprovado' : 'Reprovado'}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2">
              <Briefcase className="h-5 w-5 text-teal-600" />
              <h2 className="text-lg font-semibold text-slate-800">Acompanhamento administrativo</h2>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Status</label>
                <select
                  value={statusValue}
                  onChange={(event) => setStatusValue(event.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                >
                  {CANDIDATE_STATUS_OPTIONS
                    .filter((option) => candidate.allowedManualStatuses.includes(option.value))
                    .map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Notas administrativas</label>
                <textarea
                  rows={6}
                  value={notesValue}
                  onChange={(event) => setNotesValue(event.target.value)}
                  placeholder="Observações internas sobre esta candidatura"
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Data da entrevista</label>
                <input
                  type="datetime-local"
                  value={interviewDateValue}
                  onChange={(event) => setInterviewDateValue(event.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Observações da entrevista</label>
                <textarea
                  rows={4}
                  value={interviewNotesValue}
                  onChange={(event) => setInterviewNotesValue(event.target.value)}
                  placeholder="Anotações da etapa de entrevista"
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
              </div>

              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Salvar atualização
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-800">Contrato do candidato</h2>
            <p className="mt-2 text-sm text-slate-500">
              O modelo vem automaticamente de <strong>Modelos de Contrato</strong>, conforme o tipo profissional do candidato. A conversao so libera depois do contrato assinado.
            </p>

            {candidate.candidateContracts.length === 0 ? (
              <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-sm text-slate-600">
                {candidate.canGenerateContract
                  ? 'O candidato ja passou pelo quiz e pela entrevista. Agora o proximo passo e usar o botao "Gerar contrato" no topo da pagina.'
                  : 'Ainda nao existe contrato gerado para este candidato.'}
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                {candidate.candidateContracts.map((contract) => (
                  <div key={contract.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-800">
                            {contract.template?.name || 'Contrato profissional'}
                          </h3>
                          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${CANDIDATE_CONTRACT_STATUS_COLORS[contract.status] || 'bg-slate-100 text-slate-700 ring-1 ring-slate-200'}`}>
                            {CANDIDATE_CONTRACT_STATUS_LABELS[contract.status] || contract.status}
                          </span>
                        </div>
                        <div className="space-y-1 text-sm text-slate-600">
                          <p>Tipo do modelo: {contract.template?.type || '--'}</p>
                          <p>Gerado em: {new Date(contract.generatedAt).toLocaleString('pt-BR')}</p>
                          <p>Data usada no contrato: {contract.signatureDate ? new Date(`${contract.signatureDate}T12:00:00`).toLocaleDateString('pt-BR') : '--'}</p>
                          <p>Local da assinatura: {contract.signatureLocation || '--'}</p>
                          {contract.signedAt && (
                            <p>Marcado como assinado em: {new Date(contract.signedAt).toLocaleString('pt-BR')}</p>
                          )}
                        </div>

                        <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-medium text-slate-800">Contrato assinado enviado</p>
                              <p className="mt-1 text-xs text-slate-500">
                                O arquivo fica guardado no candidato e acompanha a conversao para os documentos do profissional.
                              </p>
                            </div>
                            {contract.signedFileOriginalName ? (
                              <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                                Arquivo enviado
                              </span>
                            ) : (
                              <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">
                                Sem arquivo
                              </span>
                            )}
                          </div>

                          {contract.signedFileOriginalName ? (
                            <div className="mt-3 flex flex-col gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-700">
                              <div className="font-medium text-slate-800">{contract.signedFileOriginalName}</div>
                              <div className="text-xs text-slate-500">
                                {formatBytes(contract.signedFileSizeBytes)}
                                {contract.signedFileUploadedAt ? ` · enviado em ${new Date(contract.signedFileUploadedAt).toLocaleString('pt-BR')}` : ''}
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {contract.signedFileDownloadUrl && (
                                  <a
                                    href={contract.signedFileDownloadUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-white"
                                  >
                                    <Download className="h-4 w-4" />
                                    Baixar arquivo
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleSignedContractDelete(contract.id)}
                                  disabled={uploadingSignedContractId === contract.id}
                                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-300 px-3 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  {uploadingSignedContractId === contract.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                                  Remover arquivo
                                </button>
                              </div>
                            </div>
                          ) : null}

                          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
                            <input
                              type="file"
                              onChange={(event) => setSignedContractFiles((prev) => ({
                                ...prev,
                                [contract.id]: event.target.files?.[0] || null,
                              }))}
                              className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700"
                            />
                            <button
                              type="button"
                              onClick={() => handleSignedContractUpload(contract.id)}
                              disabled={!signedContractFiles[contract.id] || uploadingSignedContractId === contract.id}
                              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-teal-300 px-3 py-2 text-sm font-medium text-teal-700 transition hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {uploadingSignedContractId === contract.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                              Upload contrato assinado
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedContractContent(contract.content)}
                          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-white"
                        >
                          <FileText className="h-4 w-4" />
                          Ver conteudo
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCandidateContractPdf(contract)}
                          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-white"
                        >
                          <Download className="h-4 w-4" />
                          Gerar PDF
                        </button>
                        {contract.status === 'GERADO' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleCandidateContractStatus(contract.id, 'ASSINADO')}
                              disabled={updatingContractId === contract.id || !contract.signedFileOriginalName}
                              className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-300 px-3 py-2 text-sm font-medium text-emerald-700 transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-60"
                              title={!contract.signedFileOriginalName ? 'Envie o arquivo assinado antes de marcar o contrato como assinado' : undefined}
                            >
                              {updatingContractId === contract.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                              Marcar assinado
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCandidateContractStatus(contract.id, 'CANCELADO')}
                              disabled={updatingContractId === contract.id}
                              className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-300 px-3 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {updatingContractId === contract.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
                              Cancelar
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-800">Metadados</h2>
            <div className="mt-4 space-y-3 text-sm text-slate-600">
              <div>
                <span className="font-medium text-slate-800">Origem:</span>{' '}
                {CANDIDATE_SOURCE_LABELS[candidate.source] || candidate.source}
              </div>
              <div>
                <span className="font-medium text-slate-800">Criado em:</span>{' '}
                {new Date(candidate.createdAt).toLocaleString('pt-BR')}
              </div>
              <div>
                <span className="font-medium text-slate-800">Atualizado em:</span>{' '}
                {new Date(candidate.updatedAt).toLocaleString('pt-BR')}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6">
            <h2 className="text-lg font-semibold text-amber-900">Separação de domínio preservada</h2>
            <p className="mt-3 text-sm leading-relaxed text-amber-800">
              Este registro continua fora de login, alocação, auto-assign, convites operacionais e financeiro até a conversão manual.
              A entrada como profissional ativo agora depende de quiz aprovado, etapa de entrevista, contrato assinado e aprovação humana.
            </p>
          </div>
        </div>
      </div>

      {selectedContractContent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <div className="max-h-[85vh] w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-800">Conteudo do contrato</h2>
                <p className="text-sm text-slate-500">Snapshot salvo no momento da geracao.</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedContractContent('')}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
              >
                Fechar
              </button>
            </div>
            <div className="max-h-[calc(85vh-88px)] overflow-y-auto px-5 py-4">
              <pre className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">
                {selectedContractContent}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
