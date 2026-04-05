'use client'

import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useCallback } from 'react'
import { fetchJson, fetchMutation } from '@/lib/api'
import Breadcrumbs from '@/components/Breadcrumbs'
// DECISÃO DE AUDITORIA: jsPDF importado dinamicamente para reduzir bundle size
import {
  buildCarePlanSnapshot,
  getServiceOccurrencesByCodeInRange,
  type ServiceScheduleDay,
} from '@/lib/care-plan'
import { getEvaluationCareDefaults } from '@/lib/evaluation-care-defaults'
import { renderTemplatePdf } from '@/lib/template-pdf'
import { useToast } from '@/components/Toast'
import { ConfirmDialog } from '@/components/ConfirmDialog'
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
import { deriveScheduleMetrics } from '@/lib/schedule-utils'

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
  shift: string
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
  startDate: string | null
  endDate: string | null
  patient: { id: string; name: string; cpf?: string; phone?: string; email?: string }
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
    additionalServices: { name: string; qty: number; unitValue: number; total: number; durationHours?: number | null }[]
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

const statusLabels: Record<string, string> = {
  RASCUNHO: 'Rascunho',
  ENVIADA: 'Enviada',
  ACEITA: 'Aceita',
  RECUSADA: 'Recusada',
}

const statusColors: Record<string, string> = {
  RASCUNHO: 'bg-gray-100 text-gray-700',
  ENVIADA: 'bg-blue-100 text-blue-700',
  ACEITA: 'bg-emerald-100 text-emerald-700',
  RECUSADA: 'bg-red-100 text-red-700',
}

