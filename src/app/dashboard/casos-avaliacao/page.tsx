'use client'

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import {
  AlertCircle,
  Calendar,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Eye,
  Filter,
  Heart,
  Loader2,
  Mail,
  MapPin,
  Phone,
  PhoneCall,
  Play,
  ShieldAlert,
  Trash2,
  User,
  UserCheck,
} from 'lucide-react'
import Breadcrumbs from '@/components/Breadcrumbs'
import EmptyState from '@/components/EmptyState'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { useToast } from '@/components/Toast'
import { fetchJson, fetchMutation } from '@/lib/api'

interface EvaluationCaseItem {
  id: string
  city: string
  status: string
  createdAt: string
  updatedAt: string
  assignedEvaluatorId: number | null
  assignedEvaluator?: {
    id: number
    name: string
    city: string | null
  } | null
  patient?: {
    id: number
    name: string
    city: string
    phone: string
    status: string
  } | null
  lead: {
    id: number
    isUrgent: boolean
    requesterName: string
    requesterPhone: string
    requesterEmail: string | null
    requesterCpf: string | null
    relationship: string
    patientCity: string
    patientAge: number | null
    healthCondition: string | null
    careType: string | null
    desiredPeriod: string | null
    customPeriod: string | null
    urgency: string | null
    notes: string | null
    createdAt: string
    updatedAt: string
    status: string
    patientId: number | null
  }
  evaluation?: {
    id: number
    status: string
    currentStep: number
    createdAt: string
  } | null
}

interface EvaluatorOption {
  id: string
  name: string
  city: string | null
}

type DashboardTab = 'all' | 'queue' | 'mine'

interface TabOption {
  value: DashboardTab
  label: string
  mobileLabel: string
}

const STATUS_LABELS: Record<string, string> = {
  DISPONIVEL: 'Disponível',
  ATRIBUIDO: 'Atribuído',
  EM_AVALIACAO: 'Em avaliação',
  CONCLUIDO: 'Concluído',
  CANCELADO: 'Cancelado',
}

const STATUS_CLASSES: Record<string, string> = {
  DISPONIVEL: 'bg-blue-100 text-blue-700',
  ATRIBUIDO: 'bg-amber-100 text-amber-700',
  EM_AVALIACAO: 'bg-teal-100 text-teal-700',
  CONCLUIDO: 'bg-green-100 text-green-700',
  CANCELADO: 'bg-red-100 text-red-700',
}

const LEAD_STATUS_OPTIONS = [
  { value: '', label: 'Todos os leads' },
  { value: 'NOVO', label: 'Novo' },
  { value: 'VISUALIZADO', label: 'Visualizado' },
  { value: 'CONTATADO', label: 'Contatado' },
  { value: 'CONVERTIDO', label: 'Convertido' },
  { value: 'DESCARTADO', label: 'Descartado' },
]

const LEAD_STATUS_LABELS: Record<string, string> = {
  NOVO: 'Novo',
  VISUALIZADO: 'Visualizado',
  CONTATADO: 'Contatado',
  CONVERTIDO: 'Convertido',
  DESCARTADO: 'Descartado',
}

const LEAD_STATUS_CLASSES: Record<string, string> = {
  NOVO: 'bg-indigo-100 text-indigo-700',
  VISUALIZADO: 'bg-slate-100 text-slate-700',
  CONTATADO: 'bg-amber-100 text-amber-700',
  CONVERTIDO: 'bg-emerald-100 text-emerald-700',
  DESCARTADO: 'bg-red-100 text-red-700',
}

const URGENCY_CLASSES: Record<string, string> = {
  normal: 'bg-emerald-100 text-emerald-700',
  alta: 'bg-orange-100 text-orange-700',
  urgente: 'bg-red-100 text-red-700',
}

const RELATIONSHIP_LABELS: Record<string, string> = {
  parente: 'Parente',
  proprio: 'Próprio',
  amigo: 'Amigo',
  poder_publico: 'Poder Público',
}

