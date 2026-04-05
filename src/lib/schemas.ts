import { z } from 'zod'
import { canonicalizeCityLabel, getCityOptionByParts, isValidCityLabel, parseAssignedCityValues } from '@/lib/city-utils'
import { candidateInterviewDataSchema } from '@/lib/candidate-interview'

// ─── Helpers ───

const cpfRegex = /^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/
const phoneRegex = /^[\d\s().-]{10,15}$/
const zipCodeRegex = /^\d{5}-?\d{3}$/

function refineCPF(cpf: string): boolean {
  const cleaned = cpf.replace(/\D/g, '')
  if (cleaned.length !== 11) return false
  if (/^(\d)\1{10}$/.test(cleaned)) return false
  let sum = 0
  for (let i = 0; i < 9; i++) sum += parseInt(cleaned.charAt(i)) * (10 - i)
  let r = (sum * 10) % 11
  if (r === 10) r = 0
  if (r !== parseInt(cleaned.charAt(9))) return false
  sum = 0
  for (let i = 0; i < 10; i++) sum += parseInt(cleaned.charAt(i)) * (11 - i)
  r = (sum * 10) % 11
  if (r === 10) r = 0
  return r === parseInt(cleaned.charAt(10))
}

// ─── Enums ───

export const UserRole = z.enum(['ADMIN', 'AVALIADOR'])
export const ProfessionalType = z.enum(['ENFERMEIRO', 'TECNICO_ENFERMAGEM', 'CUIDADOR'])
export const ProfessionalStatus = z.enum(['ATIVO', 'INATIVO'])
export const CandidateProfessionalType = z.enum(['CUIDADOR', 'TECNICO_ENFERMAGEM', 'ENFERMEIRO', 'OUTRO'])
export const CandidateStatus = z.enum([
  'NOVO',
  'REPROVADO',
  'QUIZ_ENVIADO',
  'APROVADO_NO_QUIZ',
  'REPROVADO_NO_QUIZ',
  'EM_ENTREVISTA',
  'APROVADO_NA_ENTREVISTA',
  'ASSINANDO_CONTRATO',
  'CONTRATO_ASSINADO',
  'CONVERTIDO_EM_PROFISSIONAL',
  'ARQUIVADO',
])
export const CandidateSource = z.enum(['SITE_PUBLICO'])
export const Gender = z.enum(['M', 'F'])
export const PatientStatus = z.enum([
  'LEAD', 'AVALIADO', 'PROPOSTA_ENVIADA', 'ACEITO', 'CONTRATADO', 'ALOCACAO_PENDENTE', 'ATIVO'
])
export const EvaluationStatus = z.enum(['EM_ANDAMENTO', 'CONCLUIDA'])
export const ProposalStatus = z.enum(['RASCUNHO', 'ENVIADA', 'ACEITA', 'RECUSADA'])
export const ContractStatus = z.enum(['GERADO', 'ASSINADO', 'CANCELADO'])
export const DocumentTemplateType = z.enum([
  'PROPOSTA_PACIENTE',
  'CONTRATO_AVALIADOR',
  'CONTRATO_PACIENTE',
  'CONTRATO_PROFISSIONAL_CUIDADOR',
  'CONTRATO_PROFISSIONAL_TECNICO',
  'CONTRATO_PROFISSIONAL_ENFERMEIRO',
])
export const DocumentTemplateStatus = z.enum(['RASCUNHO', 'PUBLICADO', 'ARQUIVADO'])
export const ShiftStatus = z.enum([
  'RASCUNHO',
  'AGUARDANDO_ACEITE',
  'CONFIRMADO',
  'RECUSADO',
  'NAO_REALIZADO',
  'REALIZADO',
  'REALIZADO_COM_DIVERGENCIA',
  'CANCELADO',
])
export const AcceptanceStatus = z.enum(['PENDENTE', 'ACEITO', 'RECUSADO', 'EXPIRADO'])
export const PaymentStatus = z.enum(['PENDENTE', 'PAGO', 'ATRASADO'])
export const FinancialType = z.enum(['RECEITA', 'DESPESA'])
export const LeadStatus = z.enum(['NOVO', 'VISUALIZADO', 'CONTATADO', 'CONVERTIDO', 'DESCARTADO'])
export const EvaluationCaseStatus = z.enum(['DISPONIVEL', 'ATRIBUIDO', 'EM_AVALIACAO', 'CONCLUIDO', 'CANCELADO'])
export const ServiceExecutionStatus = ShiftStatus
export const ProfessionalPayableStatus = z.enum(['PREVISTO', 'PENDENTE', 'ELEGIVEL', 'PAGO', 'VENCIDO', 'CANCELADO', 'AJUSTADO', 'CONTESTADO'])
export const ProfessionalPayableSourceType = z.enum(['SHIFT', 'SERVICE'])
export const ProfessionalPaymentBatchStatus = z.enum(['ABERTO', 'FECHADO', 'PROCESSADO', 'CANCELADO'])
export const CareTypeSchema = z.enum(['PLANTAO', 'SERVICO', 'HIBRIDO'])
export const ServiceCatalogCategorySchema = z.enum(['PLANTAO', 'SERVICO', 'SERVICO_ADICIONAL_PLANTAO'])

