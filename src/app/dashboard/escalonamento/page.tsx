'use client'

import { useState, useEffect, useCallback } from 'react'
import { useSession } from 'next-auth/react'
import {
  ChevronRight,
  ChevronDown,
  Plus,
  Trash2,
  X,
  Search,
  Loader2,
  ShieldAlert,
} from 'lucide-react'
import { fetchJson, fetchMutation, ApiError } from '@/lib/api'

interface EscalationRule {
  id: number
  conditionCode: string
  conditionName: string
  category: string
  minProfessional: string
  notes: string | null
}

const CATEGORIES = [
  { value: 'NEUROLOGICO', label: 'Neurológico' },
  { value: 'CARDIOVASCULAR', label: 'Cardiovascular' },
  { value: 'RESPIRATORIO', label: 'Respiratório' },
  { value: 'MOBILIDADE', label: 'Mobilidade' },
  { value: 'ENDOCRINO', label: 'Endócrino' },
  { value: 'PSIQUIATRICO', label: 'Psiquiátrico' },
  { value: 'GASTRO', label: 'Gastrointestinal' },
  { value: 'ALIMENTACAO', label: 'Alimentação' },
  { value: 'MEDICACAO', label: 'Medicação' },
  { value: 'PELE', label: 'Integridade Cutânea' },
  { value: 'ELIMINACOES', label: 'Eliminações' },
] as const

const PROFESSIONAL_LEVELS = [
  { value: 'CUIDADOR', label: 'Cuidador', color: 'bg-green-500 text-white' },
  { value: 'TECNICO_ENFERMAGEM', label: 'Tec. Enfermagem', color: 'bg-purple-500 text-white' },
  { value: 'ENFERMEIRO', label: 'Enfermeiro', color: 'bg-blue-500 text-white' },
] as const

const CATEGORY_MAP: Record<string, string> = Object.fromEntries(
  CATEGORIES.map((c) => [c.value, c.label])
)

