import type { CandidateAvailabilityDay } from '@/lib/candidate-availability'
import { validateCandidateWeeklyAvailability } from '@/lib/candidate-availability'
import { canonicalizeCityLabel } from '@/lib/city-utils'

export interface ValidationError {
  field: string
  message: string
}

function isOfficialCityLabel(value?: string | null) {
  return Boolean(canonicalizeCityLabel(value))
}

export function validateCPF(cpf: string): boolean {
  const cleaned = cpf.replace(/\D/g, '')
  if (cleaned.length !== 11) return false
  if (/^(\d)\1{10}$/.test(cleaned)) return false

  let sum = 0
  for (let i = 0; i < 9; i++) {
    sum += parseInt(cleaned.charAt(i)) * (10 - i)
  }
  let remainder = (sum * 10) % 11
  if (remainder === 10) remainder = 0
  if (remainder !== parseInt(cleaned.charAt(9))) return false

  sum = 0
  for (let i = 0; i < 10; i++) {
    sum += parseInt(cleaned.charAt(i)) * (11 - i)
  }
  remainder = (sum * 10) % 11
  if (remainder === 10) remainder = 0
  if (remainder !== parseInt(cleaned.charAt(10))) return false

  return true
}

export function normalizeCPF(value: string): string {
  return String(value || '').replace(/\D/g, '').slice(0, 11)
}

export function validatePhone(phone: string): boolean {
  const cleaned = phone.replace(/\D/g, '')
  return cleaned.length === 10 || cleaned.length === 11
}

export function normalizePhone(value: string): string {
  return String(value || '').replace(/\D/g, '').slice(0, 11)
}

export function normalizeEmail(value: string): string {
  return String(value || '').trim().toLocaleLowerCase('pt-BR')
}

export function formatCPF(value: string): string {
  const cleaned = value.replace(/\D/g, '').slice(0, 11)
  if (cleaned.length <= 3) return cleaned
  if (cleaned.length <= 6) return `${cleaned.slice(0, 3)}.${cleaned.slice(3)}`
  if (cleaned.length <= 9) return `${cleaned.slice(0, 3)}.${cleaned.slice(3, 6)}.${cleaned.slice(6)}`
  return `${cleaned.slice(0, 3)}.${cleaned.slice(3, 6)}.${cleaned.slice(6, 9)}-${cleaned.slice(9)}`
}

export function formatPhone(value: string): string {
  const cleaned = value.replace(/\D/g, '').slice(0, 11)
  if (cleaned.length <= 2) return cleaned.length ? `(${cleaned}` : ''
  if (cleaned.length <= 7) return `(${cleaned.slice(0, 2)}) ${cleaned.slice(2)}`
  if (cleaned.length <= 10) return `(${cleaned.slice(0, 2)}) ${cleaned.slice(2, 6)}-${cleaned.slice(6)}`
  return `(${cleaned.slice(0, 2)}) ${cleaned.slice(2, 7)}-${cleaned.slice(7)}`
}

export function formatZipCode(value: string): string {
  const cleaned = value.replace(/\D/g, '').slice(0, 8)
  if (cleaned.length <= 5) return cleaned
  return `${cleaned.slice(0, 5)}-${cleaned.slice(5)}`
}

export function validateZipCode(value: string): boolean {
  return value.replace(/\D/g, '').length === 8
}

export function validatePatient(data: {
  name: string
  cpf: string
  phone: string
  birthDate: string
  email?: string
}): ValidationError[] {
  const errors: ValidationError[] = []

  if (!data.name.trim()) {
    errors.push({ field: 'name', message: 'Nome é obrigatório' })
  } else if (data.name.trim().length < 3) {
    errors.push({ field: 'name', message: 'Nome deve ter pelo menos 3 caracteres' })
  }

  if (!data.cpf.trim()) {
    errors.push({ field: 'cpf', message: 'CPF é obrigatório' })
  } else if (!validateCPF(data.cpf)) {
    errors.push({ field: 'cpf', message: 'CPF inválido' })
  }

  if (data.phone.trim() && !validatePhone(data.phone)) {
    errors.push({ field: 'phone', message: 'Telefone inválido' })
  }

  if (!data.birthDate) {
    errors.push({ field: 'birthDate', message: 'Data de nascimento é obrigatória' })
  }

  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    errors.push({ field: 'email', message: 'Email inválido' })
  }

  return errors
}

