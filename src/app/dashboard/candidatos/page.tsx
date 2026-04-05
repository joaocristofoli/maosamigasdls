'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import {
  ChevronRight,
  FileQuestion,
  Filter,
  Loader2,
  Search,
  ShieldAlert,
} from 'lucide-react'
import { fetchJson } from '@/lib/api'
import {
  CANDIDATE_PROFESSIONAL_TYPE_OPTIONS,
  CANDIDATE_PROFESSIONAL_TYPE_LABELS,
  CANDIDATE_SOURCE_LABELS,
  CANDIDATE_STATUS_COLORS,
  CANDIDATE_STATUS_LABELS,
  CANDIDATE_STATUS_OPTIONS,
  CANDIDATE_TYPE_COLORS,
  type SerializedCandidate,
} from '@/lib/candidate-domain'
import { EmptyState } from '@/components/EmptyState'

interface Candidate extends SerializedCandidate {
  id: number
  createdAt: string
  updatedAt: string
}

export default function CandidatosPage() {
  const { data: session, status } = useSession()
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState('')

  useEffect(() => {
    let cancelled = false

    async function loadCandidates() {
      setLoading(true)
      setError('')

      try {
        const params = new URLSearchParams()
        if (search.trim()) params.set('search', search.trim())
        if (statusFilter) params.set('status', statusFilter)
        if (typeFilter) params.set('professionalType', typeFilter)

        const data = await fetchJson<Candidate[]>(`/api/candidates?${params.toString()}`)
        if (!cancelled) {
          setCandidates(data)
        }
      } catch (loadError: any) {
        if (!cancelled) {
          setError(loadError.message || 'Erro ao carregar candidatos')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    loadCandidates()
    return () => {
      cancelled = true
    }
  }, [search, statusFilter, typeFilter])

  const stats = [
    { label: 'Total', value: candidates.length },
    { label: 'Novos', value: candidates.filter((candidate) => candidate.status === 'NOVO').length },
    { label: 'Quiz enviado', value: candidates.filter((candidate) => candidate.status === 'QUIZ_ENVIADO').length },
    { label: 'Em entrevista', value: candidates.filter((candidate) => candidate.status === 'EM_ENTREVISTA').length },
  ]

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
        <p className="text-sm text-slate-500">Você não tem permissão para acessar o módulo de candidatos.</p>
      </div>
    )
  }

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Candidatos</h1>
          <p className="mt-1 text-sm text-slate-500">
            Banco de talentos separado dos profissionais ativos e do fluxo operacional.
          </p>
        </div>
        <Link
          href="/trabalhe-conosco"
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-teal-700"
        >
          Abrir página pública
        </Link>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((item) => (
          <div key={item.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-sm font-medium text-slate-500">{item.label}</p>
            <p className="mt-2 text-3xl font-bold text-slate-800">{item.value}</p>
          </div>
        ))}
      </div>

      <div className="mb-6 flex flex-col gap-3 lg:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por nome, CPF, telefone, email ou cidade..."
            className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-4 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
          />
        </div>

        <div className="relative lg:w-56">
          <Filter className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="w-full appearance-none rounded-xl border border-slate-300 py-2.5 pl-10 pr-10 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
          >
            <option value="">Todos os status</option>
            {CANDIDATE_STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div className="relative lg:w-56">
          <Filter className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <select
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
            className="w-full appearance-none rounded-xl border border-slate-300 py-2.5 pl-10 pr-10 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
          >
            <option value="">Todas as áreas</option>
            {CANDIDATE_PROFESSIONAL_TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex h-40 items-center justify-center rounded-2xl border border-slate-200 bg-white">
          <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
        </div>
      ) : candidates.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white">
          <EmptyState
            icon={FileQuestion}
            title="Nenhum candidato encontrado"
            description="As novas candidaturas públicas aparecerão aqui, separadas dos profissionais ativos."
          />
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="hidden grid-cols-[2fr,1.2fr,1.2fr,1.2fr,auto] gap-4 border-b border-slate-200 bg-slate-50 px-6 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 lg:grid">
            <span>Candidato</span>
            <span>Área</span>
            <span>Status</span>
            <span>Cidade</span>
            <span />
          </div>

          <div className="divide-y divide-slate-100">
            {candidates.map((candidate) => (
              <Link
                key={candidate.id}
                href={`/dashboard/candidatos/${candidate.id}`}
                className="block px-6 py-4 transition hover:bg-slate-50"
              >
                <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[2fr,1.2fr,1.2fr,1.2fr,auto] lg:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold text-slate-800">{candidate.fullName}</span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500">
                        {CANDIDATE_SOURCE_LABELS[candidate.source] || candidate.source}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-500">
                      {candidate.phone} · {candidate.email}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      CPF {candidate.cpf} · {new Date(candidate.createdAt).toLocaleDateString('pt-BR')}
                    </p>
                  </div>

                  <div>
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${CANDIDATE_TYPE_COLORS[candidate.professionalType] || 'bg-slate-100 text-slate-700 ring-1 ring-slate-200'}`}>
                      {CANDIDATE_PROFESSIONAL_TYPE_LABELS[candidate.professionalType] || candidate.professionalType}
                    </span>
                  </div>

                  <div>
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${CANDIDATE_STATUS_COLORS[candidate.status] || 'bg-slate-100 text-slate-700 ring-1 ring-slate-200'}`}>
                      {CANDIDATE_STATUS_LABELS[candidate.status] || candidate.status}
                    </span>
                  </div>

                  <div className="text-sm text-slate-600">{candidate.city}</div>

                  <div className="flex items-center justify-end text-slate-400">
                    <ChevronRight className="h-5 w-5" />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