const patientContactSchema = z.object({
  id: z.number().int().positive().optional(),
  name: z.string().optional().or(z.literal('')).default(''),
  relationship: z.string().nullable().optional(),
  phone: z.string().nullable().optional().or(z.literal('')).default(''),
  email: z.string().nullable().optional().or(z.literal('')).default(''),
  sortOrder: z.number().int().nullable().optional(),
  isPatient: z.boolean().optional(),
  isResponsible: z.boolean().optional(),
  isPrimaryOperational: z.boolean().optional(),
  isPrimaryResponsible: z.boolean().optional(),
  isCommercialContact: z.boolean().optional(),
})

const timeStringSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Horário inválido')

const candidateAvailabilitySlotSchema = z.object({
  start: timeStringSchema,
  end: timeStringSchema,
  overnight: z.boolean().default(false),
}).superRefine((data, ctx) => {
  if (data.start === data.end) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['end'],
      message: 'Horário inicial e final não podem ser iguais',
    })
  }

  if (!data.overnight && data.start > data.end) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['overnight'],
      message: 'Marque que a faixa atravessa a madrugada',
    })
  }

  if (data.overnight && data.start < data.end) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['overnight'],
      message: 'Faixa marcada como madrugada precisa terminar no dia seguinte',
    })
  }
})

const candidateAvailabilityDaySchema = z.object({
  day: z.number().int().min(0).max(6),
  mode: z.enum(['INDISPONIVEL', 'DIA_TODO', 'FAIXAS']),
  slots: z.array(candidateAvailabilitySlotSchema).default([]),
}).superRefine((data, ctx) => {
  if (data.mode === 'FAIXAS' && data.slots.length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['slots'],
      message: 'Informe ao menos uma faixa de horário',
    })
  }

  if (data.mode !== 'FAIXAS' && data.slots.length > 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['slots'],
      message: 'Faixas de horário só são válidas no modo por faixas',
    })
  }
})

const weeklyTimeSlotSchema = z.object({
  day: z.number().int().min(0).max(6),
  start: timeStringSchema,
  end: timeStringSchema,
  overnight: z.boolean().optional(),
})

const unavailableDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data indisponível inválida')

// ─── Patient ───

const patientSchemaBase = z.object({
  name: z.string().min(3, 'Nome deve ter pelo menos 3 caracteres'),
  cpf: z.string().regex(cpfRegex, 'CPF inválido').refine(refineCPF, 'CPF inválido (dígito verificador)'),
  phone: z.string().regex(phoneRegex, 'Telefone inválido').optional().or(z.literal('')).default(''),
  email: z.string().email('Email inválido').optional().or(z.literal('')).default(''),
  address: z.string().default(''),
  neighborhood: z.string().default(''),
  city: z.string().default(''),
  state: z.string().default(''),
  birthDate: z.string().min(1, 'Data de nascimento é obrigatória'),
  emergencyContact: z.string().default(''),
  emergencyPhone: z.string().default(''),
  status: PatientStatus.default('LEAD'),
  scheduleDays: z.string().nullable().optional(),
  excludeDates: z.string().nullable().optional(),
  scheduleNotes: z.string().nullable().optional(),
  paymentDay: z.number().int().min(1).max(31).nullable().optional(),
  paymentType: z.string().nullable().optional(),
  monthlyValue: z.number().nullable().optional(),
  contacts: z.array(patientContactSchema).optional(),
})

export const createPatientSchema = patientSchemaBase.superRefine((data, ctx) => {
  const hasCity = Boolean(data.city?.trim())
  const hasState = Boolean(data.state?.trim())

  if (hasCity || hasState) {
    if (!hasCity || !hasState) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['city'],
        message: 'Cidade e UF devem ser informadas em conjunto',
      })
      return
    }

    if (!getCityOptionByParts(data.city, data.state)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['city'],
        message: 'Cidade/UF inválida ou fora do padrão oficial',
      })
    }
  }
})