export function validateProfessional(data: {
  name: string
  cpf: string
  phone: string
  email?: string
  type: string
  city?: string
}): ValidationError[] {
  const errors: ValidationError[] = []

  if (!data.name?.trim()) {
    errors.push({ field: 'name', message: 'Nome é obrigatório' })
  } else if (data.name.trim().length < 3) {
    errors.push({ field: 'name', message: 'Nome deve ter pelo menos 3 caracteres' })
  }

  if (!data.cpf?.trim()) {
    errors.push({ field: 'cpf', message: 'CPF é obrigatório' })
  } else if (!validateCPF(data.cpf)) {
    errors.push({ field: 'cpf', message: 'CPF inválido' })
  }

  if (!data.phone?.trim()) {
    errors.push({ field: 'phone', message: 'Telefone é obrigatório' })
  } else if (!validatePhone(data.phone)) {
    errors.push({ field: 'phone', message: 'Telefone inválido' })
  }

  if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    errors.push({ field: 'email', message: 'Email inválido' })
  }

  if (data.city?.trim() && !isOfficialCityLabel(data.city)) {
    errors.push({ field: 'city', message: 'Cidade inválida ou fora do padrão oficial' })
  }

  if (!data.type) {
    errors.push({ field: 'type', message: 'Tipo é obrigatório' })
  }

  return errors
}

export function validateUser(data: {
  name: string
  email: string
  password?: string
  role: string
  city?: string
  zipCode?: string
}, isEdit: boolean = false): ValidationError[] {
  const errors: ValidationError[] = []

  if (!data.name?.trim()) {
    errors.push({ field: 'name', message: 'Nome é obrigatório' })
  }

  if (!data.email?.trim()) {
    errors.push({ field: 'email', message: 'E-mail é obrigatório' })
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    errors.push({ field: 'email', message: 'E-mail inválido' })
  }

  if (!isEdit && !data.password) {
    errors.push({ field: 'password', message: 'Senha é obrigatória' })
  }
  if (data.password && data.password.length < 12) {
    errors.push({ field: 'password', message: 'Senha deve ter pelo menos 12 caracteres (incluindo maiúscula, número e símbolo)' })
  }

  if (!data.role) {
    errors.push({ field: 'role', message: 'Perfil é obrigatório' })
  }

  if (data.role === 'AVALIADOR' && !data.city?.trim()) {
    errors.push({ field: 'city', message: 'Cidade é obrigatória para avaliador' })
  }

  if (data.city?.trim() && !isOfficialCityLabel(data.city)) {
    errors.push({ field: 'city', message: 'Cidade inválida ou fora do padrão oficial' })
  }

  if (data.role === 'AVALIADOR' && !data.zipCode?.trim()) {
    errors.push({ field: 'zipCode', message: 'CEP é obrigatório para avaliador' })
  } else if (data.zipCode?.trim() && !validateZipCode(data.zipCode)) {
    errors.push({ field: 'zipCode', message: 'CEP inválido' })
  }

  return errors
}

// ─── Lead Request (formulário público de orçamento) ───

const VALID_RELATIONSHIPS = ['parente', 'proprio', 'amigo', 'poder_publico'] as const
const VALID_CONDITIONS = ['locomotion', 'post_op', 'chronic', 'dementia', 'bedridden', 'other'] as const
const VALID_CARE_TYPES = ['domiciliar', 'hospitalar'] as const
const VALID_PERIODS = ['6h', '12h', '24h', 'outro'] as const
const VALID_URGENCIES = ['normal', 'alta', 'urgente'] as const

export interface LeadRequestData {
  relationship: string
  isUrgent?: boolean
  requesterName: string
  requesterPhone: string
  requesterEmail?: string
  requesterCpf?: string
  patientCity: string
  patientAge?: number | string
  healthCondition: string
  careType: string
  desiredPeriod: string
  customPeriod?: string
  urgency: string
  notes?: string
}

export interface CandidateApplicationData {
  professionalType: string
  fullName: string
  cpf: string
  phone: string
  email: string
  professionalRegistration?: string
  city: string
  neighborhoods: string[]
  weeklyAvailability: CandidateAvailabilityDay[]
}

const VALID_CANDIDATE_PROFESSIONAL_TYPES = [
  'CUIDADOR',
  'TECNICO_ENFERMAGEM',
  'ENFERMEIRO',
  'OUTRO',
] as const

