'use client'

import { useState, useEffect, useCallback } from 'react'
import { useSession } from 'next-auth/react'
import { Plus, Search, Edit2, Trash2, X, Calendar, Phone, MapPin, AlertCircle, Users, Loader2, Eye } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { validatePatient, formatCPF, formatPhone, ValidationError } from '@/lib/validation'
import { fetchJson, fetchMutation } from '@/lib/api'
import CityAutocomplete from '@/components/CityAutocomplete'
import PatientContactsEditor from '@/components/PatientContactsEditor'
import { useToast } from '@/components/Toast'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import Breadcrumbs from '@/components/Breadcrumbs'
import { FormField } from '@/components/FormField'
import { EmptyState } from '@/components/EmptyState'
import { formatPatientCityLabel, parseCityLabelParts } from '@/lib/city-format'
import { resolvePatientContacts, type PatientContactInput } from '@/lib/patient-contact-utils'

interface Patient {
  id: string
  name: string
  cpf: string | null
  phone: string | null
  email: string | null
  address: string | null
  neighborhood: string | null
  city: string | null
  state: string | null
  birthDate: string | null
  emergencyContact: string | null
  emergencyPhone: string | null
  status: string
  scheduleDays: string | null
  excludeDates: string | null
  scheduleNotes: string | null
  paymentDay: number | null
  paymentType: string | null
  monthlyValue: number | null
  contacts?: PatientContactInput[]
  contactSnapshot?: {
    patientPhone?: string
    patientEmail?: string
    legacyEmergencyContact?: string
    legacyEmergencyPhone?: string
  }
  createdAt: string
  updatedAt: string
}

interface ScheduleDay {
  day: number
  start: string
  end: string
  hours: number
}

const STATUS_OPTIONS = [
  { value: 'LEAD', label: 'Lead' },
  { value: 'AVALIADO', label: 'Avaliado' },
  { value: 'PROPOSTA_ENVIADA', label: 'Proposta Enviada' },
  { value: 'ACEITO', label: 'Aceito' },
  { value: 'CONTRATADO', label: 'Contratado' },
  { value: 'ALOCACAO_PENDENTE', label: 'Alocação Pendente' },
  { value: 'ATIVO', label: 'Ativo' },
]

const STATUS_COLORS: Record<string, { bg: string; text: string; dot: string }> = {
  LEAD: { bg: 'bg-slate-100', text: 'text-slate-700', dot: 'bg-slate-400' },
  AVALIADO: { bg: 'bg-blue-100', text: 'text-blue-700', dot: 'bg-blue-500' },
  PROPOSTA_ENVIADA: { bg: 'bg-amber-100', text: 'text-amber-700', dot: 'bg-amber-500' },
  ACEITO: { bg: 'bg-emerald-100', text: 'text-emerald-700', dot: 'bg-emerald-500' },
  CONTRATADO: { bg: 'bg-teal-100', text: 'text-teal-700', dot: 'bg-teal-500' },
  ALOCACAO_PENDENTE: { bg: 'bg-orange-100', text: 'text-orange-700', dot: 'bg-orange-500' },
  ATIVO: { bg: 'bg-green-100', text: 'text-green-700', dot: 'bg-green-500' },
}

const PAYMENT_TYPE_OPTIONS = [
  { value: '', label: 'Selecione...' },
  { value: 'MENSAL', label: 'Mensal' },
  { value: 'SEMESTRAL', label: 'Semestral' },
  { value: 'ANUAL', label: 'Anual' },
  { value: 'INDETERMINADO', label: 'Indeterminado' },
]

const DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

const DEFAULT_SCHEDULE_DAYS: ScheduleDay[] = DAY_NAMES.map((_, i) => ({
  day: i,
  start: '07:00',
  end: '19:00',
  hours: 12,
}))

const INITIAL_FORM = {
  name: '',
  cpf: '',
  phone: '',
  email: '',
  address: '',
  neighborhood: '',
  city: '',
  state: '',
  birthDate: '',
  emergencyContact: '',
  emergencyPhone: '',
  status: 'LEAD',
  scheduleNotes: '',
  paymentDay: '',
  paymentType: '',
  monthlyValue: '',
}