const HEALTH_CONDITION_LABELS: Record<string, string> = {
  locomotion: 'Locomoção',
  post_op: 'Pós-operatório',
  chronic: 'Doença crônica',
  dementia: 'Demência',
  bedridden: 'Acamado',
  other: 'Outro',
}

const CARE_TYPE_LABELS: Record<string, string> = {
  domiciliar: 'Domiciliar',
  hospitalar: 'Hospitalar',
}

const PERIOD_LABELS: Record<string, string> = {
  '6h': '6 horas',
  '12h': '12 horas',
  '24h': '24 horas',
  outro: 'Outro',
}

const TAB_OPTIONS: Record<'ADMIN' | 'AVALIADOR', TabOption[]> = {
  ADMIN: [
    { value: 'all', label: 'Todos os Casos', mobileLabel: 'Todos' },
    { value: 'queue', label: 'Fila Disponível', mobileLabel: 'Fila' },
  ],
  AVALIADOR: [
    { value: 'queue', label: 'Fila da Minha Cobertura', mobileLabel: 'Fila cobertura' },
    { value: 'mine', label: 'Meus Casos', mobileLabel: 'Meus casos' },
  ],
}

function formatDate(date: string) {
  return new Date(date).toLocaleDateString('pt-BR')
}

function getWhatsappDigits(rawValue?: string | null) {
  const digits = (rawValue || '').replace(/\D/g, '')
  if (!digits) return null
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) return digits
  if (digits.length === 10 || digits.length === 11) return `55${digits}`
  return null
}

function getLabel(map: Record<string, string>, value?: string | null) {
  if (!value) return '-'
  return map[value] || value
}

