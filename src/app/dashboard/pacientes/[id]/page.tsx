'use client'

import { useState, useEffect, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'
import {
  ArrowLeft, User, Phone, Mail, MapPin, Calendar, FileText,
  Heart, ClipboardList, Clock, DollarSign, AlertTriangle,
  Shield, Users, Activity, Star, ChevronDown, ChevronUp,
  Loader2, ExternalLink, Stethoscope, Home, CreditCard,
  AlertCircle, CheckCircle, XCircle, Info, ArrowRight
} from 'lucide-react'
import { fetchJson } from '@/lib/api'
import { formatPatientCityLabel } from '@/lib/city-format'
import { deriveScheduleMetrics } from '@/lib/schedule-utils'
import { CARE_TYPE, normalizeCareType, normalizeServiceSelections, SERVICE_CATEGORY } from '@/lib/service-catalog'
import Breadcrumbs from '@/components/Breadcrumbs'
import PatientJourneyBar from '@/components/PatientJourneyBar'
import NextStepCTA from '@/components/NextStepCTA'

// ── Types ──────────────────────────────────────────────────

interface Professional {
  id: number
  name: string
  type: string
  phone: string
}

interface EvaluatorOrAdmin {
  id: number
  name: string
}

interface Evaluation {
  id: number
  patientId: number
  evaluatorId: number
  status: string
  currentStep: number
  createdAt: string
  updatedAt: string
  discovery: string | null
  personalData: string | null
  diagnoses: string | null
  medications: string | null
  abemid: string | null
  katzScale: string | null
  contractClauses: string | null
  careNeeds: string | null
  careSchedule: string | null
  matchPreferences: string | null
  fallHistory: string | null
  assistiveDevices: string | null
  clinicalCondition: string
  mobility: string
  consciousness: string
  feeding: string
  hygiene: string
  specialNeeds: string
  serviceType: string
  frequency: string
  observations: string
  recommendedProfType: string | null
  riskLevel: string | null
  evaluator: EvaluatorOrAdmin
}

interface Proposal {
  id: number
  value: number
  description: string
  serviceDetails: string
  status: string
  sentAt: string | null
  respondedAt: string | null
  createdAt: string
  paymentMethod: string | null
  paymentPeriod: string | null
  contractType: string | null
  discount: number | null
  selectedServices: string | null
  pricingBreakdown: string | null
  admin: EvaluatorOrAdmin
}

interface Contract {
  id: number
  status: string
  startDate: string | null
  endDate: string | null
  generatedAt: string
  proposal: {
    id: number
    value: number
    serviceDetails: string
    paymentMethod: string | null
    paymentPeriod: string | null
    contractType: string | null
    selectedServices: string | null
    pricingBreakdown: string | null
  }
  template: { id: number; name: string }
}

interface Shift {
  id: number
  date: string
  startTime: string
  endTime: string
  hours: number
  status: string
  notes: string | null
  acceptanceStatus: string | null
  allocationType: string | null
  professional: Professional
}

interface Payment {
  id: number
  dueDate: string
  value: number
  status: string
  paidAt: string | null
  notes: string | null
}

interface FinancialRecord {
  id: number
  description: string
  type: string
  value: number
  date: string
  category: string
  notes: string | null
}

interface LeadRequest {
  id: number
  relationship: string
  isUrgent: boolean
  requesterName: string
  requesterPhone: string
  requesterEmail: string | null
  requesterCpf: string | null
  healthCondition: string
  careType: string
  desiredPeriod: string
  urgency: string
  notes: string | null
  status: string
  createdAt: string
}

interface ScheduleDay {
  day: number
  start: string
  end: string
  hours: number
}

interface PatientContact {
  id: number
  name: string
  relationship: string | null
  phone: string | null
  email: string | null
  sortOrder: number
  isPatient: boolean
  isResponsible: boolean
  isPrimaryOperational: boolean
  isPrimaryResponsible: boolean
  isCommercialContact: boolean
}

interface ContactSnapshot {
  patientPhone: string
  patientEmail: string
  caseContactName: string
  caseContactPhone: string
  caseContactEmail: string
  caseContactRelationship: string
  primaryResponsibleName: string
  primaryResponsiblePhone: string
  primaryResponsibleEmail: string
  primaryResponsibleRelationship: string
  legacyEmergencyContact: string
  legacyEmergencyPhone: string
}

interface PatientProfile {
  id: number
  name: string
  cpf: string
  phone: string
  email: string
  address: string
  neighborhood: string
  city: string
  state: string
  birthDate: string
  emergencyContact: string
  emergencyPhone: string
  status: string
  createdAt: string
  updatedAt: string
  scheduleDays: string | null
  excludeDates: string | null
  scheduleNotes: string | null
  paymentDay: number | null
  paymentType: string | null
  monthlyValue: number | null
  contacts: PatientContact[]
  contactSnapshot: ContactSnapshot
  evaluations: Evaluation[]
  proposals: Proposal[]
  contracts: Contract[]
  shifts: Shift[]
  payments: Payment[]
  financialRecords: FinancialRecord[]
  leadRequests: LeadRequest[]
}

// ── Constants ──────────────────────────────────────────────

const STATUS_LABELS: Record<string, string> = {
  LEAD: 'Lead',
  AVALIADO: 'Avaliado',
  PROPOSTA_ENVIADA: 'Proposta Enviada',
  ACEITO: 'Aceito',
  CONTRATADO: 'Contratado',
  ALOCACAO_PENDENTE: 'Alocação Pendente',
  ATIVO: 'Ativo',
}

const STATUS_COLORS: Record<string, { bg: string; text: string; dot: string }> = {
  LEAD: { bg: 'bg-slate-100', text: 'text-slate-700', dot: 'bg-slate-400' },
  AVALIADO: { bg: 'bg-blue-100', text: 'text-blue-700', dot: 'bg-blue-500' },
  PROPOSTA_ENVIADA: { bg: 'bg-amber-100', text: 'text-amber-700', dot: 'bg-amber-500' },
  ACEITO: { bg: 'bg-emerald-100', text: 'text-emerald-700', dot: 'bg-emerald-500' },
  CONTRATADO: { bg: 'bg-teal-100', text: 'text-teal-700', dot: 'bg-teal-500' },
  ALOCACAO_PENDENTE: { bg: 'bg-orange-100', text: 'text-orange-700', dot: 'bg-orange-500' },
  ATIVO: { bg: 'bg-green-100', text: 'text-green-700', dot: 'bg-green-500' },
}

const SHIFT_STATUS_LABELS: Record<string, string> = {
  RASCUNHO: 'Rascunho',
  AGUARDANDO_ACEITE: 'Aguardando aceite',
  CONFIRMADO: 'Confirmado',
  RECUSADO: 'Recusado',
  NAO_REALIZADO: 'Não realizado',
  REALIZADO: 'Realizado',
  REALIZADO_COM_DIVERGENCIA: 'Realizado com divergência',
  CANCELADO: 'Cancelado',
}

const SHIFT_STATUS_COLORS: Record<string, string> = {
  RASCUNHO: 'text-slate-500',
  AGUARDANDO_ACEITE: 'text-blue-600',
  CONFIRMADO: 'text-emerald-600',
  RECUSADO: 'text-rose-600',
  NAO_REALIZADO: 'text-orange-600',
  REALIZADO: 'text-green-600',
  REALIZADO_COM_DIVERGENCIA: 'text-violet-600',
  CANCELADO: 'text-red-500',
}

const CONTRACT_STATUS_LABELS: Record<string, string> = {
  GERADO: 'Gerado',
  ASSINADO: 'Assinado',
  CANCELADO: 'Cancelado',
}

const PROPOSAL_STATUS_LABELS: Record<string, string> = {
  RASCUNHO: 'Rascunho',
  ENVIADA: 'Enviada',
  ACEITA: 'Aceita',
  RECUSADA: 'Recusada',
}

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  PENDENTE: 'Pendente',
  PAGO: 'Pago',
  ATRASADO: 'Atrasado',
}

