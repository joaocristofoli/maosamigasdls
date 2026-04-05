'use client'

import { useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import {
  AlertTriangle,
  CalendarDays,
  ClipboardList,
  Clock3,
  Copy,
  Loader2,
  MapPin,
  MessageCircle,
  Phone,
  ShieldAlert,
  UserRound,
} from 'lucide-react'
import CityAutocomplete from '@/components/CityAutocomplete'
import { fetchJson } from '@/lib/api'
import { useToast } from '@/components/Toast'

type EmergencyMode = 'GENERAL' | 'PATIENT'

type EmergencyOperationalStatus =
  | 'PREFERRED'
  | 'AVAILABLE'
  | 'AVAILABLE_WITH_CAVEATS'
  | 'BLOCKED'
  | 'REST'
  | 'OUT_OF_HOURS'

type EmergencyCaseRecommendation =
  | 'MOST_RECOMMENDED'
  | 'RECOMMENDED'
  | 'WITH_REMARKS'
  | 'LOW_PRIORITY'

interface EmergencyReason {
  type: 'positive' | 'warning' | 'danger' | 'info'
  label: string
  detail?: string
}

interface EmergencyPatientOption {
  id: number
  name: string
  status: string
  cityLabel: string
}

interface EmergencyPatientContext {
  id: number
  name: string
  status: string
  cityLabel: string
  caseContactPhone: string
  caseContactName: string
  riskLevel: string | null
  recommendedProfType: string | null
  preferredGender: string
  scheduleSummary: string
}

interface EmergencyProfessionalResult {
  id: number
  name: string
  type: string
  gender: string | null
  phone: string
  phoneDigits: string
  city: string
  acceptedCitiesList: string[]
  operationalStatus: EmergencyOperationalStatus
  generalOrder: number
  caseRecommendation: EmergencyCaseRecommendation | null
  caseScore: number
  generalScore: number
  finalSortScore: number
  preferredHoursMatch: boolean
  availableHoursMatch: boolean
  restActive: boolean
  outOfHours: boolean
  shiftConflict: boolean
  unavailableDate: boolean
  sameDayServiceExecution: boolean
  sameDayShiftCount: number
  sameDayServiceExecutionCount: number
  continuityCount: number
  reasons: EmergencyReason[]
}

interface EmergencyAvailabilityResponse {
  query: {
    mode: EmergencyMode
    date: string
    time: string
    professionalType: string
    city: string
    gender: string
    patientId: number | null
  }
  patients: EmergencyPatientOption[]
  selectedPatient: EmergencyPatientContext | null
  professionals: EmergencyProfessionalResult[]
  summary: {
    total: number
    preferred: number
    available: number
    caveats: number
    blocked: number
    resting: number
    outOfHours: number
  }
}

const TYPE_LABELS: Record<string, string> = {
  ENFERMEIRO: 'Enfermeiro(a)',
  TECNICO_ENFERMAGEM: 'Téc. Enfermagem',
  CUIDADOR: 'Cuidador(a)',
}

const TYPE_COLORS: Record<string, string> = {
  ENFERMEIRO: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200',
  TECNICO_ENFERMAGEM: 'bg-purple-50 text-purple-700 ring-1 ring-purple-200',
  CUIDADOR: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
}

const STATUS_META: Record<EmergencyOperationalStatus, { label: string; className: string }> = {
  PREFERRED: { label: 'Preferido para este horário', className: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' },
  AVAILABLE: { label: 'Disponível', className: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200' },
  AVAILABLE_WITH_CAVEATS: { label: 'Disponível com ressalvas', className: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200' },
  BLOCKED: { label: 'Bloqueado', className: 'bg-red-50 text-red-700 ring-1 ring-red-200' },
  REST: { label: 'Em descanso', className: 'bg-orange-50 text-orange-700 ring-1 ring-orange-200' },
  OUT_OF_HOURS: { label: 'Fora do horário', className: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200' },
}

const CASE_META: Record<EmergencyCaseRecommendation, { label: string; className: string }> = {
  MOST_RECOMMENDED: { label: 'Mais recomendado para o caso', className: 'bg-teal-50 text-teal-700 ring-1 ring-teal-200' },
  RECOMMENDED: { label: 'Recomendado para o caso', className: 'bg-cyan-50 text-cyan-700 ring-1 ring-cyan-200' },
  WITH_REMARKS: { label: 'Adequado com ressalvas', className: 'bg-yellow-50 text-yellow-700 ring-1 ring-yellow-200' },
  LOW_PRIORITY: { label: 'Baixa prioridade para o caso', className: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200' },
}

const RISK_LABELS: Record<string, string> = {
  BAIXO: 'Baixo',
  MEDIO: 'Médio',
  ALTO: 'Alto',
  CRITICO: 'Crítico',
}

const GENDER_LABELS: Record<string, string> = {
  F: 'Feminino',
  M: 'Masculino',
  INDIFERENTE: 'Indiferente',
}

function nowDate() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function nowTime() {
  const now = new Date()
  const hours = String(now.getHours()).padStart(2, '0')
  const minutes = String(now.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}

function genderLabel(value: string | null) {
  if (!value) return 'Não informado'
  return GENDER_LABELS[value] || value
}

function riskClass(riskLevel: string | null) {
  if (riskLevel === 'CRITICO') return 'bg-red-100 text-red-700'
  if (riskLevel === 'ALTO') return 'bg-orange-100 text-orange-700'
  if (riskLevel === 'MEDIO') return 'bg-yellow-100 text-yellow-700'
  if (riskLevel === 'BAIXO') return 'bg-green-100 text-green-700'
  return 'bg-slate-100 text-slate-600'
}

export default function EmergenciaPage() {
  const { data: session, status } = useSession()
  const { showToast } = useToast()

  const [mode, setMode] = useState<EmergencyMode>('GENERAL')
  const [date, setDate] = useState(nowDate)
  const [time, setTime] = useState(nowTime)
  const [professionalType, setProfessionalType] = useState('')
  const [city, setCity] = useState('')
  const [gender, setGender] = useState('')
  const [patientId, setPatientId] = useState('')
  const [data, setData] = useState<EmergencyAvailabilityResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (status !== 'authenticated' || (session?.user as any)?.role !== 'ADMIN') {
      return
    }

    let cancelled = false

    async function load() {
      setLoading(true)
      setError('')

      try {
        const params = new URLSearchParams({
          mode,
          date,
          time,
        })
        if (professionalType) params.set('professionalType', professionalType)
        if (city) params.set('city', city)
        if (gender) params.set('gender', gender)
        if (mode === 'PATIENT' && patientId) params.set('patientId', patientId)

        const response = await fetchJson<EmergencyAvailabilityResponse>(`/api/emergency/availability?${params.toString()}`)
        if (!cancelled) {
          setData(response)
        }
      } catch (loadError: any) {
        if (!cancelled) {
          setError(loadError.message || 'Erro ao carregar emergência')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [status, session, mode, date, time, professionalType, city, gender, patientId])

  const patientPromptVisible = mode === 'PATIENT' && !patientId
  const summary = data?.summary
  const professionals = data?.professionals || []

  const visibleReasons = useMemo(() => {
    return (entry: EmergencyProfessionalResult) => {
      const reasons = [...entry.reasons]
      reasons.sort((left, right) => {
        const order = { danger: 0, warning: 1, positive: 2, info: 3 }
        return order[left.type] - order[right.type]
      })
      return reasons.slice(0, 4)
    }
  }, [])

  function buildWhatsAppUrl(professional: EmergencyProfessionalResult) {
    const message = data?.selectedPatient
      ? `Olá, precisamos de uma cobertura urgente para ${data.selectedPatient.name} em ${date} às ${time}.`
      : `Olá, precisamos de uma cobertura urgente em ${date} às ${time}.`

    return `https://wa.me/${professional.phoneDigits}?text=${encodeURIComponent(message)}`
  }

  async function handleCopyNumber(phone: string) {
    try {
      await navigator.clipboard.writeText(phone)
      showToast('Número copiado')
    } catch {
      showToast('Não foi possível copiar o número', 'error')
    }
  }

  if (status === 'loading') {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
      </div>
    )
  }

  if ((session?.user as any)?.role !== 'ADMIN') {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <ShieldAlert className="mx-auto h-10 w-10 text-slate-400" />
          <h1 className="mt-4 text-xl font-semibold text-slate-800">Acesso restrito</h1>
          <p className="mt-2 text-sm text-slate-500">Esta página é exclusiva para administradores.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-slate-900 px-6 py-8 text-white shadow-xl">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-emerald-200">
              <AlertTriangle className="h-3.5 w-3.5" />
              Emergência operacional
            </div>
            <h1 className="mt-4 text-3xl font-bold">Triagem rápida para cobertura urgente</h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-200">
              Veja todos os profissionais ativos ordenados por compatibilidade operacional para um horário específico.
              No modo por paciente, a página adiciona o contexto do caso sem alterar o comportamento de /alocacao.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setMode('GENERAL')}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                mode === 'GENERAL'
                  ? 'bg-emerald-500 text-white'
                  : 'bg-white/10 text-slate-100 hover:bg-white/15'
              }`}
            >
              Modo geral
            </button>
            <button
              type="button"
              onClick={() => setMode('PATIENT')}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                mode === 'PATIENT'
                  ? 'bg-emerald-500 text-white'
                  : 'bg-white/10 text-slate-100 hover:bg-white/15'
              }`}
            >
              Por paciente / caso
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid gap-4 xl:grid-cols-[1.1fr,1fr,1fr,1fr]">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Data</span>
            <div className="relative">
              <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
              />
            </div>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Hora</span>
            <div className="relative">
              <Clock3 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="time"
                value={time}
                onChange={(event) => setTime(event.target.value)}
                className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
              />
            </div>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Tipo profissional</span>
            <select
              value={professionalType}
              onChange={(event) => setProfessionalType(event.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
            >
              <option value="">Todos os tipos</option>
              <option value="CUIDADOR">Cuidador(a)</option>
              <option value="TECNICO_ENFERMAGEM">Téc. Enfermagem</option>
              <option value="ENFERMEIRO">Enfermeiro(a)</option>
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Gênero</span>
            <select
              value={gender}
              onChange={(event) => setGender(event.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
            >
              <option value="">Todos</option>
              <option value="F">Feminino</option>
              <option value="M">Masculino</option>
            </select>
          </label>
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-[1.2fr,1fr]">
          <div>
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Cidade</span>
            <CityAutocomplete
              value={city}
              onChange={setCity}
              placeholder="Filtrar por cidade-base ou cidades aceitas"
            />
          </div>

          {mode === 'PATIENT' && (
            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Paciente / caso</span>
              <select
                value={patientId}
                onChange={(event) => setPatientId(event.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
              >
                <option value="">Selecione um paciente operacional</option>
                {(data?.patients || []).map((patient) => (
                  <option key={patient.id} value={patient.id}>
                    {patient.name} · {patient.cityLabel || 'Sem cidade'} · {patient.status}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      {data?.selectedPatient && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-slate-800">{data.selectedPatient.name}</h2>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                  {data.selectedPatient.status}
                </span>
                {data.selectedPatient.riskLevel && (
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${riskClass(data.selectedPatient.riskLevel)}`}>
                    Risco {RISK_LABELS[data.selectedPatient.riskLevel] || data.selectedPatient.riskLevel}
                  </span>
                )}
              </div>
              <div className="mt-3 space-y-1 text-sm text-slate-600">
                <p>
                  <strong className="text-slate-800">Cidade:</strong> {data.selectedPatient.cityLabel || 'Não informada'}
                </p>
                <p>
                  <strong className="text-slate-800">Agenda:</strong> {data.selectedPatient.scheduleSummary}
                </p>
                <p>
                  <strong className="text-slate-800">Contato do caso:</strong> {data.selectedPatient.caseContactName || '—'} · {data.selectedPatient.caseContactPhone || '—'}
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-slate-50 p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tipo mínimo recomendado</div>
                <div className="mt-1 text-sm font-semibold text-slate-800">
                  {data.selectedPatient.recommendedProfType ? (TYPE_LABELS[data.selectedPatient.recommendedProfType] || data.selectedPatient.recommendedProfType) : 'Não definido'}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Gênero preferido</div>
                <div className="mt-1 text-sm font-semibold text-slate-800">
                  {genderLabel(data.selectedPatient.preferredGender)}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {patientPromptVisible && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Selecione um paciente para ativar a recomendação contextual do caso. Sem paciente selecionado, a lista continua útil, mas funciona como triagem geral.
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {summary && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total</div>
            <div className="mt-2 text-3xl font-bold text-slate-800">{summary.total}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Preferidos</div>
            <div className="mt-2 text-3xl font-bold text-emerald-700">{summary.preferred}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Disponíveis</div>
            <div className="mt-2 text-3xl font-bold text-blue-700">{summary.available}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Com ressalvas</div>
            <div className="mt-2 text-3xl font-bold text-amber-700">{summary.caveats}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Bloqueados</div>
            <div className="mt-2 text-3xl font-bold text-red-700">{summary.blocked}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Descanso / fora</div>
            <div className="mt-2 text-3xl font-bold text-slate-700">{summary.resting + summary.outOfHours}</div>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-5 py-4">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-800">Profissionais para resposta imediata</h2>
              <p className="mt-1 text-sm text-slate-500">
                Lista completa, sempre visível, ordenada por compatibilidade operacional para {date.split('-').reverse().join('/')} às {time}.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
              <ClipboardList className="h-3.5 w-3.5" />
              {mode === 'PATIENT' ? 'Modo por paciente' : 'Modo geral'}
            </div>
          </div>
        </div>

        {loading ? (
          <div className="flex h-48 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
          </div>
        ) : professionals.length === 0 ? (
          <div className="px-5 py-12 text-center text-sm text-slate-400">
            Nenhum profissional ativo encontrado com os filtros atuais.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {professionals.map((professional, index) => {
              const statusMeta = STATUS_META[professional.operationalStatus]
              const caseMeta = professional.caseRecommendation ? CASE_META[professional.caseRecommendation] : null

              return (
                <div key={professional.id} className="px-5 py-5">
                  <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-slate-900 px-2 text-xs font-bold text-white">
                          {index + 1}
                        </span>
                        <h3 className="text-lg font-semibold text-slate-800">{professional.name}</h3>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${TYPE_COLORS[professional.type] || 'bg-slate-100 text-slate-700 ring-1 ring-slate-200'}`}>
                          {TYPE_LABELS[professional.type] || professional.type}
                        </span>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusMeta.className}`}>
                          {statusMeta.label}
                        </span>
                        {caseMeta && (
                          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${caseMeta.className}`}>
                            {caseMeta.label}
                          </span>
                        )}
                      </div>

                      <div className="mt-3 grid gap-3 text-sm text-slate-600 md:grid-cols-3">
                        <div className="inline-flex items-center gap-2">
                          <Phone className="h-4 w-4 text-slate-400" />
                          {professional.phone}
                        </div>
                        <div className="inline-flex items-center gap-2">
                          <MapPin className="h-4 w-4 text-slate-400" />
                          {professional.city || 'Sem cidade-base'}
                        </div>
                        <div className="inline-flex items-center gap-2">
                          <UserRound className="h-4 w-4 text-slate-400" />
                          {genderLabel(professional.gender)}
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2">
                        {visibleReasons(professional).map((reason, reasonIndex) => (
                          <span
                            key={`${professional.id}-${reasonIndex}`}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                              reason.type === 'danger'
                                ? 'bg-red-50 text-red-700'
                                : reason.type === 'warning'
                                  ? 'bg-amber-50 text-amber-700'
                                  : reason.type === 'positive'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-slate-100 text-slate-600'
                            }`}
                            title={reason.detail || reason.label}
                          >
                            {reason.type === 'danger' ? '✕' : reason.type === 'warning' ? '⚠' : reason.type === 'positive' ? '✓' : 'ℹ'}
                            {reason.label}
                          </span>
                        ))}
                      </div>

                      <div className="mt-4 grid gap-3 text-xs text-slate-500 sm:grid-cols-2 xl:grid-cols-4">
                        <div className="rounded-xl bg-slate-50 px-3 py-2">
                          <div className="font-semibold text-slate-700">Ordem geral</div>
                          <div className="mt-1">Bucket {professional.generalOrder + 1}</div>
                        </div>
                        <div className="rounded-xl bg-slate-50 px-3 py-2">
                          <div className="font-semibold text-slate-700">Shifts no horário</div>
                          <div className="mt-1">{professional.shiftConflict ? 'Conflito ativo' : `${professional.sameDayShiftCount} no dia`}</div>
                        </div>
                        <div className="rounded-xl bg-slate-50 px-3 py-2">
                          <div className="font-semibold text-slate-700">Serviços no dia</div>
                          <div className="mt-1">{professional.sameDayServiceExecutionCount}</div>
                        </div>
                        <div className="rounded-xl bg-slate-50 px-3 py-2">
                          <div className="font-semibold text-slate-700">Continuidade</div>
                          <div className="mt-1">{professional.continuityCount} plantão(ões) no mês</div>
                        </div>
                      </div>
                    </div>

                    <div className="flex w-full flex-col gap-2 xl:w-60">
                      <a
                        href={buildWhatsAppUrl(professional)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700"
                      >
                        <MessageCircle className="h-4 w-4" />
                        Abrir WhatsApp
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopyNumber(professional.phone)}
                        className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                      >
                        <Copy className="h-4 w-4" />
                        Copiar número
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
