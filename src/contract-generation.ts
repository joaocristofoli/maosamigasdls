import { prisma } from '@/lib/prisma'
import { resolvePatientContacts } from '@/lib/patient-contact-utils'
import { syncPatientOperationalStatus } from '@/lib/patient-status'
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

function logContractGenerated(contractId: number, proposalId: number, patientId: number) {
  console.log(`[CONTRACT_GENERATED] contractId=${contractId} proposalId=${proposalId} patientId=${patientId}`)
}

function logContractStatusChange(contractId: number, fromStatus: string, toStatus: string) {
  console.log(`[CONTRACT_STATUS] contractId=${contractId} ${fromStatus} -> ${toStatus}`)
}

class ContractGenerationError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ContractGenerationError'
    this.status = status
  }
}

type JsonRecord = Record<string, unknown>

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
    'Março',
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
  const values = flattenValues(diagnoses)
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
    .map(([key, value]) => `${labels[key] || key}: ${String(value)}`)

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

  const labels = ['Domingo', 'Segunda', 'Terca', 'Quarta', 'Quinta', 'Sexta', 'Sabado']
  return days
    .map((day) => {
      const hours = day.hours > 0 ? day.hours : 0
      return `${labels[day.day]}: ${day.start}-${day.end} (${hours}h)`
    })
    .join(', ')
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
    'Cartão': 'Cartao de Credito',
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