export const updatePatientSchema = patientSchemaBase.partial().superRefine((data, ctx) => {
  const hasCity = Boolean(data.city?.trim())
  const hasState = Boolean(data.state?.trim())

  if (hasCity || hasState) {
    if (!hasCity || !hasState) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['city'],
        message: 'Cidade e UF devem ser informadas em conjunto',
      })
      return
    }

    if (!getCityOptionByParts(data.city, data.state)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['city'],
        message: 'Cidade/UF inválida ou fora do padrão oficial',
      })
    }
  }
})

// ─── Professional ───

const professionalSchemaBase = z.object({
  name: z.string().min(3, 'Nome deve ter pelo menos 3 caracteres'),
  cpf: z.string().regex(cpfRegex, 'CPF inválido').refine(refineCPF, 'CPF inválido (dígito verificador)'),
  phone: z.string().regex(phoneRegex, 'Telefone inválido'),
  email: z.string().email('Email inválido').optional().or(z.literal('')).default(''),
  city: z.string().optional().or(z.literal('')).default(''),
  acceptedCities: z.array(z.string()).optional().default([]),
  type: ProfessionalType,
  gender: Gender.optional().nullable(),
  status: ProfessionalStatus.default('ATIVO'),
  notes: z.string().nullable().optional(),
  profileData: z.string().nullable().optional(),
  availableHours: z.string().nullable().optional(),
  preferredHours: z.string().nullable().optional(),
  avoidHours: z.string().nullable().optional(),
  unavailableDates: z.string().nullable().optional(),
})

export const createProfessionalSchema = professionalSchemaBase.superRefine((data, ctx) => {
  if (data.city && !isValidCityLabel(data.city)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['city'],
      message: 'Cidade deve seguir o padrão Município - UF',
    })
  }

  const normalizedAcceptedCities = parseAssignedCityValues(data.acceptedCities)
  if (normalizedAcceptedCities.length !== data.acceptedCities.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['acceptedCities'],
      message: 'Há cidades aceitas inválidas ou fora do padrão oficial',
    })
  }
})

export const updateProfessionalSchema = professionalSchemaBase.partial().superRefine((data, ctx) => {
  if (data.city && !isValidCityLabel(data.city)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['city'],
      message: 'Cidade deve seguir o padrão Município - UF',
    })
  }

  if (data.acceptedCities) {
    const normalizedAcceptedCities = parseAssignedCityValues(data.acceptedCities)
    if (normalizedAcceptedCities.length !== data.acceptedCities.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['acceptedCities'],
        message: 'Há cidades aceitas inválidas ou fora do padrão oficial',
      })
    }
  }
})

// ─── Candidate ───

export const createCandidateSchema = z.object({
  fullName: z.string().min(3, 'Nome deve ter pelo menos 3 caracteres'),
  professionalType: CandidateProfessionalType,
  cpf: z.string().regex(cpfRegex, 'CPF inválido').refine(refineCPF, 'CPF inválido (dígito verificador)'),
  phone: z.string().regex(phoneRegex, 'Telefone inválido'),
  email: z.string().email('Email inválido'),
  professionalRegistration: z.string().optional().or(z.literal('')).default(''),
  city: z.string().min(1, 'Cidade é obrigatória'),
  neighborhoods: z.array(z.string().min(1, 'Bairro inválido')).min(1, 'Informe ao menos um bairro'),
  weeklyAvailability: z.array(candidateAvailabilityDaySchema).length(7, 'Disponibilidade semanal inválida'),
  status: CandidateStatus.default('NOVO'),
  source: CandidateSource.default('SITE_PUBLICO'),
  notes: z.string().nullable().optional(),
}).superRefine((data, ctx) => {
  if (!canonicalizeCityLabel(data.city)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['city'],
      message: 'Cidade inválida ou fora do padrão oficial',
    })
  }

  const uniqueNeighborhoods = new Set(
    data.neighborhoods.map((item) => item.trim().toLocaleLowerCase('pt-BR')).filter(Boolean)
  )
  if (uniqueNeighborhoods.size !== data.neighborhoods.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['neighborhoods'],
      message: 'Há bairros repetidos na candidatura',
    })
  }

  const hasAvailableDay = data.weeklyAvailability.some((day) => day.mode !== 'INDISPONIVEL')
  if (!hasAvailableDay) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['weeklyAvailability'],
      message: 'Informe ao menos um dia disponível na semana',
    })
  }
})