const professionalTypeLabels: Record<string, string> = {
  CUIDADOR: 'Cuidador',
  TECNICO_ENFERMAGEM: 'Técnico Enf.',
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

// Map payment method form values to API paymentFees method names
const paymentMethodApiMap: Record<string, string> = {
  PIX: 'PIX',
  BOLETO: 'Boleto',
  CARTAO_CREDITO: 'Cartão',
}

const paymentPeriodApiMap: Record<string, string> = {
  SEMANAL: 'Semanal',
  MENSAL: 'Mensal',
}

function computeEndDate(startDate: string, contractType: string): string {
  if (!startDate || contractType === 'INDETERMINADO') return ''
  const d = new Date(startDate)
  switch (contractType) {
    case 'SEMANAL': d.setDate(d.getDate() + 7); break
    case 'MENSAL': d.setMonth(d.getMonth() + 1); break
    case 'SEMESTRAL': d.setMonth(d.getMonth() + 6); break
    case 'ANUAL': d.setFullYear(d.getFullYear() + 1); break
    default: return ''
  }
  d.setDate(d.getDate() - 1) // last day of period
  return d.toISOString().split('T')[0]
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

export default function PropostasPage() {
  const { data: session, status: sessionStatus } = useSession()
  const router = useRouter()
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [patients, setPatients] = useState<Patient[]>([])
  const [evaluations, setEvaluations] = useState<Evaluation[]>([])
  const [availableServices, setAvailableServices] = useState<ServiceType[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editingProposal, setEditingProposal] = useState<Proposal | null>(null)
  const [saving, setSaving] = useState(false)
  const [calculating, setCalculating] = useState(false)
  const [pricingResult, setPricingResult] = useState<PricingResult | null>(null)
  const [availableMiniCosts, setAvailableMiniCosts] = useState<MiniCostConfig[]>([])
  const [pricingControlDefaults, setPricingControlDefaults] = useState<ProposalPricingControls>(defaultProposalPricingControls)
  const [valueOverridden, setValueOverridden] = useState(false)
  const { showToast } = useToast()
  const [confirmDialog, setConfirmDialog] = useState<{ open: boolean; title: string; message: string; onConfirm: () => void }>({ open: false, title: '', message: '', onConfirm: () => {} })

  const [form, setForm] = useState({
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

  const userRole = (session?.user as any)?.role

  const fetchProposals = useCallback(async () => {
    try {
      const data = await fetchJson<Proposal[]>('/api/proposals')
      setProposals(data)
    } catch (error) {
      console.error('Erro ao buscar propostas:', error)
    } finally {
      setLoading(false)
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

  useEffect(() => {
    if (sessionStatus === 'loading') return
    if (!session || userRole !== 'ADMIN') {
      router.push('/dashboard')
      return
    }
    fetchProposals()
    fetchPatients()
    fetchServiceTypes()
    fetchPricingConfig()
  }, [session, sessionStatus, userRole, router, fetchProposals, fetchPatients, fetchServiceTypes, fetchPricingConfig])

  const fetchEvaluationsForPatient = async (patientId: string) => {
    try {
      const data = await fetchJson<Patient & { evaluations?: Evaluation[] }>(`/api/patients/${patientId}`)
      setEvaluations(data.evaluations || [])
      if (data.evaluations && data.evaluations.length > 0) {
        const ev = data.evaluations[0]
        let hours = serviceTypeHours[ev.serviceType] || 12
        let shiftsPerMonth = 20
        let profType = form.professionalType
        let isHighRisk = false
        let isNight = false
        const careDefaults = getEvaluationCareDefaults(ev)
        let detectedCareType: string = careDefaults.careType
        let carriedSelections: ServiceSelection[] = careDefaults.selectedServices
        const capabilities = getCareTypeCapabilities(detectedCareType)
        hours = careDefaults.hours
        shiftsPerMonth = careDefaults.shiftsPerMonth
        isNight = careDefaults.isNight

        // Use recommendedProfType
        if (ev.recommendedProfType) profType = ev.recommendedProfType
        if (ev.riskLevel === 'ALTO' || ev.riskLevel === 'CRITICO') isHighRisk = true

        // Set default minicosts from config (activeByDefault)
        const defaultMiniCosts = availableMiniCosts
          .filter((mc) => mc.activeByDefault)
          .map((mc) => mc.code)

        setForm((prev) => ({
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
    setForm((prev) => ({ ...prev, patientId, evaluationId: '' }))
    setEvaluations([])
    setPricingResult(null)
    if (patientId) {
      fetchEvaluationsForPatient(patientId)
    }
  }

  const handleEvaluationChange = (evaluationId: string) => {
    const ev = evaluations.find((e) => String(e.id) === evaluationId)
    if (ev) {
      let hours = serviceTypeHours[ev.serviceType] || 12
      let shiftsPerMonth = form.shiftsPerMonth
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

      setForm((prev) => ({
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
      setForm((prev) => ({ ...prev, evaluationId }))
    }
    setPricingResult(null)
  }

  const toggleService = (svc: ServiceType) => {
    setForm((prev) => {
      const exists = prev.selectedServices.find((s) => s.code === svc.code)
      if (exists) {
        return { ...prev, selectedServices: prev.selectedServices.filter((s) => s.code !== svc.code) }
      }
      const category = normalizeServiceCategory(svc.category) || SERVICE_CATEGORY.SERVICO
      return {
        ...prev,
        selectedServices: [
          ...prev.selectedServices,
          {
            code: svc.code,
            name: svc.name,
            fixedValue: svc.fixedValue || 0,
            quantity: 1,
            category,
            durationHours: category === SERVICE_CATEGORY.SERVICO ? defaultDurationHoursForServiceType(svc) : null,
            allowedProfessionalTypes: normalizeAllowedProfessionalTypes(svc.allowedProfessionalTypes),
          },
        ],
      }
    })
    setPricingResult(null)
  }

  const updateServiceQuantity = (code: string, quantity: number) => {
    setForm((prev) => ({
      ...prev,
      selectedServices: prev.selectedServices.map((s) =>
        s.code === code ? { ...s, quantity: Math.max(1, quantity) } : s
      ),
    }))
    setPricingResult(null)
  }

  const updateServiceDuration = (code: string, durationHours: number) => {
    setForm((prev) => ({
      ...prev,
      selectedServices: prev.selectedServices.map((service) =>
        service.code === code
          ? { ...service, durationHours: durationHours > 0 ? durationHours : service.durationHours }
          : service
      ),
    }))
    setPricingResult(null)
  }

  const formatCurrency = (value: number) => {
    return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  }

  const handleCalculate = async () => {
    const { careType: resolvedCareType, isServiceCase, isHybridCase, hasShiftComponent, hasServiceComponent } = getCareTypeCapabilities(form.careType)
    const { services: primaryServices, plantaoAdditionalServices } = splitSelectionsByCategory(
      form.selectedServices
    )
    const selectedEvaluation = evaluations.find((evaluation) => String(evaluation.id) === String(form.evaluationId))
    const carePlan = selectedEvaluation
      ? buildCarePlanSnapshot(selectedEvaluation.careNeeds, selectedEvaluation.careSchedule)
      : null
    const shiftScheduleDays = carePlan?.shiftDays || []
    const serviceScheduleDays = carePlan?.serviceDays || []
    const serviceOccurrencesByCode = hasServiceComponent
      ? buildServiceOccurrenceMap(serviceScheduleDays, primaryServices, form.startDate, form.endDate)
      : {}
    const totalServiceOccurrences = Object.values(serviceOccurrencesByCode).reduce((sum, count) => sum + count, 0)

    if (hasServiceComponent && primaryServices.length === 0) {
      showToast('Selecione pelo menos um serviço principal para calcular.', 'error')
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
          professionalType: form.professionalType,
          hours: hasShiftComponent ? form.hours : 1,
          shiftsPerMonth: hasShiftComponent ? form.shiftsPerMonth : 0,
          isNight: form.isNight,
          isWeekend: form.isWeekend,
          isHoliday: form.isHoliday,
          isHighRisk: form.isHighRisk,
          hasSecondPatient: form.hasSecondPatient,
          isWorkAccident: form.isWorkAccident,
          isAdditionalActivity: form.isAdditionalActivity,
          paymentMethod: paymentMethodApiMap[form.paymentMethod] || form.paymentMethod,
          paymentPeriod: paymentPeriodApiMap[form.paymentPeriod] || form.paymentPeriod,
          contractType: form.contractType,
          discount: form.discount ? parseFloat(form.discount) : 0,
          selectedMiniCosts: form.selectedMiniCosts,
          includeMargin: form.includeMargin,
          includeLucroFixo: form.includeLucroFixo,
          includeISS: form.includeISS,
          includePaymentFee: form.includePaymentFee,
          additionalServices: pricedServices,
        })

      setPricingResult(data)
      setValueOverridden(false)
        const profLabel = professionalTypeLabels[form.professionalType] || form.professionalType

        let description: string
        let details: string

        if (isServiceCase) {
          const svcNames = data.monthly.additionalServices.map(s => `${s.name} (${s.qty}x/mês)`).join(', ')
          description = `Serviços do caso${svcNames ? `: ${svcNames}` : ''}. Valor mensal: ${formatCurrency(data.monthly.total)}.`

          details = `Tipo de Atendimento: Serviço\n`
          if (form.startDate && form.endDate) {
            details += `Período: ${form.startDate} até ${form.endDate}\n`
          }
          details += `Ocorrências no período: ${totalServiceOccurrences}\n`
          if (serviceScheduleDays.length > 0) {
            details += `Agenda base: ${summarizeScheduleDays(serviceScheduleDays)}\n`
          }
          if (primaryServices.length > 0) {
            details += `\nServiços Contratados:\n`
            for (const svc of primaryServices) {
              const qtyPerOccurrence = svc.quantity || 1
              const occurrences = serviceOccurrencesByCode[svc.code] || 0
              const qtyTotal = qtyPerOccurrence * occurrences
              if (qtyTotal <= 0) continue
              details += `  - ${svc.name || svc.code}: duração operacional ${svc.durationHours || 0}h · ${formatCurrency(svc.fixedValue || 0)} x ${qtyTotal} (${qtyPerOccurrence} por ocorrência em ${occurrences} ocorrência(s))\n`
            }
            details += `\nSubtotal Serviços: ${formatCurrency(data.monthly.servicesTotal)}\n`
          }
          if (data.monthly.paymentFee.value > 0) {
            details += `Taxa Pagamento (${data.monthly.paymentFee.rate}%): ${formatCurrency(data.monthly.paymentFee.value)}\n`
          }
          if (data.monthly.discount.value > 0) {
            details += `Desconto (${data.monthly.discount.percent}%): -${formatCurrency(data.monthly.discount.value)}\n`
          }
          details += `\nTotal Mensal: ${formatCurrency(data.monthly.total)}`
        } else if (isHybridCase) {
          const activeAdditionals = [
            form.isNight && 'Noturno',
            form.isWeekend && 'Fim de Semana',
            form.isHoliday && 'Feriado',
            form.isHighRisk && 'Alto Risco',
            form.hasSecondPatient && '2o Paciente',
            form.isWorkAccident && 'AT',
            form.isAdditionalActivity && 'AA',
          ].filter(Boolean)
          const addText = activeAdditionals.length > 0 ? ` com ${activeAdditionals.join(', ')}` : ''
          const svcNames = primaryServices.map((service) => service.name || service.code).join(', ')

          description = `Atendimento híbrido de ${profLabel} - ${form.hours}h por plantão, ${form.shiftsPerMonth} plantões/mês${addText}${svcNames ? `, com serviços: ${svcNames}` : ''}. Valor mensal: ${formatCurrency(data.monthly.total)}.`

          details = `Tipo de Atendimento: Híbrido\n`
          details += `Profissional base: ${profLabel}\n`
          details += `Horas/Plantão: ${form.hours}h\n`
          details += `Plantões/Mês: ${form.shiftsPerMonth}\n`
          details += `Subtotal operacional: ${formatCurrency(data.perShift.subtotal)}\n`
          if (form.includeMargin && data.perShift.margin > 0) {
            details += `Margem: ${formatCurrency(data.perShift.margin)}\n`
          }
          if (form.includeLucroFixo && data.perShift.lucroFixo > 0) {
            details += `Lucro fixo: ${formatCurrency(data.perShift.lucroFixo)}\n`
          }
          if (form.includeISS && data.perShift.iss > 0) {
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
          // PLANTÃO — descrição e detalhes originais
          const activeAdditionals = [
            form.isNight && 'Noturno',
            form.isWeekend && 'Fim de Semana',
            form.isHoliday && 'Feriado',
            form.isHighRisk && 'Alto Risco',
            form.hasSecondPatient && '2o Paciente',
            form.isWorkAccident && 'AT',
            form.isAdditionalActivity && 'AA',
          ].filter(Boolean)
          const addText = activeAdditionals.length > 0 ? ` com ${activeAdditionals.join(', ')}` : ''

          description = `Servico de ${profLabel} - ${form.hours}h por plantao, ${form.shiftsPerMonth} plantoes/mes${addText}. Valor mensal: ${formatCurrency(data.monthly.total)}.`

          details = `Tipo de Atendimento: Plantao\n`
          details += `Profissional: ${profLabel}\n`
          details += `Horas/Plantao: ${form.hours}h\n`
          details += `Plantoes/Mes: ${form.shiftsPerMonth}\n`
          details += `Subtotal operacional: ${formatCurrency(data.perShift.subtotal)}\n`
          if (form.includeMargin && data.perShift.margin > 0) {
            details += `Margem: ${formatCurrency(data.perShift.margin)}\n`
          }
          if (form.includeLucroFixo && data.perShift.lucroFixo > 0) {
            details += `Lucro fixo: ${formatCurrency(data.perShift.lucroFixo)}\n`
          }
          if (form.includeISS && data.perShift.iss > 0) {
            details += `ISS: ${formatCurrency(data.perShift.iss)}\n`
          }
          details += `Valor Base (12h): ${formatCurrency(data.perShift.baseValue)}\n`
          details += `Fator Hora: ${data.perShift.hourFactor}%\n`
          details += `Valor/Plantao: ${formatCurrency(data.perShift.total)}\n`

          if (Object.keys(data.perShift.additionals).length > 0) {
            details += `\nAdicionais:\n`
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

        setForm((prev) => ({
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

  const openNewModal = () => {
    setEditingProposal(null)
    const defaultMiniCosts = availableMiniCosts
      .filter((mc) => mc.activeByDefault)
      .map((mc) => mc.code)
    setForm({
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
      paymentPeriod: 'MENSAL', contractType: 'MENSAL', discount: '',
      startDate: '', endDate: '',
    })
    setEvaluations([])
    setPricingResult(null)
    setValueOverridden(false)
    setShowModal(true)
  }

  const openEditModal = (proposal: Proposal) => {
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
          // Recover selected miniCosts from breakdown
          selectedMiniCostCodes = Object.keys(parsedResult.perShift.miniCosts || {})
          pricingControls = inferProposalPricingControls(parsedResult, pricingControlDefaults)
        }
      } catch { /* ignore */ }
    }

    // Fallback: if no minicosts recovered, use activeByDefault from config
    if (selectedMiniCostCodes.length === 0) {
      selectedMiniCostCodes = availableMiniCosts
        .filter((mc) => mc.activeByDefault)
        .map((mc) => mc.code)
    }

    if (proposal.selectedServices) {
      parsedServices = normalizeServiceSelections(proposal.selectedServices)
    }

    setForm({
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
    setShowModal(true)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    // Require pricing calculation for new proposals
    if (!editingProposal && !pricingResult) {
      showToast('Calcule a precificacao antes de salvar a proposta.', 'error')
      return
    }

    // Warn if value was manually overridden
    if (valueOverridden && pricingResult) {
      const calcValue = pricingResult.monthly.total.toFixed(2)
      const formValue = parseFloat(form.value).toFixed(2)
      if (calcValue !== formValue) {
        setConfirmDialog({
          open: true,
          title: 'Valor alterado manualmente',
          message: `O valor final (R$ ${formValue}) difere do valor calculado (R$ ${calcValue}). Deseja salvar com o valor manual? Isso sera registrado como alteracao manual.`,
          onConfirm: () => {
            setConfirmDialog(prev => ({ ...prev, open: false }))
            doSaveProposal()
          },
        })
        return
      }
    }

    doSaveProposal()
  }

  const doSaveProposal = async () => {
    setSaving(true)

    try {
      const url = editingProposal ? `/api/proposals/${editingProposal.id}` : '/api/proposals'
      const method = editingProposal ? 'PUT' : 'POST'

      // Include override info in breakdown for audit trail
      let breakdownToSave = pricingResult
      if (pricingResult && valueOverridden) {
        breakdownToSave = {
          ...pricingResult,
          _valueOverridden: true,
          _originalCalculatedValue: pricingResult.monthly.total,
          _manualValue: parseFloat(form.value),
          _requestedHours: form.hours,
          _requestedShiftsPerMonth: form.shiftsPerMonth,
        } as any
      }

      const payload: any = {
        patientId: form.patientId,
        evaluationId: form.evaluationId,
        value: form.value,
        description: form.description,
        serviceDetails: form.serviceDetails,
        status: form.status,
        careType: normalizeCareType(form.careType) || CARE_TYPE.PLANTAO,
        paymentMethod: form.paymentMethod,
        paymentPeriod: form.paymentPeriod,
        contractType: form.contractType,
        discount: form.discount ? parseFloat(form.discount) : null,
        selectedServices: form.selectedServices.length > 0 ? serializeServiceSelections(form.selectedServices) : null,
        pricingBreakdown: breakdownToSave ? JSON.stringify(breakdownToSave) : null,
        startDate: form.startDate || null,
        endDate: form.endDate || null,
      }

      await fetchMutation(url, method as 'POST' | 'PUT', payload)
      setShowModal(false)
      fetchProposals()
    } catch (error) {
      showToast('Erro ao salvar proposta', 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = (id: string) => {
    setConfirmDialog({
      open: true,
      title: 'Confirmar exclusão',
      message: 'Deseja realmente excluir esta proposta?',
      onConfirm: async () => {
        setConfirmDialog(prev => ({ ...prev, open: false }))
        try {
          await fetchMutation(`/api/proposals/${id}`, 'DELETE')
          fetchProposals()
        } catch { showToast('Erro ao excluir proposta', 'error') }
      },
    })
  }

  const handleMarkAsAccepted = (proposal: Proposal) => {
    setConfirmDialog({
      open: true,
      title: 'Confirmar',
      message: 'Marcar esta proposta como aceita?',
      onConfirm: async () => {
        setConfirmDialog(prev => ({ ...prev, open: false }))
        try {
          await fetchMutation(`/api/proposals/${proposal.id}`, 'PUT', { status: 'ACEITA' })
          fetchProposals()
        } catch { showToast('Erro ao atualizar proposta', 'error') }
      },
    })
  }

  const handleGenerateContract = (proposal: Proposal) => {
    router.push(`/dashboard/contratos?proposalId=${proposal.id}`)
  }

  const generatePDF = async (proposal: Proposal) => {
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
        ? 'Proposta de Serviços'
        : 'Proposta de Plantão',
      pageWidth / 2,
      32,
      { align: 'center' }
    )

    doc.setDrawColor(0, 128, 128)
    doc.setLineWidth(0.5)
    doc.line(20, 38, pageWidth - 20, 38)

    let y = 50

    // Care type badge
    doc.setFontSize(9)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(0, 128, 128)
    doc.text(
      proposalCare.isHybridCase
        ? 'TIPO: HÍBRIDO'
        : proposalCare.isServiceCase
        ? 'TIPO: SERVIÇO'
        : 'TIPO: PLANTÃO',
      20,
      y
    ); y += 8
    doc.setTextColor(0, 0, 0)

    // Patient info
    doc.setFontSize(12)
    doc.setFont('helvetica', 'bold')
    doc.text('Dados do Paciente', 20, y)
    y += 8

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

    // Period info
    const propStartDate = (proposal as any).startDate
    const propEndDate = (proposal as any).endDate
    if (propStartDate) {
      y += 8
      doc.setFontSize(12)
      doc.setFont('helvetica', 'bold')
      doc.text('Periodo de Atendimento', 20, y); y += 8
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(10)
      const fmtDate = (ds: string) => { const [yr,mo,dy] = ds.split('-'); return `${dy}/${mo}/${yr}` }
      doc.text(`Inicio: ${fmtDate(propStartDate)}`, 20, y); y += 6
      doc.text(`Termino: ${propEndDate ? fmtDate(propEndDate) : 'Indeterminado'}`, 20, y); y += 6
      if (proposal.contractType) {
        doc.text(`Tipo: ${contractTypeLabels[proposal.contractType] || proposal.contractType}`, 20, y); y += 6
      }
    }

    // Pricing breakdown
    let bd: PricingResult | null = null
    if (proposal.pricingBreakdown) {
      try { bd = JSON.parse(proposal.pricingBreakdown) } catch { /* ignore */ }
    }

    if (bd && proposalCare.isServiceCase) {
      // SERVIÇO AVULSO PDF layout
      y += 8
      doc.setFontSize(12)
      doc.setFont('helvetica', 'bold')
      doc.text('Servicos Contratados', 20, y)
      y += 8

      doc.setFont('helvetica', 'normal')
      doc.setFontSize(9)

      if (bd.monthly.additionalServices.length > 0) {
        for (const svc of bd.monthly.additionalServices) {
          doc.text(`${svc.name}: ${formatCurrency(svc.unitValue)} x ${svc.qty} = ${formatCurrency(svc.total)}`, 24, y); y += 5
        }
        y += 3
        doc.text(`Subtotal: ${formatCurrency(bd.monthly.servicesTotal)}`, 24, y); y += 5
      }

      if (bd.monthly.paymentFee.value > 0) {
        doc.text(`Taxa Pagamento (${bd.monthly.paymentFee.rate}%): ${formatCurrency(bd.monthly.paymentFee.value)}`, 24, y); y += 5
      }

      if (bd.monthly.discount.value > 0) {
        doc.text(`Desconto (${bd.monthly.discount.percent}%): -${formatCurrency(bd.monthly.discount.value)}`, 24, y); y += 5
      }

      doc.setFont('helvetica', 'bold')
      doc.setFontSize(11)
      doc.setTextColor(0, 128, 128)
      doc.text(`TOTAL MENSAL: ${formatCurrency(bd.monthly.total)}`, 24, y); y += 8
      doc.setTextColor(0, 0, 0)

      // Payment info
      doc.setFontSize(10)
      doc.setFont('helvetica', 'normal')
      if (proposal.paymentMethod) {
        doc.text(`Forma de Pagamento: ${paymentMethodLabels[proposal.paymentMethod] || proposal.paymentMethod}`, 20, y); y += 6
      }
      if (proposal.paymentPeriod) {
        doc.text(`Periodo de Pagamento: ${paymentPeriodLabels[proposal.paymentPeriod] || proposal.paymentPeriod}`, 20, y); y += 6
      }

    } else if (bd) {
      // PLANTÃO PDF layout (original)
      y += 8
      doc.setFontSize(12)
      doc.setFont('helvetica', 'bold')
      doc.text('Detalhamento de Precificacao', 20, y)
      y += 8

      doc.setFontSize(10)
      doc.setFont('helvetica', 'bold')
      doc.text('Por Plantao', 20, y); y += 6
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(9)

      doc.text(`Valor Base (12h): ${formatCurrency(bd.perShift.baseValue)}`, 24, y); y += 5
      doc.text(`Fator Hora: ${bd.perShift.hourFactor}%`, 24, y); y += 5
      doc.text(`Valor Ajustado: ${formatCurrency(bd.perShift.hourFactoredValue)}`, 24, y); y += 5

      if (Object.keys(bd.perShift.additionals).length > 0) {
        doc.text('Adicionais:', 24, y); y += 5
        for (const [key, val] of Object.entries(bd.perShift.additionals)) {
          doc.text(`  ${additionalLabels[key] || key}: ${formatCurrency(val)}`, 28, y); y += 5
        }
      }

      doc.text(`Margem: ${formatCurrency(bd.perShift.margin)}`, 24, y); y += 5
      if (bd.perShift.lucroFixo > 0) {
        doc.text(`Lucro Fixo: ${formatCurrency(bd.perShift.lucroFixo)}`, 24, y); y += 5
      }
      doc.text(`ISS: ${formatCurrency(bd.perShift.iss)}`, 24, y); y += 5

      if (bd.perShift.miniCostsTotal > 0) {
        doc.text('Minicustos:', 24, y); y += 5
        for (const [code, val] of Object.entries(bd.perShift.miniCosts)) {
          doc.text(`  ${code}: ${formatCurrency(val)}`, 28, y); y += 5
        }
      }

      doc.setFont('helvetica', 'bold')
      doc.text(`Total/Plantao: ${formatCurrency(bd.perShift.total)}`, 24, y); y += 8

      doc.setFontSize(10)
      doc.text('Mensal', 20, y); y += 6
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(9)

      doc.text(`${bd.shiftsPerMonth} plantoes: ${formatCurrency(bd.monthly.shiftsTotal)}`, 24, y); y += 5

      if (bd.monthly.additionalServices.length > 0) {
        doc.text('Servicos Adicionais:', 24, y); y += 5
        for (const svc of bd.monthly.additionalServices) {
          doc.text(`  ${svc.name} x${svc.qty}: ${formatCurrency(svc.total)}`, 28, y); y += 5
        }
      }

      if (bd.monthly.paymentFee.value > 0) {
        doc.text(`Taxa Pagamento (${bd.monthly.paymentFee.rate}%): ${formatCurrency(bd.monthly.paymentFee.value)}`, 24, y); y += 5
      }

      if (bd.monthly.discount.value > 0) {
        doc.text(`Desconto (${bd.monthly.discount.percent}%): -${formatCurrency(bd.monthly.discount.value)}`, 24, y); y += 5
      }

      doc.setFont('helvetica', 'bold')
      doc.setFontSize(11)
      doc.setTextColor(0, 128, 128)
      doc.text(`TOTAL MENSAL: ${formatCurrency(bd.monthly.total)}`, 24, y); y += 8
      doc.setTextColor(0, 0, 0)

      doc.setFontSize(10)
      doc.setFont('helvetica', 'normal')
      if (proposal.contractType) {
        doc.text(`Tipo de Contrato: ${contractTypeLabels[proposal.contractType] || proposal.contractType}`, 20, y); y += 6
      }
      if (proposal.paymentMethod) {
        doc.text(`Forma de Pagamento: ${paymentMethodLabels[proposal.paymentMethod] || proposal.paymentMethod}`, 20, y); y += 6
      }
      if (proposal.paymentPeriod) {
        doc.text(`Periodo de Pagamento: ${paymentPeriodLabels[proposal.paymentPeriod] || proposal.paymentPeriod}`, 20, y); y += 6
      }
    } else {
      // No breakdown - show simple details
      y += 6
      doc.setFontSize(12)
      doc.setFont('helvetica', 'bold')
      doc.text('Detalhes do Servico', 20, y); y += 8
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(10)

      if (proposal.serviceDetails) {
        const lines = doc.splitTextToSize(proposal.serviceDetails, pageWidth - 40)
        doc.text(lines, 20, y); y += lines.length * 5 + 4
      }

      if (proposal.description) {
        doc.text('Descricao:', 20, y); y += 6
        const descLines = doc.splitTextToSize(proposal.description, pageWidth - 40)
        doc.text(descLines, 20, y); y += descLines.length * 5 + 4
      }

      y += 6
      doc.setFontSize(14)
      doc.setFont('helvetica', 'bold')
      doc.setTextColor(0, 128, 128)
      doc.text(formatCurrency(proposal.value), 20, y); y += 10
      doc.setTextColor(0, 0, 0)
    }

    doc.setFontSize(10)
    doc.setFont('helvetica', 'normal')
    doc.text(`Status: ${statusLabels[proposal.status] || proposal.status}`, 20, y); y += 6
    doc.text(`Data: ${new Date(proposal.createdAt).toLocaleDateString('pt-BR')}`, 20, y)

    doc.save(fileName)
  }

  const availablePatients = patients.filter((p) => ['AVALIADO', 'PROPOSTA_ENVIADA'].includes(p.status))
  const formCareCapabilities = getCareTypeCapabilities(form.careType)

  if (sessionStatus === 'loading' || loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-500 border-t-transparent" />
      </div>
    )
  }

  if (userRole !== 'ADMIN') return null

  return (
    <div>
      <Breadcrumbs items={[{ label: 'Propostas' }]} />
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Propostas</h1>
          <p className="mt-1 text-sm text-slate-500">Gerencie as propostas de serviço</p>
        </div>
        <button
          onClick={openNewModal}
          className="rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-teal-700 transition-colors"
        >
          Nova Proposta
        </button>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Paciente</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Valor</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Tipo Contrato</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Período</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Forma Pagamento</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Status</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Data Envio</th>
                <th className="px-6 py-3 text-right text-xs font-medium uppercase tracking-wider text-slate-500">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {proposals.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center text-sm text-slate-400">
                    Nenhuma proposta cadastrada.
                  </td>
                </tr>
              ) : (
                proposals.map((proposal) => (
                  <tr key={proposal.id} className="hover:bg-slate-50 transition-colors">
                    <td className="whitespace-nowrap px-6 py-4 text-sm font-medium text-slate-800">
                      {proposal.patient.name}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-sm text-slate-600">
                      {formatCurrency(proposal.value)}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-sm text-slate-600">
                      {proposal.contractType ? (contractTypeLabels[proposal.contractType] || proposal.contractType) : '-'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                      {(proposal as any).startDate
                        ? `${new Date((proposal as any).startDate + 'T12:00:00').toLocaleDateString('pt-BR')} → ${(proposal as any).endDate ? new Date((proposal as any).endDate + 'T12:00:00').toLocaleDateString('pt-BR') : 'Indet.'}`
                        : '—'}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-sm text-slate-600">
                      {proposal.paymentMethod ? (paymentMethodLabels[proposal.paymentMethod] || proposal.paymentMethod) : '-'}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${statusColors[proposal.status] || ''}`}>
                        {statusLabels[proposal.status] || proposal.status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-sm text-slate-500">
                      {proposal.sentAt ? new Date(proposal.sentAt).toLocaleDateString('pt-BR') : '-'}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => openEditModal(proposal)}
                          className="rounded px-2 py-1 text-xs font-medium text-teal-600 hover:bg-teal-50 transition-colors"
                        >
                          Editar
                        </button>
                        <button
                          onClick={() => handleDelete(proposal.id)}
                          className="rounded px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 transition-colors"
                        >
                          Excluir
                        </button>
                        {proposal.status === 'ENVIADA' && (
                          <button
                            onClick={() => handleMarkAsAccepted(proposal)}
                            className="rounded px-2 py-1 text-xs font-medium text-emerald-600 hover:bg-emerald-50 transition-colors"
                          >
                            Marcar como Aceita
                          </button>
                        )}
                        {proposal.status === 'ACEITA' && (
                          <button
                            onClick={() => handleGenerateContract(proposal)}
                            className="rounded bg-teal-600 px-2 py-1 text-xs font-medium text-white hover:bg-teal-700 transition-colors"
                          >
                            Gerar Contrato
                          </button>
                        )}
                        <button
                          onClick={() => generatePDF(proposal)}
                          className="rounded px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors"
                        >
                          Gerar PDF
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal - Pricing Calculator */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-4xl rounded-xl bg-white shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="border-b border-slate-200 px-6 py-4">
              <h2 className="text-lg font-semibold text-slate-800">
                {editingProposal ? 'Editar Proposta' : 'Nova Proposta'}
              </h2>
              <p className="text-xs text-slate-500 mt-1">Calculadora de precificacao integrada</p>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-6">
              {/* Step 1 - Patient & Evaluation */}
              <div className="rounded-lg border border-slate-200 p-4">
                <h3 className="text-sm font-semibold text-slate-700 mb-3">1. Paciente e Avaliacao</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Paciente</label>
                    <select
                      value={form.patientId}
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
                      value={form.evaluationId}
                      onChange={(e) => handleEvaluationChange(e.target.value)}
                      required
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                    >
                      <option value="">Selecione uma avaliacao</option>
                      {evaluations.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.status === 'CONCLUIDA' ? '✓' : '◯'} {ev.recommendedProfType ? professionalTypeLabels[ev.recommendedProfType] || ev.recommendedProfType : ev.serviceType || 'Avaliação'} - {new Date(ev.createdAt).toLocaleDateString('pt-BR')}
                        </option>
                      ))}
                    </select>
                    {/* Evaluation Summary */}
                    {form.evaluationId && evaluations.length > 0 && (() => {
                      const ev = evaluations.find(e => String(e.id) === form.evaluationId)
                      if (!ev) return null
                      const riskColors: Record<string, string> = {
                        BAIXO: 'bg-green-50 border-green-200 text-green-700',
                        MEDIO: 'bg-yellow-50 border-yellow-200 text-yellow-700',
                        ALTO: 'bg-orange-50 border-orange-200 text-orange-700',
                        CRITICO: 'bg-red-50 border-red-200 text-red-700',
                      }
                      const riskLabels: Record<string, string> = {
                        BAIXO: 'Baixo', MEDIO: 'Médio', ALTO: 'Alto', CRITICO: 'Crítico',
                      }
                      const profLabels: Record<string, string> = {
                        CUIDADOR: 'Cuidador', TECNICO_ENFERMAGEM: 'Téc. Enfermagem', ENFERMEIRO: 'Enfermeiro',
                      }
                      return (
                        <div className={`mt-3 rounded-lg border p-3 ${ev.riskLevel ? riskColors[ev.riskLevel] || 'bg-slate-50 border-slate-200' : 'bg-slate-50 border-slate-200'}`}>
                          <p className="text-xs font-semibold uppercase tracking-wider mb-1">Resumo da Avaliação</p>
                          <div className="flex flex-wrap gap-3 text-sm">
                            {ev.riskLevel && (
                              <span>Risco: <strong>{riskLabels[ev.riskLevel] || ev.riskLevel}</strong></span>
                            )}
                            {ev.recommendedProfType && (
                              <span>Profissional Recomendado: <strong>{profLabels[ev.recommendedProfType] || ev.recommendedProfType}</strong></span>
                            )}
                            <span>Status: <strong>{ev.status === 'CONCLUIDA' ? 'Concluída' : 'Em Andamento'}</strong></span>
                          </div>
                          {ev.recommendedProfType && form.professionalType !== ev.recommendedProfType && (
                            <p className="mt-2 text-xs font-medium text-amber-600">
                              ⚠ O tipo de profissional selecionado ({professionalTypeLabels[form.professionalType]}) difere do recomendado pela avaliação ({profLabels[ev.recommendedProfType]}).
                            </p>
                          )}
                        </div>
                      )
                    })()}
                  </div>
                </div>
              </div>

              {/* Step 2 - Pricing Configuration */}
              {form.patientId && form.evaluationId && (
                <div className="rounded-lg border border-slate-200 p-4">
                  <h3 className="text-sm font-semibold text-slate-700 mb-3">2. Configuracao de Precificacao</h3>

                  {/* Care Type Badge */}
                  {form.careType && (
                    <div className={`mb-4 rounded-lg border p-3 ${
                      formCareCapabilities.isHybridCase
                        ? 'bg-indigo-50 border-indigo-200'
                        : formCareCapabilities.isServiceCase
                        ? 'bg-purple-50 border-purple-200'
                        : 'bg-teal-50 border-teal-200'
                    }`}>
                      <div className="flex items-center gap-2">
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          formCareCapabilities.isHybridCase
                            ? 'bg-indigo-100 text-indigo-700'
                            : formCareCapabilities.isServiceCase
                            ? 'bg-purple-100 text-purple-700'
                            : 'bg-teal-100 text-teal-700'
                        }`}>
                          {careTypeLabel(form.careType)}
                        </span>
                        <span className="text-xs text-slate-500">Tipo detectado da avaliacao</span>
                      </div>
                      {formCareCapabilities.isServiceCase && (
                        <p className="mt-1 text-xs text-purple-600">Os serviços e durações vieram da avaliação. Você pode ajustar a duração operacional sem transformar o caso em plantão.</p>
                      )}
                      {formCareCapabilities.isHybridCase && (
                        <p className="mt-1 text-xs text-indigo-600">Este caso combina plantões e serviços recorrentes. A proposta vai somar os dois componentes no mesmo período.</p>
                      )}
                    </div>
                  )}

                  {/* Plantão fields - hidden for serviço avulso */}
                  {formCareCapabilities.hasShiftComponent && (
                    <>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Tipo de Profissional</label>
                      <select
                        value={form.professionalType}
                        onChange={(e) => { setForm({ ...form, professionalType: e.target.value }); setPricingResult(null) }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                      >
                        <option value="CUIDADOR">Cuidador</option>
                        <option value="TECNICO_ENFERMAGEM">Técnico Enf.</option>
                        <option value="ENFERMEIRO">Enfermeiro</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Horas por Plantao</label>
                      <input
                        type="number"
                        min="1"
                        max="24"
                        value={form.hours}
                        onChange={(e) => { setForm({ ...form, hours: parseInt(e.target.value) || 12 }); setPricingResult(null) }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Plantoes por Mes</label>
                      <input
                        type="number"
                        min="1"
                        value={form.shiftsPerMonth}
                        onChange={(e) => { setForm({ ...form, shiftsPerMonth: parseInt(e.target.value) || 20 }); setPricingResult(null) }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                      />
                    </div>
                  </div>

                  {/* Additionals checkboxes */}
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
                          <input
                            type="checkbox"
                            checked={form[key]}
                            onChange={() => { setForm((prev) => ({ ...prev, [key]: !prev[key] })); setPricingResult(null) }}
                            className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                          />
                          <span className="text-sm text-slate-600">{label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                    </>
                  )}

                  {availableServices.length > 0 && formCareCapabilities.hasServiceComponent && (
                    <div className="mb-4">
                      <label className="block text-sm font-medium text-slate-700 mb-2">Serviços do Caso</label>
                      <p className="mb-2 text-[11px] text-slate-500">
                        Campos à direita: <strong>Qtd/ocorrência</strong> e <strong>Duração (h)</strong>.
                      </p>
                      <div className="space-y-2">
                        {availableServices.filter((svc) => {
                          const normalizedCategory = normalizeServiceCategory(svc.category)
                          return normalizedCategory === SERVICE_CATEGORY.SERVICO
                        }).map((svc) => {
                          const selected = form.selectedServices.find((s) => s.code === svc.code)
                          return (
                            <div key={svc.id} className="flex items-center gap-3 rounded-lg border border-slate-200 p-2">
                              <input
                                type="checkbox"
                                checked={!!selected}
                                onChange={() => toggleService(svc)}
                                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                              />
                              <div className="flex-1">
                                <div className="text-sm text-slate-700">{svc.name}</div>
                                <div className="text-[11px] text-slate-500">
                                  {serviceCategoryLabel(svc.category)} · duração padrão {defaultDurationHoursForServiceType(svc)}h
                                </div>
                              </div>
                              <span className="text-xs text-slate-500">
                                {svc.fixedValue ? formatCurrency(svc.fixedValue) : '-'}
                              </span>
                              {selected && (
                                <div className="flex items-end gap-2">
                                  <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                    Qtd/ocorrência
                                    <input
                                      type="number"
                                      min="1"
                                      value={selected.quantity ?? 1}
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

                  {availableServices.length > 0 && formCareCapabilities.hasShiftComponent && (
                    <div className="mb-4">
                      <label className="block text-sm font-medium text-slate-700 mb-2">Serviços Adicionais de Plantão</label>
                      {formCareCapabilities.isHybridCase && (
                        <p className="mb-2 text-[11px] text-slate-500">
                          Esses itens somam ao componente de plantão, sem depender da agenda de serviços.
                        </p>
                      )}
                      <div className="space-y-2">
                        {availableServices.filter((svc) => {
                          const normalizedCategory = normalizeServiceCategory(svc.category)
                          return normalizedCategory === SERVICE_CATEGORY.SERVICO_ADICIONAL_PLANTAO
                        }).map((svc) => {
                          const selected = form.selectedServices.find((s) => s.code === svc.code)
                          return (
                            <div key={svc.id} className="flex items-center gap-3 rounded-lg border border-slate-200 p-2">
                              <input
                                type="checkbox"
                                checked={!!selected}
                                onChange={() => toggleService(svc)}
                                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                              />
                              <div className="flex-1">
                                <div className="text-sm text-slate-700">{svc.name}</div>
                                <div className="text-[11px] text-slate-500">
                                  {serviceCategoryLabel(svc.category)} · duração padrão {defaultDurationHoursForServiceType(svc)}h
                                </div>
                              </div>
                              <span className="text-xs text-slate-500">
                                {svc.fixedValue ? formatCurrency(svc.fixedValue) : '-'}
                              </span>
                              {selected && (
                                <div className="flex items-end gap-2">
                                  <label className="flex flex-col gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                                    Qtd/ocorrência
                                    <input
                                      type="number"
                                      min="1"
                                      value={selected.quantity ?? 1}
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

                  {/* Mini Costs - only for plantão */}
                  {availableMiniCosts.length > 0 && formCareCapabilities.hasShiftComponent && (
                    <div className="mb-4">
                      <label className="block text-sm font-medium text-slate-700 mb-2">Minicustos</label>
                      <div className="flex flex-wrap gap-3">
                        {availableMiniCosts.map((mc) => (
                          <label key={mc.code} className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={form.selectedMiniCosts.includes(mc.code)}
                              onChange={() => {
                                setForm((prev) => ({
                                  ...prev,
                                  selectedMiniCosts: prev.selectedMiniCosts.includes(mc.code)
                                    ? prev.selectedMiniCosts.filter((c) => c !== mc.code)
                                    : [...prev.selectedMiniCosts, mc.code],
                                }))
                                setPricingResult(null)
                              }}
                              className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                            />
                            <span className="text-sm text-slate-600">
                              {mc.name} ({formatCurrency(mc.value)}{mc.singleCharge ? '/mes' : '/plantao'})
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="mb-4">
                    <label className="block text-sm font-medium text-slate-700 mb-2">Custos Comerciais</label>
                    <div className="flex flex-wrap gap-3">
                      {formCareCapabilities.hasShiftComponent && (
                        <>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={form.includeMargin}
                              onChange={() => { setForm((prev) => ({ ...prev, includeMargin: !prev.includeMargin })); setPricingResult(null) }}
                              className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                            />
                            <span className="text-sm text-slate-600">Margem comercial</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={form.includeLucroFixo}
                              onChange={() => { setForm((prev) => ({ ...prev, includeLucroFixo: !prev.includeLucroFixo })); setPricingResult(null) }}
                              className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                            />
                            <span className="text-sm text-slate-600">Lucro fixo</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={form.includeISS}
                              onChange={() => { setForm((prev) => ({ ...prev, includeISS: !prev.includeISS })); setPricingResult(null) }}
                              className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                            />
                            <span className="text-sm text-slate-600">ISS</span>
                          </label>
                        </>
                      )}
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.includePaymentFee}
                          onChange={() => { setForm((prev) => ({ ...prev, includePaymentFee: !prev.includePaymentFee })); setPricingResult(null) }}
                          className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                        />
                        <span className="text-sm text-slate-600">Taxa da forma de pagamento</span>
                      </label>
                    </div>
                  </div>

                  {/* Payment & Contract */}
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Forma de Pagamento</label>
                      <select
                        value={form.paymentMethod}
                        onChange={(e) => { setForm({ ...form, paymentMethod: e.target.value }); setPricingResult(null) }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                      >
                        <option value="PIX">PIX</option>
                        <option value="BOLETO">Boleto</option>
                        <option value="CARTAO_CREDITO">Cartao Credito</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Periodo de Pagamento</label>
                      <select
                        value={form.paymentPeriod}
                        onChange={(e) => { setForm({ ...form, paymentPeriod: e.target.value }); setPricingResult(null) }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                      >
                        <option value="SEMANAL">Semanal</option>
                        <option value="MENSAL">Mensal</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Tipo de Contrato</label>
                      <select
                        value={form.contractType}
                        onChange={(e) => {
                          const newType = e.target.value
                          setForm((prev) => ({
                            ...prev,
                            contractType: newType,
                            endDate: computeEndDate(prev.startDate, newType),
                          }))
                          setPricingResult(null)
                        }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                      >
                        <option value="SEMANAL">Semanal</option>
                        <option value="MENSAL">Mensal</option>
                        <option value="SEMESTRAL">Semestral</option>
                        <option value="ANUAL">Anual</option>
                        <option value="INDETERMINADO">Indeterminado</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Desconto (%)</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="100"
                        value={form.discount}
                        onChange={(e) => { setForm({ ...form, discount: e.target.value }); setPricingResult(null) }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                        placeholder="0"
                      />
                    </div>
                  </div>

                    {/* Período Contratual */}
                    <div className="col-span-2 rounded-lg border border-teal-200 bg-teal-50/50 p-4">
                      <label className="block text-sm font-semibold text-teal-800 mb-3">Período de Atendimento</label>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Data de Início *</label>
                          <input
                            type="date"
                            value={form.startDate}
                            onChange={(e) => {
                              const newStart = e.target.value
                              setForm((prev) => ({
                                ...prev,
                                startDate: newStart,
                                endDate: computeEndDate(newStart, prev.contractType),
                              }))
                            }}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Data de Término {form.contractType === 'INDETERMINADO' ? '(indeterminado)' : ''}</label>
                          <input
                            type="date"
                            value={form.endDate}
                            onChange={(e) => setForm((prev) => ({ ...prev, endDate: e.target.value }))}
                            disabled={form.contractType === 'INDETERMINADO'}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500 disabled:bg-slate-100 disabled:text-slate-400"
                          />
                        </div>
                      </div>
                      {form.startDate && (
                        <p className="mt-2 text-xs text-teal-700">
                          {form.startDate && form.endDate
                            ? `${new Date(form.startDate + 'T12:00:00').toLocaleDateString('pt-BR')} → ${new Date(form.endDate + 'T12:00:00').toLocaleDateString('pt-BR')}`
                            : form.startDate
                            ? `Início: ${new Date(form.startDate + 'T12:00:00').toLocaleDateString('pt-BR')} → Indeterminado`
                            : ''}
                        </p>
                      )}
                    </div>

                  {/* Calculate Button */}
                  <button
                    type="button"
                    onClick={handleCalculate}
                    disabled={calculating}
                    className="w-full rounded-lg bg-slate-800 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-900 disabled:opacity-50 transition-colors"
                  >
                    {calculating ? 'Calculando...' : 'Calcular'}
                  </button>

                  {/* Breakdown Display */}
                  {pricingResult && (
                    <div className="mt-4 rounded-lg bg-slate-50 border border-slate-200 p-4">
                      <h4 className="text-sm font-semibold text-slate-700 mb-3">Detalhamento do Calculo</h4>

                      {formCareCapabilities.isServiceCase ? (
                        /* SERVIÇO AVULSO breakdown */
                        <div className="space-y-1 text-sm">
                          <h5 className="text-xs font-semibold text-slate-600 mb-2 uppercase tracking-wider">Servicos Contratados</h5>
                          {pricingResult.monthly.additionalServices.map((svc) => (
                            <div key={svc.name} className="flex justify-between">
                              <span className="text-slate-500">{svc.name} ({formatCurrency(svc.unitValue)} x {svc.qty}):</span>
                              <span className="text-slate-700">{formatCurrency(svc.total)}</span>
                            </div>
                          ))}
                          {pricingResult.monthly.additionalServices.length === 0 && (
                            <p className="text-xs text-slate-400">Nenhum servico selecionado</p>
                          )}
                          <div className="flex justify-between border-t border-slate-200 pt-1 mt-2">
                            <span className="text-slate-500">Subtotal:</span>
                            <span className="text-slate-700">{formatCurrency(pricingResult.monthly.servicesTotal)}</span>
                          </div>
                          {pricingResult.monthly.paymentFee.value > 0 && (
                            <div className="flex justify-between">
                              <span className="text-slate-500">Taxa ({pricingResult.monthly.paymentFee.rate}%):</span>
                              <span className="text-slate-700">{formatCurrency(pricingResult.monthly.paymentFee.value)}</span>
                            </div>
                          )}
                          {pricingResult.monthly.discount.value > 0 && (
                            <div className="flex justify-between">
                              <span className="text-slate-500">Desconto ({pricingResult.monthly.discount.percent}%):</span>
                              <span className="text-red-600">-{formatCurrency(pricingResult.monthly.discount.value)}</span>
                            </div>
                          )}
                          <div className="flex justify-between border-t border-slate-300 pt-1 font-bold text-base mt-2">
                            <span className="text-slate-800">TOTAL MENSAL:</span>
                            <span className="text-teal-700">{formatCurrency(pricingResult.monthly.total)}</span>
                          </div>
                        </div>
                      ) : (
                        /* PLANTÃO / HÍBRIDO breakdown */
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* Per Shift */}
                        <div>
                          <h5 className="text-xs font-semibold text-slate-600 mb-2 uppercase tracking-wider">
                            {formCareCapabilities.isHybridCase ? 'Base de Plantão' : 'Por Plantão'}
                          </h5>
                          <div className="space-y-1 text-sm">
                            <div className="flex justify-between">
                              <span className="text-slate-500">Valor Base (12h):</span>
                              <span className="text-slate-700">{formatCurrency(pricingResult.perShift.baseValue)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-500">Fator Hora ({pricingResult.perShift.hourFactor}%):</span>
                              <span className="text-slate-700">{formatCurrency(pricingResult.perShift.hourFactoredValue)}</span>
                            </div>
                            {Object.entries(pricingResult.perShift.additionals).map(([key, val]) => (
                              <div key={key} className="flex justify-between">
                                <span className="text-slate-500">{additionalLabels[key] || key}:</span>
                                <span className="text-slate-700">{formatCurrency(val)}</span>
                              </div>
                            ))}
                            <div className="flex justify-between">
                              <span className="text-slate-500">Margem:</span>
                              <span className="text-slate-700">{formatCurrency(pricingResult.perShift.margin)}</span>
                            </div>
                            {pricingResult.perShift.lucroFixo > 0 && (
                              <div className="flex justify-between">
                                <span className="text-slate-500">Lucro Fixo:</span>
                                <span className="text-slate-700">{formatCurrency(pricingResult.perShift.lucroFixo)}</span>
                              </div>
                            )}
                            <div className="flex justify-between">
                              <span className="text-slate-500">ISS:</span>
                              <span className="text-slate-700">{formatCurrency(pricingResult.perShift.iss)}</span>
                            </div>
                            {Object.entries(pricingResult.perShift.miniCosts).map(([code, val]) => (
                              <div key={code} className="flex justify-between">
                                <span className="text-slate-500">{code}:</span>
                                <span className="text-slate-700">{formatCurrency(val)}</span>
                              </div>
                            ))}
                            <div className="flex justify-between border-t border-slate-300 pt-1 font-semibold">
                              <span className="text-slate-700">Total/Plantao:</span>
                              <span className="text-teal-700">{formatCurrency(pricingResult.perShift.total)}</span>
                            </div>
                          </div>
                        </div>

                        {/* Monthly */}
                        <div>
                          <h5 className="text-xs font-semibold text-slate-600 mb-2 uppercase tracking-wider">Mensal</h5>
                          <div className="space-y-1 text-sm">
                            {formCareCapabilities.hasShiftComponent && (
                              <div className="flex justify-between">
                                <span className="text-slate-500">{pricingResult.shiftsPerMonth} plantões:</span>
                                <span className="text-slate-700">{formatCurrency(pricingResult.monthly.shiftsTotal)}</span>
                              </div>
                            )}
                            {pricingResult.monthly.additionalServices.map((svc) => (
                              <div key={svc.name} className="flex justify-between">
                                <span className="text-slate-500">{svc.name} x{svc.qty}:</span>
                                <span className="text-slate-700">{formatCurrency(svc.total)}</span>
                              </div>
                            ))}
                            {pricingResult.monthly.paymentFee.value > 0 && (
                              <div className="flex justify-between">
                                <span className="text-slate-500">
                                  Taxa ({pricingResult.monthly.paymentFee.rate}%):
                                </span>
                                <span className="text-slate-700">{formatCurrency(pricingResult.monthly.paymentFee.value)}</span>
                              </div>
                            )}
                            {pricingResult.monthly.discount.value > 0 && (
                              <div className="flex justify-between">
                                <span className="text-slate-500">Desconto ({pricingResult.monthly.discount.percent}%):</span>
                                <span className="text-red-600">-{formatCurrency(pricingResult.monthly.discount.value)}</span>
                              </div>
                            )}
                            <div className="flex justify-between border-t border-slate-300 pt-1 font-bold text-base">
                              <span className="text-slate-800">TOTAL MENSAL:</span>
                              <span className="text-teal-700">{formatCurrency(pricingResult.monthly.total)}</span>
                            </div>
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
                  {form.patientId && form.evaluationId ? '3. Valor Final e Detalhes' : '2. Valor e Detalhes'}
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Valor Final (R$) {pricingResult ? '- calculado' : ''}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={form.value}
                      onChange={(e) => {
                        setForm({ ...form, value: e.target.value })
                        if (pricingResult && parseFloat(e.target.value).toFixed(2) !== pricingResult.monthly.total.toFixed(2)) {
                          setValueOverridden(true)
                        } else {
                          setValueOverridden(false)
                        }
                      }}
                      required
                      className={`w-full rounded-lg border px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500 ${valueOverridden ? 'border-amber-400 bg-amber-50' : 'border-slate-300'}`}
                      placeholder="0,00"
                    />
                    {valueOverridden && pricingResult && (
                      <p className="mt-1 text-xs text-amber-600">
                        Valor alterado manualmente. Calculado: {formatCurrency(pricingResult.monthly.total)}. Sera registrado como alteracao manual.
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
                    <select
                      value={form.status}
                      onChange={(e) => setForm({ ...form, status: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                    >
                      <option value="RASCUNHO">Rascunho</option>
                      <option value="ENVIADA">Enviada</option>
                    </select>
                  </div>
                </div>

                <div className="mb-4">
                  <label className="block text-sm font-medium text-slate-700 mb-1">Descricao</label>
                  <textarea
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    rows={3}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                    placeholder="Descricao gerada automaticamente ao calcular..."
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Detalhes do Servico</label>
                  <textarea
                    value={form.serviceDetails}
                    onChange={(e) => setForm({ ...form, serviceDetails: e.target.value })}
                    rows={4}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono text-xs focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                    placeholder="Detalhes gerados automaticamente ao calcular..."
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50 transition-colors"
                >
                  {saving ? 'Salvando...' : editingProposal ? 'Atualizar' : 'Criar Proposta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={confirmDialog.open}
        title={confirmDialog.title}
        message={confirmDialog.message}
        onConfirm={confirmDialog.onConfirm}
        onCancel={() => setConfirmDialog(prev => ({ ...prev, open: false }))}
      />
    </div>
  )
}