function defaultPatientContact(name = ''): PatientContactInput {
  return {
    name,
    relationship: 'Paciente',
    phone: '',
    email: '',
    isPatient: true,
    isPrimaryOperational: false,
    isPrimaryResponsible: false,
    isCommercialContact: false,
  }
}

export default function PacientesPage() {
  const { data: session } = useSession()
  const router = useRouter()
  const userRole = (session?.user as any)?.role

  const [patients, setPatients] = useState<Patient[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(INITIAL_FORM)
  const [contacts, setContacts] = useState<PatientContactInput[]>([defaultPatientContact()])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')
  const [errors, setErrors] = useState<ValidationError[]>([])

  // Confirm dialog state
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null)

  // Schedule days state: which days are enabled + their config
  const [scheduleDays, setScheduleDays] = useState<ScheduleDay[]>(DEFAULT_SCHEDULE_DAYS)
  const [enabledDays, setEnabledDays] = useState<boolean[]>([false, false, false, false, false, false, false])

  // Exclude dates state
  const [excludeDates, setExcludeDates] = useState<string[]>([])
  const [newExcludeDate, setNewExcludeDate] = useState('')

  const { showToast } = useToast()

  const getError = (field: string) => errors.find(e => e.field === field)?.message

  const fetchPatients = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      let url = '/api/patients'
      const params = new URLSearchParams()
      if (search) params.set('search', search)
      if (statusFilter) params.set('status', statusFilter)
      if (params.toString()) url += `?${params.toString()}`
      const data = await fetchJson<Patient[]>(url)
      setPatients(data)
    } catch (err: any) {
      setError(err.message || 'Erro ao buscar pacientes')
    } finally {
      setLoading(false)
    }
  }, [search, statusFilter])

  useEffect(() => {
    const timeout = setTimeout(fetchPatients, 300)
    return () => clearTimeout(timeout)
  }, [fetchPatients])

  function resetScheduleState() {
    setScheduleDays(DEFAULT_SCHEDULE_DAYS.map(d => ({ ...d })))
    setEnabledDays([false, false, false, false, false, false, false])
    setExcludeDates([])
    setNewExcludeDate('')
  }

  function openNew() {
    setForm(INITIAL_FORM)
    setContacts([defaultPatientContact()])
    setEditingId(null)
    setFormError('')
    setErrors([])
    resetScheduleState()
    setModalOpen(true)
  }

  async function openEdit(patient: Patient) {
    try {
      const fullPatient = await fetchJson<Patient>(`/api/patients/${patient.id}`)
      setForm({
        name: fullPatient.name,
        cpf: fullPatient.cpf ?? '',
        phone: fullPatient.phone ?? '',
        email: fullPatient.email ?? '',
        address: fullPatient.address ?? '',
        neighborhood: fullPatient.neighborhood ?? '',
        city: fullPatient.city ?? '',
        state: fullPatient.state ?? '',
        birthDate: fullPatient.birthDate ? fullPatient.birthDate.substring(0, 10) : '',
        emergencyContact: fullPatient.emergencyContact || '',
        emergencyPhone: fullPatient.emergencyPhone || '',
        status: fullPatient.status,
        scheduleNotes: fullPatient.scheduleNotes || '',
        paymentDay: fullPatient.paymentDay != null ? String(fullPatient.paymentDay) : '',
        paymentType: fullPatient.paymentType || '',
        monthlyValue: fullPatient.monthlyValue != null ? String(fullPatient.monthlyValue) : '',
      })
      setContacts(fullPatient.contacts && fullPatient.contacts.length > 0
        ? fullPatient.contacts
        : [defaultPatientContact(fullPatient.name)])

      // Parse scheduleDays
      if (fullPatient.scheduleDays) {
        try {
          const parsed: ScheduleDay[] = JSON.parse(fullPatient.scheduleDays)
          const newEnabled = [false, false, false, false, false, false, false]
          const newDays = DEFAULT_SCHEDULE_DAYS.map(d => ({ ...d }))
          parsed.forEach(sd => {
            if (sd.day >= 0 && sd.day <= 6) {
              newEnabled[sd.day] = true
              newDays[sd.day] = { ...sd }
            }
          })
          setEnabledDays(newEnabled)
          setScheduleDays(newDays)
        } catch {
          resetScheduleState()
        }
      } else {
        setScheduleDays(DEFAULT_SCHEDULE_DAYS.map(d => ({ ...d })))
        setEnabledDays([false, false, false, false, false, false, false])
      }

      // Parse excludeDates
      if (fullPatient.excludeDates) {
        try {
          setExcludeDates(JSON.parse(fullPatient.excludeDates))
        } catch {
          setExcludeDates([])
        }
      } else {
        setExcludeDates([])
      }
      setNewExcludeDate('')

      setEditingId(fullPatient.id)
      setFormError('')
      setErrors([])
      setModalOpen(true)
    } catch (err: any) {
      showToast(err.message || 'Erro ao carregar paciente', 'error')
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setFormError('')

    // Run validation
    const validationErrors = validatePatient({
      name: form.name,
      cpf: form.cpf,
      phone: form.phone,
      birthDate: form.birthDate,
      email: form.email || undefined,
    })

    if (validationErrors.length > 0) {
      setErrors(validationErrors)
      return
    }

    const contactSnapshot = resolvePatientContacts(
      {
        name: form.name,
        phone: form.phone,
        email: form.email,
        emergencyContact: form.emergencyContact,
        emergencyPhone: form.emergencyPhone,
      },
      contacts
    )
    const hasReachableContact = contactSnapshot.contacts.some((contact) => (contact.phone || contact.email || '').trim())
      || Boolean(contactSnapshot.patientPhone || contactSnapshot.caseContactPhone || contactSnapshot.caseContactEmail)

    if (!hasReachableContact) {
      setFormError('Informe ao menos um telefone ou email de contato do caso.')
      return
    }

    setErrors([])

    // Build scheduleDays JSON from enabled days
    const activeDays = scheduleDays.filter((_, i) => enabledDays[i])
    const scheduleDaysJson = activeDays.length > 0 ? JSON.stringify(activeDays) : null
    const excludeDatesJson = excludeDates.length > 0 ? JSON.stringify(excludeDates) : null

    setSaving(true)
    try {
      const url = editingId ? `/api/patients/${editingId}` : '/api/patients'
      const method = editingId ? 'PUT' : 'POST'

      await fetchMutation<Patient>(url, method, {
        ...form,
        phone: contactSnapshot.patientPhone,
        email: contactSnapshot.patientEmail,
        emergencyContact: contactSnapshot.legacyEmergencyContact,
        emergencyPhone: contactSnapshot.legacyEmergencyPhone,
        contacts,
        scheduleDays: scheduleDaysJson,
        excludeDates: excludeDatesJson,
      })

      setModalOpen(false)
      showToast(editingId ? 'Paciente atualizado com sucesso' : 'Paciente cadastrado com sucesso', 'success')
      fetchPatients()
    } catch (err: any) {
      setFormError(err.message || 'Erro ao salvar paciente')
    } finally {
      setSaving(false)
    }
  }

  function requestDelete(id: string) {
    setDeleteTargetId(id)
    setConfirmOpen(true)
  }

  async function confirmDelete() {
    if (!deleteTargetId) return
    setConfirmOpen(false)

    try {
      await fetchMutation(`/api/patients/${deleteTargetId}`, 'DELETE')
      showToast('Paciente excluído com sucesso', 'success')
      fetchPatients()
    } catch (err: any) {
      showToast(err.message || 'Erro ao excluir paciente', 'error')
    } finally {
      setDeleteTargetId(null)
    }
  }

  function formatDate(dateStr: string) {
    return new Date(dateStr).toLocaleDateString('pt-BR')
  }

  function displayCPF(cpf: string) {
    if (cpf.length === 11) {
      return cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
    }
    return cpf
  }

  function getStatusLabel(status: string) {
    return STATUS_OPTIONS.find((s) => s.value === status)?.label || status
  }

  function handleChange(
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) {
    const { name, value } = e.target
    setForm({ ...form, [name]: value })
    if (name === 'name' || name === 'email') {
      setContacts((prev) => prev.map((contact) => (
        contact.isPatient
          ? {
              ...contact,
              ...(name === 'name' && (!contact.name || contact.name === form.name) ? { name: value } : {}),
              ...(name === 'email' ? { email: value } : {}),
            }
          : contact
      )))
    }
    // Clear error for this field on change
    if (errors.length > 0) {
      setErrors(prev => prev.filter(err => err.field !== name))
    }
  }

  function handleCPFChange(e: React.ChangeEvent<HTMLInputElement>) {
    const formatted = formatCPF(e.target.value)
    setForm({ ...form, cpf: formatted })
    if (errors.length > 0) {
      setErrors(prev => prev.filter(err => err.field !== 'cpf'))
    }
  }

  function handlePhoneChange(e: React.ChangeEvent<HTMLInputElement>) {
    const formatted = formatPhone(e.target.value)
    setForm({ ...form, phone: formatted })
    setContacts((prev) => prev.map((contact) => (
      contact.isPatient ? { ...contact, phone: formatted } : contact
    )))
    if (errors.length > 0) {
      setErrors(prev => prev.filter(err => err.field !== 'phone'))
    }
  }

  function handleScheduleDayToggle(dayIndex: number) {
    const newEnabled = [...enabledDays]
    newEnabled[dayIndex] = !newEnabled[dayIndex]
    setEnabledDays(newEnabled)
  }

  function handleScheduleDayChange(dayIndex: number, field: 'start' | 'end' | 'hours', value: string) {
    const newDays = [...scheduleDays]
    if (field === 'hours') {
      newDays[dayIndex] = { ...newDays[dayIndex], hours: parseFloat(value) || 0 }
    } else {
      newDays[dayIndex] = { ...newDays[dayIndex], [field]: value }
    }
    setScheduleDays(newDays)
  }

  function addExcludeDate() {
    if (newExcludeDate && !excludeDates.includes(newExcludeDate)) {
      setExcludeDates([...excludeDates, newExcludeDate].sort())
      setNewExcludeDate('')
    }
  }

  function removeExcludeDate(date: string) {
    setExcludeDates(excludeDates.filter(d => d !== date))
  }

  function hasSchedulePreferences(patient: Patient): boolean {
    return !!(patient.scheduleDays || patient.excludeDates || patient.scheduleNotes)
  }

  function handleContactsChange(nextContacts: PatientContactInput[]) {
    setContacts(nextContacts)
    const patientContact = nextContacts.find((contact) => contact.isPatient)
    if (patientContact) {
      setForm((prev) => ({
        ...prev,
        name: patientContact.name || prev.name,
        phone: patientContact.phone || '',
        email: patientContact.email || '',
      }))
    }
  }

  const filteredPatients = patients.filter(p => !statusFilter || p.status === statusFilter)
  const contactSnapshotPreview = resolvePatientContacts(
    {
      name: form.name,
      phone: form.phone,
      email: form.email,
      emergencyContact: form.emergencyContact,
      emergencyPhone: form.emergencyPhone,
    },
    contacts
  )

  const inputClass = (field?: string) => {
    const hasError = field && getError(field)
    return `w-full rounded-lg border ${hasError ? 'border-red-300 focus:border-red-500 focus:ring-red-500/20' : 'border-slate-300 focus:border-teal-500 focus:ring-teal-500/20'} px-3 py-2 text-sm text-slate-700 transition focus:outline-none focus:ring-2`
  }

  return (
    <div>
      <Breadcrumbs items={[{ label: 'Pacientes' }]} />
      {/* Header */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Pacientes</h1>
          <p className="text-sm text-slate-500">
            Gerencie os pacientes cadastrados
          </p>
        </div>
        <button
          onClick={openNew}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:ring-offset-2"
        >
          <Plus className="h-4 w-4" />
          Novo Paciente
        </button>
      </div>

      {/* Search & Filter */}
      <div className="mb-4 flex gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar por nome, CPF ou qualquer contato..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-700 placeholder-slate-400 shadow-sm transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-700 shadow-sm transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
        >
          <option value="">Todos os Status</option>
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </select>
      </div>

      {/* Error */}
      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-4 py-3 font-semibold text-slate-600">Nome</th>
                <th className="px-4 py-3 font-semibold text-slate-600">CPF</th>
                <th className="hidden px-4 py-3 font-semibold text-slate-600 md:table-cell">
                  <div className="flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5" />
                    Telefone do Paciente
                  </div>
                </th>
                <th className="px-4 py-3 font-semibold text-slate-600">
                  Status
                </th>
                <th className="hidden px-4 py-3 font-semibold text-slate-600 lg:table-cell">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5" />
                    Data Cadastro
                  </div>
                </th>
                <th className="px-4 py-3 text-right font-semibold text-slate-600">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <div className="inline-flex items-center gap-2 text-slate-500">
                      <Loader2 className="h-5 w-5 animate-spin" />
                      Carregando...
                    </div>
                  </td>
                </tr>
              ) : filteredPatients.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-4">
                    <EmptyState
                      icon={Users}
                      title="Nenhum paciente encontrado"
                      description={search ? 'Tente buscar com outros termos.' : 'Cadastre o primeiro paciente para começar.'}
                      actionLabel={!search ? 'Novo Paciente' : undefined}
                      onAction={!search ? openNew : undefined}
                    />
                  </td>
                </tr>
              ) : (
                filteredPatients.map((patient) => {
                  const statusColor = STATUS_COLORS[patient.status] || { bg: 'bg-slate-100', text: 'text-slate-700', dot: 'bg-slate-400' }
                  return (
                    <tr
                      key={patient.id}
                      className="transition hover:bg-slate-50/80"
                    >
                      <td className="px-4 py-3 font-medium text-slate-800">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => router.push(`/dashboard/pacientes/${patient.id}`)}
                            className="text-left transition hover:text-teal-600 hover:underline"
                          >
                            {patient.name}
                          </button>
                          {hasSchedulePreferences(patient) && (
                            <span title="Preferências de agenda configuradas" className="inline-flex">
                              <Calendar className="h-4 w-4 text-teal-500" />
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        {patient.cpf ? displayCPF(patient.cpf) : '-'}
                      </td>
                      <td className="hidden px-4 py-3 md:table-cell">
                        <div className="flex items-center gap-1.5 text-slate-600">
                          <Phone className="h-3.5 w-3.5 text-slate-400" />
                          {patient.phone ?? '-'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${statusColor.bg} ${statusColor.text}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${statusColor.dot}`} />
                          {getStatusLabel(patient.status)}
                        </span>
                      </td>
                      <td className="hidden px-4 py-3 text-slate-600 lg:table-cell">
                        {formatDate(patient.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => router.push(`/dashboard/pacientes/${patient.id}`)}
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-blue-50 hover:text-blue-600"
                            title="Ver Perfil"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => openEdit(patient)}
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-teal-50 hover:text-teal-600"
                            title="Editar"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => requestDelete(patient.id)}
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                            title="Excluir"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirm Dialog */}
      <ConfirmDialog
        open={confirmOpen}
        title="Excluir Paciente"
        message="Tem certeza que deseja excluir este paciente? Esta ação não pode ser desfeita."
        confirmLabel="Excluir"
        cancelLabel="Cancelar"
        variant="danger"
        onConfirm={confirmDelete}
        onCancel={() => { setConfirmOpen(false); setDeleteTargetId(null) }}
      />

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
          <div className="relative w-full max-w-3xl rounded-2xl bg-white shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-lg font-semibold text-slate-800">
                {editingId ? 'Editar Paciente' : 'Novo Paciente'}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleSubmit}>
              <div className="max-h-[70vh] overflow-y-auto px-6 py-4">
                {formError && (
                  <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    {formError}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {/* Nome */}
                  <FormField label="Nome" required error={getError('name')} className="sm:col-span-2">
                    <input
                      type="text"
                      name="name"
                      value={form.name}
                      onChange={handleChange}
                      className={inputClass('name')}
                    />
                  </FormField>

                  {/* CPF */}
                  <FormField label="CPF" required error={getError('cpf')}>
                    <input
                      type="text"
                      name="cpf"
                      value={form.cpf}
                      onChange={handleCPFChange}
                      maxLength={14}
                      placeholder="000.000.000-00"
                      className={inputClass('cpf')}
                    />
                  </FormField>

                  {/* Telefone */}
                  <FormField label="Telefone do Paciente" error={getError('phone')}>
                    <input
                      type="text"
                      name="phone"
                      value={form.phone}
                      onChange={handlePhoneChange}
                      placeholder="(00) 00000-0000"
                      className={inputClass('phone')}
                    />
                  </FormField>

                  {/* Email */}
                  <FormField label="Email do Paciente" error={getError('email')}>
                    <input
                      type="email"
                      name="email"
                      value={form.email}
                      onChange={handleChange}
                      className={inputClass('email')}
                    />
                  </FormField>

                  {/* Data de Nascimento */}
                  <FormField label="Data de Nascimento" required error={getError('birthDate')}>
                    <input
                      type="date"
                      name="birthDate"
                      value={form.birthDate}
                      onChange={handleChange}
                      className={inputClass('birthDate')}
                    />
                  </FormField>

                  {/* Endereço */}
                  <FormField label="Endereço" className="sm:col-span-2">
                    <div className="relative">
                      <MapPin className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        name="address"
                        value={form.address}
                        onChange={handleChange}
                        className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-3 text-sm text-slate-700 transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                      />
                    </div>
                  </FormField>

                  {/* Bairro */}
                  <FormField label="Bairro">
                    <input
                      type="text"
                      name="neighborhood"
                      value={form.neighborhood}
                      onChange={handleChange}
                      className={inputClass()}
                    />
                  </FormField>

                  {/* Cidade */}
                  <FormField label="Cidade">
                    <CityAutocomplete
                      value={formatPatientCityLabel(form.city, form.state)}
                      onChange={(value) => {
                        const parsed = parseCityLabelParts(value)
                        setForm((prev) => ({
                          ...prev,
                          city: parsed?.cityName || '',
                          state: parsed?.stateCode || '',
                        }))
                      }}
                    />
                  </FormField>

                  {/* Estado */}
                  <FormField label="Estado">
                    <input
                      type="text"
                      name="state"
                      value={form.state}
                      readOnly
                      maxLength={2}
                      placeholder="UF"
                      className={`${inputClass()} bg-slate-50 text-slate-500`}
                    />
                  </FormField>

                  {/* Status */}
                  <FormField label="Status">
                    <select
                      name="status"
                      value={form.status}
                      onChange={handleChange}
                      className={inputClass()}
                    >
                      {STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </FormField>

                </div>

                <div className="mt-6">
                  <PatientContactsEditor
                    contacts={contacts}
                    onChange={handleContactsChange}
                    patientName={form.name}
                  />
                </div>

                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
                  <p className="text-sm font-medium text-amber-800">Compatibilidade legada</p>
                  <p className="mt-1 text-xs text-amber-700">
                    Os campos legados de contato principal continuam sendo preenchidos automaticamente para manter
                    proposta, contrato, aceite e telas antigas funcionando.
                  </p>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-lg bg-white px-3 py-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Contato principal legado</div>
                      <div className="mt-1 text-sm text-slate-800">{contactSnapshotPreview.legacyEmergencyContact || '-'}</div>
                    </div>
                    <div className="rounded-lg bg-white px-3 py-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Telefone legado</div>
                      <div className="mt-1 text-sm text-slate-800">{contactSnapshotPreview.legacyEmergencyPhone || '-'}</div>
                    </div>
                  </div>
                </div>

                {/* Section: Preferências de Agenda */}
                <div className="mt-6 border-t border-slate-200 pt-6">
                  <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-slate-800">
                    <Calendar className="h-4 w-4 text-teal-600" />
                    Preferências de Agenda
                  </h3>

                  {/* Days of week grid */}
                  <div className="mb-4 space-y-2">
                    <label className="block text-sm font-medium text-slate-700">Dias da semana</label>
                    <div className="space-y-2">
                      {DAY_NAMES.map((dayName, i) => (
                        <div key={i} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                          <label className="flex w-24 shrink-0 cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              checked={enabledDays[i]}
                              onChange={() => handleScheduleDayToggle(i)}
                              className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                            />
                            <span className="text-sm font-medium text-slate-700">{dayName}</span>
                          </label>
                          {enabledDays[i] && (
                            <>
                              <div className="flex items-center gap-1">
                                <span className="text-xs text-slate-500">De</span>
                                <input
                                  type="time"
                                  value={scheduleDays[i].start}
                                  onChange={(e) => handleScheduleDayChange(i, 'start', e.target.value)}
                                  className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500/20"
                                />
                              </div>
                              <div className="flex items-center gap-1">
                                <span className="text-xs text-slate-500">Até</span>
                                <input
                                  type="time"
                                  value={scheduleDays[i].end}
                                  onChange={(e) => handleScheduleDayChange(i, 'end', e.target.value)}
                                  className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500/20"
                                />
                              </div>
                              <div className="flex items-center gap-1">
                                <span className="text-xs text-slate-500">Horas/dia</span>
                                <input
                                  type="number"
                                  min="0"
                                  max="24"
                                  step="0.5"
                                  value={scheduleDays[i].hours}
                                  onChange={(e) => handleScheduleDayChange(i, 'hours', e.target.value)}
                                  className="w-16 rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500/20"
                                />
                              </div>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Datas Excluídas */}
                  <div className="mb-4">
                    <label className="mb-1 block text-sm font-medium text-slate-700">Datas Excluídas</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="date"
                        value={newExcludeDate}
                        onChange={(e) => setNewExcludeDate(e.target.value)}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                      />
                      <button
                        type="button"
                        onClick={addExcludeDate}
                        className="inline-flex items-center gap-1 rounded-lg bg-teal-50 px-3 py-2 text-sm font-medium text-teal-700 transition hover:bg-teal-100"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Adicionar
                      </button>
                    </div>
                    {excludeDates.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {excludeDates.map((date) => (
                          <span
                            key={date}
                            className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700"
                          >
                            {new Date(date + 'T12:00:00').toLocaleDateString('pt-BR')}
                            <button
                              type="button"
                              onClick={() => removeExcludeDate(date)}
                              className="ml-0.5 rounded-full p-0.5 text-slate-400 transition hover:bg-slate-200 hover:text-slate-600"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Observações sobre agenda */}
                  <FormField label="Observações sobre agenda">
                    <textarea
                      name="scheduleNotes"
                      value={form.scheduleNotes}
                      onChange={handleChange}
                      rows={3}
                      placeholder="Observações livres sobre preferências de horário..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                    />
                  </FormField>
                </div>

                {/* Section: Dados Financeiros - only visible to ADMIN */}
                {userRole === 'ADMIN' && (
                <div className="mt-6 border-t border-slate-200 pt-6">
                  <h3 className="mb-4 text-base font-semibold text-slate-800">Dados Financeiros</h3>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    {/* Dia do pagamento */}
                    <FormField label="Dia do pagamento">
                      <input
                        type="number"
                        name="paymentDay"
                        min="1"
                        max="31"
                        value={form.paymentDay}
                        onChange={handleChange}
                        placeholder="1-31"
                        className={inputClass()}
                      />
                    </FormField>

                    {/* Tipo de pagamento */}
                    <FormField label="Tipo de pagamento">
                      <select
                        name="paymentType"
                        value={form.paymentType}
                        onChange={handleChange}
                        className={inputClass()}
                      >
                        {PAYMENT_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </FormField>

                    {/* Valor mensal */}
                    <FormField label="Valor mensal (R$)">
                      <input
                        type="number"
                        name="monthlyValue"
                        min="0"
                        step="0.01"
                        value={form.monthlyValue}
                        onChange={handleChange}
                        placeholder="0,00"
                        className={inputClass()}
                      />
                    </FormField>
                  </div>
                </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-end gap-3 border-t border-slate-200 px-6 py-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-teal-700 disabled:opacity-50"
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {editingId ? 'Salvar Alterações' : 'Cadastrar Paciente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