export const updateCandidateSchema = z.object({
  fullName: z.string().min(3, 'Nome deve ter pelo menos 3 caracteres').optional(),
  cpf: z.string().regex(cpfRegex, 'CPF inválido').refine(refineCPF, 'CPF inválido (dígito verificador)').optional(),
  phone: z.string().regex(phoneRegex, 'Telefone inválido').optional(),
  email: z.string().email('Email inválido').optional(),
  professionalRegistration: z.string().optional().or(z.literal('')),
  weeklyAvailability: z.array(candidateAvailabilityDaySchema).length(7, 'Disponibilidade semanal inválida').optional(),
  preferredHours: z.array(weeklyTimeSlotSchema).optional(),
  avoidHours: z.array(weeklyTimeSlotSchema).optional(),
  unavailableDates: z.array(unavailableDateSchema).optional(),
  status: CandidateStatus.optional(),
  notes: z.string().nullable().optional(),
  interviewDate: z.string().optional().or(z.literal('')),
  interviewNotes: z.string().nullable().optional(),
  interviewData: candidateInterviewDataSchema.optional(),
}).refine((data) => (
  data.fullName !== undefined
  || data.cpf !== undefined
  || data.phone !== undefined
  || data.email !== undefined
  || data.professionalRegistration !== undefined
  || data.weeklyAvailability !== undefined
  || data.preferredHours !== undefined
  || data.avoidHours !== undefined
  || data.unavailableDates !== undefined
  || data.status !== undefined
  || data.notes !== undefined
  || data.interviewDate !== undefined
  || data.interviewNotes !== undefined
  || data.interviewData !== undefined
), {
  message: 'Nenhum campo para atualizar',
})

export const submitCandidateQuizSchema = z.object({
  answers: z.array(z.object({
    questionKey: z.string().min(1, 'Pergunta inválida'),
    selectedOptionKey: z.enum(['a', 'b', 'c', 'd']),
  })).length(10, 'Responda as 10 perguntas do quiz'),
})

// ─── User ───

export const strongPasswordSchema = z
  .string()
  .min(12, 'Senha deve ter pelo menos 12 caracteres')
  .superRefine((password, ctx) => {
    let hasUpper = false
    let hasLower = false
    let hasNumber = false
    let hasSymbol = false

    for (let i = 0; i < password.length; i++) {
      const char = password[i]
      if (/[A-Z]/.test(char)) hasUpper = true
      else if (/[a-z]/.test(char)) hasLower = true
      else if (/[0-9]/.test(char)) hasNumber = true
      else hasSymbol = true // anything else is a symbol
    }

    if (!hasUpper) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'A senha deve conter pelo menos uma letra maiúscula' })
    }
    if (!hasLower) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'A senha deve conter pelo menos uma letra minúscula' })
    }
    if (!hasNumber) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'A senha deve conter pelo menos um número' })
    }
    if (!hasSymbol) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'A senha deve conter pelo menos um caractere especial (!@#$%, etc.)' })
    }
  })

const userSchemaBase = z.object({
  name: z.string().min(1, 'Nome é obrigatório'),
  email: z.string().email('Email inválido'),
  password: strongPasswordSchema,
  role: UserRole,
  zipCode: z.string().regex(zipCodeRegex, 'CEP inválido').optional().or(z.literal('')).default(''),
  city: z.string().optional().or(z.literal('')).default(''),
  address: z.string().optional().or(z.literal('')).default(''),
  neighborhood: z.string().optional().or(z.literal('')).default(''),
  assignedCities: z.array(z.string()).optional().default([]),
})

export const createUserSchema = userSchemaBase.superRefine((data, ctx) => {
  if (data.city && !isValidCityLabel(data.city)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['city'],
      message: 'Cidade inválida ou fora do padrão oficial',
    })
  }

  const normalizedAssignedCities = parseAssignedCityValues(data.assignedCities)
  if (normalizedAssignedCities.length !== data.assignedCities.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['assignedCities'],
      message: 'Há cidades atribuídas inválidas ou fora do padrão oficial',
    })
  }

  if (data.role === 'AVALIADOR') {
    if (!data.city.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['city'],
        message: 'Cidade é obrigatória para usuário avaliador',
      })
    }
    if (!data.zipCode.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['zipCode'],
        message: 'CEP é obrigatório para usuário avaliador',
      })
    }
  }
})

