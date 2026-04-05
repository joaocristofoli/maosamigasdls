import { resolvePatientContacts } from '@/lib/patient-contact-utils'
import { buildCarePlanSnapshot } from '@/lib/care-plan'
import {
  CARE_TYPE,
  careTypeLabel,
  normalizeCareType,
  normalizeServiceSelections,
  splitSelectionsByCategory,
  type ServiceSelection,
} from '@/lib/service-catalog'
import { deriveScheduleMetrics, type ScheduleDay } from '@/lib/schedule-utils'

type JsonRecord = Record<string, unknown>

export interface ProposalTemplatePatientContact {
  name: string | null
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

export interface ProposalTemplatePatient {
  name: string | null
  cpf: string | null
  phone: string | null
  email: string | null
  address: string | null
  neighborhood: string | null
  city: string | null
  state: string | null
  emergencyContact: string | null
  emergencyPhone: string | null
  contacts: ProposalTemplatePatientContact[]
}

export interface ProposalTemplateProposal {
  value: number
  description: string | null
  serviceDetails: string | null
  status: string
  createdAt: Date | string
  careType: string | null
  pricingBreakdown: string | null
  paymentMethod: string | null
  paymentPeriod: string | null
  contractType: string | null
  discount: number | null
  selectedServices: string | null
  startDate: string | null
  endDate: string | null
}

export interface ProposalTemplateEvaluation {
  serviceType: string
  frequency: string
  shift: string
  clinicalCondition: string
  medications: string | null
  mobility: string
  specialNeeds: string
  createdAt: Date
  recommendedProfType: string | null
  riskLevel: string | null
  discovery: string | null
  personalData: string | null
  diagnoses: string | null
  medicationsJson: string | null
  abemid: string | null
  contractClauses: string | null
  careNeeds: string | null
  careSchedule: string | null
  matchPreferences: string | null
}

export interface BuildProposalTemplateContentInput {
  templateContent: string
  patient: ProposalTemplatePatient
  proposal: ProposalTemplateProposal
  evaluation: ProposalTemplateEvaluation | null
}

interface PricingBreakdownServiceLine {
  name?: string
  qty?: number
  unitValue?: number
  total?: number
  durationHours?: number | null
}

interface PricingBreakdown {
  perShift?: {
    total?: number
    baseValue?: number
    hourFactor?: number
    margin?: number
    iss?: number
  }
  monthly?: {
    additionalServices?: PricingBreakdownServiceLine[]
    servicesTotal?: number
    paymentFee?: {
      rate?: number
      value?: number
    }
    discount?: {
      percent?: number
      value?: number
    }
  }
  shiftsPerMonth?: number
}

const proposalStatusLabels: Record<string, string> = {
  RASCUNHO: 'Rascunho',
  ENVIADA: 'Enviada',
  ACEITA: 'Aceita',
  RECUSADA: 'Recusada',
}

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback

  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

function toNumber(value: unknown, fallback = 0) {
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric : fallback
}

function humanizeToken(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return ''

  const directMap: Record<string, string> = {
    AR_AMBIENTE_NORMAL: 'ar em ambiente normal',
    ORAL_SEM_RESTRICOES: 'alimentação oral sem restrições',
    NAO_USA_MEDICAMENTOS: 'não utiliza medicações contínuas',
    PELE_INTEGRA: 'pele íntegra',
    CONTINENTE_VAI_WC: 'continente, com ida ao banheiro',
    LUCIDO: 'lúcido',
    INDIFERENTE: 'indiferente',
    DIURNO: 'diurno',
    NOTURNO: 'noturno',
    INTEGRAL: 'integral',
  }

  if (directMap[trimmed]) return directMap[trimmed]

  if (trimmed.includes(',')) {
    return trimmed
      .split(',')
      .map((item) => humanizeToken(item))
      .filter(Boolean)
      .join(', ')
  }

  const lower = trimmed
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\bwc\b/g, 'banheiro')
    .replace(/\bavc\b/g, 'AVC')
    .replace(/\bdpoc\b/g, 'DPOC')
    .replace(/\bcpf\b/g, 'CPF')
    .replace(/\bcoren\b/g, 'COREN')

