'use client'

import { useSession } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState, useCallback, Suspense } from 'react'
import Link from 'next/link'
import {
  Plus, Eye, CheckCircle, XCircle, FileDown, Trash2, Loader2,
  FileCheck, FileText, X, ArrowRight,
} from 'lucide-react'
import { fetchJson, fetchMutation } from '@/lib/api'
import { useToast } from '@/components/Toast'
import ConfirmDialog from '@/components/ConfirmDialog'
import EmptyState from '@/components/EmptyState'
import Breadcrumbs from '@/components/Breadcrumbs'
import CityAutocomplete from '@/components/CityAutocomplete'
// DECISÃO DE AUDITORIA: jsPDF importado dinamicamente para reduzir bundle size
import {
  buildCarePlanSnapshot,
  getServiceOccurrencesByCodeInRange,
  type ServiceScheduleDay,
} from '@/lib/care-plan'
import {
  CARE_TYPE,
  careTypeLabel,
  defaultDurationHoursForServiceType,
  normalizeAllowedProfessionalTypes,
  normalizeCareType,
  normalizeServiceCategory,
  normalizeServiceSelections,
  serializeServiceSelections,
  SERVICE_CATEGORY,
  serviceCategoryLabel,
  splitSelectionsByCategory,
  type ServiceSelection,
} from '@/lib/service-catalog'
import { getEvaluationCareDefaults } from '@/lib/evaluation-care-defaults'
import { deriveScheduleMetrics } from '@/lib/schedule-utils'
import { renderContractPdf } from '@/lib/contract-pdf'
import { renderTemplatePdf } from '@/lib/template-pdf'
import {
  formatContractCpfInput,
  formatContractDateInput,
  getCurrentContractDateInput,
  formatContractLocationInput,
  hasCompleteContractCpf,
  toContractIsoDate,
} from '@/lib/contract-form-formatters'

// ─── Types ────────────────────────────────────────────────────────

interface Patient {
  id: string
  name: string
  cpf: string
  phone: string
  email: string
  address: string
  status: string
}

interface Evaluation {
  id: string
  serviceType: string
  frequency: string
  clinicalCondition: string
  medications: string
  mobility: string
  specialNeeds: string
  createdAt: string
  recommendedProfType: string | null
  riskLevel: string | null
  status: string
  diagnoses: string | null
  abemid: string | null
  contractClauses: string | null
  careNeeds: string | null
  careSchedule: string | null
  matchPreferences: string | null
}

interface Proposal {
  id: string
  patientId: string
  evaluationId: string
  adminId: string
  value: number
  description: string | null
  serviceDetails: string | null
  status: string
  sentAt: string | null
  respondedAt: string | null
  createdAt: string
  careType: string | null
  pricingBreakdown: string | null
  paymentMethod: string | null
  paymentPeriod: string | null
  contractType: string | null
  discount: number | null
  selectedServices: string | null
  templateId: number | null
  renderedContent: string | null
  patient: {
    id: string
    name: string
    cpf?: string
    phone?: string
    email?: string
    contractResponsibleCpf?: string | null
    contractResponsibleAddress?: string | null
    contractSignatureDate?: string | null
    contractSignatureLocation?: string | null
  }
  contactSnapshot?: {
    patientPhone?: string
    patientEmail?: string
    caseContactName?: string
    caseContactPhone?: string
    caseContactEmail?: string
    primaryResponsibleName?: string
    primaryResponsiblePhone?: string
  }
  evaluation: Evaluation | null
  admin: { id: string; name: string }
}

interface Contract {
  id: string
  patientId: string
  proposalId: string
  templateId: string
  content: string
  status: string
  generatedAt: string
  patient: { id: string; name: string }
  proposal: any
  template: { id: string; name: string }
}

interface Template {
  id: string
  name: string
  type?: string
  status?: string
  content: string
}

interface ServiceType {
  id: number
  code: string
  name: string
  category: string
  baseHours: number | null
  defaultDurationHours: number | null
  fixedValue: number | null
  usePricing: boolean
  allowedProfessionalTypes: string[]
  description: string | null
  active: boolean
}

interface MiniCostConfig {
  code: string
  name: string
  value: number
  scaleWithHours: boolean
  singleCharge: boolean
  activeByDefault: boolean
  optionalOnClose: boolean
}

interface ProposalPricingControls {
  includeMargin: boolean
  includeLucroFixo: boolean
  includeISS: boolean
  includePaymentFee: boolean
}

interface ContractFormState {
  proposalId: string
  templateId: string
  responsibleCpf: string
  responsibleAddress: string
  signatureDate: string
  signatureLocation: string
}

interface PricingResult {
  careType: string
  perShift: {
    baseValue: number
    hourFactor: number
    hourFactoredValue: number
    additionals: Record<string, number>
    additionalsTotal: number
    subtotal: number
    margin: number
    lucroFixo: number
    iss: number
    miniCosts: Record<string, number>
    miniCostsTotal: number
    total: number
  }
  monthly: {
    shiftsTotal: number
    additionalServices: { name: string; qty: number; unitValue: number; total: number }[]
    servicesTotal: number
    subtotal: number
    paymentFee: { method: string; period: string; rate: number; value: number }
    discount: { percent: number; value: number }
    total: number
  }
  shiftsPerMonth: number
  contractType: string
  configSnapshot?: {
    appliedControls?: ProposalPricingControls
  }
}

const defaultProposalPricingControls: ProposalPricingControls = {
  includeMargin: true,
  includeLucroFixo: true,
  includeISS: true,
  includePaymentFee: true,
}

function inferProposalPricingControls(parsedResult: PricingResult | null, defaults: ProposalPricingControls): ProposalPricingControls {
  const fromSnapshot = parsedResult?.configSnapshot?.appliedControls
  if (fromSnapshot) {
    return {
      includeMargin: fromSnapshot.includeMargin,
      includeLucroFixo: fromSnapshot.includeLucroFixo,
      includeISS: fromSnapshot.includeISS,
      includePaymentFee: fromSnapshot.includePaymentFee,
    }
  }

  if (!parsedResult) return defaults

  return {
    includeMargin: parsedResult.perShift.margin > 0 ? true : defaults.includeMargin,
    includeLucroFixo: parsedResult.perShift.lucroFixo > 0 ? true : defaults.includeLucroFixo,
    includeISS: parsedResult.perShift.iss > 0 ? true : defaults.includeISS,
    includePaymentFee: parsedResult.monthly.paymentFee.rate > 0 || parsedResult.monthly.paymentFee.value > 0
      ? true
      : defaults.includePaymentFee,
  }
}

// ─── Label Maps ───────────────────────────────────────────────────

const proposalStatusLabels: Record<string, string> = {
  RASCUNHO: 'Rascunho',
  ENVIADA: 'Enviada',
  ACEITA: 'Aceita',
  RECUSADA: 'Recusada',
}

const proposalStatusColors: Record<string, string> = {
  RASCUNHO: 'bg-gray-100 text-gray-700',
  ENVIADA: 'bg-blue-100 text-blue-700',
  ACEITA: 'bg-emerald-100 text-emerald-700',
  RECUSADA: 'bg-red-100 text-red-700',
}

const proposalStatusOptions = [
  { value: 'RASCUNHO', label: 'Rascunho' },
  { value: 'ENVIADA', label: 'Enviada' },
  { value: 'ACEITA', label: 'Aceita' },
  { value: 'RECUSADA', label: 'Recusada' },
] as const

const contractStatusLabels: Record<string, string> = {
  GERADO: 'Gerado',
  ASSINADO: 'Assinado',
  CANCELADO: 'Cancelado',
}

const contractStatusColors: Record<string, string> = {
  GERADO: 'bg-blue-100 text-blue-700',
  ASSINADO: 'bg-emerald-100 text-emerald-700',
  CANCELADO: 'bg-red-100 text-red-700',
}

const professionalTypeLabels: Record<string, string> = {
  CUIDADOR: 'Cuidador',
  TECNICO_ENFERMAGEM: 'Tec. Enf.',
  ENFERMEIRO: 'Enfermeiro',
}

const paymentMethodLabels: Record<string, string> = {
  PIX: 'PIX',
  BOLETO: 'Boleto',
  CARTAO_CREDITO: 'Cartao Credito',
}

const paymentPeriodLabels: Record<string, string> = {
  SEMANAL: 'Semanal',
  MENSAL: 'Mensal',
}

const contractTypeLabels: Record<string, string> = {
  SEMANAL: 'Semanal',
  MENSAL: 'Mensal',
  SEMESTRAL: 'Semestral',
  ANUAL: 'Anual',
  INDETERMINADO: 'Indeterminado',
}

const additionalLabels: Record<string, string> = {
  noturno: 'Noturno',
  fimDeSemana: 'Fim de Semana',
  feriado: 'Feriado',
  altoRisco: 'Alto Risco',
  segundoPaciente: '2o Paciente',
  acidenteTrabalho: 'AT',
  adicionalAtividade: 'AA',
}

const serviceTypeHours: Record<string, number> = {
  PLANTAO_6H: 6,
  PLANTAO_12H: 12,
  PLANTAO_24H: 24,
  ACOMPANHAMENTO: 6,
  HOME_CARE: 12,
}

const paymentMethodApiMap: Record<string, string> = {
  PIX: 'PIX',
  BOLETO: 'Boleto',
  CARTAO_CREDITO: 'Cartao',
}

const paymentPeriodApiMap: Record<string, string> = {
  SEMANAL: 'Semanal',
  MENSAL: 'Mensal',
}

function computeEndDate(startDate: string, contractType: string): string {
  if (!startDate || contractType === 'INDETERMINADO') return ''
  const date = new Date(startDate)
  switch (contractType) {
    case 'SEMANAL': date.setDate(date.getDate() + 7); break
    case 'MENSAL': date.setMonth(date.getMonth() + 1); break
    case 'SEMESTRAL': date.setMonth(date.getMonth() + 6); break
    case 'ANUAL': date.setFullYear(date.getFullYear() + 1); break
    default: return ''
  }
  date.setDate(date.getDate() - 1)
  return date.toISOString().split('T')[0]
}

function getCareTypeCapabilities(raw: unknown) {
  const careType = normalizeCareType(raw) || CARE_TYPE.PLANTAO
  return {
    careType,
    isServiceCase: careType === CARE_TYPE.SERVICO,
    isHybridCase: careType === CARE_TYPE.HIBRIDO,
    hasShiftComponent: careType === CARE_TYPE.PLANTAO || careType === CARE_TYPE.HIBRIDO,
    hasServiceComponent: careType === CARE_TYPE.SERVICO || careType === CARE_TYPE.HIBRIDO,
  }
}

function summarizeScheduleDays(days: Array<{ day: number; start: string; end: string }>) {
  const dayLabels = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
  return days.map((slot) => `${dayLabels[slot.day]} ${slot.start}-${slot.end}`).join(', ')
}

function buildServiceOccurrenceMap(
  serviceDays: ServiceScheduleDay[],
  services: ServiceSelection[],
  startDate: string,
  endDate: string,
) {
  if (serviceDays.length === 0 || services.length === 0) return {} as Record<string, number>

  if (startDate && endDate) {
    return getServiceOccurrencesByCodeInRange(serviceDays, startDate, endDate)
  }

  const estimated: Record<string, number> = {}
  for (const service of services) {
    const slots = serviceDays.filter((slot) => slot.serviceCode === service.code)
    if (slots.length === 0) continue
    estimated[service.code] = Math.max(1, deriveScheduleMetrics(slots).shiftsPerMonth)
  }

  return estimated
}

// ─── Main Component ───────────────────────────────────────────────