export const updateUserSchema = userSchemaBase.partial().extend({
  password: strongPasswordSchema.optional().or(z.literal('')),
}).superRefine((data, ctx) => {
  if (data.city && !isValidCityLabel(data.city)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['city'],
      message: 'Cidade inválida ou fora do padrão oficial',
    })
  }

  if (data.assignedCities) {
    const normalizedAssignedCities = parseAssignedCityValues(data.assignedCities)
    if (normalizedAssignedCities.length !== data.assignedCities.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['assignedCities'],
        message: 'Há cidades atribuídas inválidas ou fora do padrão oficial',
      })
    }
  }
})

// ─── Lead Request ───

const leadRelationshipSchema = z.enum(['parente', 'proprio', 'amigo', 'poder_publico'])
const healthConditionSchema = z.enum(['locomotion', 'post_op', 'chronic', 'dementia', 'bedridden', 'other'])
const leadCareTypeSchema = z.enum(['domiciliar', 'hospitalar'])
const desiredPeriodSchema = z.enum(['6h', '12h', '24h', 'outro'])
const urgencySchema = z.enum(['normal', 'alta', 'urgente'])

const leadSchemaBase = z.object({
  relationship: leadRelationshipSchema,
  isUrgent: z.boolean().default(false),
  requesterName: z.string().min(1, 'Nome é obrigatório'),
  requesterPhone: z.string().min(10, 'Telefone é obrigatório'),
  requesterEmail: z.string().email('Email inválido').optional().or(z.literal('')).default(''),
  requesterCpf: z.string().optional().or(z.literal('')).default(''),
  patientCity: z.string().min(1, 'Cidade é obrigatória'),
  patientAge: z.number().int().min(0).max(150).optional(),
  healthCondition: healthConditionSchema,
  careType: leadCareTypeSchema,
  desiredPeriod: desiredPeriodSchema,
  customPeriod: z.string().optional().or(z.literal('')).default(''),
  urgency: urgencySchema,
  notes: z.string().optional().or(z.literal('')).default(''),
})

export const createLeadSchema = leadSchemaBase.superRefine((data, ctx) => {
  if (!canonicalizeCityLabel(data.patientCity)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['patientCity'],
      message: 'Cidade inválida ou fora do padrão oficial',
    })
  }
})

export const updateLeadSchema = leadSchemaBase.partial().superRefine((data, ctx) => {
  if (data.patientCity !== undefined && data.patientCity.trim() && !canonicalizeCityLabel(data.patientCity)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['patientCity'],
      message: 'Cidade inválida ou fora do padrão oficial',
    })
  }
})

// ─── Evaluation ───

export const createEvaluationSchema = z.object({
  patientId: z.number().int().positive('pacientId é obrigatório'),
  evaluatorId: z.number().int().positive().optional(),
  evaluationCaseId: z.number().int().positive().optional(),
  leadId: z.number().int().positive().optional(),
  status: EvaluationStatus.default('EM_ANDAMENTO'),
  currentStep: z.number().int().min(1).max(9).default(1),
  // Structured JSON fields — accept strings
  discovery: z.string().nullable().optional(),
  personalData: z.string().nullable().optional(),
  diagnoses: z.string().nullable().optional(),
  fallHistory: z.string().nullable().optional(),
  assistiveDevices: z.string().nullable().optional(),
  medications: z.string().nullable().optional(),
  abemid: z.string().nullable().optional(),
  katzScale: z.string().nullable().optional(),
  contractClauses: z.string().nullable().optional(),
  careNeeds: z.string().nullable().optional(),
  careSchedule: z.string().nullable().optional(),
  matchPreferences: z.string().nullable().optional(),
  // Legacy fields
  clinicalCondition: z.string().default(''),
  mobility: z.string().default(''),
  consciousness: z.string().default(''),
  feeding: z.string().default(''),
  hygiene: z.string().default(''),
  specialNeeds: z.string().default(''),
  serviceType: z.string().default(''),
  frequency: z.string().default(''),
  observations: z.string().default(''),
  recommendedProfType: z.string().nullable().optional(),
  riskLevel: z.string().nullable().optional(),
})

export const updateEvaluationSchema = createEvaluationSchema.partial()

export const updateEvaluationCaseSchema = z.object({
  assignedEvaluatorId: z.number().int().positive().nullable().optional(),
  status: EvaluationCaseStatus.optional(),
  action: z.enum(['ASSIGN_SELF']).optional(),
})