export default function EscalonamentoPage() {
  const { data: session } = useSession()
  const [rules, setRules] = useState<EscalationRule[]>([])
  const [loading, setLoading] = useState(true)
  const [filterCategory, setFilterCategory] = useState('')
  const [search, setSearch] = useState('')
  const [collapsedCategories, setCollapsedCategories] = useState<Set<string>>(new Set())
  const [showAddForm, setShowAddForm] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null)
  const [saving, setSaving] = useState<number | null>(null)
  const [error, setError] = useState('')

  const [newRule, setNewRule] = useState({
    conditionCode: '',
    conditionName: '',
    category: '',
    minProfessional: 'CUIDADOR',
  })

  const fetchRules = useCallback(async () => {
    try {
      setLoading(true)
      const data = await fetchJson<EscalationRule[]>('/api/escalation')
      setRules(data)
    } catch {
      setError('Erro ao carregar regras de escalonamento')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchRules()
  }, [fetchRules])

  const handleLevelChange = async (rule: EscalationRule, newLevel: string) => {
    if (rule.minProfessional === newLevel) return
    setSaving(rule.id)
    try {
      const updated = await fetchMutation<EscalationRule>(`/api/escalation/${rule.id}`, 'PUT', { minProfessional: newLevel })
      setRules((prev) => prev.map((r) => (r.id === rule.id ? updated : r)))
    } catch {
      setError('Erro ao atualizar nível profissional')
    } finally {
      setSaving(null)
    }
  }

  const handleCreate = async () => {
    if (!newRule.conditionCode || !newRule.conditionName || !newRule.category) {
      setError('Preencha todos os campos obrigatorios')
      return
    }
    try {
      const created = await fetchMutation<EscalationRule>('/api/escalation', 'POST', newRule)
      setRules((prev) => [...prev, created])
      setNewRule({ conditionCode: '', conditionName: '', category: '', minProfessional: 'CUIDADOR' })
      setShowAddForm(false)
      setError('')
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError('Ja existe uma regra com esse codigo')
      } else {
        setError('Erro ao criar condição')
      }
    }
  }

  const handleDelete = async (id: number) => {
    try {
      await fetchMutation(`/api/escalation/${id}`, 'DELETE')
      setRules((prev) => prev.filter((r) => r.id !== id))
      setDeleteConfirm(null)
    } catch {
      setError('Erro ao excluir condição')
    }
  }

  const toggleCategory = (cat: string) => {
    setCollapsedCategories((prev) => {
      const next = new Set(prev)
      if (next.has(cat)) next.delete(cat)
      else next.add(cat)
      return next
    })
  }

  // Filter and group
  const filtered = rules.filter((r) => {
    if (filterCategory && r.category !== filterCategory) return false
    if (search && !r.conditionName.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  const grouped = filtered.reduce<Record<string, EscalationRule[]>>((acc, rule) => {
    if (!acc[rule.category]) acc[rule.category] = []
    acc[rule.category].push(rule)
    return acc
  }, {})

  const sortedCategories = CATEGORIES.filter((c) => grouped[c.value]).map((c) => c.value)

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="h-10 w-10 animate-spin text-teal-600" />
      </div>
    )
  }

  // ─── Auth guard ─────────────────────────────────────────────────
  if (session && session.user?.role !== 'ADMIN') {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2">
        <ShieldAlert className="h-10 w-10 text-slate-400" />
        <div className="text-lg font-semibold text-slate-700">Acesso Negado</div>
        <p className="text-sm text-slate-500">Você não tem permissão para acessar o módulo de escalonamento.</p>
      </div>
    )
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-800">Configuração de Escalonamento</h1>
        <p className="text-slate-500 mt-1">
          Defina qual tipo de profissional é necessário para cada condição clínica
        </p>
      </div>

      {/* Hierarchy indicator */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 mb-6 shadow-sm">
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
          Hierarquia de Escalonamento
        </p>
        <div className="flex items-center justify-center gap-3 flex-wrap">
          <span className="inline-flex items-center px-4 py-2 rounded-full bg-green-100 text-green-700 font-semibold text-sm">
            Cuidador
          </span>
          <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
          <span className="inline-flex items-center px-4 py-2 rounded-full bg-purple-100 text-purple-700 font-semibold text-sm">
            Técnico de Enfermagem
          </span>
          <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
          <span className="inline-flex items-center px-4 py-2 rounded-full bg-blue-100 text-blue-700 font-semibold text-sm">
            Enfermeiro
          </span>
        </div>
      </div>

      {/* Error banner */}
      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError('')} className="text-red-400 hover:text-red-600 ml-4">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <select
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className="border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-700 bg-white focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none"
        >
          <option value="">Todas as categorias</option>
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar condição por nome..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full border border-slate-300 rounded-lg pl-9 pr-3 py-2 text-sm text-slate-700 focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none"
          />
        </div>
      </div>

      {/* Grouped conditions */}
      {sortedCategories.length === 0 ? (
        <div className="text-center py-16 text-slate-400">
          <p className="text-lg">Nenhuma condição encontrada</p>
          <p className="text-sm mt-1">Ajuste os filtros ou adicione uma nova condição</p>
        </div>
      ) : (
        <div className="space-y-4 mb-8">
          {sortedCategories.map((cat) => {
            const isCollapsed = collapsedCategories.has(cat)
            const items = grouped[cat]
            return (
              <div key={cat} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                <button
                  onClick={() => toggleCategory(cat)}
                  className="w-full flex items-center justify-between px-5 py-3.5 hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    {isCollapsed ? (
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                    <h3 className="font-semibold text-slate-700">{CATEGORY_MAP[cat] || cat}</h3>
                    <span className="text-xs bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full">
                      {items.length}
                    </span>
                  </div>
                </button>

                {!isCollapsed && (
                  <div className="border-t border-slate-100">
                    {items.map((rule) => (
                      <div
                        key={rule.id}
                        className="flex flex-col sm:flex-row items-start sm:items-center justify-between px-5 py-3 border-b border-slate-50 last:border-b-0 gap-3"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-slate-700 truncate">{rule.conditionName}</p>
                          <p className="text-xs text-slate-400">{rule.conditionCode}</p>
                        </div>

                        {/* Level selector */}
                        <div className="flex items-center gap-0">
                          <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden">
                            {PROFESSIONAL_LEVELS.map((level) => {
                              const isSelected = rule.minProfessional === level.value
                              const isSaving = saving === rule.id
                              let pillClass = 'px-3 py-1.5 text-xs font-medium transition-all cursor-pointer '
                              if (isSelected) {
                                pillClass += level.color
                              } else {
                                pillClass += 'bg-white text-slate-400 hover:bg-slate-50'
                              }
                              return (
                                <button
                                  key={level.value}
                                  onClick={() => handleLevelChange(rule, level.value)}
                                  disabled={isSaving}
                                  className={pillClass}
                                  title={level.label}
                                >
                                  {level.label}
                                </button>
                              )
                            })}
                          </div>
                        </div>

                        {/* Delete */}
                        {deleteConfirm === rule.id ? (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              onClick={() => handleDelete(rule.id)}
                              className="text-xs px-2.5 py-1 bg-red-500 text-white rounded-md hover:bg-red-600 transition-colors"
                            >
                              Confirmar
                            </button>
                            <button
                              onClick={() => setDeleteConfirm(null)}
                              className="text-xs px-2.5 py-1 bg-slate-100 text-slate-600 rounded-md hover:bg-slate-200 transition-colors"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setDeleteConfirm(rule.id)}
                            className="text-slate-300 hover:text-red-500 transition-colors shrink-0"
                            title="Excluir condição"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Add condition section */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
        {!showAddForm ? (
          <button
            onClick={() => setShowAddForm(true)}
            className="flex items-center gap-2 text-teal-600 hover:text-teal-700 font-medium text-sm transition-colors"
          >
            <Plus className="w-5 h-5" />
            Adicionar Condição
          </button>
        ) : (
          <div>
            <h3 className="text-sm font-semibold text-slate-700 mb-4">Nova Condição Clinica</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Codigo</label>
                <input
                  type="text"
                  value={newRule.conditionCode}
                  onChange={(e) => setNewRule({ ...newRule, conditionCode: e.target.value.toUpperCase() })}
                  placeholder="Ex: ALZHEIMER"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-700 focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Nome</label>
                <input
                  type="text"
                  value={newRule.conditionName}
                  onChange={(e) => setNewRule({ ...newRule, conditionName: e.target.value })}
                  placeholder="Ex: Alzheimer"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-700 focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Categoria</label>
                <select
                  value={newRule.category}
                  onChange={(e) => setNewRule({ ...newRule, category: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-700 bg-white focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none"
                >
                  <option value="">Selecione...</option>
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Tipo Minimo</label>
                <select
                  value={newRule.minProfessional}
                  onChange={(e) => setNewRule({ ...newRule, minProfessional: e.target.value })}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-700 bg-white focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none"
                >
                  {PROFESSIONAL_LEVELS.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex items-center gap-3 mt-4">
              <button
                onClick={handleCreate}
                className="px-4 py-2 bg-teal-600 text-white text-sm font-medium rounded-lg hover:bg-teal-700 transition-colors"
              >
                Salvar
              </button>
              <button
                onClick={() => {
                  setShowAddForm(false)
                  setNewRule({ conditionCode: '', conditionName: '', category: '', minProfessional: 'CUIDADOR' })
                  setError('')
                }}
                className="px-4 py-2 bg-slate-100 text-slate-600 text-sm font-medium rounded-lg hover:bg-slate-200 transition-colors"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