function ComercialPageContent() {
  const { data: session, status: sessionStatus } = useSession()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { showToast } = useToast()

  // ── Tab state ──
  const [activeTab, setActiveTab] = useState<'propostas' | 'contratos'>('propostas')

  // ── Shared data ──
  const [patients, setPatients] = useState<Patient[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // ── Proposals state ──
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [evaluations, setEvaluations] = useState<Evaluation[]>([])
  const [availableServices, setAvailableServices] = useState<ServiceType[]>([])
  const [availableMiniCosts, setAvailableMiniCosts] = useState<MiniCostConfig[]>([])
  const [pricingControlDefaults, setPricingControlDefaults] = useState<ProposalPricingControls>(defaultProposalPricingControls)
  const [showProposalModal, setShowProposalModal] = useState(false)
  const [editingProposal, setEditingProposal] = useState<Proposal | null>(null)
  const [savingProposal, setSavingProposal] = useState(false)
  const [calculating, setCalculating] = useState(false)
  const [pricingResult, setPricingResult] = useState<PricingResult | null>(null)
  const [valueOverridden, setValueOverridden] = useState(false)

  const [proposalForm, setProposalForm] = useState({
    patientId: '',
    evaluationId: '',
    value: '',
    description: '',
    serviceDetails: '',
    status: 'RASCUNHO',
    careType: '' as string,
    professionalType: 'CUIDADOR',
    hours: 12,
    shiftsPerMonth: 20,
    isNight: false,
    isWeekend: false,
    isHoliday: false,
    isHighRisk: false,
    hasSecondPatient: false,
    isWorkAccident: false,
    isAdditionalActivity: false,
    selectedServices: [] as ServiceSelection[],
    selectedMiniCosts: [] as string[],
    includeMargin: true,
    includeLucroFixo: true,
    includeISS: true,
    includePaymentFee: true,
    paymentMethod: 'PIX',
    paymentPeriod: 'MENSAL',
    contractType: 'MENSAL',
    discount: '',
    startDate: '',
    endDate: '',
  })

  // ── Contracts state ──
  const [contracts, setContracts] = useState<Contract[]>([])
  const [acceptedProposals, setAcceptedProposals] = useState<Proposal[]>([])
  const [templates, setTemplates] = useState<Template[]>([])
  const [showContractModal, setShowContractModal] = useState(false)
  const [statusDrafts, setStatusDrafts] = useState<Record<string, string>>({})
  const [statusUpdatingId, setStatusUpdatingId] = useState<string | null>(null)
  const [showContentModal, setShowContentModal] = useState(false)
  const [selectedContent, setSelectedContent] = useState('')
  const [savingContract, setSavingContract] = useState(false)
  const [contractForm, setContractForm] = useState<ContractFormState>({
    proposalId: '',
    templateId: '',
    responsibleCpf: '',
    responsibleAddress: '',
    signatureDate: getCurrentContractDateInput(),
    signatureLocation: '',
  })
  const [deleteTarget, setDeleteTarget] = useState<Contract | null>(null)
  const [deleting, setDeleting] = useState(false)

  const userRole = (session?.user as any)?.role

  const getContractMetadataDefaults = useCallback((proposalId: string) => {
    const proposal = acceptedProposals.find((item) => String(item.id) === proposalId)
    return {
      responsibleCpf: formatContractCpfInput(proposal?.patient.contractResponsibleCpf || ''),
      responsibleAddress: proposal?.patient.contractResponsibleAddress || '',
      signatureDate: getCurrentContractDateInput(),
      signatureLocation: formatContractLocationInput(proposal?.patient.contractSignatureLocation || ''),
    }
  }, [acceptedProposals])

  // ─── Data Fetching ──────────────────────────────────────────────

  const fetchProposals = useCallback(async () => {
    try {
      const data = await fetchJson<Proposal[]>('/api/proposals')
      setProposals(data)
    } catch (err) {
      console.error('Erro ao buscar propostas:', err)
      setError('Não foi possível carregar os dados comerciais. Tente recarregar a página.')
    }
  }, [])

  const fetchPatients = useCallback(async () => {
    try {
      const data = await fetchJson<Patient[]>('/api/patients')
      setPatients(data)
    } catch (error) {
      console.error('Erro ao buscar pacientes:', error)
    }
  }, [])

  const fetchServiceTypes = useCallback(async () => {
    try {
      const data = await fetchJson<ServiceType[]>('/api/service-types?active=true')
      setAvailableServices(data)
    } catch (error) {
      console.error('Erro ao buscar tipos de servico:', error)
    }
  }, [])

  const fetchPricingConfig = useCallback(async () => {
    try {
      const data = await fetchJson<any>('/api/pricing')
      const miniCosts: MiniCostConfig[] = (data.miniCosts || []).map((mc: any) => ({
        code: mc.code, name: mc.name, value: mc.value,
        scaleWithHours: mc.scaleWithHours ?? false,
        singleCharge: mc.singleCharge ?? false,
        activeByDefault: mc.activeByDefault ?? true,
        optionalOnClose: mc.optionalOnClose ?? true,
      }))
      setAvailableMiniCosts(miniCosts)
      setPricingControlDefaults({
        includeMargin: Number(data.marginConfig?.margem || 0) > 0,
        includeLucroFixo: Number(data.marginConfig?.lucroFixo || 0) > 0,
        includeISS: Number(data.marginConfig?.iss || 0) > 0,
        includePaymentFee: true,
      })
    } catch (error) {
      console.error('Erro ao buscar config de precificacao:', error)
    }
  }, [])

  const fetchContracts = useCallback(async () => {
    try {
      const data = await fetchJson<Contract[]>('/api/contracts')
      setContracts(data)
    } catch (err) {
      console.error('Erro ao buscar contratos:', err)
      setError('Não foi possível carregar os dados comerciais. Tente recarregar a página.')
    }
  }, [])

  const fetchAcceptedProposals = useCallback(async () => {
    try {
      const data = await fetchJson<Proposal[]>('/api/proposals?status=ACEITA')
      setAcceptedProposals(data)
    } catch (error) {
      console.error('Erro ao buscar propostas aceitas:', error)
    }
  }, [])

  const fetchTemplates = useCallback(async () => {
    try {
      const data = await fetchJson<Template[]>('/api/contract-templates')
      setTemplates(data.filter((template) => template.type === 'CONTRATO_PACIENTE'))
    } catch (error) {
      console.error('Erro ao buscar modelos:', error)
    }
  }, [])

  useEffect(() => {
    if (sessionStatus === 'loading') return
    if (!session || userRole !== 'ADMIN') {
      router.push('/dashboard')
      return
    }
    setError('')
    Promise.all([
      fetchProposals(),
      fetchPatients(),
      fetchServiceTypes(),
      fetchPricingConfig(),
      fetchContracts(),
      fetchAcceptedProposals(),
      fetchTemplates(),
    ]).finally(() => setLoading(false))
  }, [session, sessionStatus, userRole, router, fetchProposals, fetchPatients, fetchServiceTypes, fetchPricingConfig, fetchContracts, fetchAcceptedProposals, fetchTemplates])

  // ─── Query Param Auto-Open ──────────────────────────────────────

  useEffect(() => {
    if (loading) return

    const patientId = searchParams.get('patientId')
    const evaluationId = searchParams.get('evaluationId')
    const proposalId = searchParams.get('proposalId')
    const openParam = searchParams.get('open')
    const tabParam = searchParams.get('tab')

    // Handle tab param (from dashboard links)
    if (tabParam === 'contratos') {
      setActiveTab('contratos')
    }

    // Auto-open contract modal with proposalId
    if (proposalId && acceptedProposals.length > 0) {
      setActiveTab('contratos')
      setContractForm((prev) => ({
        ...prev,
        proposalId,
        ...getContractMetadataDefaults(proposalId),
      }))
      setShowContractModal(true)
      return
    }

    // Auto-open proposal modal with patientId
    if (patientId || openParam === 'proposta') {
      setActiveTab('propostas')
      if (patientId) {
        const defaultMiniCosts = availableMiniCosts
          .filter((mc) => mc.activeByDefault)
          .map((mc) => mc.code)
        setProposalForm((prev) => ({
          ...prev,
          patientId,
          evaluationId: evaluationId || '',
          selectedMiniCosts: defaultMiniCosts,
          ...pricingControlDefaults,
        }))
        // Fetch evaluations for the patient
        fetchEvaluationsForPatient(patientId)
      }
      setShowProposalModal(true)
      return
    }

    if (openParam === 'contrato') {
      setActiveTab('contratos')
      setShowContractModal(true)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, searchParams])

  // ─── Proposal Logic ─────────────────────────────────────────────

  const fetchEvaluationsForPatient = async (patientId: string) => {
    try {
      const data = await fetchJson<Patient & { evaluations?: Evaluation[] }>(`/api/patients/${patientId}`)
      setEvaluations(data.evaluations || [])
      if (data.evaluations && data.evaluations.length > 0) {
        const ev = data.evaluations[0]
        let hours = serviceTypeHours[ev.serviceType] || 12
        let shiftsPerMonth = 20
        let profType = proposalForm.professionalType
        let isHighRisk = false
        let isNight = false
        const careDefaults = getEvaluationCareDefaults(ev)
        let detectedCareType: string = careDefaults.careType
        let carriedSelections: ServiceSelection[] = careDefaults.selectedServices
        const capabilities = getCareTypeCapabilities(detectedCareType)
        hours = careDefaults.hours
        shiftsPerMonth = careDefaults.shiftsPerMonth
        isNight = careDefaults.isNight

        if (ev.recommendedProfType) profType = ev.recommendedProfType
        if (ev.riskLevel === 'ALTO' || ev.riskLevel === 'CRITICO') isHighRisk = true

        const defaultMiniCosts = availableMiniCosts
          .filter((mc) => mc.activeByDefault)
          .map((mc) => mc.code)

        setProposalForm((prev) => ({
          ...prev,
          evaluationId: ev.id,
          careType: detectedCareType,
          hours: capabilities.hasShiftComponent ? hours : 1,
          shiftsPerMonth: capabilities.hasShiftComponent ? shiftsPerMonth : 0,
          professionalType: profType,
          isHighRisk,
          isNight: capabilities.hasShiftComponent ? isNight : false,
          selectedMiniCosts: capabilities.hasShiftComponent ? defaultMiniCosts : [],
          includeMargin: prev.includeMargin,
          includeLucroFixo: prev.includeLucroFixo,
          includeISS: prev.includeISS,
          includePaymentFee: prev.includePaymentFee,
          selectedServices: carriedSelections,
          startDate: careDefaults.startDate,
          endDate: careDefaults.endDate,
        }))
      }
    } catch (error) {
      console.error('Erro ao buscar avaliacoes:', error)
    }
  }

  const handlePatientChange = (patientId: string) => {
    setProposalForm((prev) => ({ ...prev, patientId, evaluationId: '' }))
    setEvaluations([])
    setPricingResult(null)
    if (patientId) fetchEvaluationsForPatient(patientId)
  }

  const handleEvaluationChange = (evaluationId: string) => {
    const ev = evaluations.find((e) => String(e.id) === evaluationId)
    if (ev) {
      let hours = serviceTypeHours[ev.serviceType] || 12
      let shiftsPerMonth = proposalForm.shiftsPerMonth
      let isNight = false
      const careDefaults = getEvaluationCareDefaults(ev)
      let detectedCareType: string = careDefaults.careType
      let carriedSelections: ServiceSelection[] = careDefaults.selectedServices
      const capabilities = getCareTypeCapabilities(detectedCareType)
      hours = careDefaults.hours
      shiftsPerMonth = careDefaults.shiftsPerMonth
      isNight = careDefaults.isNight

      const defaultMiniCosts = availableMiniCosts
        .filter((mc) => mc.activeByDefault)
        .map((mc) => mc.code)

      setProposalForm((prev) => ({
        ...prev,
        evaluationId,
        careType: detectedCareType,
        hours: capabilities.hasShiftComponent ? hours : 1,
        shiftsPerMonth: capabilities.hasShiftComponent ? shiftsPerMonth : 0,
        professionalType: ev.recommendedProfType || prev.professionalType,
        isHighRisk: ev.riskLevel === 'ALTO' || ev.riskLevel === 'CRITICO',
        isNight: capabilities.hasShiftComponent ? isNight : false,
        selectedMiniCosts: capabilities.hasShiftComponent ? defaultMiniCosts : [],
        includeMargin: prev.includeMargin,
        includeLucroFixo: prev.includeLucroFixo,
        includeISS: prev.includeISS,
        includePaymentFee: prev.includePaymentFee,
        selectedServices: carriedSelections,
        startDate: careDefaults.startDate,
        endDate: careDefaults.endDate,
      }))
    } else {
      setProposalForm((prev) => ({ ...prev, evaluationId }))
    }
    setPricingResult(null)
  }

  const toggleService = (svc: ServiceType) => {
    setProposalForm((prev) => {
      const exists = prev.selectedServices.find((s) => s.code === svc.code)
      if (exists) return { ...prev, selectedServices: prev.selectedServices.filter((s) => s.code !== svc.code) }
      const category = normalizeServiceCategory(svc.category) || SERVICE_CATEGORY.SERVICO
      return {
        ...prev,
        selectedServices: [
          ...prev.selectedServices,
          {
            code: svc.code,
            name: svc.name,
            category,
            fixedValue: svc.fixedValue || 0,
            quantity: 1,
            durationHours: category === SERVICE_CATEGORY.SERVICO ? defaultDurationHoursForServiceType(svc) : null,
            allowedProfessionalTypes: normalizeAllowedProfessionalTypes(svc.allowedProfessionalTypes),
          },
        ],
      }
    })
    setPricingResult(null)
  }

  const updateServiceQuantity = (code: string, quantity: number) => {
    setProposalForm((prev) => ({
      ...prev,
      selectedServices: prev.selectedServices.map((s) =>
        s.code === code ? { ...s, quantity: Math.max(1, quantity) } : s
      ),
    }))
    setPricingResult(null)
  }

  const updateServiceDuration = (code: string, durationHours: number) => {
    setProposalForm((prev) => ({
      ...prev,
      selectedServices: prev.selectedServices.map((service) =>
        service.code === code ? { ...service, durationHours: durationHours > 0 ? durationHours : service.durationHours } : service
      ),
    }))
  }

  const formatCurrency = (value: number) =>
    value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

  const handleCalculate = async () => {
    const { careType: resolvedCareType, isServiceCase, isHybridCase, hasShiftComponent, hasServiceComponent } = getCareTypeCapabilities(proposalForm.careType)
    const { services: primaryServices, plantaoAdditionalServices } = splitSelectionsByCategory(
      proposalForm.selectedServices
    )
    const selectedEvaluation = evaluations.find(
      (evaluation) => String(evaluation.id) === String(proposalForm.evaluationId)
    )
    const carePlan = selectedEvaluation
      ? buildCarePlanSnapshot(selectedEvaluation.careNeeds, selectedEvaluation.careSchedule)
      : null
    const shiftScheduleDays = carePlan?.shiftDays || []
    const serviceScheduleDays = carePlan?.serviceDays || []
    const serviceOccurrencesByCode = hasServiceComponent
      ? buildServiceOccurrenceMap(serviceScheduleDays, primaryServices, proposalForm.startDate, proposalForm.endDate)
      : {}
    const totalServiceOccurrences = Object.values(serviceOccurrencesByCode).reduce((sum, count) => sum + count, 0)

    if (hasServiceComponent && primaryServices.length === 0) {
      showToast('Selecione pelo menos um serviço principal para calcular a proposta.', 'error')
      return
    }

    if (hasServiceComponent && serviceScheduleDays.length === 0) {
      showToast('A avaliação não possui agenda de serviços para calcular a recorrência.', 'error')
      return
    }

    if (hasServiceComponent && totalServiceOccurrences <= 0) {
      showToast('Nenhuma ocorrência de serviço foi encontrada no período informado.', 'error')
      return
    }

    const primaryPricedServices = hasServiceComponent
      ? primaryServices
          .map((service) => {
            const occurrences = serviceOccurrencesByCode[service.code] || 0
            return {
              code: service.code,
              quantity: Math.max(0, (service.quantity || 1) * occurrences),
              durationHours: service.durationHours ?? null,
            }
          })
          .filter((service) => service.quantity > 0)
      : []

    const pricedServices = [
      ...primaryPricedServices,
      ...(hasShiftComponent
        ? plantaoAdditionalServices.map((service) => ({
            code: service.code,
            quantity: Math.max(1, service.quantity || 1),
            durationHours: service.durationHours ?? null,
          }))
        : []),
    ]

    setCalculating(true)
    try {
      const data = await fetchMutation<PricingResult>('/api/pricing/calculate', 'POST', {
        careType: resolvedCareType,
        professionalType: proposalForm.professionalType,
        hours: hasShiftComponent ? proposalForm.hours : 1,
        shiftsPerMonth: hasShiftComponent ? proposalForm.shiftsPerMonth : 0,
        isNight: proposalForm.isNight,
        isWeekend: proposalForm.isWeekend,
        isHoliday: proposalForm.isHoliday,
        isHighRisk: proposalForm.isHighRisk,
        hasSecondPatient: proposalForm.hasSecondPatient,
        isWorkAccident: proposalForm.isWorkAccident,
        isAdditionalActivity: proposalForm.isAdditionalActivity,
        paymentMethod: paymentMethodApiMap[proposalForm.paymentMethod] || proposalForm.paymentMethod,
        paymentPeriod: paymentPeriodApiMap[proposalForm.paymentPeriod] || proposalForm.paymentPeriod,
        contractType: proposalForm.contractType,
        discount: proposalForm.discount ? parseFloat(proposalForm.discount) : 0,
        selectedMiniCosts: proposalForm.selectedMiniCosts,
        includeMargin: proposalForm.includeMargin,
        includeLucroFixo: proposalForm.includeLucroFixo,
        includeISS: proposalForm.includeISS,
        includePaymentFee: proposalForm.includePaymentFee,
        additionalServices: pricedServices,
      })

      setPricingResult(data)
      setValueOverridden(false)
      const profLabel = professionalTypeLabels[proposalForm.professionalType] || proposalForm.professionalType
      let description = ''
      let details = ''

      if (isServiceCase) {
        const svcNames = data.monthly.additionalServices.map((service) => service.name).join(', ')
        description = `Proposta de serviço${svcNames ? `: ${svcNames}` : ''}. Valor mensal: ${formatCurrency(data.monthly.total)}.`
        details = `Tipo de Atendimento: Serviço\n`
        details += `Profissional recomendado: ${profLabel}\n`
        if (proposalForm.startDate && proposalForm.endDate) {
          details += `Período: ${proposalForm.startDate} até ${proposalForm.endDate}\n`
        }
        details += `Ocorrências no período: ${totalServiceOccurrences}\n`
        if (serviceScheduleDays.length > 0) {
          details += `Agenda base: ${summarizeScheduleDays(serviceScheduleDays)}\n`
        }
        details += `Serviços do caso:\n`
        for (const service of primaryServices) {
          const qtyPerOccurrence = service.quantity || 1
          const occurrences = serviceOccurrencesByCode[service.code] || 0
          const qtyTotal = qtyPerOccurrence * occurrences
          if (qtyTotal <= 0) continue
          details += `  - ${service.name || service.code} · duração operacional ${service.durationHours || 0}h · ${formatCurrency(service.fixedValue || 0)} x ${qtyTotal} (${qtyPerOccurrence} por ocorrência em ${occurrences} ocorrência(s))\n`
        }
        details += `\nSubtotal Serviços: ${formatCurrency(data.monthly.servicesTotal)}\n`
        if (data.monthly.paymentFee.value > 0) {
          details += `Taxa Pagamento (${data.monthly.paymentFee.rate}%): ${formatCurrency(data.monthly.paymentFee.value)}\n`
        }
        if (data.monthly.discount.value > 0) {
          details += `Desconto (${data.monthly.discount.percent}%): -${formatCurrency(data.monthly.discount.value)}\n`
        }
        details += `\nTotal Mensal: ${formatCurrency(data.monthly.total)}`
      } else if (isHybridCase) {
        const activeAdditionals = [
          proposalForm.isNight && 'Noturno',
          proposalForm.isWeekend && 'Fim de Semana',
          proposalForm.isHoliday && 'Feriado',
          proposalForm.isHighRisk && 'Alto Risco',
          proposalForm.hasSecondPatient && '2o Paciente',
          proposalForm.isWorkAccident && 'AT',
          proposalForm.isAdditionalActivity && 'AA',
        ].filter(Boolean)
        const addText = activeAdditionals.length > 0 ? ` com ${activeAdditionals.join(', ')}` : ''
        const svcNames = primaryServices.map((service) => service.name || service.code).join(', ')

        description = `Atendimento híbrido de ${profLabel} - ${proposalForm.hours}h por plantão, ${proposalForm.shiftsPerMonth} plantões/mês${addText}${svcNames ? `, com serviços: ${svcNames}` : ''}. Valor mensal: ${formatCurrency(data.monthly.total)}.`

        details = `Tipo de Atendimento: Híbrido\n`
        details += `Profissional base: ${profLabel}\n`
        details += `Horas/Plantão: ${proposalForm.hours}h\n`
        details += `Plantões/Mês: ${proposalForm.shiftsPerMonth}\n`
        details += `Subtotal operacional: ${formatCurrency(data.perShift.subtotal)}\n`
        if (proposalForm.includeMargin && data.perShift.margin > 0) {
          details += `Margem: ${formatCurrency(data.perShift.margin)}\n`
        }
        if (proposalForm.includeLucroFixo && data.perShift.lucroFixo > 0) {
          details += `Lucro fixo: ${formatCurrency(data.perShift.lucroFixo)}\n`
        }
        if (proposalForm.includeISS && data.perShift.iss > 0) {
          details += `ISS: ${formatCurrency(data.perShift.iss)}\n`
        }
        details += `Valor/Plantão: ${formatCurrency(data.perShift.total)}\n`
        if (shiftScheduleDays.length > 0) {
          details += `Agenda de Plantão: ${summarizeScheduleDays(shiftScheduleDays)}\n`
        }
        if (serviceScheduleDays.length > 0) {
          details += `Agenda de Serviços: ${summarizeScheduleDays(serviceScheduleDays)}\n`
        }

        if (Object.keys(data.perShift.additionals).length > 0) {
          details += `\nAdicionais do Plantão:\n`
          for (const [key, val] of Object.entries(data.perShift.additionals)) {
            details += `  - ${additionalLabels[key] || key}: ${formatCurrency(val)}\n`
          }
        }

        if (primaryServices.length > 0) {
          details += `\nServiços do Caso:\n`
          for (const service of primaryServices) {
            const occurrences = serviceOccurrencesByCode[service.code] || 0
            const qtyPerOccurrence = service.quantity || 1
            const qtyTotal = qtyPerOccurrence * occurrences
            if (qtyTotal <= 0) continue
            details += `  - ${service.name || service.code}: duração operacional ${service.durationHours || 0}h · ${formatCurrency(service.fixedValue || 0)} x ${qtyTotal} (${qtyPerOccurrence} por ocorrência em ${occurrences} ocorrência(s))\n`
          }
        }

        if (plantaoAdditionalServices.length > 0) {
          details += `\nServiços Adicionais de Plantão:\n`
          for (const service of plantaoAdditionalServices) {
            details += `  - ${service.name || service.code} x${service.quantity || 1}: ${formatCurrency((service.fixedValue || 0) * (service.quantity || 1))}\n`
          }
        }

        details += `\nSubtotal Serviços: ${formatCurrency(data.monthly.servicesTotal)}\n`
        if (data.monthly.paymentFee.value > 0) {
          details += `Taxa Pagamento (${data.monthly.paymentFee.rate}%): ${formatCurrency(data.monthly.paymentFee.value)}\n`
        }
        if (data.monthly.discount.value > 0) {
          details += `Desconto (${data.monthly.discount.percent}%): -${formatCurrency(data.monthly.discount.value)}\n`
        }
        details += `\nTotal Mensal: ${formatCurrency(data.monthly.total)}`
      } else {
        const activeAdditionals = [
          proposalForm.isNight && 'Noturno',
          proposalForm.isWeekend && 'Fim de Semana',
          proposalForm.isHoliday && 'Feriado',
          proposalForm.isHighRisk && 'Alto Risco',
          proposalForm.hasSecondPatient && '2o Paciente',
          proposalForm.isWorkAccident && 'AT',
          proposalForm.isAdditionalActivity && 'AA',
        ].filter(Boolean)
        const addText = activeAdditionals.length > 0 ? ` com ${activeAdditionals.join(', ')}` : ''

        description = `Serviço de ${profLabel} - ${proposalForm.hours}h por plantão, ${proposalForm.shiftsPerMonth} plantões/mês${addText}. Valor mensal: ${formatCurrency(data.monthly.total)}.`

        details = `Tipo de Atendimento: Plantão\n`
        details += `Profissional: ${profLabel}\n`
        details += `Horas/Plantão: ${proposalForm.hours}h\n`
        details += `Plantões/Mês: ${proposalForm.shiftsPerMonth}\n`
        details += `Subtotal operacional: ${formatCurrency(data.perShift.subtotal)}\n`
        if (proposalForm.includeMargin && data.perShift.margin > 0) {
          details += `Margem: ${formatCurrency(data.perShift.margin)}\n`
        }
        if (proposalForm.includeLucroFixo && data.perShift.lucroFixo > 0) {
          details += `Lucro fixo: ${formatCurrency(data.perShift.lucroFixo)}\n`
        }
        if (proposalForm.includeISS && data.perShift.iss > 0) {
          details += `ISS: ${formatCurrency(data.perShift.iss)}\n`
        }
        details += `Valor/Plantão: ${formatCurrency(data.perShift.total)}\n`

        if (Object.keys(data.perShift.additionals).length > 0) {
          details += `\nAdicionais do Plantão:\n`
          for (const [key, val] of Object.entries(data.perShift.additionals)) {
            details += `  - ${additionalLabels[key] || key}: ${formatCurrency(val)}\n`
          }
        }

        if (data.monthly.additionalServices.length > 0) {
          details += `\nServiços Adicionais de Plantão:\n`
          for (const svc of data.monthly.additionalServices) {
            details += `  - ${svc.name} x${svc.qty}: ${formatCurrency(svc.total)}\n`
          }
        }

        details += `\nTotal Mensal: ${formatCurrency(data.monthly.total)}`
      }

      setProposalForm((prev) => ({
        ...prev,
        value: data.monthly.total.toFixed(2),
        description,
        serviceDetails: details,
      }))
    } catch (error) {
      showToast('Erro ao calcular precificacao', 'error')
    } finally {
      setCalculating(false)
    }
  }

  const openNewProposalModal = () => {
    setEditingProposal(null)
    const defaultMiniCosts = availableMiniCosts
      .filter((mc) => mc.activeByDefault)
      .map((mc) => mc.code)
    setProposalForm({
      patientId: '', evaluationId: '', value: '', description: '', serviceDetails: '',
      status: 'RASCUNHO', careType: '', professionalType: 'CUIDADOR', hours: 12, shiftsPerMonth: 20,
      isNight: false, isWeekend: false, isHoliday: false, isHighRisk: false,
      hasSecondPatient: false, isWorkAccident: false, isAdditionalActivity: false,
      selectedServices: [], selectedMiniCosts: defaultMiniCosts,
      includeMargin: pricingControlDefaults.includeMargin,
      includeLucroFixo: pricingControlDefaults.includeLucroFixo,
      includeISS: pricingControlDefaults.includeISS,
      includePaymentFee: pricingControlDefaults.includePaymentFee,
      paymentMethod: 'PIX',
      paymentPeriod: 'MENSAL', contractType: 'MENSAL', discount: '', startDate: '', endDate: '',
    })
    setEvaluations([])
    setPricingResult(null)
    setValueOverridden(false)
    setShowProposalModal(true)
  }

  const openEditProposalModal = (proposal: Proposal) => {
    setEditingProposal(proposal)
    let parsedResult: PricingResult | null = null
    let parsedServices: ServiceSelection[] = []
    let selectedMiniCostCodes: string[] = []
    let pricingControls = pricingControlDefaults
    let isNight = false, isWeekend = false, isHoliday = false, isHighRisk = false
    let hasSecondPatient = false, isWorkAccident = false, isAdditionalActivity = false
    let profType = 'CUIDADOR'
    let hours = 12
    let shiftsPerMonth = 20
    let careType = normalizeCareType(proposal.careType) || CARE_TYPE.PLANTAO

    if (proposal.pricingBreakdown) {
      try {
        parsedResult = JSON.parse(proposal.pricingBreakdown)
        if (parsedResult) {
          const addKeys = Object.keys(parsedResult.perShift.additionals)
          isNight = addKeys.includes('noturno')
          isWeekend = addKeys.includes('fimDeSemana')
          isHoliday = addKeys.includes('feriado')
          isHighRisk = addKeys.includes('altoRisco')
          hasSecondPatient = addKeys.includes('segundoPaciente')
          isWorkAccident = addKeys.includes('acidenteTrabalho')
          isAdditionalActivity = addKeys.includes('adicionalAtividade')
          careType = normalizeCareType((parsedResult as any).careType) || careType
          hours = (parsedResult as any)._requestedHours ?? 12
          shiftsPerMonth = (parsedResult as any)._requestedShiftsPerMonth ?? 20
          selectedMiniCostCodes = Object.keys(parsedResult.perShift.miniCosts || {})
          pricingControls = inferProposalPricingControls(parsedResult, pricingControlDefaults)
        }
      } catch {}
    }

    if (selectedMiniCostCodes.length === 0) {
      selectedMiniCostCodes = availableMiniCosts
        .filter((mc) => mc.activeByDefault)
        .map((mc) => mc.code)
    }

    if (proposal.selectedServices) {
      parsedServices = normalizeServiceSelections(proposal.selectedServices)
    }

    setProposalForm({
      patientId: proposal.patientId, evaluationId: proposal.evaluationId,
      value: String(proposal.value), description: proposal.description || '',
      serviceDetails: proposal.serviceDetails || '', status: proposal.status,
      careType,
      professionalType: profType, hours, shiftsPerMonth,
      isNight, isWeekend, isHoliday, isHighRisk,
      hasSecondPatient, isWorkAccident, isAdditionalActivity,
      selectedServices: parsedServices,
      selectedMiniCosts: selectedMiniCostCodes,
      includeMargin: pricingControls.includeMargin,
      includeLucroFixo: pricingControls.includeLucroFixo,
      includeISS: pricingControls.includeISS,
      includePaymentFee: pricingControls.includePaymentFee,
      paymentMethod: proposal.paymentMethod || 'PIX',
      paymentPeriod: proposal.paymentPeriod || 'MENSAL',
      contractType: proposal.contractType || 'MENSAL',
      discount: proposal.discount !== null && proposal.discount !== undefined ? String(proposal.discount) : '',
      startDate: (proposal as any).startDate || '',
      endDate: (proposal as any).endDate || '',
    })
    setPricingResult(parsedResult)
    setValueOverridden(false)
    fetchEvaluationsForPatient(proposal.patientId)
    setShowProposalModal(true)
  }

  const handleProposalSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!editingProposal && !pricingResult) {
      showToast('Calcule a precificacao antes de salvar a proposta.', 'error')
      return
    }

    if (valueOverridden && pricingResult) {
      const calcValue = pricingResult.monthly.total.toFixed(2)
      const formValue = parseFloat(proposalForm.value).toFixed(2)
      if (calcValue !== formValue) {
        if (!confirm(`O valor final (R$ ${formValue}) difere do valor calculado (R$ ${calcValue}). Deseja salvar com o valor manual?`)) return
      }
    }

    setSavingProposal(true)
    try {
      const url = editingProposal ? `/api/proposals/${editingProposal.id}` : '/api/proposals'
      const method = editingProposal ? 'PUT' : 'POST'

      let breakdownToSave = pricingResult
      if (pricingResult && valueOverridden) {
        breakdownToSave = {
          ...pricingResult,
          _valueOverridden: true,
          _originalCalculatedValue: pricingResult.monthly.total,
          _manualValue: parseFloat(proposalForm.value),
          _requestedHours: proposalForm.hours,
          _requestedShiftsPerMonth: proposalForm.shiftsPerMonth,
        } as any
      }

      await fetchMutation(url, method as 'POST' | 'PUT', {
        patientId: proposalForm.patientId,
        evaluationId: proposalForm.evaluationId,
        value: proposalForm.value,
        description: proposalForm.description,
        serviceDetails: proposalForm.serviceDetails,
        status: proposalForm.status,
        careType: normalizeCareType(proposalForm.careType) || CARE_TYPE.PLANTAO,
        paymentMethod: proposalForm.paymentMethod,
        paymentPeriod: proposalForm.paymentPeriod,
        contractType: proposalForm.contractType,
        discount: proposalForm.discount ? parseFloat(proposalForm.discount) : null,
        selectedServices: proposalForm.selectedServices.length > 0 ? serializeServiceSelections(proposalForm.selectedServices) : null,
        pricingBreakdown: breakdownToSave ? JSON.stringify(breakdownToSave) : null,
        startDate: proposalForm.startDate || null,
        endDate: proposalForm.endDate || null,
      })
      setShowProposalModal(false)
      showToast(editingProposal ? 'Proposta atualizada' : 'Proposta criada com sucesso')
      fetchProposals()
      fetchAcceptedProposals()
    } catch (error) {
      showToast('Erro ao salvar proposta', 'error')
    } finally {
      setSavingProposal(false)
    }
  }

  const handleDeleteProposal = async (id: string) => {
    if (!confirm('Deseja realmente excluir esta proposta?')) return
    try {
      await fetchMutation(`/api/proposals/${id}`, 'DELETE')
      showToast('Proposta excluida')
      fetchProposals()
    } catch { showToast('Erro ao excluir proposta', 'error') }
  }

  const handleProposalStatusSave = async (proposal: Proposal) => {
    const nextStatus = statusDrafts[proposal.id] ?? proposal.status
    if (nextStatus === proposal.status) return

    setStatusUpdatingId(proposal.id)
    try {
      await fetchMutation(`/api/proposals/${proposal.id}`, 'PUT', { status: nextStatus })
      showToast(`Status atualizado para ${proposalStatusLabels[nextStatus] || nextStatus}`)
      setStatusDrafts((current) => {
        const next = { ...current }
        delete next[proposal.id]
        return next
      })
      fetchProposals()
      fetchAcceptedProposals()
    } catch {
      showToast('Erro ao atualizar proposta', 'error')
    } finally {
      setStatusUpdatingId(null)
    }
  }

  // ── INLINE: Gerar Contrato from accepted proposal (no page change!) ──
  const handleGenerateContractInline = (proposal: Proposal) => {
    setContractForm({
      proposalId: String(proposal.id),
      templateId: '',
      ...getContractMetadataDefaults(String(proposal.id)),
    })
    setShowContractModal(true)
    // Stay on the same page, just open the contract modal
  }

  const generateProposalPDF = async (proposal: Proposal) => {
    const { default: jsPDF } = await import('jspdf')
    const proposalCare = getCareTypeCapabilities(proposal.careType)
    const fileName = `proposta-${proposal.patient.name.replace(/\s+/g, '-').toLowerCase()}.pdf`

    let templateContent = proposal.renderedContent?.trim() || ''

    try {
      const data = await fetchJson<{ renderedContent?: string }>(`/api/proposals/${proposal.id}/rendered-template`)
      if (typeof data.renderedContent === 'string' && data.renderedContent.trim()) {
        templateContent = data.renderedContent
      }
    } catch (error) {
      console.error('Erro ao atualizar snapshot da proposta para PDF:', error)
    }

    if (templateContent) {
      try {
        const templateDoc = new jsPDF({ unit: 'pt', format: 'a4' })
        await renderTemplatePdf(templateDoc as any, {
          content: templateContent,
        })
        templateDoc.save(fileName)
        return
      } catch (error) {
        console.error('Erro ao gerar PDF de proposta por template:', error)
      }
    }

    const doc = new jsPDF()
    const pageWidth = doc.internal.pageSize.getWidth()

    doc.setFontSize(18)
    doc.text('Mãos Amigas', pageWidth / 2, 20, { align: 'center' })
    doc.setFontSize(14)
    doc.text(
      proposalCare.isHybridCase
        ? 'Proposta Híbrida'
        : proposalCare.isServiceCase
        ? 'Proposta de Serviço'
        : 'Proposta de Plantão',
      pageWidth / 2,
      32,
      { align: 'center' }
    )
    doc.setDrawColor(0, 128, 128)
    doc.setLineWidth(0.5)
    doc.line(20, 38, pageWidth - 20, 38)

    let y = 50
    doc.setFontSize(12)
    doc.setFont('helvetica', 'bold')
    doc.text('Dados do Paciente', 20, y); y += 8
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)
    doc.text(`Nome: ${proposal.patient.name}`, 20, y); y += 6
    if (proposal.patient.cpf) { doc.text(`CPF: ${proposal.patient.cpf}`, 20, y); y += 6 }
    if (proposal.contactSnapshot?.patientPhone) { doc.text(`Telefone do paciente: ${proposal.contactSnapshot.patientPhone}`, 20, y); y += 6 }
    if (proposal.contactSnapshot?.patientEmail) { doc.text(`Email do paciente: ${proposal.contactSnapshot.patientEmail}`, 20, y); y += 6 }
    if (proposal.contactSnapshot?.caseContactPhone) {
      doc.text(`Contato principal: ${proposal.contactSnapshot.caseContactName || '-'}${proposal.contactSnapshot.caseContactPhone ? ` - ${proposal.contactSnapshot.caseContactPhone}` : ''}`, 20, y)
      y += 6
    }
    if (proposal.contactSnapshot?.caseContactEmail && proposal.contactSnapshot.caseContactEmail !== proposal.contactSnapshot.patientEmail) {
      doc.text(`Email contato principal: ${proposal.contactSnapshot.caseContactEmail}`, 20, y); y += 6
    }
    if (proposal.contactSnapshot?.primaryResponsiblePhone && proposal.contactSnapshot.primaryResponsibleName !== proposal.contactSnapshot.caseContactName) {
      doc.text(`Responsavel principal: ${proposal.contactSnapshot.primaryResponsibleName || '-'} - ${proposal.contactSnapshot.primaryResponsiblePhone}`, 20, y); y += 6
    }

    let bd: PricingResult | null = null
    if (proposal.pricingBreakdown) {
      try { bd = JSON.parse(proposal.pricingBreakdown) } catch {}
    }

    if (bd) {
      y += 8
      doc.setFontSize(12)
      doc.setFont('helvetica', 'bold')
      doc.text('Detalhamento', 20, y); y += 8
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(9)
      if (proposalCare.isServiceCase) {
        bd.monthly.additionalServices.forEach((service) => {
          doc.text(`${service.name} x${service.qty}: ${formatCurrency(service.total)}`, 24, y); y += 5
        })
        doc.text(`Subtotal serviços: ${formatCurrency(bd.monthly.servicesTotal)}`, 24, y); y += 5
      } else {
        doc.text(`Valor/Plantão: ${formatCurrency(bd.perShift.total)}`, 24, y); y += 5
        doc.text(`${bd.shiftsPerMonth} plantões/mês: ${formatCurrency(bd.monthly.shiftsTotal)}`, 24, y); y += 5
      }
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(11)
      doc.setTextColor(0, 128, 128)
      doc.text(`TOTAL MENSAL: ${formatCurrency(bd.monthly.total)}`, 24, y); y += 8
      doc.setTextColor(0, 0, 0)
    } else {
      y += 8
      doc.setFontSize(14)
      doc.setFont('helvetica', 'bold')
      doc.setTextColor(0, 128, 128)
      doc.text(formatCurrency(proposal.value), 20, y); y += 10
      doc.setTextColor(0, 0, 0)
    }

    doc.setFontSize(10)
    doc.setFont('helvetica', 'normal')
    doc.text(`Status: ${proposalStatusLabels[proposal.status] || proposal.status}`, 20, y); y += 6
    doc.text(`Data: ${new Date(proposal.createdAt).toLocaleDateString('pt-BR')}`, 20, y)
    doc.save(fileName)
  }

  // ─── Contract Logic ─────────────────────────────────────────────

  const handleContractSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    const normalizedCpf = formatContractCpfInput(contractForm.responsibleCpf)
    const normalizedAddress = contractForm.responsibleAddress.trim()
    const normalizedSignatureDate = toContractIsoDate(contractForm.signatureDate)
    const normalizedSignatureLocation = formatContractLocationInput(contractForm.signatureLocation).trim()

    if (
      !contractForm.proposalId ||
      !contractForm.templateId ||
      !normalizedAddress ||
      !normalizedSignatureLocation
    ) {
      showToast('Preencha todos os campos obrigatórios', 'error')
      return
    }

    if (!hasCompleteContractCpf(normalizedCpf) || !normalizedSignatureDate) {
      showToast('Informe CPF no formato 000.000.000-00 e data em dd/mm/aaaa', 'error')
      return
    }
    setSavingContract(true)
    try {
      await fetchMutation('/api/contracts', 'POST', {
        ...contractForm,
        responsibleCpf: normalizedCpf,
        responsibleAddress: normalizedAddress,
        signatureDate: normalizedSignatureDate,
        signatureLocation: normalizedSignatureLocation,
      })
      setShowContractModal(false)
      setContractForm({
        proposalId: '',
        templateId: '',
        responsibleCpf: '',
        responsibleAddress: '',
        signatureDate: getCurrentContractDateInput(),
        signatureLocation: '',
      })
      showToast('Contrato gerado com sucesso')
      setActiveTab('contratos')
      fetchContracts()
      fetchAcceptedProposals()
      fetchProposals()
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Erro ao gerar contrato', 'error')
    } finally {
      setSavingContract(false)
    }
  }

  const handleDeleteContract = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await fetchMutation(`/api/contracts/${deleteTarget.id}`, 'DELETE')
      setDeleteTarget(null)
      showToast('Contrato excluido')
      fetchContracts()
    } catch {
      showToast('Erro ao excluir contrato', 'error')
    } finally {
      setDeleting(false)
    }
  }

  const handleContractStatusChange = async (id: string, newStatus: string) => {
    try {
      await fetchMutation(`/api/contracts/${id}`, 'PUT', { status: newStatus })
      showToast(`Status atualizado para ${contractStatusLabels[newStatus]}`)
      fetchContracts()
    } catch {
      showToast('Erro ao atualizar status', 'error')
    }
  }

  const viewContractContent = (content: string) => {
    setSelectedContent(content)
    setShowContentModal(true)
  }

  const generateContractPDF = async (contract: Contract) => {
    const { default: jsPDF } = await import('jspdf')
    const fileName = `contrato-${contract.patient.name.replace(/\s+/g, '-').toLowerCase()}.pdf`
    const doc = new jsPDF({ unit: 'pt', format: 'a4' })

    try {
      await renderContractPdf(doc as any, { content: contract.content })
      doc.save(fileName)
    } catch (error) {
      console.error('Erro ao gerar PDF de contrato com renderizador dedicado:', error)
      try {
        await renderTemplatePdf(doc as any, { content: contract.content })
        doc.save(fileName)
      } catch (fallbackError) {
        console.error('Erro ao gerar PDF de contrato por fallback:', fallbackError)
        showToast('Erro ao gerar PDF do contrato', 'error')
      }
    }
  }

  // ─── Derived ────────────────────────────────────────────────────

  const availablePatients = patients.filter((p) => ['AVALIADO', 'PROPOSTA_ENVIADA'].includes(p.status))
  const proposalFormCareCapabilities = getCareTypeCapabilities(proposalForm.careType)

  // ─── Loading / Auth ─────────────────────────────────────────────

  if (sessionStatus === 'loading' || loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
      </div>
    )
  }

  if (userRole !== 'ADMIN') return null

  // ─── Render ─────────────────────────────────────────────────────

  return (
    <div>
      <Breadcrumbs items={[{ label: 'Comercial' }]} />

      {/* Header */}
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Comercial</h1>
          <p className="mt-1 text-sm text-slate-500">Propostas e contratos de servico</p>
        </div>
        <div className="flex gap-2">
          {activeTab === 'propostas' && (
            <button
              onClick={openNewProposalModal}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-teal-700 transition-colors"
            >
              <Plus className="h-4 w-4" />
              Nova Proposta
            </button>
          )}
          {activeTab === 'contratos' && (
            <button
              onClick={() => {
                setContractForm({
                  proposalId: '',
                  templateId: '',
                  responsibleCpf: '',
                  responsibleAddress: '',
                  signatureDate: getCurrentContractDateInput(),
                  signatureLocation: '',
                })
                setShowContractModal(true)
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-teal-700 transition-colors"
            >
              <Plus className="h-4 w-4" />
              Gerar Contrato
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-6 flex gap-1 rounded-lg bg-slate-100 p-1">
        <button
          onClick={() => setActiveTab('propostas')}
          className={`flex-1 flex items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-medium transition-colors ${
            activeTab === 'propostas'
              ? 'bg-white text-slate-800 shadow-sm'
              : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          <FileText className="h-4 w-4" />
          Propostas
          {proposals.length > 0 && (
            <span className={`ml-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
              activeTab === 'propostas' ? 'bg-teal-100 text-teal-700' : 'bg-slate-200 text-slate-600'
            }`}>
              {proposals.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('contratos')}
          className={`flex-1 flex items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-medium transition-colors ${
            activeTab === 'contratos'
              ? 'bg-white text-slate-800 shadow-sm'
              : 'text-slate-500 hover:text-slate-700'
          }`}
        >
          <FileCheck className="h-4 w-4" />
          Contratos
          {contracts.length > 0 && (
            <span className={`ml-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
              activeTab === 'contratos' ? 'bg-teal-100 text-teal-700' : 'bg-slate-200 text-slate-600'
            }`}>
              {contracts.length}
            </span>
          )}
        </button>
      </div>

      {error && (
        <div className="mb-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* ════════════════════════ PROPOSTAS TAB ════════════════════════ */}
      {activeTab === 'propostas' && (
        <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
          {proposals.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="Nenhuma proposta cadastrada"
              description="Crie uma proposta a partir de uma avaliacao concluida."
              actionLabel="Nova Proposta"
              onAction={openNewProposalModal}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full table-fixed divide-y divide-slate-200">
                <colgroup>
                  <col className="w-[22%]" />
                  <col className="w-[12%]" />
                  <col className="w-[12%]" />
                  <col className="w-[11%]" />
                  <col className="w-[19%]" />
                  <col className="w-[10%]" />
                  <col className="w-[14%]" />
                </colgroup>
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Paciente</th>
                    <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Valor</th>
                    <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Tipo Contrato</th>
                    <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Forma Pagamento</th>
                    <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Status</th>
                    <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Data Envio</th>
                    <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-slate-500">Acoes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {proposals.map((proposal) => (
                    <tr key={proposal.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-4 align-top text-sm font-medium text-slate-800">
                        <Link href={`/dashboard/pacientes/${proposal.patientId}`} className="block break-words leading-5 hover:text-teal-600 hover:underline">
                          {proposal.patient.name}
                        </Link>
                      </td>
                      <td className="px-4 py-4 align-top text-sm text-slate-600">
                        {formatCurrency(proposal.value)}
                      </td>
                      <td className="px-4 py-4 align-top text-sm text-slate-600">
                        {proposal.contractType ? (contractTypeLabels[proposal.contractType] || proposal.contractType) : '-'}
                      </td>
                      <td className="px-4 py-4 align-top text-sm text-slate-600">
                        {proposal.paymentMethod ? (paymentMethodLabels[proposal.paymentMethod] || proposal.paymentMethod) : '-'}
                      </td>
                      <td className="px-4 py-4 align-top">
                        <div className="flex flex-col gap-2">
                          <span className={`inline-flex w-fit rounded-full px-2.5 py-0.5 text-xs font-medium ${proposalStatusColors[proposal.status] || ''}`}>
                            {proposalStatusLabels[proposal.status] || proposal.status}
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={statusDrafts[proposal.id] ?? proposal.status}
                              onChange={(event) => setStatusDrafts((current) => ({ ...current, [proposal.id]: event.target.value }))}
                              className="min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                            >
                              {proposalStatusOptions.map((option) => (
                                <option key={option.value} value={option.value}>{option.label}</option>
                              ))}
                            </select>
                            <button
                              onClick={() => handleProposalStatusSave(proposal)}
                              disabled={statusUpdatingId === proposal.id || (statusDrafts[proposal.id] ?? proposal.status) === proposal.status}
                              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {statusUpdatingId === proposal.id && <Loader2 className="h-3 w-3 animate-spin" />}
                              Salvar
                            </button>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4 align-top text-sm text-slate-500">
                        {proposal.sentAt ? new Date(proposal.sentAt).toLocaleDateString('pt-BR') : '-'}
                      </td>
                      <td className="px-4 py-4 align-top text-right">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button onClick={() => openEditProposalModal(proposal)} className="rounded px-2 py-1 text-xs font-medium text-teal-600 hover:bg-teal-50 transition-colors">
                            Editar
                          </button>
                          <button onClick={() => handleDeleteProposal(proposal.id)} className="rounded px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 transition-colors">
                            Excluir
                          </button>
                          {proposal.status === 'ACEITA' && (
                            <button
                              onClick={() => handleGenerateContractInline(proposal)}
                              className="inline-flex items-center gap-1 whitespace-nowrap rounded bg-teal-600 px-2 py-1 text-xs font-medium text-white hover:bg-teal-700 transition-colors"
                            >
                              <FileCheck className="h-3 w-3" />
                              Gerar Contrato
                            </button>
                          )}
                          <button onClick={() => generateProposalPDF(proposal)} className="rounded px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors">
                            Gerar PDF
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ════════════════════════ CONTRATOS TAB ════════════════════════ */}
      {activeTab === 'contratos' && (
        <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
          {contracts.length === 0 ? (
            <EmptyState
              icon={FileCheck}
              title="Nenhum contrato gerado"
              description="Gere um contrato a partir de uma proposta aceita."
              actionLabel="Gerar Contrato"
              onAction={() => setShowContractModal(true)}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full table-fixed divide-y divide-slate-200">
                <colgroup>
                  <col className="w-[24%]" />
                  <col className="w-[18%]" />
                  <col className="w-[14%]" />
                  <col className="w-[14%]" />
                  <col className="w-[30%]" />
                </colgroup>
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Paciente</th>
                    <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Modelo</th>
                    <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Status</th>
                    <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Data Geracao</th>
                    <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-slate-500">Acoes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {contracts.map((contract) => (
                    <tr key={contract.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-4 align-top text-sm font-medium text-slate-800">
                        <Link href={`/dashboard/pacientes/${contract.patientId}`} className="block break-words leading-5 hover:text-teal-600 hover:underline">
                          {contract.patient.name}
                        </Link>
                      </td>
                      <td className="px-4 py-4 align-top text-sm text-slate-600">
                        {contract.template.name}
                      </td>
                      <td className="px-4 py-4 align-top">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${contractStatusColors[contract.status] || ''}`}>
                          {contractStatusLabels[contract.status] || contract.status}
                        </span>
                      </td>
                      <td className="px-4 py-4 align-top text-sm text-slate-500">
                        {new Date(contract.generatedAt).toLocaleDateString('pt-BR')}
                      </td>
                      <td className="px-4 py-4 align-top text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          <button onClick={() => viewContractContent(contract.content)} className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-teal-50 hover:text-teal-600" title="Visualizar">
                            <Eye className="h-4 w-4" />
                          </button>
                          {contract.status === 'GERADO' && (
                            <button onClick={() => handleContractStatusChange(contract.id, 'ASSINADO')} className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-emerald-50 hover:text-emerald-600" title="Marcar Assinado">
                              <CheckCircle className="h-4 w-4" />
                            </button>
                          )}
                          {contract.status !== 'CANCELADO' && (
                            <button onClick={() => handleContractStatusChange(contract.id, 'CANCELADO')} className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-amber-50 hover:text-amber-600" title="Cancelar">
                              <XCircle className="h-4 w-4" />
                            </button>
                          )}
                          <button onClick={() => generateContractPDF(contract)} className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-blue-50 hover:text-blue-600" title="Gerar PDF">
                            <FileDown className="h-4 w-4" />
                          </button>
                          {contract.status === 'ASSINADO' && (
                            <Link
                              href="/dashboard/alocacao"
                              className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-[11px] font-semibold text-teal-700 transition hover:bg-teal-100"
                            >
                              Alocar
                              <ArrowRight className="h-3 w-3" />
                            </Link>
                          )}
                          <button onClick={() => setDeleteTarget(contract)} className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600" title="Excluir">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ════════════════════════ PROPOSAL MODAL ════════════════════════ */}
      {showProposalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-4xl rounded-xl bg-white shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="border-b border-slate-200 px-6 py-4 flex items-center justify-between sticky top-0 bg-white z-10">
              <div>
                <h2 className="text-lg font-semibold text-slate-800">
                  {editingProposal ? 'Editar Proposta' : 'Nova Proposta'}
                </h2>
                <p className="text-xs text-slate-500 mt-1">Calculadora de precificacao integrada</p>
              </div>
              <button onClick={() => setShowProposalModal(false)} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleProposalSubmit} className="p-6 space-y-6">
              {/* Step 1 - Patient & Evaluation */}
              <div className="rounded-lg border border-slate-200 p-4">
                <h3 className="text-sm font-semibold text-slate-700 mb-3">1. Paciente e Avaliacao</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Paciente</label>
                    <select
                      value={proposalForm.patientId}
                      onChange={(e) => handlePatientChange(e.target.value)}
                      required
                      disabled={!!editingProposal}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500 disabled:bg-slate-100"
                    >
                      <option value="">Selecione um paciente</option>
                      {(editingProposal ? patients : availablePatients).map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Avaliacao</label>
                    <select
                      value={proposalForm.evaluationId}
                      onChange={(e) => handleEvaluationChange(e.target.value)}
                      required
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                    >
                      <option value="">Selecione uma avaliacao</option>
                      {evaluations.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.status === 'CONCLUIDA' ? '\u2713' : '\u25CB'} {ev.recommendedProfType ? professionalTypeLabels[ev.recommendedProfType] || ev.recommendedProfType : ev.serviceType || 'Avaliacao'} - {new Date(ev.createdAt).toLocaleDateString('pt-BR')}
                        </option>
                      ))}
                    </select>
                    {/* Evaluation Summary */}
                    {proposalForm.evaluationId && evaluations.length > 0 && (() => {
                      const ev = evaluations.find(e => String(e.id) === proposalForm.evaluationId)
                      if (!ev) return null
                      const riskColors: Record<string, string> = {
                        BAIXO: 'bg-green-50 border-green-200 text-green-700',
                        MEDIO: 'bg-yellow-50 border-yellow-200 text-yellow-700',
                        ALTO: 'bg-orange-50 border-orange-200 text-orange-700',
                        CRITICO: 'bg-red-50 border-red-200 text-red-700',
                      }
                      const riskLabels: Record<string, string> = {
                        BAIXO: 'Baixo', MEDIO: 'Medio', ALTO: 'Alto', CRITICO: 'Critico',
                      }
                      const profLabels: Record<string, string> = {
                        CUIDADOR: 'Cuidador', TECNICO_ENFERMAGEM: 'Tec. Enfermagem', ENFERMEIRO: 'Enfermeiro',
                      }
                      return (
                        <div className={`mt-3 rounded-lg border p-3 ${ev.riskLevel ? riskColors[ev.riskLevel] || 'bg-slate-50 border-slate-200' : 'bg-slate-50 border-slate-200'}`}>
                          <p className="text-xs font-semibold uppercase tracking-wider mb-1">Resumo da Avaliacao</p>
                          <div className="flex flex-wrap gap-3 text-sm">
                            {ev.riskLevel && <span>Risco: <strong>{riskLabels[ev.riskLevel] || ev.riskLevel}</strong></span>}
                            {ev.recommendedProfType && <span>Prof. Recomendado: <strong>{profLabels[ev.recommendedProfType] || ev.recommendedProfType}</strong></span>}
                            <span>Status: <strong>{ev.status === 'CONCLUIDA' ? 'Concluida' : 'Em Andamento'}</strong></span>
                          </div>
                          {ev.recommendedProfType && proposalForm.professionalType !== ev.recommendedProfType && (
                            <p className="mt-2 text-xs font-medium text-amber-600">
                              O tipo de profissional selecionado ({professionalTypeLabels[proposalForm.professionalType]}) difere do recomendado pela avaliacao ({profLabels[ev.recommendedProfType]}).
                            </p>
                          )}
                        </div>
                      )
                    })()}
                  </div>
                </div>
              </div>

              {/* Step 2 - Pricing Configuration */}
              {proposalForm.patientId && proposalForm.evaluationId && (
                <div className="rounded-lg border border-slate-200 p-4">
                  <h3 className="text-sm font-semibold text-slate-700 mb-3">2. Configuracao de Precificacao</h3>
                  {proposalForm.careType && (
                    <div className={`mb-4 rounded-lg border p-3 ${
                      proposalFormCareCapabilities.isHybridCase
                        ? 'bg-indigo-50 border-indigo-200'
                        : proposalFormCareCapabilities.isServiceCase
                        ? 'bg-purple-50 border-purple-200'
                        : 'bg-teal-50 border-teal-200'
                    }`}>
                      <div className="flex items-center gap-2">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          proposalFormCareCapabilities.isHybridCase
                            ? 'bg-indigo-100 text-indigo-700'
                            : proposalFormCareCapabilities.isServiceCase
                            ? 'bg-purple-100 text-purple-700'
                            : 'bg-teal-100 text-teal-700'
                        }`}>
                          {careTypeLabel(proposalForm.careType)}
                        </span>
                        <span className="text-xs text-slate-500">Tipo detectado da avaliação</span>
                      </div>
                      {proposalFormCareCapabilities.isHybridCase && (
                        <p className="mt-1 text-xs text-indigo-600">Este caso combina plantões e serviços recorrentes na mesma proposta.</p>
                      )}
                    </div>
                  )}

                  {proposalFormCareCapabilities.hasShiftComponent && (
                    <>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Tipo de Profissional</label>
                          <select value={proposalForm.professionalType} onChange={(e) => { setProposalForm({ ...proposalForm, professionalType: e.target.value }); setPricingResult(null) }} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500">
                            <option value="CUIDADOR">Cuidador</option>
                            <option value="TECNICO_ENFERMAGEM">Técnico Enf.</option>
                            <option value="ENFERMEIRO">Enfermeiro</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Horas por Plantão</label>
                          <input type="number" min="1" max="24" value={proposalForm.hours} onChange={(e) => { setProposalForm({ ...proposalForm, hours: parseInt(e.target.value) || 12 }); setPricingResult(null) }} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500" />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Plantões por Mês</label>
                          <input type="number" min="1" value={proposalForm.shiftsPerMonth} onChange={(e) => { setProposalForm({ ...proposalForm, shiftsPerMonth: parseInt(e.target.value) || 20 }); setPricingResult(null) }} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500" />
                        </div>
                      </div>

                      <div className="mb-4">
                        <label className="block text-sm font-medium text-slate-700 mb-2">Adicionais</label>
                        <div className="flex flex-wrap gap-3">
                          {([
                            { key: 'isNight', label: 'Noturno' },
                            { key: 'isWeekend', label: 'Fim de Semana' },
                            { key: 'isHoliday', label: 'Feriado' },
                            { key: 'isHighRisk', label: 'Alto Risco' },
                            { key: 'hasSecondPatient', label: '2o Paciente' },
                            { key: 'isWorkAccident', label: 'AT' },
                            { key: 'isAdditionalActivity', label: 'AA' },
                          ] as const).map(({ key, label }) => (
                            <label key={key} className="flex items-center gap-1.5 cursor-pointer">
                              <input type="checkbox" checked={proposalForm[key]} onChange={() => { setProposalForm((prev) => ({ ...prev, [key]: !prev[key] })); setPricingResult(null) }} className="rounded border-slate-300 text-teal-600 focus:ring-teal-500" />
                              <span className="text-sm text-slate-600">{label}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {availableServices.length > 0 && proposalFormCareCapabilities.hasServiceComponent && (
                    <div className="mb-4">
                      <label className="block text-sm font-medium text-slate-700 mb-2">Serviços do Caso</label>
                      <p className="mb-2 text-[11px] text-slate-500">
                        Campos à direita: <strong>Qtd/ocorrência</strong> e <strong>Duração (h)</strong>.
                      </p>
                      <div className="space-y-2">
                        {availableServices
                          .filter((service) => {
                            const normalizedCategory = normalizeServiceCategory(service.category)
                            return normalizedCategory === SERVICE_CATEGORY.SERVICO
                          })
                          .map((svc) => {
                            const selected = proposalForm.selectedServices.find((s) => s.code === svc.code)
                            return (
                              <div key={svc.id} className="flex items-center gap-3 rounded-lg border border-slate-200 p-2">
                                <input type="checkbox" checked={!!selected} onChange={() => toggleService(svc)} className="rounded border-slate-300 text-teal-600 focus:ring-teal-500" />
                                <div className="flex-1">
                                  <div className="text-sm text-slate-700">{svc.name}</div>
                                  <div className="text-[11px] text-slate-500">
                                    {serviceCategoryLabel(svc.category)} · duração padrão {defaultDurationHoursForServiceType(svc)}h
                                  </div>
                                </div>
                                <span className="text-xs text-slate-500">{svc.fixedValue ? formatCurrency(svc.fixedValue) : '-'}</span>
                                {selected && (
                                  <div className="flex items-end gap-2">
                                    <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                      Qtd/ocorrência
                                      <input
                                        type="number"
                                        min="1"
                                        value={selected.quantity || 1}
                                        onChange={(e) => updateServiceQuantity(svc.code, parseInt(e.target.value) || 1)}
                                        className="w-24 rounded border border-slate-300 px-2 py-1 text-sm font-medium text-center focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                                        placeholder="Qtd"
                                        aria-label="Quantidade por ocorrência"
                                        title="Quantidade por ocorrência"
                                      />
                                    </label>
                                    <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                      Duração (h)
                                      <input
                                        type="number"
                                        min="0.5"
                                        step="0.5"
                                        value={selected.durationHours ?? defaultDurationHoursForServiceType(svc) ?? 1}
                                        onChange={(e) => updateServiceDuration(svc.code, Number(e.target.value))}
                                        className="w-24 rounded border border-slate-300 px-2 py-1 text-sm font-medium text-center focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                                        placeholder="Horas"
                                        aria-label="Duração operacional em horas"
                                        title="Duração operacional em horas"
                                      />
                                    </label>
                                  </div>
                                )}
                              </div>
                            )
                          })}
                      </div>
                    </div>
                  )}

                  {availableServices.length > 0 && proposalFormCareCapabilities.hasShiftComponent && (
                    <div className="mb-4">
                      <label className="block text-sm font-medium text-slate-700 mb-2">Serviços Adicionais de Plantão</label>
                      {proposalFormCareCapabilities.isHybridCase && (
                        <p className="mb-2 text-[11px] text-slate-500">
                          Esses itens somam ao componente de plantão, sem depender da agenda de serviços.
                        </p>
                      )}
                      <div className="space-y-2">
                        {availableServices
                          .filter((service) => {
                            const normalizedCategory = normalizeServiceCategory(service.category)
                            return normalizedCategory === SERVICE_CATEGORY.SERVICO_ADICIONAL_PLANTAO
                          })
                          .map((svc) => {
                            const selected = proposalForm.selectedServices.find((s) => s.code === svc.code)
                            return (
                              <div key={svc.id} className="flex items-center gap-3 rounded-lg border border-slate-200 p-2">
                                <input type="checkbox" checked={!!selected} onChange={() => toggleService(svc)} className="rounded border-slate-300 text-teal-600 focus:ring-teal-500" />
                                <div className="flex-1">
                                  <div className="text-sm text-slate-700">{svc.name}</div>
                                  <div className="text-[11px] text-slate-500">
                                    {serviceCategoryLabel(svc.category)} · duração padrão {defaultDurationHoursForServiceType(svc)}h
                                  </div>
                                </div>
                                <span className="text-xs text-slate-500">{svc.fixedValue ? formatCurrency(svc.fixedValue) : '-'}</span>
                                {selected && (
                                  <div className="flex items-end gap-2">
                                    <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                      Qtd/ocorrência
                                      <input
                                        type="number"
                                        min="1"
                                        value={selected.quantity || 1}
                                        onChange={(e) => updateServiceQuantity(svc.code, parseInt(e.target.value) || 1)}
                                        className="w-24 rounded border border-slate-300 px-2 py-1 text-sm font-medium text-center focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                                        placeholder="Qtd"
                                        aria-label="Quantidade por ocorrência"
                                        title="Quantidade por ocorrência"
                                      />
                                    </label>
                                  </div>
                                )}
                              </div>
                            )
                          })}
                      </div>
                    </div>
                  )}

                  {availableMiniCosts.length > 0 && proposalFormCareCapabilities.hasShiftComponent && (
                    <div className="mb-4">
                      <label className="block text-sm font-medium text-slate-700 mb-2">Minicustos</label>
                      <div className="flex flex-wrap gap-3">
                        {availableMiniCosts.map((mc) => (
                          <label key={mc.code} className="flex items-center gap-1.5 cursor-pointer">
                            <input type="checkbox" checked={proposalForm.selectedMiniCosts.includes(mc.code)} onChange={() => { setProposalForm((prev) => ({ ...prev, selectedMiniCosts: prev.selectedMiniCosts.includes(mc.code) ? prev.selectedMiniCosts.filter((c) => c !== mc.code) : [...prev.selectedMiniCosts, mc.code] })); setPricingResult(null) }} className="rounded border-slate-300 text-teal-600 focus:ring-teal-500" />
                            <span className="text-sm text-slate-600">{mc.name} ({formatCurrency(mc.value)}{mc.singleCharge ? '/mês' : '/plantão'})</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="mb-4">
                    <label className="block text-sm font-medium text-slate-700 mb-2">Custos Comerciais</label>
                    <div className="flex flex-wrap gap-3">
                      {proposalFormCareCapabilities.hasShiftComponent && (
                        <>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input type="checkbox" checked={proposalForm.includeMargin} onChange={() => { setProposalForm((prev) => ({ ...prev, includeMargin: !prev.includeMargin })); setPricingResult(null) }} className="rounded border-slate-300 text-teal-600 focus:ring-teal-500" />
                            <span className="text-sm text-slate-600">Margem comercial</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input type="checkbox" checked={proposalForm.includeLucroFixo} onChange={() => { setProposalForm((prev) => ({ ...prev, includeLucroFixo: !prev.includeLucroFixo })); setPricingResult(null) }} className="rounded border-slate-300 text-teal-600 focus:ring-teal-500" />
                            <span className="text-sm text-slate-600">Lucro fixo</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input type="checkbox" checked={proposalForm.includeISS} onChange={() => { setProposalForm((prev) => ({ ...prev, includeISS: !prev.includeISS })); setPricingResult(null) }} className="rounded border-slate-300 text-teal-600 focus:ring-teal-500" />
                            <span className="text-sm text-slate-600">ISS</span>
                          </label>
                        </>
                      )}
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input type="checkbox" checked={proposalForm.includePaymentFee} onChange={() => { setProposalForm((prev) => ({ ...prev, includePaymentFee: !prev.includePaymentFee })); setPricingResult(null) }} className="rounded border-slate-300 text-teal-600 focus:ring-teal-500" />
                        <span className="text-sm text-slate-600">Taxa da forma de pagamento</span>
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Forma de Pagamento</label>
                      <select value={proposalForm.paymentMethod} onChange={(e) => { setProposalForm({ ...proposalForm, paymentMethod: e.target.value }); setPricingResult(null) }} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500">
                        <option value="PIX">PIX</option>
                        <option value="BOLETO">Boleto</option>
                        <option value="CARTAO_CREDITO">Cartão Crédito</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Periodo de Pagamento</label>
                      <select value={proposalForm.paymentPeriod} onChange={(e) => { setProposalForm({ ...proposalForm, paymentPeriod: e.target.value }); setPricingResult(null) }} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500">
                        <option value="SEMANAL">Semanal</option>
                        <option value="MENSAL">Mensal</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Tipo de Contrato</label>
                      <select value={proposalForm.contractType} onChange={(e) => {
                        const nextType = e.target.value
                        setProposalForm((prev) => ({
                          ...prev,
                          contractType: nextType,
                          endDate: computeEndDate(prev.startDate, nextType),
                        }))
                        setPricingResult(null)
                      }} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500">
                        <option value="SEMANAL">Semanal</option>
                        <option value="MENSAL">Mensal</option>
                        <option value="SEMESTRAL">Semestral</option>
                        <option value="ANUAL">Anual</option>
                        <option value="INDETERMINADO">Indeterminado</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Desconto (%)</label>
                      <input type="number" step="0.1" min="0" max="100" value={proposalForm.discount} onChange={(e) => { setProposalForm({ ...proposalForm, discount: e.target.value }); setPricingResult(null) }} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500" placeholder="0" />
                    </div>
                  </div>

                  <div className="rounded-lg border border-teal-200 bg-teal-50/50 p-4 mb-4">
                    <label className="block text-sm font-semibold text-teal-800 mb-3">Período de Atendimento</label>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Data de Início</label>
                        <input type="date" value={proposalForm.startDate} onChange={(e) => {
                          const nextStart = e.target.value
                          setProposalForm((prev) => ({
                            ...prev,
                            startDate: nextStart,
                            endDate: computeEndDate(nextStart, prev.contractType),
                          }))
                        }} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Data de Término</label>
                        <input type="date" value={proposalForm.endDate} onChange={(e) => setProposalForm((prev) => ({ ...prev, endDate: e.target.value }))} disabled={proposalForm.contractType === 'INDETERMINADO'} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500 disabled:bg-slate-100 disabled:text-slate-400" />
                      </div>
                    </div>
                  </div>

                  <button type="button" onClick={handleCalculate} disabled={calculating} className="w-full rounded-lg bg-slate-800 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-900 disabled:opacity-50 transition-colors">
                    {calculating ? 'Calculando...' : 'Calcular'}
                  </button>

                  {pricingResult && (
                    <div className="mt-4 rounded-lg bg-slate-50 border border-slate-200 p-4">
                      <h4 className="text-sm font-semibold text-slate-700 mb-3">Detalhamento do Calculo</h4>
                      {proposalFormCareCapabilities.isServiceCase ? (
                        <div className="space-y-1 text-sm">
                          {pricingResult.monthly.additionalServices.map((svc) => (
                            <div key={svc.name} className="flex justify-between">
                              <span className="text-slate-500">{svc.name} ({formatCurrency(svc.unitValue)} x {svc.qty})</span>
                              <span className="text-slate-700">{formatCurrency(svc.total)}</span>
                            </div>
                          ))}
                          <div className="flex justify-between border-t border-slate-200 pt-1 mt-2">
                            <span className="text-slate-500">Subtotal Serviços</span>
                            <span className="text-slate-700">{formatCurrency(pricingResult.monthly.servicesTotal)}</span>
                          </div>
                          {pricingResult.monthly.paymentFee.value > 0 && (
                            <div className="flex justify-between">
                              <span className="text-slate-500">Taxa ({pricingResult.monthly.paymentFee.rate}%)</span>
                              <span className="text-slate-700">{formatCurrency(pricingResult.monthly.paymentFee.value)}</span>
                            </div>
                          )}
                          {pricingResult.monthly.discount.value > 0 && (
                            <div className="flex justify-between">
                              <span className="text-slate-500">Desconto ({pricingResult.monthly.discount.percent}%)</span>
                              <span className="text-red-600">-{formatCurrency(pricingResult.monthly.discount.value)}</span>
                            </div>
                          )}
                          <div className="flex justify-between border-t border-slate-300 pt-1 font-bold text-base mt-2">
                            <span className="text-slate-800">TOTAL MENSAL</span>
                            <span className="text-teal-700">{formatCurrency(pricingResult.monthly.total)}</span>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <h5 className="text-xs font-semibold text-slate-600 mb-2 uppercase tracking-wider">
                              {proposalFormCareCapabilities.isHybridCase ? 'Base de Plantão' : 'Por Plantão'}
                            </h5>
                            <div className="space-y-1 text-sm">
                              <div className="flex justify-between"><span className="text-slate-500">Valor Base (12h)</span><span className="text-slate-700">{formatCurrency(pricingResult.perShift.baseValue)}</span></div>
                              <div className="flex justify-between"><span className="text-slate-500">Fator Hora ({pricingResult.perShift.hourFactor}%)</span><span className="text-slate-700">{formatCurrency(pricingResult.perShift.hourFactoredValue)}</span></div>
                              {Object.entries(pricingResult.perShift.additionals).map(([key, val]) => (
                                <div key={key} className="flex justify-between"><span className="text-slate-500">{additionalLabels[key] || key}</span><span className="text-slate-700">{formatCurrency(val)}</span></div>
                              ))}
                              <div className="flex justify-between border-t border-slate-200 pt-1 mt-2">
                                <span className="text-slate-500">Subtotal Operacional</span>
                                <span className="text-slate-700">{formatCurrency(pricingResult.perShift.subtotal)}</span>
                              </div>
                              <div className="flex justify-between"><span className="text-slate-500">Margem</span><span className="text-slate-700">{formatCurrency(pricingResult.perShift.margin)}</span></div>
                              {pricingResult.perShift.lucroFixo > 0 && (
                                <div className="flex justify-between"><span className="text-slate-500">Lucro Fixo</span><span className="text-slate-700">{formatCurrency(pricingResult.perShift.lucroFixo)}</span></div>
                              )}
                              <div className="flex justify-between"><span className="text-slate-500">ISS</span><span className="text-slate-700">{formatCurrency(pricingResult.perShift.iss)}</span></div>
                              {Object.entries(pricingResult.perShift.miniCosts).map(([code, val]) => (
                                <div key={code} className="flex justify-between"><span className="text-slate-500">{code}</span><span className="text-slate-700">{formatCurrency(val)}</span></div>
                              ))}
                              <div className="flex justify-between border-t border-slate-300 pt-1 font-semibold"><span className="text-slate-700">Total/Plantão</span><span className="text-teal-700">{formatCurrency(pricingResult.perShift.total)}</span></div>
                            </div>
                          </div>
                          <div>
                            <h5 className="text-xs font-semibold text-slate-600 mb-2 uppercase tracking-wider">Mensal</h5>
                            <div className="space-y-1 text-sm">
                              {proposalFormCareCapabilities.hasShiftComponent && (
                                <div className="flex justify-between"><span className="text-slate-500">{pricingResult.shiftsPerMonth} plantões</span><span className="text-slate-700">{formatCurrency(pricingResult.monthly.shiftsTotal)}</span></div>
                              )}
                              {pricingResult.monthly.additionalServices.map((svc) => (
                                <div key={svc.name} className="flex justify-between"><span className="text-slate-500">{svc.name} x{svc.qty}</span><span className="text-slate-700">{formatCurrency(svc.total)}</span></div>
                              ))}
                              {pricingResult.monthly.paymentFee.value > 0 && <div className="flex justify-between"><span className="text-slate-500">Taxa ({pricingResult.monthly.paymentFee.rate}%)</span><span className="text-slate-700">{formatCurrency(pricingResult.monthly.paymentFee.value)}</span></div>}
                              {pricingResult.monthly.discount.value > 0 && <div className="flex justify-between"><span className="text-slate-500">Desconto ({pricingResult.monthly.discount.percent}%)</span><span className="text-red-600">-{formatCurrency(pricingResult.monthly.discount.value)}</span></div>}
                              <div className="flex justify-between border-t border-slate-300 pt-1 font-bold text-base"><span className="text-slate-800">TOTAL MENSAL</span><span className="text-teal-700">{formatCurrency(pricingResult.monthly.total)}</span></div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Step 3 - Final details */}
              <div className="rounded-lg border border-slate-200 p-4">
                <h3 className="text-sm font-semibold text-slate-700 mb-3">
                  {proposalForm.patientId && proposalForm.evaluationId ? '3. Valor Final e Detalhes' : '2. Valor e Detalhes'}
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Valor Final (R$) {pricingResult ? '- calculado' : ''}
                    </label>
                    <input
                      type="number" step="0.01" min="0"
                      value={proposalForm.value}
                      onChange={(e) => {
                        setProposalForm({ ...proposalForm, value: e.target.value })
                        if (pricingResult && parseFloat(e.target.value).toFixed(2) !== pricingResult.monthly.total.toFixed(2)) setValueOverridden(true)
                        else setValueOverridden(false)
                      }}
                      required
                      className={`w-full rounded-lg border px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500 ${valueOverridden ? 'border-amber-400 bg-amber-50' : 'border-slate-300'}`}
                      placeholder="0,00"
                    />
                    {valueOverridden && pricingResult && (
                      <p className="mt-1 text-xs text-amber-600">Valor alterado manualmente. Calculado: {formatCurrency(pricingResult.monthly.total)}.</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
                    <select value={proposalForm.status} onChange={(e) => setProposalForm({ ...proposalForm, status: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500">
                      <option value="RASCUNHO">Rascunho</option>
                      <option value="ENVIADA">Enviada</option>
                    </select>
                  </div>
                </div>
                <div className="mb-4">
                  <label className="block text-sm font-medium text-slate-700 mb-1">Descricao</label>
                  <textarea value={proposalForm.description} onChange={(e) => setProposalForm({ ...proposalForm, description: e.target.value })} rows={3} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500" placeholder="Descricao gerada automaticamente ao calcular..." />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Detalhes do Servico</label>
                  <textarea value={proposalForm.serviceDetails} onChange={(e) => setProposalForm({ ...proposalForm, serviceDetails: e.target.value })} rows={4} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-xs focus:border-teal-500 focus:ring-1 focus:ring-teal-500" placeholder="Detalhes gerados automaticamente ao calcular..." />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowProposalModal(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors">
                  Cancelar
                </button>
                <button type="submit" disabled={savingProposal} className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50 transition-colors">
                  {savingProposal ? 'Salvando...' : editingProposal ? 'Atualizar' : 'Criar Proposta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ════════════════════════ CONTRACT MODAL ════════════════════════ */}
      {showContractModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-lg font-semibold text-slate-800">Gerar Contrato</h2>
              <button onClick={() => setShowContractModal(false)} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleContractSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Proposta Aceita *</label>
                <select
                  value={contractForm.proposalId}
                  onChange={(e) => setContractForm({ ...contractForm, proposalId: e.target.value, ...getContractMetadataDefaults(e.target.value) })}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                >
                  <option value="">Selecione uma proposta</option>
                  {acceptedProposals.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.patient.name} - {p.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Modelo de Contrato *</label>
                <select
                  value={contractForm.templateId}
                  onChange={(e) => setContractForm({ ...contractForm, templateId: e.target.value })}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                >
                  <option value="">Selecione um modelo</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">CPF do contratante *</label>
                  <input
                    type="text"
                    value={contractForm.responsibleCpf}
                    onChange={(e) => setContractForm({ ...contractForm, responsibleCpf: formatContractCpfInput(e.target.value) })}
                    required
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="000.000.000-00"
                    maxLength={14}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Data de assinatura *</label>
                  <input
                    type="text"
                    value={contractForm.signatureDate}
                    onChange={(e) => setContractForm({ ...contractForm, signatureDate: formatContractDateInput(e.target.value) })}
                    required
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="dd/mm/aaaa"
                    maxLength={10}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Endereço do contratante *</label>
                <input
                  type="text"
                  value={contractForm.responsibleAddress}
                  onChange={(e) => setContractForm({ ...contractForm, responsibleAddress: e.target.value })}
                  required
                  autoCapitalize="words"
                  placeholder="Rua, numero, bairro, cidade/UF"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Local da assinatura *</label>
                <CityAutocomplete
                  value={contractForm.signatureLocation}
                  onChange={(value) => setContractForm({ ...contractForm, signatureLocation: formatContractLocationInput(value) })}
                  placeholder="Digite a cidade para buscar"
                />
              </div>
              <div className="flex justify-end gap-3 pt-4">
                <button type="button" onClick={() => setShowContractModal(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors">
                  Cancelar
                </button>
                <button type="submit" disabled={savingContract} className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50 transition-colors">
                  {savingContract && <Loader2 className="h-4 w-4 animate-spin" />}
                  Gerar Contrato
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ════════════════════════ VIEW CONTRACT CONTENT MODAL ════════════════════════ */}
      {showContentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-3xl rounded-xl bg-white shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="border-b border-slate-200 px-6 py-4 flex items-center justify-between sticky top-0 bg-white">
              <h2 className="text-lg font-semibold text-slate-800">Conteudo do Contrato</h2>
              <button onClick={() => setShowContentModal(false)} className="rounded-lg p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6">
              <div className="whitespace-pre-wrap rounded-lg bg-slate-50 p-6 text-sm text-slate-700 font-mono leading-relaxed">
                {selectedContent}
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Excluir Contrato"
        message={`Tem certeza que deseja excluir o contrato de "${deleteTarget?.patient.name}"? Esta acao nao pode ser desfeita.`}
        confirmLabel="Excluir"
        variant="danger"
        loading={deleting}
        onConfirm={handleDeleteContract}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}

// Wrap with Suspense for useSearchParams
export default function ComercialPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-teal-600" /></div>}>
      <ComercialPageContent />
    </Suspense>
  )
}