export const bootstrapEvaluationPatientSchema = z.object({
  existingPatientId: z.number().int().positive().optional(),
  leadId: z.number().int().positive().optional(),
  fullName: z.string().optional().or(z.literal('')).default(''),
  cpf: z.string().optional().or(z.literal('')).default(''),
  phone: z.string().optional().or(z.literal('')).default(''),
  address: z.string().optional().or(z.literal('')).default(''),
  emergencyContact: z.string().optional().or(z.literal('')).default(''),
  emergencyPhone: z.string().optional().or(z.literal('')).default(''),
  contacts: z.array(patientContactSchema).optional(),
}).refine(
  (data) => !!data.existingPatientId || data.fullName.trim().length >= 3,
  {
    message: 'Nome completo é obrigatório para criar um novo paciente operacional',
    path: ['fullName'],
  }
)

// ─── Proposal ───

export const createProposalSchema = z.object({
  patientId: z.number().int().positive('pacienteId é obrigatório'),
  evaluationId: z.number().int().positive('avaliacaoId é obrigatória'),
  adminId: z.number().int().positive().optional(),
  value: z.number().positive('Valor é obrigatório'),
  description: z.string().default(''),
  serviceDetails: z.string().default(''),
  status: ProposalStatus.default('RASCUNHO'),
  careType: CareTypeSchema.nullable().optional(),
  pricingBreakdown: z.string().nullable().optional(),
  paymentMethod: z.string().nullable().optional(),
  paymentPeriod: z.string().nullable().optional(),
  contractType: z.string().nullable().optional(),
  discount: z.number().nullable().optional(),
  selectedServices: z.string().nullable().optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
})

export const updateProposalSchema = createProposalSchema.partial()

// ─── Contract ───

export const createContractSchema = z.object({
  proposalId: z.number().int().positive('proposalId é obrigatório'),
  templateId: z.number().int().positive('templateId é obrigatório'),
  responsibleCpf: z.string().min(1, 'CPF do contratante é obrigatório'),
  responsibleAddress: z.string().min(1, 'Endereço do contratante é obrigatório'),
  signatureDate: z.string().min(1, 'Data de assinatura é obrigatória'),
  signatureLocation: z.string().min(1, 'Local de assinatura é obrigatório'),
})

export const updateContractSchema = z.object({
  content: z.string().optional(),
  status: ContractStatus.optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
})

export const createCandidateContractSchema = z.object({
  signatureDate: z.string().optional(),
  signatureLocation: z.string().optional(),
})

export const updateCandidateContractSchema = z.object({
  status: ContractStatus.optional(),
})

// ─── Shift ───

export const createShiftSchema = z.object({
  patientId: z.number().int().positive('pacienteId é obrigatório'),
  professionalId: z.number().int().positive('profissionalId é obrigatório'),
  date: z.string().min(1, 'Data é obrigatória'),
  startTime: z.string().min(1, 'Horário de início é obrigatório'),
  endTime: z.string().min(1, 'Horário de fim é obrigatório'),
  hours: z.number().positive().max(12, 'Máximo 12 horas por plantão'),
  status: ShiftStatus.default('RASCUNHO'),
  acceptanceStatus: AcceptanceStatus.nullable().optional(),
  notes: z.string().nullable().optional(),
  allocationType: z.string().nullable().optional(),
  payOverrideAmount: z.number().nonnegative().nullable().optional(),
  payOverrideReason: z.string().nullable().optional(),
  overridePassword: z.string().optional(),
})

export const updateShiftSchema = createShiftSchema.partial()

// ─── Financial ───

export const createFinancialSchema = z.object({
  patientId: z.number().int().positive().nullable().optional(),
  description: z.string().min(1, 'Descrição é obrigatória'),
  type: FinancialType,
  value: z.number().positive('Valor deve ser positivo'),
  date: z.string().min(1, 'Data é obrigatória'),
  category: z.string().min(1, 'Categoria é obrigatória'),
  notes: z.string().nullable().optional(),
})

export const updateFinancialSchema = createFinancialSchema.partial()

// ─── Payment ───

export const createPaymentSchema = z.object({
  patientId: z.number().int().positive('pacienteId é obrigatório'),
  dueDate: z.string().min(1, 'Data de vencimento é obrigatória'),
  value: z.number().positive('Valor deve ser positivo'),
  status: PaymentStatus.default('PENDENTE'),
  notes: z.string().nullable().optional(),
})

export const updatePaymentSchema = createPaymentSchema.partial()

// ─── Payment Generate ───

export const generatePaymentsSchema = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/, 'Formato deve ser YYYY-MM'),
  source: z.enum(['fixed', 'shifts']).default('fixed'),
})

