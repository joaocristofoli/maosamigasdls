'use client'

import { useState, useEffect, useCallback } from 'react'
import { useSession } from 'next-auth/react'
import { Plus, Search, Edit2, Trash2, X, Filter, Loader2, Stethoscope, Phone, Mail, ShieldAlert, MapPin } from 'lucide-react'
import { validateProfessional, formatCPF, formatPhone, ValidationError } from '@/lib/validation'
import { fetchJson, fetchMutation } from '@/lib/api'
import ProfessionalProfileEditor from '@/components/ProfessionalProfileEditor'
import ProfessionalDocumentsManager from '@/components/ProfessionalDocumentsManager'
import CityAutocomplete from '@/components/CityAutocomplete'
import CityMultiSelect from '@/components/CityMultiSelect'
import { useToast } from '@/components/Toast'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { FormField } from '@/components/FormField'
import { EmptyState } from '@/components/EmptyState'
import {
  defaultProfessionalProfileData,
  parseProfessionalProfileData,
  serializeProfessionalProfileData,
  validateProfessionalFormalization,
  type ProfessionalProfileData,
} from '@/lib/professional-profile'

interface Professional {
  id: string
  name: string
  cpf: string
  phone: string | null
  email: string | null
  city: string | null
  cityLabel: string
  acceptedCities: string | null
  acceptedCitiesList: string[]
  type: 'ENFERMEIRO' | 'TECNICO_ENFERMAGEM' | 'CUIDADOR'
  gender: 'M' | 'F' | null
  status: 'ATIVO' | 'INATIVO'
  notes: string | null
  profileData: string | null
  availableHours: string | null
  preferredHours: string | null
  avoidHours: string | null
  unavailableDates: string | null
  createdAt: string
  updatedAt: string
}

interface TimeSlot {
  day: number
  start: string
  end: string
}

interface PricingConfigResponse {
  baseValues?: Partial<Record<'CUIDADOR' | 'TECNICO_ENFERMAGEM' | 'ENFERMEIRO', number>>
}

const typeLabels: Record<string, string> = {
  ENFERMEIRO: 'Enfermeiro(a)',
  TECNICO_ENFERMAGEM: 'Tec. Enfermagem',
  CUIDADOR: 'Cuidador(a)',
}

const typeColors: Record<string, string> = {
  ENFERMEIRO: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200',
  TECNICO_ENFERMAGEM: 'bg-purple-50 text-purple-700 ring-1 ring-purple-200',
  CUIDADOR: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
}

const typeOptions = [
  { value: 'ENFERMEIRO', label: 'Enfermeiro' },
  { value: 'TECNICO_ENFERMAGEM', label: 'Técnico de Enfermagem' },
  { value: 'CUIDADOR', label: 'Cuidador' },
]

const dayNames = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

const emptyForm = {
  name: '',
  cpf: '',
  phone: '',
  email: '',
  city: '',
  type: 'ENFERMEIRO',
  gender: '',
  status: 'ATIVO',
  notes: '',
}