const PAYMENT_STATUS_COLORS: Record<string, string> = {
  PENDENTE: 'text-amber-600 bg-amber-50',
  PAGO: 'text-green-600 bg-green-50',
  ATRASADO: 'text-red-600 bg-red-50',
}

const PROF_TYPE_LABELS: Record<string, string> = {
  ENFERMEIRO: 'Enfermeiro(a)',
  TECNICO_ENFERMAGEM: 'Téc. Enfermagem',
  CUIDADOR: 'Cuidador(a)',
}

const PROF_TYPE_COLORS: Record<string, string> = {
  ENFERMEIRO: 'text-blue-700 bg-blue-50',
  TECNICO_ENFERMAGEM: 'text-purple-700 bg-purple-50',
  CUIDADOR: 'text-amber-700 bg-amber-50',
}

const RISK_COLORS: Record<string, { bg: string; text: string }> = {
  BAIXO: { bg: 'bg-green-100', text: 'text-green-700' },
  MEDIO: { bg: 'bg-yellow-100', text: 'text-yellow-700' },
  ALTO: { bg: 'bg-orange-100', text: 'text-orange-700' },
  CRITICO: { bg: 'bg-red-100', text: 'text-red-700' },
}

const DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

const RELATIONSHIP_LABELS: Record<string, string> = {
  parente: 'Parente',
  proprio: 'Próprio Paciente',
  amigo: 'Amigo',
  poder_publico: 'Poder Público',
}

const HEALTH_CONDITION_LABELS: Record<string, string> = {
  locomotion: 'Dificuldade de locomoção',
  post_op: 'Pós-operatório',
  chronic: 'Doença crônica',
  dementia: 'Demência / Alzheimer',
  bedridden: 'Acamado',
  other: 'Outro',
}

const CARE_TYPE_LABELS: Record<string, string> = {
  domiciliar: 'Domiciliar',
  hospitalar: 'Hospitalar',
}

const PAYMENT_TYPE_LABELS: Record<string, string> = {
  MENSAL: 'Mensal',
  SEMESTRAL: 'Semestral',
  ANUAL: 'Anual',
  INDETERMINADO: 'Indeterminado',
}

// ── Helpers ────────────────────────────────────────────────

function safeParseJson<T = any>(str: string | null | undefined): T | null {
  if (!str) return null
  try {
    return JSON.parse(str)
  } catch {
    return null
  }
}

function formatDate(dateStr: string | null | undefined) {
  if (!dateStr) return '-'
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) {
    // Try YYYY-MM-DD format
    const parts = dateStr.split('-')
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`
    }
    return dateStr
  }
  return d.toLocaleDateString('pt-BR')
}

function formatDateTime(dateStr: string) {
  return new Date(dateStr).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function formatCurrency(value: number | null | undefined) {
  if (value == null) return '-'
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

function displayCPF(cpf: string | null | undefined) {
  if (!cpf) return '-'
  if (cpf.length === 11) {
    return cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
  }
  return cpf
}

function calculateAge(birthDate: string | null | undefined): string {
  if (!birthDate) return '-'
  const parts = birthDate.split('-')
  let birth: Date
  if (parts.length === 3) {
    birth = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]))
  } else {
    birth = new Date(birthDate)
  }
  if (isNaN(birth.getTime())) return '-'
  const today = new Date()
  let age = today.getFullYear() - birth.getFullYear()
  const m = today.getMonth() - birth.getMonth()
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--
  return `${age} anos`
}

// ── Collapsible Section Component ──────────────────────────

function Section({
  title,
  icon: Icon,
  children,
  defaultOpen = true,
  badge,
  badgeColor,
}: {
  title: string
  icon: React.ElementType
  children: React.ReactNode
  defaultOpen?: boolean
  badge?: string | number
  badgeColor?: string
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <button
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between px-5 py-4 text-left transition hover:bg-slate-50"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50">
            <Icon className="h-4 w-4 text-teal-600" />
          </div>
          <h2 className="text-base font-semibold text-slate-800">{title}</h2>
          {badge != null && (
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${badgeColor || 'bg-slate-100 text-slate-600'}`}>
              {badge}
            </span>
          )}
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 text-slate-400" />
        ) : (
          <ChevronDown className="h-4 w-4 text-slate-400" />
        )}
      </button>
      {open && <div className="border-t border-slate-100 px-5 py-4">{children}</div>}
    </div>
  )
}

function InfoRow({ label, value, icon: Icon }: { label: string; value: React.ReactNode; icon?: React.ElementType }) {
  return (
    <div className="flex items-start gap-2 py-1.5">
      {Icon && <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />}
      <div className="min-w-0">
        <span className="text-xs font-medium text-slate-500">{label}</span>
        <div className="text-sm text-slate-800">{value || '-'}</div>
      </div>
    </div>
  )
}

function EmptyBlock({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2 py-3 text-sm text-slate-400">
      <Info className="h-4 w-4" />
      {text}
    </div>
  )
}

// ── MAIN COMPONENT ─────────────────────────────────────────