export function validateCandidateApplication(data: CandidateApplicationData): ValidationError[] {
  const errors: ValidationError[] = []

  if (!data.professionalType || !VALID_CANDIDATE_PROFESSIONAL_TYPES.includes(data.professionalType as any)) {
    errors.push({ field: 'professionalType', message: 'Selecione a área de atuação' })
  }

  if (!data.fullName?.trim()) {
    errors.push({ field: 'fullName', message: 'Nome completo é obrigatório' })
  } else if (data.fullName.trim().length < 3) {
    errors.push({ field: 'fullName', message: 'Nome deve ter pelo menos 3 caracteres' })
  }

  if (!data.cpf?.trim()) {
    errors.push({ field: 'cpf', message: 'CPF é obrigatório' })
  } else if (!validateCPF(data.cpf)) {
    errors.push({ field: 'cpf', message: 'CPF inválido' })
  }

  if (!data.phone?.trim()) {
    errors.push({ field: 'phone', message: 'Telefone é obrigatório' })
  } else if (!validatePhone(data.phone)) {
    errors.push({ field: 'phone', message: 'Telefone inválido' })
  }

  if (!data.email?.trim()) {
    errors.push({ field: 'email', message: 'Email é obrigatório' })
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    errors.push({ field: 'email', message: 'Email inválido' })
  }

  if (!data.city?.trim()) {
    errors.push({ field: 'city', message: 'Cidade é obrigatória' })
  } else if (!isOfficialCityLabel(data.city)) {
    errors.push({ field: 'city', message: 'Cidade inválida ou fora do padrão oficial' })
  }

  if (!Array.isArray(data.neighborhoods) || data.neighborhoods.length === 0) {
    errors.push({ field: 'neighborhoods', message: 'Informe pelo menos um bairro de interesse' })
  }

  const availabilityError = validateCandidateWeeklyAvailability(data.weeklyAvailability)
  if (availabilityError) {
    errors.push({ field: 'weeklyAvailability', message: availabilityError })
  }

  return errors
}

export function validateLeadRequest(data: LeadRequestData): ValidationError[] {
  const errors: ValidationError[] = []

  // Step 1
  if (!data.relationship || !VALID_RELATIONSHIPS.includes(data.relationship as any)) {
    errors.push({ field: 'relationship', message: 'Selecione sua relação com o paciente' })
  }

  // Step 2
  if (!data.requesterName?.trim()) {
    errors.push({ field: 'requesterName', message: 'Nome é obrigatório' })
  } else if (data.requesterName.trim().length < 3) {
    errors.push({ field: 'requesterName', message: 'Nome deve ter pelo menos 3 caracteres' })
  }

  if (!data.requesterPhone?.trim()) {
    errors.push({ field: 'requesterPhone', message: 'Telefone é obrigatório' })
  } else if (!validatePhone(data.requesterPhone)) {
    errors.push({ field: 'requesterPhone', message: 'Telefone inválido' })
  }

  if (data.requesterEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.requesterEmail)) {
    errors.push({ field: 'requesterEmail', message: 'Email inválido' })
  }

  if (data.requesterCpf && !validateCPF(data.requesterCpf)) {
    errors.push({ field: 'requesterCpf', message: 'CPF inválido' })
  }

  // Step 3
  if (!data.patientCity?.trim()) {
    errors.push({ field: 'patientCity', message: 'Cidade é obrigatória' })
  } else if (!isOfficialCityLabel(data.patientCity)) {
    errors.push({ field: 'patientCity', message: 'Cidade inválida ou fora do padrão oficial' })
  }

  if (data.patientAge != null && data.patientAge !== '') {
    const age = Number(data.patientAge)
    if (isNaN(age) || age < 0 || age > 150) {
      errors.push({ field: 'patientAge', message: 'Idade inválida' })
    }
  }

  // Step 4
  if (!data.healthCondition || !VALID_CONDITIONS.includes(data.healthCondition as any)) {
    errors.push({ field: 'healthCondition', message: 'Selecione a condição de saúde' })
  }

  if (!data.careType || !VALID_CARE_TYPES.includes(data.careType as any)) {
    errors.push({ field: 'careType', message: 'Selecione o tipo de cuidado' })
  }

  // Step 5
  if (!data.desiredPeriod || !VALID_PERIODS.includes(data.desiredPeriod as any)) {
    errors.push({ field: 'desiredPeriod', message: 'Selecione o período desejado' })
  }

  if (data.desiredPeriod === 'outro' && !data.customPeriod?.trim()) {
    errors.push({ field: 'customPeriod', message: 'Especifique o período desejado' })
  }

  if (!data.urgency || !VALID_URGENCIES.includes(data.urgency as any)) {
    errors.push({ field: 'urgency', message: 'Selecione a urgência' })
  }

  return errors
}

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)
}

export function formatDateBR(date: string | Date): string {
  return new Date(date).toLocaleDateString('pt-BR')
}