// ─── Escalation ───

export const createEscalationSchema = z.object({
  conditionCode: z.string().min(1, 'Código da condição é obrigatório'),
  conditionName: z.string().min(1, 'Nome da condição é obrigatório'),
  category: z.string().min(1, 'Categoria é obrigatória'),
  minProfessional: ProfessionalType,
  notes: z.string().nullable().optional(),
})

export const updateEscalationSchema = createEscalationSchema.partial()

export const checkEscalationSchema = z.preprocess((input) => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return input
  }

  const payload = input as Record<string, unknown>
  if (payload.conditions === undefined && Array.isArray(payload.codes)) {
    return {
      ...payload,
      conditions: payload.codes,
    }
  }

  return payload
}, z.object({
  conditions: z.array(z.string()).min(1, 'Informe pelo menos uma condição'),
}))

// ─── Pricing ───

export const calculatePricingSchema = z.object({
  professionalType: ProfessionalType,
  hours: z.number().positive(),
  shiftsPerMonth: z.number().int().min(0),
  careType: CareTypeSchema.optional(),
  additionals: z.record(z.string(), z.boolean()).optional(),
  isNight: z.boolean().optional(),
  isWeekend: z.boolean().optional(),
  isHoliday: z.boolean().optional(),
  isHighRisk: z.boolean().optional(),
  hasSecondPatient: z.boolean().optional(),
  isWorkAccident: z.boolean().optional(),
  isAdditionalActivity: z.boolean().optional(),
  paymentMethod: z.string().optional(),
  paymentPeriod: z.string().optional(),
  contractType: z.string().optional(),
  discount: z.number().min(0).max(100).optional(),
  selectedMiniCosts: z.array(z.string()).optional(),
  includeMargin: z.boolean().optional(),
  includeLucroFixo: z.boolean().optional(),
  includeISS: z.boolean().optional(),
  includePaymentFee: z.boolean().optional(),
  additionalServices: z.array(z.object({
    code: z.string().min(1, 'Código do serviço é obrigatório'),
    quantity: z.number().int().min(1).optional(),
    durationHours: z.number().positive().nullable().optional(),
  })).optional(),
})

// ─── Service Type ───

export const createServiceTypeSchema = z.object({
  code: z.string().min(1, 'Código é obrigatório'),
  name: z.string().min(1, 'Nome é obrigatório'),
  category: ServiceCatalogCategorySchema,
  baseHours: z.number().nullable().optional(),
  defaultDurationHours: z.number().positive().nullable().optional(),
  fixedValue: z.number().nullable().optional(),
  usePricing: z.boolean().default(true),
  allowedProfessionalTypes: z.array(ProfessionalType).min(1, 'Selecione pelo menos um tipo profissional').default(['CUIDADOR', 'TECNICO_ENFERMAGEM', 'ENFERMEIRO']),
  description: z.string().nullable().optional(),
  active: z.boolean().default(true),
})

export const updateServiceTypeSchema = createServiceTypeSchema.partial()

// ─── Service Execution ───

const serviceExecutionSchemaBase = z.object({
  patientId: z.number().int().positive('pacienteId é obrigatório'),
  professionalId: z.number().int().positive('profissionalId é obrigatório'),
  serviceType: z.string().min(1, 'Tipo de serviço é obrigatório'),
  executionDate: z.string().min(1, 'Data da execução é obrigatória'),
  startTime: timeStringSchema,
  endTime: timeStringSchema,
  durationHours: z.number().positive().nullable().optional(),
  status: ServiceExecutionStatus.default('RASCUNHO'),
  acceptanceStatus: AcceptanceStatus.nullable().optional(),
  notes: z.string().nullable().optional(),
  payOverrideAmount: z.number().nonnegative().nullable().optional(),
  payOverrideReason: z.string().nullable().optional(),
})

export const createServiceExecutionSchema = serviceExecutionSchemaBase.superRefine((data, ctx) => {
  if (data.startTime === data.endTime) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['endTime'],
      message: 'Horário inicial e final não podem ser iguais',
    })
  }

  if (data.startTime > data.endTime) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['endTime'],
      message: 'Serviços operacionais não podem atravessar a madrugada',
    })
  }
})

export const updateServiceExecutionSchema = serviceExecutionSchemaBase.partial().superRefine((data, ctx) => {
  if (data.startTime && data.endTime) {
    if (data.startTime === data.endTime) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endTime'],
        message: 'Horário inicial e final não podem ser iguais',
      })
    }

    if (data.startTime > data.endTime) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endTime'],
        message: 'Serviços operacionais não podem atravessar a madrugada',
      })
    }
  }
})