function parseTimeSlots(json: string | null): TimeSlot[] {
  if (!json) return []
  try {
    const parsed = JSON.parse(json)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function parseDates(json: string | null): string[] {
  if (!json) return []
  try {
    const parsed = JSON.parse(json)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function WeeklyScheduleEditor({
  label,
  description,
  slots,
  onChange,
}: {
  label: string
  description: string
  slots: TimeSlot[]
  onChange: (slots: TimeSlot[]) => void
}) {
  function addSlot(day: number) {
    onChange([...slots, { day, start: '08:00', end: '18:00' }])
  }

  function removeSlot(index: number) {
    onChange(slots.filter((_, i) => i !== index))
  }

  function updateSlot(index: number, field: 'start' | 'end', value: string) {
    const updated = slots.map((s, i) => (i === index ? { ...s, [field]: value } : s))
    onChange(updated)
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
      <h4 className="text-sm font-semibold text-slate-800">{label}</h4>
      <p className="mb-3 text-xs text-slate-500">{description}</p>
      <div className="space-y-2">
        {dayNames.map((dayName, dayIndex) => {
          const daySlots = slots
            .map((s, i) => ({ ...s, _index: i }))
            .filter((s) => s.day === dayIndex)
          return (
            <div key={dayIndex} className="rounded-md border border-slate-200 bg-white p-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700 w-20">{dayName}</span>
                <button
                  type="button"
                  onClick={() => addSlot(dayIndex)}
                  className="inline-flex items-center gap-1 rounded bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-700 transition-colors hover:bg-teal-100"
                >
                  <Plus className="h-3 w-3" />
                  Horario
                </button>
              </div>
              {daySlots.length > 0 && (
                <div className="mt-1.5 space-y-1">
                  {daySlots.map((slot) => (
                    <div key={slot._index} className="flex items-center gap-2">
                      <input
                        type="time"
                        value={slot.start}
                        onChange={(e) => updateSlot(slot._index, 'start', e.target.value)}
                        className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                      />
                      <span className="text-xs text-slate-400">ate</span>
                      <input
                        type="time"
                        value={slot.end}
                        onChange={(e) => updateSlot(slot._index, 'end', e.target.value)}
                        className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                      />
                      <button
                        type="button"
                        onClick={() => removeSlot(slot._index)}
                        className="rounded p-0.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-500"
                        title="Remover"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function UnavailableDatesEditor({
  dates,
  onChange,
}: {
  dates: string[]
  onChange: (dates: string[]) => void
}) {
  const [newDate, setNewDate] = useState('')

  function addDate() {
    if (!newDate) return
    if (dates.includes(newDate)) return
    onChange([...dates, newDate].sort())
    setNewDate('')
  }

  function removeDate(date: string) {
    onChange(dates.filter((d) => d !== date))
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
      <h4 className="text-sm font-semibold text-slate-800">Dias Indisponiveis</h4>
      <p className="mb-3 text-xs text-slate-500">
        Datas especificas em que o profissional nao pode trabalhar.
      </p>
      <div className="flex items-center gap-2">
        <input
          type="date"
          value={newDate}
          onChange={(e) => setNewDate(e.target.value)}
          className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
        />
        <button
          type="button"
          onClick={addDate}
          className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-teal-700"
        >
          <Plus className="h-3.5 w-3.5" />
          Adicionar
        </button>
      </div>
      {dates.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {dates.map((date) => (
            <span
              key={date}
              className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200"
            >
              {date.split('-').reverse().join('/')}
              <button
                type="button"
                onClick={() => removeDate(date)}
                className="rounded-full p-0.5 text-slate-400 transition-colors hover:text-red-500"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

export default function ProfissionaisPage() {
  const { data: session } = useSession()
  const [professionals, setProfessionals] = useState<Professional[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filterType, setFilterType] = useState('')
  const [search, setSearch] = useState('')

  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [profileData, setProfileData] = useState<ProfessionalProfileData>(defaultProfessionalProfileData)
  const [acceptedCities, setAcceptedCities] = useState<string[]>([])
  const [availableHours, setAvailableHours] = useState<TimeSlot[]>([])
  const [preferredHours, setPreferredHours] = useState<TimeSlot[]>([])
  const [avoidHours, setAvoidHours] = useState<TimeSlot[]>([])
  const [unavailableDates, setUnavailableDates] = useState<string[]>([])
  const [pricingBaseValues, setPricingBaseValues] = useState<Record<'CUIDADOR' | 'TECNICO_ENFERMAGEM' | 'ENFERMEIRO', number>>({
    CUIDADOR: 0,
    TECNICO_ENFERMAGEM: 0,
    ENFERMEIRO: 0,
  })
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [inactivationPromptOpen, setInactivationPromptOpen] = useState(false)
  const [inactivationReason, setInactivationReason] = useState('')

  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  const { showToast } = useToast()

  const fetchProfessionals = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams()
      if (search) params.set('search', search)
      if (filterType) params.set('type', filterType)
      const data = await fetchJson<Professional[]>(`/api/professionals?${params.toString()}`)
      setProfessionals(data)
    } catch (err: any) {
      setError(err.message || 'Erro ao carregar profissionais')
    } finally {
      setLoading(false)
    }
  }, [search, filterType])

  const fetchPricingBaseValues = useCallback(async () => {
    try {
      const data = await fetchJson<PricingConfigResponse>('/api/pricing')
      setPricingBaseValues({
        CUIDADOR: data.baseValues?.CUIDADOR ?? 0,
        TECNICO_ENFERMAGEM: data.baseValues?.TECNICO_ENFERMAGEM ?? 0,
        ENFERMEIRO: data.baseValues?.ENFERMEIRO ?? 0,
      })
    } catch (err) {
      console.error('Erro ao carregar valores base da precificação:', err)
    }
  }, [])

  useEffect(() => {
    fetchProfessionals()
  }, [fetchProfessionals])

  useEffect(() => {
    fetchPricingBaseValues()
  }, [fetchPricingBaseValues])

  function getDefaultBaseRate(type: string) {
    if (type === 'CUIDADOR' || type === 'TECNICO_ENFERMAGEM' || type === 'ENFERMEIRO') {
      return pricingBaseValues[type]
    }
    return null
  }

  function formatCurrency(value: number | null | undefined) {
    if (value == null || Number.isNaN(value)) return '--'
    return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  }

  function openCreateModal() {
    setEditingId(null)
    setForm(emptyForm)
    setProfileData(defaultProfessionalProfileData)
    setAcceptedCities([])
    setAvailableHours([])
    setPreferredHours([])
    setAvoidHours([])
    setUnavailableDates([])
    setFormError('')
    setFieldErrors({})
    setInactivationPromptOpen(false)
    setInactivationReason('')
    setModalOpen(true)
  }

  function openEditModal(p: Professional) {
    setEditingId(p.id)
    setForm({
      name: p.name,
      cpf: p.cpf,
      phone: p.phone ?? '',
      email: p.email ?? '',
      city: p.cityLabel || p.city || '',
      type: p.type,
      gender: p.gender ?? '',
      status: p.status,
      notes: p.notes ?? '',
    })
    setProfileData(parseProfessionalProfileData(p.profileData))
    setAcceptedCities(p.acceptedCitiesList || [])
    setAvailableHours(parseTimeSlots(p.availableHours))
    setPreferredHours(parseTimeSlots(p.preferredHours))
    setAvoidHours(parseTimeSlots(p.avoidHours))
    setUnavailableDates(parseDates(p.unavailableDates))
    setFormError('')
    setFieldErrors({})
    setInactivationPromptOpen(false)
    setInactivationReason('')
    setModalOpen(true)
  }

  function appendInactivationReasonToNotes(existingNotes: string, reason: string) {
    const trimmedReason = reason.trim()
    if (!trimmedReason) return existingNotes

    const timestamp = new Date().toLocaleString('pt-BR')
    const entry = `[Inativação ${timestamp}] ${trimmedReason}`

    if (!existingNotes.trim()) return entry
    return `${existingNotes.trim()}\n\n${entry}`
  }

  function confirmInactivation(reason?: string) {
    setForm((current) => ({
      ...current,
      status: 'INATIVO',
      notes: appendInactivationReasonToNotes(current.notes, reason || ''),
    }))
    setInactivationReason('')
    setInactivationPromptOpen(false)
  }

  function cancelInactivationPrompt() {
    setInactivationReason('')
    setInactivationPromptOpen(false)
  }

  function handleStatusChange(nextStatus: string) {
    if (nextStatus === 'INATIVO' && form.status !== 'INATIVO') {
      setInactivationReason('')
      setInactivationPromptOpen(true)
      return
    }

    setForm({ ...form, status: nextStatus })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setFormError('')
    setFieldErrors({})

    // Client-side validation
    const errors = validateProfessional({ ...form, city: form.city })
    const formalizationErrors = validateProfessionalFormalization(profileData)
    if (errors.length > 0) {
      const errorMap: Record<string, string> = {}
      errors.forEach((err: ValidationError) => {
        errorMap[err.field] = err.message
      })
      setFieldErrors(errorMap)
      return
    }
    if (formalizationErrors.length > 0) {
      const errorMap: Record<string, string> = {}
      formalizationErrors.forEach((err) => {
        if (err.field === 'hasMei') {
          errorMap.profileHasMei = err.message
        }
        if (err.field === 'driverLicenseCategory') {
          errorMap.profileDriverLicenseCategory = err.message
        }
      })
      setFieldErrors(errorMap)
      setFormError(formalizationErrors.map((item) => item.message).join(' '))
      return
    }

    setSaving(true)

    try {
      const url = editingId
        ? `/api/professionals/${editingId}`
        : '/api/professionals'
      const method = editingId ? 'PUT' : 'POST'

      const payload = {
        ...form,
        gender: form.gender || null,
        acceptedCities,
        profileData: serializeProfessionalProfileData(profileData),
        availableHours: availableHours.length > 0 ? JSON.stringify(availableHours) : '',
        preferredHours: preferredHours.length > 0 ? JSON.stringify(preferredHours) : '',
        avoidHours: avoidHours.length > 0 ? JSON.stringify(avoidHours) : '',
        unavailableDates: unavailableDates.length > 0 ? JSON.stringify(unavailableDates) : '',
      }

      await fetchMutation<Professional>(url, method, payload)

      setModalOpen(false)
      showToast(editingId ? 'Profissional atualizado com sucesso!' : 'Profissional cadastrado com sucesso!', 'success')
      fetchProfessionals()
    } catch (err: any) {
      setFormError(err.message || 'Erro ao salvar profissional')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!deleteId) return
    setDeleting(true)
    try {
      await fetchMutation(`/api/professionals/${deleteId}`, 'DELETE')
      setDeleteId(null)
      showToast('Profissional excluido com sucesso!', 'success')
      fetchProfessionals()
    } catch (err: any) {
      showToast(err.message || 'Erro ao excluir profissional', 'error')
    } finally {
      setDeleting(false)
    }
  }

  // ─── Auth guard ─────────────────────────────────────────────────
  if (session && session.user?.role !== 'ADMIN') {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2">
        <ShieldAlert className="h-10 w-10 text-slate-400" />
        <div className="text-lg font-semibold text-slate-700">Acesso Negado</div>
        <p className="text-sm text-slate-500">Você não tem permissão para acessar o módulo de profissionais.</p>
      </div>
    )
  }

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Profissionais</h1>
          <p className="mt-1 text-sm text-slate-500">
            Gerencie os profissionais de saúde cadastrados.
          </p>
        </div>
        <button
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-teal-700"
        >
          <Plus className="h-4 w-4" />
          Novo Profissional
        </button>
      </div>

      {/* Filters */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar por nome, CPF, telefone ou cidade..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-300 pl-10 pr-4 py-2 text-sm text-slate-700 placeholder-slate-400 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
          />
        </div>
        <div className="relative">
          <Filter className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="rounded-lg border border-slate-300 pl-10 pr-8 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500 appearance-none"
          >
            <option value="">Todos os tipos</option>
            {typeOptions.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="mb-4 rounded-lg bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
          </div>
        ) : professionals.length === 0 ? (
          <EmptyState
            icon={Stethoscope}
            title="Nenhum profissional encontrado"
            description="Cadastre profissionais de saúde para gerenciar sua equipe."
            actionLabel="Novo Profissional"
            onAction={openCreateModal}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50">
                <tr>
                  <th className="px-6 py-3 font-medium text-slate-600">Nome</th>
                  <th className="px-6 py-3 font-medium text-slate-600">CPF</th>
                  <th className="hidden px-6 py-3 font-medium text-slate-600 md:table-cell">Telefone</th>
                  <th className="hidden px-6 py-3 font-medium text-slate-600 lg:table-cell">Email</th>
                  <th className="hidden px-6 py-3 font-medium text-slate-600 xl:table-cell">Cidade</th>
                  <th className="px-6 py-3 font-medium text-slate-600">Tipo</th>
                  <th className="px-6 py-3 font-medium text-slate-600">Status</th>
                  <th className="px-6 py-3 font-medium text-slate-600">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {professionals.map((p) => (
                  <tr key={p.id} className="transition-colors hover:bg-slate-50">
                    {(() => {
                      const parsedProfile = parseProfessionalProfileData(p.profileData)
                      const overrideBaseRate = parsedProfile.operational.compensation.baseRateOverride
                      const defaultBaseRate = getDefaultBaseRate(p.type)
                      const effectiveBaseRate = overrideBaseRate ?? defaultBaseRate

                      return (
                        <>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-50">
                          <Stethoscope className="h-4 w-4 text-teal-600" />
                        </div>
                        <div>
                          <span className="font-medium text-slate-800">{p.name}</span>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            Base financeiro 12h: <strong>{formatCurrency(effectiveBaseRate)}</strong>{' '}
                            {overrideBaseRate != null ? (
                              <span className="text-amber-700">(override individual)</span>
                            ) : (
                              <span>(padrão da precificação)</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-slate-600">{p.cpf}</td>
                    <td className="hidden px-6 py-4 md:table-cell">
                      {p.phone ? (
                        <span className="inline-flex items-center gap-1.5 text-slate-600">
                          <Phone className="h-3.5 w-3.5 text-slate-400" />
                          {p.phone}
                        </span>
                      ) : (
                        <span className="text-slate-300">--</span>
                      )}
                    </td>
                    <td className="hidden px-6 py-4 lg:table-cell">
                      {p.email ? (
                        <span className="inline-flex items-center gap-1.5 text-slate-600">
                          <Mail className="h-3.5 w-3.5 text-slate-400" />
                          {p.email}
                        </span>
                      ) : (
                        <span className="text-slate-300">--</span>
                      )}
                    </td>
                    <td className="hidden px-6 py-4 xl:table-cell text-slate-600">
                      {p.cityLabel ? (
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-slate-400" />
                          {p.cityLabel}
                        </span>
                      ) : (
                        <span className="text-slate-300">--</span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${typeColors[p.type] || 'bg-slate-100 text-slate-700'}`}>
                        <Stethoscope className="h-3 w-3" />
                        {typeLabels[p.type] || p.type}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          p.status === 'ATIVO'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-red-50 text-red-700'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            p.status === 'ATIVO' ? 'bg-emerald-500' : 'bg-red-500'
                          }`}
                        />
                        {p.status === 'ATIVO' ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => openEditModal(p)}
                          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-teal-50 hover:text-teal-600"
                          title="Editar"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setDeleteId(p.id)}
                          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                          title="Excluir"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                        </>
                      )
                    })()}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-4xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-lg font-semibold text-slate-800">
                {editingId ? 'Editar Profissional' : 'Novo Profissional'}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit}>
              <div className="max-h-[70vh] space-y-4 overflow-y-auto px-6 py-4">
                {formError && (
                  <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                    {formError}
                  </div>
                )}
                <FormField label="Nome" required error={fieldErrors.name}>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className={`w-full rounded-lg border px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-1 ${
                      fieldErrors.name
                        ? 'border-red-300 focus:border-red-500 focus:ring-red-500'
                        : 'border-slate-300 focus:border-teal-500 focus:ring-teal-500'
                    }`}
                  />
                </FormField>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField label="CPF" required error={fieldErrors.cpf}>
                    <input
                      type="text"
                      value={form.cpf}
                      onChange={(e) => setForm({ ...form, cpf: formatCPF(e.target.value) })}
                      className={`w-full rounded-lg border px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-1 ${
                        fieldErrors.cpf
                          ? 'border-red-300 focus:border-red-500 focus:ring-red-500'
                          : 'border-slate-300 focus:border-teal-500 focus:ring-teal-500'
                      }`}
                      placeholder="000.000.000-00"
                    />
                  </FormField>
                  <FormField label="Telefone" required error={fieldErrors.phone}>
                    <input
                      type="text"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: formatPhone(e.target.value) })}
                      className={`w-full rounded-lg border px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-1 ${
                        fieldErrors.phone
                          ? 'border-red-300 focus:border-red-500 focus:ring-red-500'
                          : 'border-slate-300 focus:border-teal-500 focus:ring-teal-500'
                      }`}
                      placeholder="(00) 00000-0000"
                    />
                  </FormField>
                </div>
                <FormField label="Email" error={fieldErrors.email}>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className={`w-full rounded-lg border px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-1 ${
                      fieldErrors.email
                        ? 'border-red-300 focus:border-red-500 focus:ring-red-500'
                        : 'border-slate-300 focus:border-teal-500 focus:ring-teal-500'
                    }`}
                  />
                </FormField>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-800">Dados Híbridos de Localização</h3>
                    <p className="mt-1 text-xs text-slate-500">
                      Cidade-base e cidades aceitas ficam em formato canônico Município - UF.
                      Isso não altera a lógica atual da alocação.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <FormField label="Cidade-base" error={fieldErrors.city}>
                      <CityAutocomplete
                        value={form.city}
                        onChange={(value) => setForm({ ...form, city: value })}
                      />
                    </FormField>
                    <FormField label="Cidades aceitas para atuação">
                      <CityMultiSelect
                        value={acceptedCities}
                        onChange={setAcceptedCities}
                      />
                    </FormField>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField label="Tipo" required error={fieldErrors.type}>
                    <select
                      value={form.type}
                      onChange={(e) => setForm({ ...form, type: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                    >
                      <option value="ENFERMEIRO">Enfermeiro</option>
                      <option value="TECNICO_ENFERMAGEM">Técnico de Enfermagem</option>
                      <option value="CUIDADOR">Cuidador</option>
                    </select>
                  </FormField>
                  <FormField label="Gênero">
                    <select
                      value={form.gender}
                      onChange={(e) => setForm({ ...form, gender: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                    >
                      <option value="">Não informado</option>
                      <option value="F">Feminino</option>
                      <option value="M">Masculino</option>
                    </select>
                  </FormField>
                  <FormField label="Status">
                    <select
                      value={form.status}
                      onChange={(e) => handleStatusChange(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                    >
                      <option value="ATIVO">Ativo</option>
                      <option value="INATIVO">Inativo</option>
                    </select>
                  </FormField>
                </div>
                <FormField label="Observações internas">
                  <textarea
                    rows={3}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                    placeholder="Observações internas operacionais / administrativas"
                  />
                </FormField>

                <ProfessionalProfileEditor
                  value={profileData}
                  onChange={setProfileData}
                  defaultBaseRate={getDefaultBaseRate(form.type)}
                  professionalType={form.type}
                  fieldErrors={{
                    hasMei: fieldErrors.profileHasMei,
                    driverLicenseCategory: fieldErrors.profileDriverLicenseCategory,
                  }}
                />

                {editingId ? (
                  <ProfessionalDocumentsManager professionalId={editingId} />
                ) : (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-500">
                    Salve o profissional primeiro para liberar upload de foto e documentos.
                  </div>
                )}

                {/* Scheduling sections */}
                <hr className="border-slate-200" />
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  Os campos abaixo continuam sendo a base funcional atual da disponibilidade usada pela alocação.
                  Neste ciclo eles foram mantidos intactos, sem mudança de lógica.
                </div>

                <WeeklyScheduleEditor
                  label="Horarios Disponiveis na Semana"
                  description="Horarios em que o profissional esta disponivel para trabalhar em cada dia da semana."
                  slots={availableHours}
                  onChange={setAvailableHours}
                />

                <WeeklyScheduleEditor
                  label="Horarios Preferidos na Semana"
                  description="Horarios de preferencia do profissional em cada dia da semana."
                  slots={preferredHours}
                  onChange={setPreferredHours}
                />

                <WeeklyScheduleEditor
                  label="Horarios a Evitar na Semana"
                  description="Faixas que o profissional ate pode assumir, mas que devem ser evitadas no match automatico."
                  slots={avoidHours}
                  onChange={setAvoidHours}
                />

                <UnavailableDatesEditor
                  dates={unavailableDates}
                  onChange={setUnavailableDates}
                />
              </div>
              <div className="flex justify-end gap-3 border-t border-slate-200 px-6 py-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-700 disabled:opacity-50"
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editingId ? 'Salvar' : 'Cadastrar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={!!deleteId}
        title="Confirmar exclusão"
        message="Tem certeza que deseja excluir este profissional? Esta ação não pode ser desfeita."
        confirmLabel="Excluir"
        variant="danger"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteId(null)}
      />

      {inactivationPromptOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-800">Inativar profissional</h3>
              <button
                type="button"
                onClick={cancelInactivationPrompt}
                className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 px-6 py-5">
              <p className="text-sm text-slate-600">
                Deseja registrar uma justificativa para a inativação? O texto é opcional e será salvo em
                <strong> Observações internas</strong>.
              </p>
              <textarea
                rows={5}
                value={inactivationReason}
                onChange={(e) => setInactivationReason(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                placeholder="Ex.: afastamento temporário, conduta inadequada, pendência documental..."
              />
            </div>
            <div className="flex flex-wrap justify-end gap-3 border-t border-slate-200 px-6 py-4">
              <button
                type="button"
                onClick={cancelInactivationPrompt}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => confirmInactivation('')}
                className="rounded-lg border border-amber-300 px-4 py-2 text-sm font-medium text-amber-700 transition-colors hover:bg-amber-50"
              >
                Inativar sem justificativa
              </button>
              <button
                type="button"
                onClick={() => confirmInactivation(inactivationReason)}
                className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-700"
              >
                Salvar justificativa e inativar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