export default function PatientProfilePage() {
  const params = useParams()
  const router = useRouter()
  const patientId = params.id as string

  const [patient, setPatient] = useState<PatientProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const fetchProfile = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await fetchJson<PatientProfile>(`/api/patients/${patientId}/profile`)
      setPatient(data)
    } catch (err: any) {
      setError(err.message || 'Erro ao carregar perfil do paciente')
    } finally {
      setLoading(false)
    }
  }, [patientId])

  useEffect(() => {
    fetchProfile()
  }, [fetchProfile])

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="flex items-center gap-3 text-slate-500">
          <Loader2 className="h-6 w-6 animate-spin" />
          <span>Carregando perfil do paciente...</span>
        </div>
      </div>
    )
  }

  if (error || !patient) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4">
        <div className="flex items-center gap-2 text-red-600">
          <AlertCircle className="h-5 w-5" />
          <span>{error || 'Paciente não encontrado'}</span>
        </div>
        <button
          onClick={() => router.push('/dashboard/pacientes')}
          className="inline-flex items-center gap-2 text-sm text-teal-600 hover:text-teal-700"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar para pacientes
        </button>
      </div>
    )
  }

  // Parse data from evaluations
  const latestEvaluation = patient.evaluations.find(e => e.status === 'CONCLUIDA') || patient.evaluations[0]
  const evalDiagnoses = safeParseJson<Record<string, string[]>>(latestEvaluation?.diagnoses)
  const evalMedications = safeParseJson<{ volume?: string; medicationList?: string; allergies?: string }>(latestEvaluation?.medications)
  const evalAbemid = safeParseJson<Record<string, string>>(latestEvaluation?.abemid)
  const evalKatz = safeParseJson<Record<string, string>>(latestEvaluation?.katzScale)
  const evalCareNeeds = safeParseJson<{ careType?: string; services?: string[]; shiftType?: string; hoursPerDay?: number; shiftsPerMonth?: number; notes?: string }>(latestEvaluation?.careNeeds)
  const evalMatchPrefs = safeParseJson<{ preferredGender?: string; requirements?: string[]; avoidTraits?: string[]; notes?: string }>(latestEvaluation?.matchPreferences)
  const evalPersonalData = safeParseJson<Record<string, string>>(latestEvaluation?.personalData)
  const evalDiscovery = safeParseJson<Record<string, any>>(latestEvaluation?.discovery)
  const evalContractClauses = safeParseJson<Record<string, any>>(latestEvaluation?.contractClauses)
  const evalCareSchedule = safeParseJson<{ days?: ScheduleDay[]; monthlyExceptions?: number[]; yearlyExceptions?: string[]; notes?: string }>(latestEvaluation?.careSchedule)
  const evalAssistiveDevices = safeParseJson<string[]>(latestEvaluation?.assistiveDevices)

  // Parse schedule from patient
  const scheduleDays = safeParseJson<ScheduleDay[]>(patient.scheduleDays)
  const excludeDates = safeParseJson<string[]>(patient.excludeDates)

  // Active contract
  const activeContract = patient.contracts.find(c => c.status === 'ASSINADO') || patient.contracts[0]

  // Lead info
  const leadRequest = patient.leadRequests[0]

  // Shift stats
  const completedShifts = patient.shifts.filter(s => ['REALIZADO', 'REALIZADO_COM_DIVERGENCIA'].includes(s.status))
  const scheduledShifts = patient.shifts.filter(s => ['AGUARDANDO_ACEITE', 'CONFIRMADO'].includes(s.status))
  const cancelledShifts = patient.shifts.filter(s => s.status === 'CANCELADO')

  // Unique professionals
  const uniqueProfessionals = new Map<number, Professional>()
  patient.shifts.forEach(s => {
    if (s.professional && !uniqueProfessionals.has(s.professional.id)) {
      uniqueProfessionals.set(s.professional.id, s.professional)
    }
  })

  // Financial stats
  const totalPaid = patient.payments.filter(p => p.status === 'PAGO').reduce((sum, p) => sum + p.value, 0)
  const totalPending = patient.payments.filter(p => p.status === 'PENDENTE').reduce((sum, p) => sum + p.value, 0)
  const totalOverdue = patient.payments.filter(p => p.status === 'ATRASADO').reduce((sum, p) => sum + p.value, 0)

  const statusColor = STATUS_COLORS[patient.status] || STATUS_COLORS.LEAD

  // Next step logic
  const nextStep = (() => {
    switch (patient.status) {
      case 'LEAD':
        return { label: 'Iniciar Avaliação', href: `/dashboard/avaliacoes?patientId=${patient.id}` }
      case 'AVALIADO':
        return { label: 'Criar Proposta', href: `/dashboard/comercial?patientId=${patient.id}` }
      case 'PROPOSTA_ENVIADA':
        return null // waiting for patient
      case 'ACEITO':
        return { label: 'Gerar Contrato', href: `/dashboard/comercial?proposalId=${patient.proposals.find(p => p.status === 'ACEITA')?.id || ''}` }
      case 'CONTRATADO':
      case 'ALOCACAO_PENDENTE':
        return { label: 'Ir para Alocação', href: '/dashboard/alocacao' }
      default:
        return null
    }
  })()

  // Anchor sections for navigation
  const anchorSections = [
    { id: 'dados', label: 'Dados' },
    { id: 'agenda', label: 'Agenda' },
    { id: 'saude', label: 'Saúde' },
    { id: 'plantoes', label: 'Plantões' },
    { id: 'financeiro', label: 'Financeiro' },
  ]

  return (
    <div className="mx-auto max-w-5xl">
      {/* Breadcrumbs */}
      <Breadcrumbs items={[
        { label: 'Pacientes', href: '/dashboard/pacientes' },
        { label: patient.name },
      ]} />

      {/* Header Card */}
      <div className="mb-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="bg-gradient-to-r from-teal-600 to-teal-700 px-6 py-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/20 text-white">
                <User className="h-7 w-7" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-white">{patient.name}</h1>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-teal-100">
                  {patient.cpf && (
                    <span className="text-sm">CPF: {displayCPF(patient.cpf)}</span>
                  )}
                  {patient.birthDate && (
                    <span className="text-sm">{calculateAge(patient.birthDate)}</span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${statusColor.bg} ${statusColor.text}`}>
                <span className={`h-2 w-2 rounded-full ${statusColor.dot}`} />
                {STATUS_LABELS[patient.status] || patient.status}
              </span>
              {latestEvaluation?.riskLevel && (
                <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${RISK_COLORS[latestEvaluation.riskLevel]?.bg || 'bg-slate-100'} ${RISK_COLORS[latestEvaluation.riskLevel]?.text || 'text-slate-700'}`}>
                  <AlertTriangle className="h-3 w-3" />
                  Risco {latestEvaluation.riskLevel}
                </span>
              )}
              {latestEvaluation?.recommendedProfType && (
                <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${PROF_TYPE_COLORS[latestEvaluation.recommendedProfType] || 'bg-slate-100 text-slate-700'}`}>
                  {PROF_TYPE_LABELS[latestEvaluation.recommendedProfType] || latestEvaluation.recommendedProfType}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Journey progress bar + next step */}
        <div className="flex flex-col gap-3 border-b border-slate-100 px-6 py-3 sm:flex-row sm:items-center sm:justify-between">
          <PatientJourneyBar currentStatus={patient.status} />
          {nextStep && (
            <NextStepCTA label={nextStep.label} href={nextStep.href} />
          )}
        </div>

        {/* Quick stats */}
        <div className="grid grid-cols-2 divide-x divide-slate-100 sm:grid-cols-4">
          <div className="px-4 py-3 text-center">
            <div className="text-lg font-bold text-slate-800">{patient.evaluations.length}</div>
            <div className="text-xs text-slate-500">Avaliações</div>
          </div>
          <div className="px-4 py-3 text-center">
            <div className="text-lg font-bold text-slate-800">{patient.contracts.length}</div>
            <div className="text-xs text-slate-500">Contratos</div>
          </div>
          <div className="px-4 py-3 text-center">
            <div className="text-lg font-bold text-slate-800">{completedShifts.length}</div>
            <div className="text-xs text-slate-500">Plantões Realizados</div>
          </div>
          <div className="px-4 py-3 text-center">
            <div className="text-lg font-bold text-slate-800">{uniqueProfessionals.size}</div>
            <div className="text-xs text-slate-500">Profissionais</div>
          </div>
        </div>
      </div>

      {/* Anchor navigation */}
      <div className="sticky top-0 z-10 mb-4 flex gap-1 overflow-x-auto rounded-lg bg-white p-1 shadow-sm ring-1 ring-slate-200">
        {anchorSections.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            className="whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-teal-50 hover:text-teal-700"
          >
            {s.label}
          </a>
        ))}
      </div>

      {/* Sections */}
      <div className="space-y-4">

        {/* ── 1. DADOS GERAIS ── */}
        <div id="dados" className="scroll-mt-16" />
        <Section title="Dados Gerais" icon={User}>
          <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
            <InfoRow label="Nome" value={patient.name} icon={User} />
            <InfoRow label="CPF" value={displayCPF(patient.cpf)} icon={FileText} />
            <InfoRow label="Telefone do Paciente" value={patient.contactSnapshot?.patientPhone || patient.phone} icon={Phone} />
            <InfoRow label="Email do Paciente" value={patient.contactSnapshot?.patientEmail || patient.email} icon={Mail} />
            <InfoRow label="Data de Nascimento" value={`${formatDate(patient.birthDate)} (${calculateAge(patient.birthDate)})`} icon={Calendar} />
            <InfoRow label="Data de Cadastro" value={formatDateTime(patient.createdAt)} icon={Clock} />
          </div>
          {(patient.address || patient.neighborhood || patient.city) && (
            <div className="mt-3 border-t border-slate-100 pt-3">
              <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                <InfoRow label="Endereço" value={patient.address} icon={MapPin} />
                <InfoRow label="Bairro" value={patient.neighborhood} icon={Home} />
                <InfoRow label="Cidade / UF" value={formatPatientCityLabel(patient.city, patient.state) || '-'} icon={MapPin} />
              </div>
            </div>
          )}
        </Section>

        {/* ── 2. CONTATOS ── */}
        <Section title="Contatos do Caso" icon={Users}>
          {patient.contacts && patient.contacts.length > 0 ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {patient.contacts.map((contact) => (
                  <div key={contact.id} className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-800">{contact.name || '-'}</span>
                      {contact.isPatient && <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">Paciente</span>}
                      {contact.isPrimaryOperational && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">Contato principal</span>}
                      {contact.isPrimaryResponsible && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">Responsavel principal</span>}
                      {contact.isResponsible && !contact.isPrimaryResponsible && <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-medium text-orange-700">Responsavel</span>}
                      {contact.isCommercialContact && <span className="rounded-full bg-purple-50 px-2 py-0.5 text-[11px] font-medium text-purple-700">Comercial</span>}
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2">
                      <InfoRow label="Relacao" value={contact.relationship} icon={Users} />
                      <InfoRow label="Telefone" value={contact.phone} icon={Phone} />
                      <InfoRow label="Email" value={contact.email} icon={Mail} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-800">Compatibilidade legada</h3>
                <div className="mt-3 grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                  <InfoRow label="Contato legado" value={patient.contactSnapshot?.legacyEmergencyContact || patient.emergencyContact} icon={User} />
                  <InfoRow label="Telefone legado" value={patient.contactSnapshot?.legacyEmergencyPhone || patient.emergencyPhone} icon={Phone} />
                  <InfoRow label="Telefone principal do caso" value={patient.contactSnapshot?.caseContactPhone} icon={Phone} />
                </div>
              </div>

              {leadRequest && (
                <div className="rounded-lg border border-slate-200 bg-white p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Origem comercial vinculada</h3>
                  <div className="mt-3 grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                    <InfoRow label="Solicitante (Lead)" value={leadRequest.requesterName} icon={User} />
                    <InfoRow label="Telefone do Solicitante" value={leadRequest.requesterPhone} icon={Phone} />
                    {leadRequest.requesterEmail && (
                      <InfoRow label="Email do Solicitante" value={leadRequest.requesterEmail} icon={Mail} />
                    )}
                    <InfoRow label="Relação" value={RELATIONSHIP_LABELS[leadRequest.relationship] || leadRequest.relationship} icon={Users} />
                  </div>
                </div>
              )}
            </div>
          ) : (
            <EmptyBlock text="Nenhum contato estruturado cadastrado." />
          )}
        </Section>

        {/* ── 3. CONTRATO ── */}
        {/* Card de Vigência Contratual */}
        {patient.contracts && patient.contracts.length > 0 && (() => {
          const activeContractVig = patient.contracts.find((c: any) => c.status === 'ASSINADO')
          const latestContract = patient.contracts[0]
          const contract = activeContractVig || latestContract
          const now = new Date().toISOString().split('T')[0]
          const isExpired = contract.endDate && contract.endDate < now && contract.status === 'ASSINADO'
          const isExpiringSoon = contract.endDate && !isExpired && (() => {
            const end = new Date(contract.endDate!)
            const diff = (end.getTime() - Date.now()) / (1000 * 60 * 60 * 24)
            return diff <= 30
          })()
          const statusColor = contract.status === 'CANCELADO' ? 'bg-red-50 border-red-200'
            : isExpired ? 'bg-amber-50 border-amber-200'
            : isExpiringSoon ? 'bg-yellow-50 border-yellow-200'
            : contract.status === 'ASSINADO' ? 'bg-emerald-50 border-emerald-200'
            : 'bg-slate-50 border-slate-200'
          const statusLabel = contract.status === 'CANCELADO' ? 'Cancelado'
            : isExpired ? 'Vencido'
            : isExpiringSoon ? 'Vence em breve'
            : contract.status === 'ASSINADO' ? 'Vigente'
            : 'Gerado'
          const dotColor = contract.status === 'CANCELADO' ? 'bg-red-500'
            : isExpired ? 'bg-amber-500'
            : isExpiringSoon ? 'bg-yellow-500'
            : contract.status === 'ASSINADO' ? 'bg-emerald-500'
            : 'bg-slate-400'

          return (
            <div className={`rounded-xl border-2 ${statusColor} p-4 mb-4`}>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-semibold text-slate-800">Vigência Contratual</h3>
                <div className="flex items-center gap-1.5">
                  <span className={`h-2.5 w-2.5 rounded-full ${dotColor}`} />
                  <span className="text-xs font-medium text-slate-700">{statusLabel}</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-xs text-slate-500">Início</span>
                  <p className="font-medium text-slate-800">
                    {contract.startDate ? new Date(contract.startDate + 'T12:00:00').toLocaleDateString('pt-BR') : 'Não definido'}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500">Término</span>
                  <p className="font-medium text-slate-800">
                    {contract.endDate ? new Date(contract.endDate + 'T12:00:00').toLocaleDateString('pt-BR') : 'Indeterminado'}
                  </p>
                </div>
              </div>
            </div>
          )
        })()}
        <Section
          title="Contrato"
          icon={FileText}
          badge={patient.contracts.length > 0 ? patient.contracts.length : undefined}
          badgeColor="bg-teal-100 text-teal-700"
        >
          {activeContract ? (
            <div>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  activeContract.status === 'ASSINADO' ? 'bg-green-100 text-green-700' :
                  activeContract.status === 'CANCELADO' ? 'bg-red-100 text-red-700' :
                  'bg-slate-100 text-slate-700'
                }`}>
                  {activeContract.status === 'ASSINADO' && <CheckCircle className="h-3 w-3" />}
                  {activeContract.status === 'CANCELADO' && <XCircle className="h-3 w-3" />}
                  {CONTRACT_STATUS_LABELS[activeContract.status] || activeContract.status}
                </span>
                <span className="text-xs text-slate-500">
                  Modelo: {activeContract.template.name}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                <InfoRow label="Valor" value={formatCurrency(activeContract.proposal.value)} icon={DollarSign} />
                <InfoRow label="Data de Início" value={formatDate(activeContract.startDate)} icon={Calendar} />
                <InfoRow label="Data de Fim" value={activeContract.endDate ? formatDate(activeContract.endDate) : 'Indeterminado'} icon={Calendar} />
                <InfoRow label="Tipo de Contrato" value={activeContract.proposal.contractType || '-'} icon={FileText} />
                <InfoRow label="Forma de Pagamento" value={activeContract.proposal.paymentMethod || '-'} icon={CreditCard} />
                <InfoRow label="Período de Pagamento" value={activeContract.proposal.paymentPeriod || '-'} icon={Clock} />
                <InfoRow label="Detalhes do Serviço" value={activeContract.proposal.serviceDetails} icon={ClipboardList} />
                <InfoRow label="Gerado em" value={formatDateTime(activeContract.generatedAt)} icon={Clock} />
              </div>

              {/* Other contracts */}
              {patient.contracts.length > 1 && (
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <p className="mb-2 text-xs font-medium text-slate-500">Outros contratos</p>
                  <div className="space-y-2">
                    {patient.contracts.slice(1).map(c => (
                      <div key={c.id} className="flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                          c.status === 'ASSINADO' ? 'bg-green-100 text-green-700' :
                          c.status === 'CANCELADO' ? 'bg-red-100 text-red-700' :
                          'bg-slate-100 text-slate-700'
                        }`}>
                          {CONTRACT_STATUS_LABELS[c.status] || c.status}
                        </span>
                        <span className="text-slate-600">
                          {formatDate(c.startDate)} — {c.endDate ? formatDate(c.endDate) : 'Indeterminado'}
                        </span>
                        <span className="text-slate-500">{formatCurrency(c.proposal.value)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div>
              {patient.proposals.length > 0 ? (
                <div>
                  <p className="mb-3 text-sm text-slate-500">Nenhum contrato gerado. Propostas existentes:</p>
                  <div className="space-y-2">
                    {patient.proposals.map(p => (
                      <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                          p.status === 'ACEITA' ? 'bg-green-100 text-green-700' :
                          p.status === 'RECUSADA' ? 'bg-red-100 text-red-700' :
                          p.status === 'ENVIADA' ? 'bg-amber-100 text-amber-700' :
                          'bg-slate-100 text-slate-700'
                        }`}>
                          {PROPOSAL_STATUS_LABELS[p.status] || p.status}
                        </span>
                        <span className="font-medium text-slate-700">{formatCurrency(p.value)}</span>
                        <span className="text-slate-500">{formatDate(p.createdAt)}</span>
                        <span className="text-slate-500">{p.admin.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <EmptyBlock text="Nenhum contrato ou proposta registrados." />
              )}
            </div>
          )}
        </Section>

        {/* ── 4. AGENDA / PREFERÊNCIAS ── */}
        <div id="agenda" className="scroll-mt-16" />
        <Section title="Agenda e Preferências" icon={Calendar}>
          {scheduleDays && scheduleDays.length > 0 ? (
            <div>
              <p className="mb-2 text-xs font-medium text-slate-500">Dias contratados / preferidos</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {scheduleDays.map(sd => (
                  <div key={sd.day} className="flex items-center gap-2 rounded-lg bg-teal-50 px-3 py-2 text-sm">
                    <span className="font-medium text-teal-700">{DAY_NAMES[sd.day]}</span>
                    <span className="text-teal-600">{sd.start} - {sd.end}</span>
                    <span className="text-xs text-teal-500">({sd.hours}h)</span>
                  </div>
                ))}
              </div>
            </div>
          ) : evalCareSchedule?.days && evalCareSchedule.days.length > 0 ? (
            <div>
              <p className="mb-2 text-xs font-medium text-slate-500">Agenda da avaliação</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {evalCareSchedule.days.map(sd => (
                  <div key={sd.day} className="flex items-center gap-2 rounded-lg bg-blue-50 px-3 py-2 text-sm">
                    <span className="font-medium text-blue-700">{DAY_NAMES[sd.day]}</span>
                    <span className="text-blue-600">{sd.start} - {sd.end}</span>
                    <span className="text-xs text-blue-500">({sd.hours}h)</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <EmptyBlock text="Nenhuma preferência de agenda configurada." />
          )}

          {excludeDates && excludeDates.length > 0 && (
            <div className="mt-3 border-t border-slate-100 pt-3">
              <p className="mb-2 text-xs font-medium text-slate-500">Datas excluídas</p>
              <div className="flex flex-wrap gap-2">
                {excludeDates.map(d => (
                  <span key={d} className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs text-red-600">
                    {formatDate(d)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {patient.scheduleNotes && (
            <div className="mt-3 border-t border-slate-100 pt-3">
              <p className="text-xs font-medium text-slate-500">Observações</p>
              <p className="mt-1 text-sm text-slate-700">{patient.scheduleNotes}</p>
            </div>
          )}

          {evalCareNeeds && (() => {
            const schedDays = evalCareSchedule?.days || []
            const dm = deriveScheduleMetrics(schedDays)
            const isPlantao = normalizeCareType(evalCareNeeds.careType) === CARE_TYPE.PLANTAO
            const serviceSelections = normalizeServiceSelections(evalCareNeeds.services, SERVICE_CATEGORY.SERVICO)
            return (
              <div className="mt-3 border-t border-slate-100 pt-3">
                <p className="mb-2 text-xs font-medium text-slate-500">Necessidades de atendimento (avaliação)</p>
                <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                  {evalCareNeeds.careType && <InfoRow label="Tipo de Atendimento" value={isPlantao ? 'Plantão' : 'Serviço'} />}
                  <InfoRow label="Período" value={dm.shiftTypeLabel} />
                  <InfoRow label="Horas/Dia" value={`${dm.hoursPerDay}h`} />
                  <InfoRow label={isPlantao ? 'Plantões/Mês' : 'Atendimentos/Mês'} value={dm.shiftsPerMonth} />
                  {!isPlantao && serviceSelections.length > 0 && (
                    <InfoRow label="Serviços" value={serviceSelections.map((service) => `${service.name || service.code} (${service.durationHours || 0}h)`).join(', ')} />
                  )}
                  {schedDays.length > 0 && (
                    <InfoRow label="Agenda" value={schedDays.map((d: any) => {
                      const dayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
                      return `${dayNames[d.day]} ${d.start}-${d.end}`
                    }).join(', ')} />
                  )}
                  {evalCareNeeds.notes && <InfoRow label="Observações" value={evalCareNeeds.notes} />}
                </div>
              </div>
            )
          })()}
        </Section>

        {/* ── 5. SAÚDE / AVALIAÇÃO ── */}
        <div id="saude" className="scroll-mt-16" />
        <Section
          title="Saúde e Avaliação"
          icon={Heart}
          badge={latestEvaluation ? (latestEvaluation.status === 'CONCLUIDA' ? 'Concluída' : 'Em andamento') : undefined}
          badgeColor={latestEvaluation?.status === 'CONCLUIDA' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}
        >
          {latestEvaluation ? (
            <div className="space-y-4">
              {/* Evaluation meta */}
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                <span>Avaliador: <strong className="text-slate-700">{latestEvaluation.evaluator.name}</strong></span>
                <span>Data: <strong className="text-slate-700">{formatDateTime(latestEvaluation.createdAt)}</strong></span>
                <span>Etapa: {latestEvaluation.currentStep}/8</span>
                {patient.evaluations.length > 1 && (
                  <span className="text-slate-400">(+{patient.evaluations.length - 1} anteriores)</span>
                )}
              </div>

              {/* Personal data from eval */}
              {evalPersonalData && (
                <div>
                  <p className="mb-2 text-xs font-medium text-slate-500">Dados pessoais complementares</p>
                  <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                    {evalPersonalData.sex && <InfoRow label="Sexo" value={evalPersonalData.sex === 'M' ? 'Masculino' : evalPersonalData.sex === 'F' ? 'Feminino' : evalPersonalData.sex} />}
                    {evalPersonalData.weight && <InfoRow label="Peso" value={`${evalPersonalData.weight} kg`} />}
                    {evalPersonalData.height && <InfoRow label="Altura" value={`${evalPersonalData.height} cm`} />}
                    {evalPersonalData.temperament && <InfoRow label="Temperamento" value={evalPersonalData.temperament} />}
                    {evalPersonalData.preferences && <InfoRow label="Preferências" value={evalPersonalData.preferences} />}
                    {evalPersonalData.negativeTraits && <InfoRow label="Traços negativos" value={evalPersonalData.negativeTraits} />}
                    {evalPersonalData.dailyRoutine && <InfoRow label="Rotina diária" value={evalPersonalData.dailyRoutine} />}
                  </div>
                </div>
              )}

              {/* Diagnoses */}
              {evalDiagnoses && Object.keys(evalDiagnoses).some(k => {
                const v = evalDiagnoses[k]
                return Array.isArray(v) ? v.length > 0 : !!v
              }) && (
                <div className="border-t border-slate-100 pt-3">
                  <p className="mb-2 text-xs font-medium text-slate-500">Diagnósticos</p>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(evalDiagnoses).map(([category, items]) => {
                      if (!Array.isArray(items) || items.length === 0) return null
                      return items.map((item: string) => (
                        <span key={`${category}-${item}`} className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700">
                          {item}
                        </span>
                      ))
                    })}
                  </div>
                </div>
              )}

              {/* Medications */}
              {evalMedications && (evalMedications.medicationList || evalMedications.allergies) && (
                <div className="border-t border-slate-100 pt-3">
                  <p className="mb-2 text-xs font-medium text-slate-500">Medicações</p>
                  <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2">
                    {evalMedications.volume && <InfoRow label="Volume" value={evalMedications.volume} />}
                    {evalMedications.medicationList && <InfoRow label="Lista de Medicações" value={evalMedications.medicationList} />}
                    {evalMedications.allergies && (
                      <InfoRow label="Alergias" value={
                        <span className="font-medium text-red-600">{evalMedications.allergies}</span>
                      } />
                    )}
                  </div>
                </div>
              )}

              {/* Fall history & assistive devices */}
              {(latestEvaluation.fallHistory || (evalAssistiveDevices && evalAssistiveDevices.length > 0)) && (
                <div className="border-t border-slate-100 pt-3">
                  <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2">
                    {latestEvaluation.fallHistory && <InfoRow label="Histórico de Quedas" value={latestEvaluation.fallHistory} />}
                    {evalAssistiveDevices && evalAssistiveDevices.length > 0 && (
                      <InfoRow label="Dispositivos de Auxílio" value={evalAssistiveDevices.join(', ')} />
                    )}
                  </div>
                </div>
              )}

              {/* ABEMID */}
              {evalAbemid && Object.keys(evalAbemid).length > 0 && (
                <div className="border-t border-slate-100 pt-3">
                  <p className="mb-2 text-xs font-medium text-slate-500">ABEMID</p>
                  <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                    {evalAbemid.consciousness && <InfoRow label="Consciência" value={evalAbemid.consciousness} />}
                    {evalAbemid.breathing && <InfoRow label="Respiração" value={evalAbemid.breathing} />}
                    {evalAbemid.feeding && <InfoRow label="Alimentação" value={evalAbemid.feeding} />}
                    {evalAbemid.medication && <InfoRow label="Medicação" value={evalAbemid.medication} />}
                    {evalAbemid.skinIntegrity && <InfoRow label="Integridade da Pele" value={evalAbemid.skinIntegrity} />}
                    {evalAbemid.eliminations && <InfoRow label="Eliminações" value={evalAbemid.eliminations} />}
                  </div>
                </div>
              )}

              {/* Katz Scale */}
              {evalKatz && Object.keys(evalKatz).length > 0 && (
                <div className="border-t border-slate-100 pt-3">
                  <p className="mb-2 text-xs font-medium text-slate-500">Escala de Katz</p>
                  <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
                    {evalKatz.bathing && <InfoRow label="Banho" value={evalKatz.bathing} />}
                    {evalKatz.dressing && <InfoRow label="Vestuário" value={evalKatz.dressing} />}
                    {evalKatz.hygiene && <InfoRow label="Higiene" value={evalKatz.hygiene} />}
                    {evalKatz.transfer && <InfoRow label="Transferência" value={evalKatz.transfer} />}
                    {evalKatz.continence && <InfoRow label="Continência" value={evalKatz.continence} />}
                    {evalKatz.feeding && <InfoRow label="Alimentação" value={evalKatz.feeding} />}
                  </div>
                </div>
              )}

              {/* Rotina & responsabilidades vindas da avaliação */}
              {evalContractClauses && Object.values(evalContractClauses).some(v => v) && (
                <div className="border-t border-slate-100 pt-3">
                  <p className="mb-2 text-xs font-medium text-slate-500">Rotina & Responsabilidades (avaliação)</p>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(evalContractClauses).map(([key, value]) => {
                      if (!value) return null
                      const labels: Record<string, string> = {
                        medicationSeparation: 'Separação de medicação',
                        medicationAdmin: 'Administração de medicação',
                        supplies: 'Insumos',
                        meals: 'Refeições',
                        hygieneBath: 'Higiene/Banho',
                        laundry: 'Lavanderia',
                        vitalSigns: 'Sinais vitais',
                        stimulation: 'Estimulação',
                        cleaning: 'Limpeza',
                        externalAccompaniment: 'Acomp. externo',
                      }
                      return (
                        <span key={key} className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-700">
                          {labels[key] || key}
                        </span>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Match preferences */}
              {evalMatchPrefs && (evalMatchPrefs.preferredGender || (evalMatchPrefs.requirements && evalMatchPrefs.requirements.length > 0)) && (
                <div className="border-t border-slate-100 pt-3">
                  <p className="mb-2 text-xs font-medium text-slate-500">Preferências de Match</p>
                  <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2">
                    {evalMatchPrefs.preferredGender && (
                      <InfoRow label="Gênero Preferido" value={
                        evalMatchPrefs.preferredGender === 'M' ? 'Masculino' :
                        evalMatchPrefs.preferredGender === 'F' ? 'Feminino' : 'Indiferente'
                      } />
                    )}
                    {evalMatchPrefs.requirements && evalMatchPrefs.requirements.length > 0 && (
                      <InfoRow label="Requisitos" value={evalMatchPrefs.requirements.join(', ')} />
                    )}
                    {evalMatchPrefs.avoidTraits && evalMatchPrefs.avoidTraits.length > 0 && (
                      <InfoRow label="Evitar" value={
                        <span className="text-red-600">{evalMatchPrefs.avoidTraits.join(', ')}</span>
                      } />
                    )}
                    {evalMatchPrefs.notes && <InfoRow label="Observações" value={evalMatchPrefs.notes} />}
                  </div>
                </div>
              )}

              {/* Discovery info */}
              {evalDiscovery && (evalDiscovery.triggerEvent || evalDiscovery.currentCareScenario) && (
                <div className="border-t border-slate-100 pt-3">
                  <p className="mb-2 text-xs font-medium text-slate-500">Contexto / Descoberta</p>
                  <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2">
                    {evalDiscovery.triggerEvent && <InfoRow label="Evento Gatilho" value={evalDiscovery.triggerEvent} />}
                    {evalDiscovery.currentCareScenario && <InfoRow label="Cenário Atual" value={evalDiscovery.currentCareScenario} />}
                    {evalDiscovery.stressLevel && <InfoRow label="Nível de Estresse" value={evalDiscovery.stressLevel} />}
                    {evalDiscovery.urgency && <InfoRow label="Urgência" value={evalDiscovery.urgency} />}
                    {evalDiscovery.caregiverHistory && <InfoRow label="Histórico de Cuidadores" value={evalDiscovery.caregiverHistory} />}
                    {evalDiscovery.whatKeepsAwake && <InfoRow label="O que tira o sono" value={evalDiscovery.whatKeepsAwake} />}
                    {evalDiscovery.fears && evalDiscovery.fears.length > 0 && (
                      <InfoRow label="Medos" value={evalDiscovery.fears.join(', ')} />
                    )}
                  </div>
                </div>
              )}

              {/* Legacy fields */}
              {(latestEvaluation.clinicalCondition || latestEvaluation.mobility || latestEvaluation.specialNeeds || latestEvaluation.observations) && (
                <div className="border-t border-slate-100 pt-3">
                  <p className="mb-2 text-xs font-medium text-slate-500">Informações clínicas (legado)</p>
                  <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2">
                    {latestEvaluation.clinicalCondition && <InfoRow label="Condição Clínica" value={latestEvaluation.clinicalCondition} />}
                    {latestEvaluation.mobility && <InfoRow label="Mobilidade" value={latestEvaluation.mobility} />}
                    {latestEvaluation.consciousness && <InfoRow label="Consciência" value={latestEvaluation.consciousness} />}
                    {latestEvaluation.feeding && <InfoRow label="Alimentação" value={latestEvaluation.feeding} />}
                    {latestEvaluation.hygiene && <InfoRow label="Higiene" value={latestEvaluation.hygiene} />}
                    {latestEvaluation.specialNeeds && <InfoRow label="Necessidades Especiais" value={latestEvaluation.specialNeeds} />}
                    {latestEvaluation.observations && <InfoRow label="Observações" value={latestEvaluation.observations} />}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <EmptyBlock text="Nenhuma avaliação registrada para este paciente." />
          )}
        </Section>

        {/* ── 6. HISTÓRICO OPERACIONAL ── */}
        <div id="plantoes" className="scroll-mt-16" />
        <Section
          title="Histórico de Plantões"
          icon={Activity}
          badge={patient.shifts.length > 0 ? patient.shifts.length : undefined}
          badgeColor="bg-blue-100 text-blue-700"
          defaultOpen={patient.shifts.length > 0}
        >
          {patient.shifts.length > 0 ? (
            <div>
              {/* Shift summary */}
              <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg bg-blue-50 px-3 py-2 text-center">
                  <div className="text-lg font-bold text-blue-700">{scheduledShifts.length}</div>
                  <div className="text-xs text-blue-600">Agendados</div>
                </div>
                <div className="rounded-lg bg-green-50 px-3 py-2 text-center">
                  <div className="text-lg font-bold text-green-700">{completedShifts.length}</div>
                  <div className="text-xs text-green-600">Realizados</div>
                </div>
                <div className="rounded-lg bg-red-50 px-3 py-2 text-center">
                  <div className="text-lg font-bold text-red-700">{cancelledShifts.length}</div>
                  <div className="text-xs text-red-600">Cancelados</div>
                </div>
                <div className="rounded-lg bg-purple-50 px-3 py-2 text-center">
                  <div className="text-lg font-bold text-purple-700">{uniqueProfessionals.size}</div>
                  <div className="text-xs text-purple-600">Profissionais</div>
                </div>
              </div>

              {/* Professionals list */}
              {uniqueProfessionals.size > 0 && (
                <div className="mb-4">
                  <p className="mb-2 text-xs font-medium text-slate-500">Profissionais que atenderam</p>
                  <div className="flex flex-wrap gap-2">
                    {Array.from(uniqueProfessionals.values()).map(prof => {
                      const profShifts = patient.shifts.filter(s => s.professional.id === prof.id)
                      return (
                        <div key={prof.id} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                          <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium ${PROF_TYPE_COLORS[prof.type] || 'bg-slate-100 text-slate-700'}`}>
                            {PROF_TYPE_LABELS[prof.type] || prof.type}
                          </span>
                          <span className="font-medium text-slate-700">{prof.name}</span>
                          <span className="text-xs text-slate-400">({profShifts.length} plantões)</span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Recent shifts table */}
              <div>
                <p className="mb-2 text-xs font-medium text-slate-500">Plantões recentes (últimos 20)</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50">
                        <th className="px-3 py-2 text-xs font-medium text-slate-500">Data</th>
                        <th className="px-3 py-2 text-xs font-medium text-slate-500">Horário</th>
                        <th className="px-3 py-2 text-xs font-medium text-slate-500">Profissional</th>
                        <th className="px-3 py-2 text-xs font-medium text-slate-500">Status</th>
                        <th className="px-3 py-2 text-xs font-medium text-slate-500">Aceite</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {patient.shifts.slice(0, 20).map(shift => (
                        <tr key={shift.id} className="hover:bg-slate-50/50">
                          <td className="px-3 py-2 text-slate-700">{formatDate(shift.date)}</td>
                          <td className="px-3 py-2 text-slate-600">{shift.startTime} - {shift.endTime} ({shift.hours}h)</td>
                          <td className="px-3 py-2">
                            <span className="text-slate-700">{shift.professional.name}</span>
                            <span className={`ml-1.5 inline-flex items-center rounded px-1 py-0.5 text-xs ${PROF_TYPE_COLORS[shift.professional.type] || ''}`}>
                              {PROF_TYPE_LABELS[shift.professional.type] || shift.professional.type}
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            <span className={`text-xs font-medium ${SHIFT_STATUS_COLORS[shift.status] || 'text-slate-500'}`}>
                              {SHIFT_STATUS_LABELS[shift.status] || shift.status}
                            </span>
                          </td>
                          <td className="px-3 py-2">
                            {shift.acceptanceStatus === 'ACEITO' && <CheckCircle className="h-4 w-4 text-green-500" />}
                            {shift.acceptanceStatus === 'RECUSADO' && <XCircle className="h-4 w-4 text-red-500" />}
                            {shift.acceptanceStatus === 'PENDENTE' && <Clock className="h-4 w-4 text-amber-500" />}
                            {shift.acceptanceStatus === 'EXPIRADO' && <AlertCircle className="h-4 w-4 text-slate-400" />}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {patient.shifts.length > 20 && (
                  <p className="mt-2 text-xs text-slate-400">
                    Mostrando 20 de {patient.shifts.length} plantões.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <EmptyBlock text="Nenhum plantão registrado." />
          )}
        </Section>

        {/* ── 7. FINANCEIRO ── */}
        <div id="financeiro" className="scroll-mt-16" />
        <Section
          title="Financeiro"
          icon={DollarSign}
          defaultOpen={patient.payments.length > 0 || patient.monthlyValue != null}
        >
          <div>
            {/* Financial summary from patient */}
            <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
              <InfoRow label="Valor Mensal Acordado" value={formatCurrency(patient.monthlyValue)} icon={DollarSign} />
              <InfoRow label="Dia de Pagamento" value={patient.paymentDay != null ? `Dia ${patient.paymentDay}` : '-'} icon={Calendar} />
              <InfoRow label="Tipo de Pagamento" value={patient.paymentType ? (PAYMENT_TYPE_LABELS[patient.paymentType] || patient.paymentType) : '-'} icon={CreditCard} />
            </div>

            {/* Payment totals */}
            {patient.payments.length > 0 && (
              <div className="mt-4 border-t border-slate-100 pt-3">
                <div className="mb-3 grid grid-cols-3 gap-3">
                  <div className="rounded-lg bg-green-50 px-3 py-2 text-center">
                    <div className="text-sm font-bold text-green-700">{formatCurrency(totalPaid)}</div>
                    <div className="text-xs text-green-600">Total Pago</div>
                  </div>
                  <div className="rounded-lg bg-amber-50 px-3 py-2 text-center">
                    <div className="text-sm font-bold text-amber-700">{formatCurrency(totalPending)}</div>
                    <div className="text-xs text-amber-600">Pendente</div>
                  </div>
                  <div className="rounded-lg bg-red-50 px-3 py-2 text-center">
                    <div className="text-sm font-bold text-red-700">{formatCurrency(totalOverdue)}</div>
                    <div className="text-xs text-red-600">Atrasado</div>
                  </div>
                </div>

                <p className="mb-2 text-xs font-medium text-slate-500">Últimos pagamentos</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50">
                        <th className="px-3 py-2 text-xs font-medium text-slate-500">Vencimento</th>
                        <th className="px-3 py-2 text-xs font-medium text-slate-500">Valor</th>
                        <th className="px-3 py-2 text-xs font-medium text-slate-500">Status</th>
                        <th className="px-3 py-2 text-xs font-medium text-slate-500">Pago em</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {patient.payments.slice(0, 10).map(payment => (
                        <tr key={payment.id} className="hover:bg-slate-50/50">
                          <td className="px-3 py-2 text-slate-700">{formatDate(payment.dueDate)}</td>
                          <td className="px-3 py-2 font-medium text-slate-700">{formatCurrency(payment.value)}</td>
                          <td className="px-3 py-2">
                            <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${PAYMENT_STATUS_COLORS[payment.status] || 'bg-slate-100 text-slate-600'}`}>
                              {PAYMENT_STATUS_LABELS[payment.status] || payment.status}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-500">{payment.paidAt ? formatDate(payment.paidAt) : '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {patient.payments.length === 0 && !patient.monthlyValue && (
              <EmptyBlock text="Nenhum dado financeiro registrado." />
            )}
          </div>
        </Section>

        {/* ── 8. ORIGEM / LEAD ── */}
        {leadRequest && (
          <Section title="Origem / Lead" icon={ExternalLink} defaultOpen={false}>
            <div className="grid grid-cols-1 gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
              <InfoRow label="Solicitante" value={leadRequest.requesterName} icon={User} />
              <InfoRow label="Relação" value={RELATIONSHIP_LABELS[leadRequest.relationship] || leadRequest.relationship} icon={Users} />
              <InfoRow label="Telefone" value={leadRequest.requesterPhone} icon={Phone} />
              {leadRequest.requesterEmail && <InfoRow label="Email" value={leadRequest.requesterEmail} icon={Mail} />}
              <InfoRow label="Condição" value={HEALTH_CONDITION_LABELS[leadRequest.healthCondition] || leadRequest.healthCondition} icon={Heart} />
              <InfoRow label="Tipo de Cuidado" value={CARE_TYPE_LABELS[leadRequest.careType] || leadRequest.careType} icon={Stethoscope} />
              <InfoRow label="Período Desejado" value={leadRequest.desiredPeriod} icon={Clock} />
              <InfoRow label="Urgência" value={leadRequest.urgency} icon={AlertTriangle} />
              <InfoRow label="Data do Lead" value={formatDateTime(leadRequest.createdAt)} icon={Calendar} />
              {leadRequest.notes && <InfoRow label="Observações" value={leadRequest.notes} icon={FileText} />}
            </div>
          </Section>
        )}

      </div>
    </div>
  )
}