  return lower.charAt(0).toUpperCase() + lower.slice(1)
}

function asText(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function formatCurrency(value: unknown) {
  const numeric = toNumber(value)
  return numeric.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

function formatDate(value: string | Date | null | undefined) {
  if (!value) return ''
  return new Date(value).toLocaleDateString('pt-BR')
}

function formatLongDate(value: string | null | undefined) {
  if (!value) return 'Indeterminado'

  const [year, month, day] = value.split('-')
  const months = [
    'Janeiro',
    'Fevereiro',
    'Marco',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro',
  ]

  const monthIndex = toNumber(month, 1) - 1
  return `${toNumber(day, 1)} de ${months[Math.max(0, Math.min(monthIndex, 11))]} de ${year}`
}

function describeContractPeriod(startDate: string | null | undefined, endDate: string | null | undefined) {
  if (!startDate) return 'Nao definido'
  if (!endDate) return 'Indeterminado'

  const start = new Date(startDate)
  const end = new Date(endDate)
  const diffMs = end.getTime() - start.getTime()
  const diffDays = Math.round(diffMs / 86400000)

  if (diffDays <= 31) return `${diffDays} dias`

  const months = Math.round(diffDays / 30)
  if (months < 12) return `${months} meses`

  const years = Math.round(months / 12)
  return years === 1 ? '1 ano' : `${years} anos`
}

function flattenValues(record: JsonRecord) {
  return Object.values(record).flatMap((value) => {
    if (Array.isArray(value)) {
      return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    }

    if (typeof value === 'string' && value.trim()) {
      return [value.trim()]
    }

    return []
  })
}

function summarizeDiagnoses(diagnoses: JsonRecord) {
  const values = flattenValues(diagnoses).map((value) => humanizeToken(value))
  return values.length > 0 ? values.join(', ') : 'Nao informado'
}

function summarizeTruthyMap(
  data: JsonRecord,
  labels: Record<string, string>,
  separator = '; ',
  emptyValue = 'Nao informado'
) {
  const lines = Object.entries(data)
    .filter(([, value]) => Boolean(value))
    .map(([key, value]) => `${labels[key] || key}: ${humanizeToken(String(value))}`)

  return lines.length > 0 ? lines.join(separator) : emptyValue
}

function summarizeMedications(medications: JsonRecord) {
  const parts: string[] = []

  if (asText(medications.volume)) {
    parts.push(`Volume: ${asText(medications.volume)}`)
  }
  if (asText(medications.medicationList)) {
    parts.push(`Medicamentos: ${asText(medications.medicationList)}`)
  }
  if (asText(medications.allergies)) {
    parts.push(`Alergias: ${asText(medications.allergies)}`)
  }

  return parts.length > 0 ? parts.join('. ') : 'Nao informado'
}

function summarizeSchedule(days: ScheduleDay[]) {
  if (days.length === 0) return 'Nao definido'

  const labels = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sab']
  return days
    .map((day) => {
      return `${labels[day.day]} ${day.start}-${day.end}`
    })
    .join(' · ')
}

function buildServiceHoursLabel(services: ServiceSelection[]) {
  if (services.length === 0) return ''

  return services
    .map((service) => `${service.name || service.code}: ${toNumber(service.durationHours, 0)}h`)
    .join(', ')
}

function formatPaymentMethod(value: string | null | undefined) {
  const map: Record<string, string> = {
    PIX: 'PIX',
    BOLETO: 'Boleto',
    Boleto: 'Boleto',
    CARTAO_CREDITO: 'Cartao de Credito',
    Cartao: 'Cartao de Credito',
    'Cartao de Credito': 'Cartao de Credito',
  }

  return map[value || ''] || value || 'Nao definido'
}

function formatPaymentPeriod(value: string | null | undefined) {
  const map: Record<string, string> = {
    SEMANAL: 'Semanal',
    MENSAL: 'Mensal',
    Semanal: 'Semanal',
    Mensal: 'Mensal',
  }

  return map[value || ''] || value || 'Nao definido'
}

function formatContractType(value: string | null | undefined) {
  const map: Record<string, string> = {
    SEMANAL: 'Semanal',
    MENSAL: 'Mensal',
    SEMESTRAL: 'Semestral',
    ANUAL: 'Anual',
    INDETERMINADO: 'Indeterminado',
  }

  return map[value || ''] || value || 'Nao definido'
}

function formatProposalStatus(value: string | null | undefined) {
  return proposalStatusLabels[value || ''] || value || 'Nao definido'
}

function replaceToken(content: string, token: string, value: string) {
  return content.split(token).join(value)
}

function applyConditionalBlocks(content: string, context: Record<string, string>) {
  const equalsPattern = /\{\{#se\s+(\w+)\s*==\s*"([^"]+)"\s*\}\}([\s\S]*?)\{\{\/se\}\}/g
  const notEqualsPattern = /\{\{#se\s+(\w+)\s*!=\s*"([^"]+)"\s*\}\}([\s\S]*?)\{\{\/se\}\}/g

  let next = content.replace(equalsPattern, (_match, key: string, expected: string, block: string) => {
    return context[key] === expected ? block : ''
  })

  next = next.replace(notEqualsPattern, (_match, key: string, expected: string, block: string) => {
    return context[key] !== expected ? block : ''
  })

  return next
}

function buildContractedServices(
  selections: ServiceSelection[],
  pricingBreakdown: PricingBreakdown | null
) {
  const additionalServices = Array.isArray(pricingBreakdown?.monthly?.additionalServices)
    ? pricingBreakdown?.monthly?.additionalServices || []
    : []

  if (additionalServices.length > 0) {
    return additionalServices.map((service) => ({
      name: service.name || 'Servico',
      qty: Math.max(1, Math.round(toNumber(service.qty, 1))),
      unitValue: toNumber(service.unitValue, 0),
      total: toNumber(service.total, 0),
      durationHours: service.durationHours ?? null,
    }))
  }

  return selections.map((service) => {
    const qty = Math.max(1, Math.round(toNumber(service.quantity, 1)))
    const unitValue = toNumber(service.fixedValue, 0)
    return {
      name: service.name || service.code,
      qty,
      unitValue,
      total: unitValue * qty,
      durationHours: service.durationHours ?? null,
    }
  })
}

export function buildProposalTemplateContent(input: BuildProposalTemplateContentInput) {
  const { templateContent, patient, proposal, evaluation } = input

  const discovery = parseJson<JsonRecord>(evaluation?.discovery, {})
  const personalData = parseJson<JsonRecord>(evaluation?.personalData, {})
  const diagnoses = parseJson<JsonRecord>(evaluation?.diagnoses, {})
  const medications = parseJson<JsonRecord>(evaluation?.medicationsJson, {})
  const abemid = parseJson<JsonRecord>(evaluation?.abemid, {})
  const contractClauses = parseJson<JsonRecord>(evaluation?.contractClauses, {})
  const careNeeds = parseJson<JsonRecord>(evaluation?.careNeeds, {})
  const matchPreferences = parseJson<JsonRecord>(evaluation?.matchPreferences, {})
  const pricingBreakdown = parseJson<PricingBreakdown | null>(proposal.pricingBreakdown, null)

  const resolvedContacts = resolvePatientContacts(patient, patient.contacts || [])
  const selectedServices = normalizeServiceSelections(proposal.selectedServices)
  const { services } = splitSelectionsByCategory(selectedServices)
  const carePlan = buildCarePlanSnapshot(evaluation?.careNeeds, evaluation?.careSchedule)
  const shiftScheduleDays = carePlan.shiftDays
  const serviceScheduleDays = carePlan.serviceDays
  const scheduleMetrics = deriveScheduleMetrics(shiftScheduleDays)
  const careType =
    normalizeCareType(proposal.careType)
    || normalizeCareType(careNeeds.careType)
    || CARE_TYPE.PLANTAO
  const contractedServices = buildContractedServices(selectedServices, pricingBreakdown)

  const recommendedProfessionalLabel =
    evaluation?.recommendedProfType === 'ENFERMEIRO'
      ? 'Enfermeiro'
      : evaluation?.recommendedProfType === 'TECNICO_ENFERMAGEM'
      ? 'Tecnico de Enfermagem'
      : 'Cuidador'

  const shiftLabel = shiftScheduleDays.length > 0
    ? scheduleMetrics.shiftTypeLabel
    : careNeeds.shiftType === 'NOTURNO'
    ? 'Noturno'
    : careNeeds.shiftType === 'INTEGRAL'
    ? 'Integral (24h)'
    : 'Diurno'

  const preferredGender =
    matchPreferences.preferredGender === 'M'
      ? 'Masculino'
      : matchPreferences.preferredGender === 'F'
      ? 'Feminino'
      : 'Indiferente'

  const fallbackFrequency = careType === CARE_TYPE.SERVICO
    ? `${Math.max(contractedServices.reduce((sum, service) => sum + service.qty, 0), 1)} serviço(s) por mês`
    : `${Math.max(toNumber(pricingBreakdown?.shiftsPerMonth, shiftScheduleDays.length), 1)} plantão(ões) por mês`

  const serviceLabel = careType === CARE_TYPE.SERVICO
    ? contractedServices.map((service) => service.name).filter(Boolean).join(', ') || 'Serviço domiciliar'
    : careType === CARE_TYPE.HIBRIDO
    ? 'Atendimento híbrido'
    : 'Plantão domiciliar'

  const hoursPerDayLabel = careType === CARE_TYPE.SERVICO
    ? buildServiceHoursLabel(services)
    : String(
        shiftScheduleDays.length > 0
          ? scheduleMetrics.hoursPerDay
          : toNumber(careNeeds.hoursPerDay, 0)
      )
  const scheduleSummary = careType === CARE_TYPE.HIBRIDO
    ? `Plantões: ${summarizeSchedule(shiftScheduleDays)} | Serviços: ${summarizeSchedule(serviceScheduleDays)}`
    : summarizeSchedule(careType === CARE_TYPE.SERVICO ? serviceScheduleDays : shiftScheduleDays)

  const contractedServicesSummary = contractedServices
    .map((service) => `${service.name} x${service.qty}: ${formatCurrency(service.total)}`)
    .join(', ') || 'Nenhum'

  const contractedServicesList = contractedServices
    .map((service) => {
      const duration = service.durationHours ? ` · duracao operacional ${service.durationHours}h` : ''
      return `- ${service.name}: ${formatCurrency(service.unitValue)} x ${service.qty} = ${formatCurrency(service.total)}${duration}`
    })
    .join('\n') || 'Nenhum'

  const contractedServicesCount = contractedServices.reduce((sum, service) => sum + service.qty, 0)

  const abemidLabels: Record<string, string> = {
    consciousness: 'Consciencia',
    breathing: 'Respiracao',
    feeding: 'Alimentacao',
    medication: 'Medicacao',
    skinIntegrity: 'Pele',
    eliminations: 'Eliminacoes',
  }

  const contractClauseLabels: Record<string, string> = {
    medicationSeparation: 'Separacao Medicamentos',
    medicationAdmin: 'Administracao',
    supplies: 'Insumos',
    meals: 'Refeicoes',
    hygieneBath: 'Higiene/Banho',
    laundry: 'Roupas',
    vitalSigns: 'Sinais Vitais',
    stimulation: 'Estimulacao',
    cleaning: 'Limpeza',
    externalAccompaniment: 'Acompanhamento Externo',
  }

  const replacements: Record<string, string> = {
    '{{nome_paciente}}': patient.name || '',
    '{{cpf_paciente}}': patient.cpf || '',
    '{{telefone_paciente}}': resolvedContacts.caseContactPhone || resolvedContacts.patientPhone || '',
    '{{email_paciente}}': resolvedContacts.caseContactEmail || resolvedContacts.patientEmail || '',
    '{{telefone_paciente_proprio}}': resolvedContacts.patientPhone || '',
    '{{email_paciente_proprio}}': resolvedContacts.patientEmail || '',
    '{{nome_contato_principal}}': resolvedContacts.caseContactName || '',
    '{{telefone_contato_principal}}': resolvedContacts.caseContactPhone || '',
    '{{email_contato_principal}}': resolvedContacts.caseContactEmail || '',
    '{{relacao_contato_principal}}': resolvedContacts.caseContactRelationship || '',
    '{{nome_responsavel_principal}}':
      resolvedContacts.primaryResponsibleName || resolvedContacts.caseContactName || patient.name || '',
    '{{telefone_responsavel_principal}}': resolvedContacts.primaryResponsiblePhone || '',
    '{{email_responsavel_principal}}': resolvedContacts.primaryResponsibleEmail || '',
    '{{relacao_responsavel_principal}}':
      resolvedContacts.primaryResponsibleRelationship || resolvedContacts.caseContactRelationship || 'Responsável',
    '{{endereco_paciente}}': patient.address || '',
    '{{bairro_paciente}}': patient.neighborhood || '',
    '{{cidade_paciente}}': patient.city || '',
    '{{estado_paciente}}': patient.state || '',
    '{{tipo_servico}}': serviceLabel,
    '{{frequencia}}': evaluation?.frequency || fallbackFrequency,
    '{{turno}}': evaluation?.shift || shiftLabel,
    '{{data_avaliacao}}': formatDate(evaluation?.createdAt),
    '{{quadro_clinico}}':
      humanizeToken(asText(discovery.triggerEvent) || evaluation?.clinicalCondition || '')
      || 'necessidades de cuidado identificadas na avaliação',
    '{{medicacoes}}': summarizeMedications(medications) || evaluation?.medications || '',
    '{{mobilidade}}': evaluation?.mobility || asText(abemid.eliminations) || '',
    '{{necessidades_especiais}}':
      summarizeTruthyMap(abemid, abemidLabels, '; ', '')
      || humanizeToken(evaluation?.specialNeeds || '')
      || 'rotina e observações registradas em avaliação',
    '{{diagnosticos}}': summarizeDiagnoses(diagnoses),
    '{{abemid}}': summarizeTruthyMap(abemid, abemidLabels),
    '{{clausulas_contrato}}': summarizeTruthyMap(contractClauses, contractClauseLabels, '\n'),
    '{{nivel_risco}}': evaluation?.riskLevel || 'Nao definido',
    '{{tipo_profissional}}': recommendedProfessionalLabel,
    '{{nome_completo_paciente}}': asText(personalData.fullName) || patient.name || '',
    '{{idade_paciente}}': asText(personalData.age) || 'idade não informada',
    '{{sexo_paciente}}': asText(personalData.sex),
    '{{rotina_diaria}}': asText(personalData.dailyRoutine),
    '{{tipo_atendimento}}':
      careType === CARE_TYPE.HIBRIDO
        ? 'Hibrido'
        : careType === CARE_TYPE.SERVICO
        ? 'Servico'
        : 'Plantao',
    '{{turno_atendimento}}': shiftLabel,
    '{{horas_dia}}': hoursPerDayLabel || '',
    '{{agenda_dias}}': scheduleSummary,
    '{{genero_cuidador}}': humanizeToken(preferredGender),
    '{{tipo_cuidado}}': careTypeLabel(careType),
    '{{valor}}': formatCurrency(proposal.value),
    '{{valor_extenso}}': `${proposal.value.toFixed(2).replace('.', ',')} reais`,
    '{{detalhes_servico}}': proposal.serviceDetails || '',
    '{{descricao_proposta}}': proposal.description || '',
    '{{metodo_pagamento}}': formatPaymentMethod(proposal.paymentMethod),
    '{{periodo_pagamento}}': formatPaymentPeriod(proposal.paymentPeriod),
    '{{tipo_contrato}}': formatContractType(proposal.contractType),
    '{{status_proposta}}': formatProposalStatus(proposal.status),
    '{{data_proposta}}': formatDate(proposal.createdAt),
    '{{titulo_proposta}}':
      careType === CARE_TYPE.HIBRIDO
        ? 'Proposta Hibrida'
        : careType === CARE_TYPE.SERVICO
        ? 'Proposta de Servico'
        : 'Proposta de Plantao',
    '{{desconto_percentual}}': proposal.discount ? `${proposal.discount}%` : 'Sem desconto',
    '{{desconto_valor}}': formatCurrency(pricingBreakdown?.monthly?.discount?.value ?? 0),
    '{{valor_plantao}}': pricingBreakdown ? formatCurrency(pricingBreakdown.perShift?.total ?? 0) : 'N/D',
    '{{plantoes_mes}}': careType === CARE_TYPE.SERVICO ? '' : String(
      toNumber(
        pricingBreakdown?.shiftsPerMonth,
        shiftScheduleDays.length > 0
          ? scheduleMetrics.shiftsPerMonth
          : toNumber(careNeeds.shiftsPerMonth, 0)
      )
    ),
    '{{valor_base_12h}}': pricingBreakdown ? formatCurrency(pricingBreakdown.perShift?.baseValue ?? 0) : 'N/D',
    '{{fator_hora}}': pricingBreakdown ? `${toNumber(pricingBreakdown.perShift?.hourFactor, 0)}%` : 'N/D',
    '{{margem}}': pricingBreakdown ? formatCurrency(pricingBreakdown.perShift?.margin ?? 0) : 'N/D',
    '{{iss}}': pricingBreakdown ? formatCurrency(pricingBreakdown.perShift?.iss ?? 0) : 'N/D',
    '{{taxa_pagamento}}': pricingBreakdown && toNumber(pricingBreakdown.monthly?.paymentFee?.value, 0) > 0
      ? `${toNumber(pricingBreakdown.monthly?.paymentFee?.rate, 0)}% (${formatCurrency(pricingBreakdown.monthly?.paymentFee?.value)})`
      : pricingBreakdown
      ? 'Isento'
      : 'N/D',
    '{{servicos_adicionais}}': contractedServicesSummary,
    '{{servicos_contratados}}': contractedServicesList,
    '{{servicos_contratados_lista}}': contractedServices.map((service) => service.name).join(', ') || 'Nenhum',
    '{{quantidade_servicos_mes}}': String(contractedServicesCount),
    '{{subtotal_servicos}}': pricingBreakdown
      ? formatCurrency(pricingBreakdown.monthly?.servicesTotal ?? 0)
      : 'N/D',
    '{{data_inicio}}': formatLongDate(proposal.startDate),
    '{{data_fim}}': formatLongDate(proposal.endDate),
    '{{periodo_contrato}}': describeContractPeriod(proposal.startDate, proposal.endDate),
  }

  let content = templateContent

  for (const [token, value] of Object.entries(replacements)) {
    content = replaceToken(content, token, value)
  }

  content = applyConditionalBlocks(content, {
    tipo_cuidado: careType,
    tipo_atendimento: careType,
  })

  return content
}