// ─── Professional Payables ───

export const updateProfessionalPayableSchema = z.object({
  status: ProfessionalPayableStatus.optional(),
  amount: z.number().nonnegative().optional(),
  notes: z.string().nullable().optional(),
  paidAt: z.string().nullable().optional(),
  paymentBatchId: z.number().int().positive().nullable().optional(),
  adjustmentReason: z.string().nullable().optional(),
  cancellationReason: z.string().nullable().optional(),
  contestReason: z.string().nullable().optional(),
})

export const createProfessionalPaymentBatchSchema = z.object({
  payableIds: z.array(z.number().int().positive()).min(1, 'Selecione pelo menos um lançamento'),
  paymentDate: z.string().min(1, 'Data do pagamento é obrigatória'),
  notes: z.string().nullable().optional(),
})

export const syncProfessionalPayablesSchema = z.object({
  patientId: z.number().int().positive().optional(),
  professionalId: z.number().int().positive().optional(),
  sourceType: ProfessionalPayableSourceType.optional(),
})

// ─── Contract Template ───

export const createContractTemplateSchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório'),
  type: DocumentTemplateType.default('CONTRATO_PACIENTE'),
  status: DocumentTemplateStatus.default('PUBLICADO'),
  version: z.number().int().min(1).default(1),
  description: z.string().nullable().optional(),
  content: z.string().min(1, 'Conteúdo é obrigatório'),
})

export const updateContractTemplateSchema = createContractTemplateSchema.partial()

// ─── Invite Group ───

export const inviteGroupSchema = z.object({
  shiftIds: z.array(z.number().int().positive()).min(1, 'Selecione pelo menos um plantão'),
})

// ─── Shift Accept ───

export const shiftAcceptSchema = z.object({
  action: z.enum(['ACEITO', 'RECUSADO']),
  selectedShiftIds: z.array(z.number().int().positive()).optional(),
})

// ─── Lead Status Update ───

export const updateLeadStatusSchema = z.object({
  status: LeadStatus,
})

// ─── Pricing Update ───

const pricingObjectSchema = z.record(z.string(), z.any())
const pricingArraySchema = z.array(z.any())

export const updatePricingSchema = z.object({
  baseValues: z.union([z.string(), pricingObjectSchema]).optional(),
  additionals: z.union([z.string(), pricingObjectSchema]).optional(),
  marginConfig: z.union([z.string(), pricingObjectSchema]).optional(),
  hourlyFactors: z.union([z.string(), pricingObjectSchema]).optional(),
  paymentFees: z.union([z.string(), pricingArraySchema]).optional(),
  miniCosts: z.union([z.string(), pricingArraySchema]).optional(),
})

import { z as _z } from 'zod';

export const createFinancialRecordSchema = _z.object({
  description: _z.string(),
  amount: _z.number(),
  type: _z.enum(['RECEITA', 'DESPESA']),
  date: _z.string(),
  status: _z.enum(['PENDENTE', 'PAGO', 'ATRASADO']),
  professionalId: _z.number().int().positive().optional().nullable(),
  patientId: _z.number().int().positive().optional().nullable(),
  contractId: _z.number().int().positive().optional().nullable(),
  serviceId: _z.number().int().positive().optional().nullable()
});

export const updateFinancialRecordSchema = createFinancialRecordSchema.partial();

export const updatePayableSchema = _z.object({
  status: _z.enum(['PREVISTO', 'PENDENTE', 'ELEGIVEL', 'PAGO', 'VENCIDO', 'CANCELADO', 'AJUSTADO', 'CONTESTADO']).optional(),
  amount: _z.number().optional(),
  notes: _z.string().optional().nullable(),
  paidAt: _z.string().optional().nullable(),
  adjustmentReason: _z.string().optional().nullable(),
  cancellationReason: _z.string().optional().nullable(),
  contestReason: _z.string().optional().nullable()
});

export const syncPayablesSchema = _z.object({
  professionalId: _z.number().int().positive().optional().nullable(),
  patientId: _z.number().int().positive().optional().nullable(),
  sourceType: _z.enum(['SHIFT', 'SERVICE']).optional().nullable()
});

export const processPaymentBatchSchema = _z.object({
  payableIds: _z.array(_z.number().int().positive()),
  paymentDate: _z.string(),
  notes: _z.string().optional().nullable()
});