export default function CasosAvaliacaoPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { data: session, status: sessionStatus } = useSession()
  const { showToast } = useToast()
  const userRole = (session?.user as any)?.role || 'AVALIADOR'
  const currentUserId = Number((session?.user as any)?.id || 0)
  const currentUserName = (session?.user as any)?.name || 'Equipe Mãos Amigas'
  const initializedFiltersRef = useRef(false)

  const autoResolvedEvaluatorTabRef = useRef(false)

  const [tab, setTab] = useState<DashboardTab>(userRole === 'ADMIN' ? 'all' : 'mine')
  const [cases, setCases] = useState<EvaluationCaseItem[]>([])
  const [evaluators, setEvaluators] = useState<EvaluatorOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null)
  const [assignmentDrafts, setAssignmentDrafts] = useState<Record<string, string>>({})
  const [leadStatusFilter, setLeadStatusFilter] = useState('')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [discardTargetId, setDiscardTargetId] = useState<number | null>(null)

  const applyCasesData = useCallback((data: EvaluationCaseItem[]) => {
    setCases(data)
    setAssignmentDrafts(
      Object.fromEntries(
        data.map((item) => [item.id, item.assignedEvaluatorId ? String(item.assignedEvaluatorId) : ''])
      )
    )
  }, [])

  const fetchCases = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await fetchJson<EvaluationCaseItem[]>(`/api/evaluation-cases?scope=${tab}`)
      applyCasesData(data)
    } catch (err: any) {
      setError(err.message || 'Erro ao carregar casos de avaliação')
    } finally {
      setLoading(false)
    }
  }, [applyCasesData, tab])

  const fetchEvaluators = useCallback(async () => {
    if (userRole !== 'ADMIN') return
    try {
      const data = await fetchJson<EvaluatorOption[]>('/api/users?role=AVALIADOR')
      setEvaluators(data)
    } catch {
      setEvaluators([])
    }
  }, [userRole])

  useEffect(() => {
    if (sessionStatus !== 'authenticated') return
    fetchCases()
    fetchEvaluators()
  }, [sessionStatus, fetchCases, fetchEvaluators])

  useEffect(() => {
    if (initializedFiltersRef.current) return
    if (sessionStatus !== 'authenticated') return

    const leadStatusParam = searchParams.get('leadStatus')
    if (leadStatusParam && LEAD_STATUS_LABELS[leadStatusParam]) {
      setLeadStatusFilter(leadStatusParam)
    }

    initializedFiltersRef.current = true
  }, [searchParams, sessionStatus])

  useEffect(() => {
    autoResolvedEvaluatorTabRef.current = false
    setTab(userRole === 'ADMIN' ? 'all' : 'mine')
  }, [userRole])

  useEffect(() => {
    if (userRole !== 'AVALIADOR') return
    if (sessionStatus !== 'authenticated') return
    if (loading) return
    if (autoResolvedEvaluatorTabRef.current) return

    // Mobile/operacional: o avaliador abre em "Meus Casos" quando já tem atribuições.
    // Se não houver nenhum caso atribuído, volta automaticamente para a fila da cobertura.
    if (tab === 'mine' && cases.length === 0) {
      autoResolvedEvaluatorTabRef.current = true
      setTab('queue')
      return
    }

    autoResolvedEvaluatorTabRef.current = true
  }, [cases.length, loading, sessionStatus, tab, userRole])

  const filteredCases = useMemo(() => {
    if (!leadStatusFilter) return cases
    return cases.filter((item) => item.lead.status === leadStatusFilter)
  }, [cases, leadStatusFilter])

  const summary = useMemo(() => ({
    available: filteredCases.filter((item) => item.status === 'DISPONIVEL').length,
    assigned: filteredCases.filter((item) => ['ATRIBUIDO', 'EM_AVALIACAO'].includes(item.status)).length,
    completed: filteredCases.filter((item) => item.status === 'CONCLUIDO').length,
  }), [filteredCases])

  const newLeadCount = useMemo(
    () => cases.filter((item) => item.lead.status === 'NOVO').length,
    [cases]
  )

  const tabOptions = userRole === 'ADMIN' ? TAB_OPTIONS.ADMIN : TAB_OPTIONS.AVALIADOR

  async function handleAdminAssign(id: string) {
    setActionLoadingId(id)
    try {
      const nextId = assignmentDrafts[id]
      await fetchMutation(`/api/evaluation-cases/${id}`, 'PATCH', {
        assignedEvaluatorId: nextId ? Number(nextId) : null,
      })
      showToast('Responsável atualizado com sucesso')
      fetchCases()
    } catch (err: any) {
      showToast(err.message || 'Erro ao atualizar responsável', 'error')
    } finally {
      setActionLoadingId(null)
    }
  }

  async function handleLeadStatusUpdate(leadId: number, status: string, successMessage: string) {
    setActionLoadingId(`lead-${leadId}`)
    try {
      await fetchMutation(`/api/leads/${leadId}`, 'PATCH', { status })
      showToast(successMessage)
      fetchCases()
    } catch (err: any) {
      showToast(err.message || 'Erro ao atualizar lead', 'error')
    } finally {
      setActionLoadingId(null)
    }
  }

  function resolveCaseWhatsapp(item: EvaluationCaseItem) {
    return getWhatsappDigits(item.patient?.phone || item.lead.requesterPhone)
  }

  function openWhatsapp(url: string) {
    const popup = window.open(url, '_blank', 'noopener,noreferrer')
    if (!popup) {
      window.location.href = url
    }
  }

  function buildAssignedMessage(name: string) {
    return [
      `Oii, tudo bemm? Meu nome é ${name} e faço parte da Mãos Amigas Cuidadores.`,
      '',
      'Vimos aqui que você procurou por nossos cuidados.',
      'Nós poderíamos agendar uma visita para que eu possa conhecê-los melhor e entender um pouco mais?',
    ].join('\n')
  }

  async function handleAssignAndMessage(item: EvaluationCaseItem) {
    const whatsappNumber = resolveCaseWhatsapp(item)
    if (!whatsappNumber) {
      showToast('Este caso não possui um número de WhatsApp válido para contato.', 'error')
      return
    }

    setActionLoadingId(item.id)
    try {
      await fetchMutation(`/api/evaluation-cases/${item.id}`, 'PATCH', { action: 'ASSIGN_SELF' })
      const mineCases = await fetchJson<EvaluationCaseItem[]>('/api/evaluation-cases?scope=mine')
      applyCasesData(mineCases)
      showToast('Caso assumido com sucesso')
      setTab('mine')
      openWhatsapp(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(buildAssignedMessage(currentUserName))}`)
    } catch (err: any) {
      showToast(err.message || 'Erro ao assumir caso antes de abrir o WhatsApp', 'error')
    } finally {
      setActionLoadingId(null)
    }
  }

  function handleOpenMessage(item: EvaluationCaseItem) {
    const whatsappNumber = resolveCaseWhatsapp(item)
    if (!whatsappNumber) {
      showToast('Este caso não possui um número de WhatsApp válido para contato.', 'error')
      return
    }

    openWhatsapp(`https://wa.me/${whatsappNumber}`)
  }

  function toggleExpand(id: string) {
    setExpandedId((prev) => (prev === id ? null : id))
  }

  function requestDiscard(leadId: number) {
    setDiscardTargetId(leadId)
    setConfirmOpen(true)
  }

  async function confirmDiscard() {
    if (!discardTargetId) return
    setConfirmOpen(false)
    await handleLeadStatusUpdate(discardTargetId, 'DESCARTADO', 'Lead descartado com sucesso')
    setDiscardTargetId(null)
  }

  if (sessionStatus === 'loading') {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
      </div>
    )
  }

  if (!session) {
    return null
  }

  if (!['ADMIN', 'AVALIADOR'].includes(userRole)) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2">
        <ShieldAlert className="h-10 w-10 text-slate-400" />
        <div className="text-lg font-semibold text-slate-700">Acesso Negado</div>
        <p className="text-sm text-slate-500">Você não tem permissão para acessar os casos de avaliação.</p>
      </div>
    )
  }

  return (
    <div>
      <Breadcrumbs items={[{ label: 'Casos de Avaliação' }]} />

      <div className="mb-4 flex flex-col gap-3 lg:mb-6 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold leading-tight text-slate-800">Casos de Avaliação</h1>
            {userRole === 'ADMIN' && newLeadCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                {newLeadCount} {newLeadCount === 1 ? 'lead novo' : 'leads novos'}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Fila operacional dos casos com contexto comercial do lead integrado para o admin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {userRole === 'AVALIADOR' && (
            <Link
              href="/dashboard/avaliacoes?standalone=1"
              className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm transition hover:bg-teal-700 sm:px-3 sm:py-2 sm:text-sm"
            >
              <span className="sm:hidden">Nova Avaliação</span>
              <span className="hidden sm:inline">Nova Avaliação do Zero</span>
            </Link>
          )}
          {tabOptions.map((option) => (
            <button
              key={option.value}
              onClick={() => setTab(option.value)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition sm:px-3 sm:py-2 sm:text-sm ${
                tab === option.value
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              <span className="sm:hidden">{option.mobileLabel || option.label}</span>
              <span className="hidden sm:inline">{option.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="mb-3 flex flex-col gap-2 sm:mb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-3">
          {userRole === 'ADMIN' && (
            <div className="relative">
              <Filter className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <select
                value={leadStatusFilter}
                onChange={(e) => setLeadStatusFilter(e.target.value)}
                className="appearance-none rounded-lg border border-slate-300 bg-white py-2 pl-10 pr-8 text-sm text-slate-700 shadow-sm transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              >
                {LEAD_STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <span className="inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs text-slate-600 sm:px-3 sm:py-2 sm:text-sm">
            {filteredCases.length} {filteredCases.length === 1 ? 'caso' : 'casos'}
          </span>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-3 gap-2 sm:mb-6 sm:gap-4">
        <div className="rounded-lg bg-white p-3 shadow-sm ring-1 ring-slate-200 sm:rounded-xl sm:p-4">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500 sm:text-xs">Disponíveis</p>
          <p className="mt-1 text-xl font-bold leading-none text-slate-800 sm:mt-2 sm:text-2xl">{summary.available}</p>
        </div>
        <div className="rounded-lg bg-white p-3 shadow-sm ring-1 ring-slate-200 sm:rounded-xl sm:p-4">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500 sm:text-xs">Em andamento</p>
          <p className="mt-1 text-xl font-bold leading-none text-slate-800 sm:mt-2 sm:text-2xl">{summary.assigned}</p>
        </div>
        <div className="rounded-lg bg-white p-3 shadow-sm ring-1 ring-slate-200 sm:rounded-xl sm:p-4">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500 sm:text-xs">Concluídos</p>
          <p className="mt-1 text-xl font-bold leading-none text-slate-800 sm:mt-2 sm:text-2xl">{summary.completed}</p>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <th className="w-8 px-2 py-2.5 sm:w-10 sm:px-4 sm:py-3" />
                <th className="px-2 py-2.5 font-semibold text-slate-600 sm:px-4 sm:py-3">Caso</th>
                <th className="px-2 py-2.5 font-semibold text-slate-600 sm:px-4 sm:py-3">Cidade</th>
                {userRole === 'ADMIN' && (
                  <th className="hidden px-2 py-2.5 font-semibold text-slate-600 lg:table-cell sm:px-4 sm:py-3">Lead</th>
                )}
                <th className="hidden px-2 py-2.5 font-semibold text-slate-600 xl:table-cell sm:px-4 sm:py-3">Paciente</th>
                <th className="hidden px-2 py-2.5 font-semibold text-slate-600 lg:table-cell sm:px-4 sm:py-3">Responsável</th>
                <th className="px-2 py-2.5 font-semibold text-slate-600 sm:px-4 sm:py-3">Status</th>
                <th className="hidden px-2 py-2.5 font-semibold text-slate-600 md:table-cell sm:px-4 sm:py-3">Criado em</th>
                <th className="px-2 py-2.5 font-semibold text-slate-600 sm:px-4 sm:py-3">Ações</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={userRole === 'ADMIN' ? 9 : 8} className="px-4 py-12 text-center">
                    <div className="inline-flex items-center gap-2 text-slate-500">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      Carregando casos...
                    </div>
                  </td>
                </tr>
              ) : filteredCases.length === 0 ? (
                <tr>
                  <td colSpan={userRole === 'ADMIN' ? 9 : 8} className="px-4 py-6">
                    <EmptyState
                      icon={ClipboardList}
                      title="Nenhum caso encontrado"
                      description={userRole === 'AVALIADOR'
                        ? 'Não há casos para este filtro no momento. Você ainda pode iniciar uma avaliação do zero.'
                        : 'Não há casos para este filtro no momento.'}
                    />
                  </td>
                </tr>
              ) : (
                filteredCases.map((item) => {
                  const isMine = item.assignedEvaluatorId === currentUserId
                  const canOpenEvaluation = item.status !== 'CANCELADO' && Boolean(item.evaluation || isMine || userRole === 'ADMIN')
                  const leadStatusCls = LEAD_STATUS_CLASSES[item.lead.status] || 'bg-slate-100 text-slate-700'
                  const urgencyCls = item.lead.urgency ? (URGENCY_CLASSES[item.lead.urgency] || 'bg-slate-100 text-slate-700') : 'bg-slate-100 text-slate-700'
                  const isRowLoading = actionLoadingId === item.id || actionLoadingId === `lead-${item.lead.id}`
                  const showDiscardLead =
                    userRole === 'ADMIN' &&
                    item.lead.status !== 'CONVERTIDO' &&
                    item.lead.status !== 'DESCARTADO' &&
                    !item.evaluation &&
                    !['EM_AVALIACAO', 'CONCLUIDO', 'CANCELADO'].includes(item.status)

                  return (
                    <Fragment key={item.id}>
                      <tr className="border-b border-slate-100 align-top hover:bg-slate-50">
                        <td className="px-2 py-2.5 sm:px-4 sm:py-4">
                          <button
                            onClick={() => toggleExpand(item.id)}
                            className="rounded p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                            title="Expandir caso"
                          >
                            {expandedId === item.id ? (
                              <ChevronUp className="h-4 w-4" />
                            ) : (
                              <ChevronDown className="h-4 w-4" />
                            )}
                          </button>
                        </td>
                        <td className="px-2 py-2.5 sm:px-4 sm:py-4">
                          <div className="font-medium text-slate-800">{item.lead.requesterName}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 sm:mt-1 sm:gap-2 sm:text-xs">
                            <span>Lead #{item.lead.id}</span>
                            <span>{item.lead.requesterPhone}</span>
                            {item.lead.isUrgent && (
                              <span className="rounded bg-red-100 px-1.5 py-0.5 font-semibold uppercase text-red-700">
                                Urgente
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-2 py-2.5 text-slate-600 sm:px-4 sm:py-4">
                          <div className="inline-flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5 text-slate-400" />
                            {item.city}
                          </div>
                        </td>
                        {userRole === 'ADMIN' && (
                          <td className="hidden px-4 py-4 lg:table-cell">
                            <div className="flex flex-wrap gap-2">
                              <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${leadStatusCls}`}>
                                {LEAD_STATUS_LABELS[item.lead.status] || item.lead.status}
                              </span>
                              {item.lead.urgency && (
                                <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${urgencyCls}`}>
                                  {item.lead.urgency.charAt(0).toUpperCase() + item.lead.urgency.slice(1)}
                                </span>
                              )}
                            </div>
                          </td>
                        )}
                        <td className="hidden px-4 py-4 text-slate-600 xl:table-cell">
                          {item.patient?.name || 'Paciente operacional ainda não criado'}
                        </td>
                        <td className="hidden px-4 py-4 lg:table-cell">
                          {userRole === 'ADMIN' ? (
                            <div className="flex items-center gap-2">
                              <select
                                value={assignmentDrafts[item.id] ?? ''}
                                onChange={(e) => setAssignmentDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                                className="min-w-[220px] rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                              >
                                <option value="">Sem responsável</option>
                                {evaluators.map((evaluator) => (
                                  <option key={evaluator.id} value={evaluator.id}>
                                    {evaluator.name}{evaluator.city ? ` · ${evaluator.city}` : ''}
                                  </option>
                                ))}
                              </select>
                              <button
                                onClick={() => handleAdminAssign(item.id)}
                                disabled={actionLoadingId === item.id}
                                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                              >
                                Salvar
                              </button>
                            </div>
                          ) : item.assignedEvaluator ? (
                            <div className="inline-flex items-center gap-1.5 text-slate-700">
                              <UserCheck className="h-3.5 w-3.5 text-slate-400" />
                              {item.assignedEvaluator.name}
                            </div>
                          ) : (
                            <span className="text-slate-400">Não atribuído</span>
                          )}
                        </td>
                        <td className="px-2 py-2.5 sm:px-4 sm:py-4">
                          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_CLASSES[item.status] || 'bg-slate-100 text-slate-700'}`}>
                            {STATUS_LABELS[item.status] || item.status}
                          </span>
                        </td>
                        <td className="hidden px-4 py-4 text-slate-600 md:table-cell">
                          {formatDate(item.createdAt)}
                        </td>
                        <td className="px-2 py-2.5 sm:px-4 sm:py-4">
                          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                            {userRole === 'ADMIN' && item.lead.status === 'NOVO' && (
                              <button
                                onClick={() => handleLeadStatusUpdate(item.lead.id, 'VISUALIZADO', 'Lead marcado como visualizado')}
                                disabled={isRowLoading}
                                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-blue-50 hover:text-blue-600 disabled:opacity-50"
                                title="Marcar visualizado"
                              >
                                <Eye className="h-4 w-4" />
                              </button>
                            )}
                            {userRole === 'ADMIN' && ['NOVO', 'VISUALIZADO'].includes(item.lead.status) && (
                              <button
                                onClick={() => handleLeadStatusUpdate(item.lead.id, 'CONTATADO', 'Lead marcado como contatado')}
                                disabled={isRowLoading}
                                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-amber-50 hover:text-amber-600 disabled:opacity-50"
                                title="Marcar contatado"
                              >
                                <PhoneCall className="h-4 w-4" />
                              </button>
                            )}
                            {userRole === 'ADMIN' && item.lead.status !== 'CONVERTIDO' && item.lead.status !== 'DESCARTADO' && (
                              <button
                                onClick={() => handleLeadStatusUpdate(item.lead.id, 'CONVERTIDO', 'Lead marcado como convertido')}
                                disabled={isRowLoading}
                                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-emerald-50 hover:text-emerald-600 disabled:opacity-50"
                                title="Marcar convertido"
                              >
                                <Play className="h-4 w-4" />
                              </button>
                            )}
                            {showDiscardLead && (
                              <button
                                onClick={() => requestDiscard(item.lead.id)}
                                disabled={isRowLoading}
                                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                                title="Descartar lead"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                            {userRole === 'AVALIADOR' && item.status === 'DISPONIVEL' && !item.assignedEvaluatorId && (
                              <button
                                onClick={() => handleAssignAndMessage(item)}
                                disabled={actionLoadingId === item.id}
                                className="rounded-lg bg-teal-600 px-2.5 py-1.5 text-[11px] font-medium text-white transition hover:bg-teal-700 disabled:opacity-50 sm:px-3 sm:py-2 sm:text-xs"
                              >
                                <span className="sm:hidden">{actionLoadingId === item.id ? 'Assumindo...' : 'Assumir'}</span>
                                <span className="hidden sm:inline">{actionLoadingId === item.id ? 'Assumindo...' : 'Enviar mensagem e assumir'}</span>
                              </button>
                            )}
                            {userRole === 'AVALIADOR' && isMine && (
                              <button
                                onClick={() => handleOpenMessage(item)}
                                className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-[11px] font-medium text-teal-700 transition hover:bg-teal-100 sm:px-3 sm:py-2 sm:text-xs"
                              >
                                <span className="sm:hidden">Mensagem</span>
                                <span className="hidden sm:inline">Enviar mensagem</span>
                              </button>
                            )}
                            {canOpenEvaluation && (
                              <button
                                onClick={() => router.push(`/dashboard/avaliacoes?caseId=${item.id}`)}
                                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100 sm:px-3 sm:py-2 sm:text-xs"
                              >
                                <span className="sm:hidden">{item.evaluation ? 'Abrir' : 'Iniciar'}</span>
                                <span className="hidden sm:inline">{item.evaluation ? 'Abrir avaliação' : 'Iniciar avaliação'}</span>
                              </button>
                            )}
                            {isRowLoading && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
                          </div>
                        </td>
                      </tr>

                      {expandedId === item.id && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={userRole === 'ADMIN' ? 9 : 8} className="px-4 py-4">
                            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
                              <div className="space-y-2">
                                <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                                  <User className="h-3.5 w-3.5" />
                                  Solicitante
                                </h4>
                                <div className="space-y-1 text-sm text-slate-600">
                                  <p><span className="font-medium text-slate-700">Nome:</span> {item.lead.requesterName}</p>
                                  <p><span className="font-medium text-slate-700">Telefone:</span> {item.lead.requesterPhone}</p>
                                  <p><span className="font-medium text-slate-700">Email:</span> {item.lead.requesterEmail || '-'}</p>
                                  <p><span className="font-medium text-slate-700">CPF:</span> {item.lead.requesterCpf || '-'}</p>
                                  <p><span className="font-medium text-slate-700">Relação:</span> {getLabel(RELATIONSHIP_LABELS, item.lead.relationship)}</p>
                                </div>
                              </div>

                              <div className="space-y-2">
                                <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                                  <Heart className="h-3.5 w-3.5" />
                                  Caso Comercial
                                </h4>
                                <div className="space-y-1 text-sm text-slate-600">
                                  <p><span className="font-medium text-slate-700">Cidade:</span> {item.lead.patientCity || '-'}</p>
                                  <p><span className="font-medium text-slate-700">Idade:</span> {item.lead.patientAge != null ? `${item.lead.patientAge} anos` : '-'}</p>
                                  <p><span className="font-medium text-slate-700">Condição:</span> {getLabel(HEALTH_CONDITION_LABELS, item.lead.healthCondition)}</p>
                                  <p><span className="font-medium text-slate-700">Tipo de cuidado:</span> {getLabel(CARE_TYPE_LABELS, item.lead.careType)}</p>
                                  <p><span className="font-medium text-slate-700">Período:</span> {getLabel(PERIOD_LABELS, item.lead.desiredPeriod)}{item.lead.desiredPeriod === 'outro' && item.lead.customPeriod ? ` (${item.lead.customPeriod})` : ''}</p>
                                </div>
                              </div>

                              <div className="space-y-2">
                                <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                                  <ClipboardList className="h-3.5 w-3.5" />
                                  Estado Operacional
                                </h4>
                                <div className="space-y-1 text-sm text-slate-600">
                                  <p><span className="font-medium text-slate-700">Lead:</span> {LEAD_STATUS_LABELS[item.lead.status] || item.lead.status}</p>
                                  <p><span className="font-medium text-slate-700">Caso:</span> {STATUS_LABELS[item.status] || item.status}</p>
                                  <p><span className="font-medium text-slate-700">Paciente:</span> {item.patient?.name || 'Ainda não materializado'}</p>
                                  <p><span className="font-medium text-slate-700">Status do paciente:</span> {item.patient?.status || '-'}</p>
                                  <p><span className="font-medium text-slate-700">Responsável:</span> {item.assignedEvaluator?.name || 'Não atribuído'}</p>
                                </div>
                              </div>

                              <div className="space-y-2">
                                <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                                  <Clock className="h-3.5 w-3.5" />
                                  Avaliação
                                </h4>
                                <div className="space-y-1 text-sm text-slate-600">
                                  <p><span className="font-medium text-slate-700">Avaliação:</span> {item.evaluation ? `#${item.evaluation.id}` : 'Não iniciada'}</p>
                                  <p><span className="font-medium text-slate-700">Status:</span> {item.evaluation?.status || '-'}</p>
                                  <p><span className="font-medium text-slate-700">Etapa:</span> {item.evaluation ? `${item.evaluation.currentStep}` : '-'}</p>
                                  <p><span className="font-medium text-slate-700">Criado em:</span> {formatDate(item.createdAt)}</p>
                                  <p><span className="font-medium text-slate-700">Urgência:</span> {item.lead.urgency || '-'}</p>
                                </div>
                              </div>
                            </div>

                            {item.lead.notes && (
                              <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4">
                                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                                  Observações do Lead
                                </h4>
                                <p className="text-sm text-slate-600">{item.lead.notes}</p>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Descartar lead"
        message="Isso vai marcar o lead como descartado e cancelar o caso operacional que ainda não iniciou avaliação."
        confirmLabel="Descartar"
        cancelLabel="Cancelar"
        variant="danger"
        onConfirm={confirmDiscard}
        onCancel={() => {
          setConfirmOpen(false)
          setDiscardTargetId(null)
        }}
      />
    </div>
  )
}