function buildContractContent(input: {
  templateContent: string
  patient: {
    name: string
    cpf: string
    phone: string
    email: string
    address: string
    neighborhood: string
    city: string
    state: string
    emergencyContact: string
    emergencyPhone: string
    contractResponsibleCpf: string | null
    contractResponsibleAddress: string | null
    contractSignatureDate: string | null
    contractSignatureLocation: string | null
    contacts: Array<{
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
    }>
  }
  proposal: {
    value: number
    serviceDetails: string | null
    careType: string | null
    paymentMethod: string | null
    paymentPeriod: string | null
    contractType: string | null
    discount: number | null
    selectedServices: string | null
    pricingBreakdown: string | null
    startDate: string | null
    endDate: string | null
  }
  evaluation: {
    serviceType: string
    frequency: string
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
  } | null
}) {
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

  const resolvedContacts = resolvePatientContacts(patient, patient.contacts)
  const selectedServices = normalizeServiceSelections(proposal.selectedServices)
  const { services } = splitSelectionsByCategory(selectedServices)
  const carePlan = buildCarePlanSnapshot(evaluation?.careNeeds, evaluation?.careSchedule)
  const shiftScheduleDays = carePlan.shiftDays
  const serviceScheduleDays = carePlan.serviceDays
  const scheduleMetrics = deriveScheduleMetrics(shiftScheduleDays)
  const careType = normalizeCareType(proposal.careType)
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

  const signatureDate = formatLongDate(patient.contractSignatureDate)
  const signatureLocation = patient.contractSignatureLocation || ''
  const locationAndDate = signatureLocation && patient.contractSignatureDate
    ? `${signatureLocation}, ${signatureDate}`
    : signatureLocation || (patient.contractSignatureDate ? signatureDate : '')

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
    '{{nome_responsavel_principal}}': resolvedContacts.primaryResponsibleName || '',
    '{{telefone_responsavel_principal}}': resolvedContacts.primaryResponsiblePhone || '',
    '{{email_responsavel_principal}}': resolvedContacts.primaryResponsibleEmail || '',
    '{{relacao_responsavel_principal}}': resolvedContacts.primaryResponsibleRelationship || '',
    '{{endereco_paciente}}': patient.address || '',
    '{{bairro_paciente}}': patient.neighborhood || '',
    '{{cidade_paciente}}': patient.city || '',
    '{{estado_paciente}}': patient.state || '',
    '{{cpf_contratante}}': patient.contractResponsibleCpf || '',
    '{{cpf_responsavel_legal_financeiro}}': patient.contractResponsibleCpf || '',
    '{{endereco_contratante}}': patient.contractResponsibleAddress || '',
    '{{endereco_responsavel_legal_financeiro}}': patient.contractResponsibleAddress || '',
    '{{tipo_servico}}': recommendedProfessionalLabel || evaluation?.serviceType || '',
    '{{frequencia}}': evaluation?.frequency || '',
    '{{turno}}': shiftLabel,
    '{{data_avaliacao}}': formatDate(evaluation?.createdAt),
    '{{quadro_clinico}}': asText(discovery.triggerEvent) || evaluation?.clinicalCondition || '',
    '{{medicacoes}}': summarizeMedications(medications) || evaluation?.medications || '',
    '{{mobilidade}}': evaluation?.mobility || asText(abemid.eliminations) || '',
    '{{necessidades_especiais}}': summarizeTruthyMap(abemid, abemidLabels) || evaluation?.specialNeeds || '',
    '{{diagnosticos}}': summarizeDiagnoses(diagnoses),
    '{{abemid}}': summarizeTruthyMap(abemid, abemidLabels),
    '{{clausulas_contrato}}': summarizeTruthyMap(contractClauses, contractClauseLabels, '\n'),
    '{{nivel_risco}}': evaluation?.riskLevel || 'Nao definido',
    '{{tipo_profissional}}': recommendedProfessionalLabel,
    '{{nome_completo_paciente}}': asText(personalData.fullName) || patient.name || '',
    '{{idade_paciente}}': asText(personalData.age),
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
    '{{genero_cuidador}}': preferredGender,
    '{{tipo_cuidado}}': careTypeLabel(careType),
    '{{valor}}': formatCurrency(proposal.value),
    '{{valor_extenso}}': `${proposal.value.toFixed(2).replace('.', ',')} reais`,
    '{{detalhes_servico}}': proposal.serviceDetails || '',
    '{{metodo_pagamento}}': formatPaymentMethod(proposal.paymentMethod),
    '{{periodo_pagamento}}': formatPaymentPeriod(proposal.paymentPeriod),
    '{{tipo_contrato}}': formatContractType(proposal.contractType),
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
    '{{data_assinatura}}': patient.contractSignatureDate ? signatureDate : '',
    '{{local_assinatura}}': signatureLocation,
    '{{local_data_assinatura}}': locationAndDate,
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

export async function generateContractFromTemplate(proposalId: number, templateId: number) {
  const [proposal, template] = await Promise.all([
    prisma.proposal.findUnique({
      where: { id: proposalId },
      include: {
        patient: {
          include: {
            contacts: {
              orderBy: { sortOrder: 'asc' },
            },
          },
        },
        evaluation: true,
      },
    }),
    prisma.contractTemplate.findUnique({
      where: { id: templateId },
    }),
  ])

  if (!proposal) {
    throw new ContractGenerationError(404, 'Proposta nao encontrada')
  }

  if (!template) {
    throw new ContractGenerationError(404, 'Modelo de contrato nao encontrado')
  }

  if (template.type !== 'CONTRATO_PACIENTE') {
    throw new ContractGenerationError(400, 'Este template nao e do tipo contrato com o paciente')
  }

  const content = buildContractContent({
    templateContent: template.content,
    patient: proposal.patient,
    proposal,
    evaluation: proposal.evaluation
      ? {
          serviceType: proposal.evaluation.serviceType,
          frequency: proposal.evaluation.frequency,
          clinicalCondition: proposal.evaluation.clinicalCondition,
          medications: proposal.evaluation.medications,
          mobility: proposal.evaluation.mobility,
          specialNeeds: proposal.evaluation.specialNeeds,
          createdAt: proposal.evaluation.createdAt,
          recommendedProfType: proposal.evaluation.recommendedProfType,
          riskLevel: proposal.evaluation.riskLevel,
          discovery: proposal.evaluation.discovery,
          personalData: proposal.evaluation.personalData,
          diagnoses: proposal.evaluation.diagnoses,
          medicationsJson: proposal.evaluation.medications,
          abemid: proposal.evaluation.abemid,
          contractClauses: proposal.evaluation.contractClauses,
          careNeeds: proposal.evaluation.careNeeds,
          careSchedule: proposal.evaluation.careSchedule,
          matchPreferences: proposal.evaluation.matchPreferences,
        }
      : null,
  })

  const contract = await prisma.contract.create({
    data: {
      patientId: proposal.patient.id,
      proposalId: proposal.id,
      templateId: template.id,
      content,
      status: 'GERADO',
      startDate: proposal.startDate || null,
      endDate: proposal.endDate || null,
      generatedAt: new Date(),
    },
    include: {
      patient: { select: { id: true, name: true } },
      proposal: true,
      template: { select: { id: true, name: true } },
    },
  })

  logContractGenerated(contract.id, proposal.id, proposal.patient.id)
  return contract
}

export function isContractGenerationError(error: unknown): error is ContractGenerationError {
  return error instanceof ContractGenerationError
}
