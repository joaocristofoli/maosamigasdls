import {
  normalizeCandidateWeeklyAvailability,
  type CandidateAvailabilityDay,
} from '@/lib/candidate-availability'
import {
  normalizeProfessionalAvailabilitySlots,
  type ProfessionalAvailabilitySlot,
} from '@/lib/professional-availability'
import { normalizeCPF, normalizeEmail, normalizePhone } from '@/lib/validation'

export const CANDIDATE_PROFESSIONAL_TYPE_OPTIONS = [
  { value: 'CUIDADOR', label: 'Cuidador(a)' },
  { value: 'TECNICO_ENFERMAGEM', label: 'Técnico de Enfermagem' },
  { value: 'ENFERMEIRO', label: 'Enfermeiro(a)' },
  { value: 'OUTRO', label: 'Outro' },
] as const

export const CANDIDATE_STATUS_OPTIONS = [
  { value: 'NOVO', label: 'Novo' },
  { value: 'REPROVADO', label: 'Reprovado' },
  { value: 'QUIZ_ENVIADO', label: 'Quiz enviado' },
  { value: 'APROVADO_NO_QUIZ', label: 'Aprovado no quiz' },
  { value: 'REPROVADO_NO_QUIZ', label: 'Reprovado no quiz' },
  { value: 'EM_ENTREVISTA', label: 'Em entrevista' },
  { value: 'APROVADO_NA_ENTREVISTA', label: 'Aprovado na entrevista' },
  { value: 'ASSINANDO_CONTRATO', label: 'Assinando contrato' },
  { value: 'CONTRATO_ASSINADO', label: 'Contrato assinado' },
  { value: 'CONVERTIDO_EM_PROFISSIONAL', label: 'Convertido em profissional' },
  { value: 'ARQUIVADO', label: 'Arquivado' },
] as const

export const CANDIDATE_PROFESSIONAL_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  CANDIDATE_PROFESSIONAL_TYPE_OPTIONS.map((option) => [option.value, option.label])
)

export const CANDIDATE_STATUS_LABELS: Record<string, string> = Object.fromEntries(
  CANDIDATE_STATUS_OPTIONS.map((option) => [option.value, option.label])
)

export const CANDIDATE_TYPE_COLORS: Record<string, string> = {
  CUIDADOR: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  TECNICO_ENFERMAGEM: 'bg-purple-50 text-purple-700 ring-1 ring-purple-200',
  ENFERMEIRO: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200',
  OUTRO: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200',
}

export const CANDIDATE_STATUS_COLORS: Record<string, string> = {
  NOVO: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  REPROVADO: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
  QUIZ_ENVIADO: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200',
  APROVADO_NO_QUIZ: 'bg-cyan-50 text-cyan-700 ring-1 ring-cyan-200',
  REPROVADO_NO_QUIZ: 'bg-orange-50 text-orange-700 ring-1 ring-orange-200',
  EM_ENTREVISTA: 'bg-violet-50 text-violet-700 ring-1 ring-violet-200',
  APROVADO_NA_ENTREVISTA: 'bg-teal-50 text-teal-700 ring-1 ring-teal-200',
  ASSINANDO_CONTRATO: 'bg-violet-50 text-violet-700 ring-1 ring-violet-200',
  CONTRATO_ASSINADO: 'bg-teal-50 text-teal-700 ring-1 ring-teal-200',
  CONVERTIDO_EM_PROFISSIONAL: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200',
  ARQUIVADO: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200',
}

export const CANDIDATE_SOURCE_LABELS: Record<string, string> = {
  SITE_PUBLICO: 'Site público',
}

export interface CandidateRecordLike {
  id?: number | string
  fullName?: string
  professionalType?: string
  cpf?: string
  phone?: string
  email?: string
  professionalRegistration?: string | null
  city?: string
  neighborhoods?: string | string[] | null
  weeklyAvailability?: string | CandidateAvailabilityDay[] | null
  preferredHours?: string | ProfessionalAvailabilitySlot[] | null
  avoidHours?: string | ProfessionalAvailabilitySlot[] | null
  unavailableDates?: string | string[] | null
  status?: string
  source?: string
  notes?: string | null
  interviewDate?: string | Date | null
  interviewNotes?: string | null
  createdAt?: string | Date
  updatedAt?: string | Date
}

export interface SerializedCandidate {
  id?: number | string
  fullName: string
  professionalType: string
  cpf: string
  phone: string
  email: string
  professionalRegistration: string | null
  city: string
  neighborhoods: string
  neighborhoodsList: string[]
  weeklyAvailability: CandidateAvailabilityDay[]
  preferredHours: ProfessionalAvailabilitySlot[]
  avoidHours: ProfessionalAvailabilitySlot[]
  unavailableDates: string[]
  status: string
  source: string
  notes: string | null
  interviewDate?: string | Date | null
  interviewNotes: string | null
  createdAt?: string | Date
  updatedAt?: string | Date
}

export interface IdentityComparable {
  id?: number | string
  cpf?: string | null
  phone?: string | null
  email?: string | null
}

export interface IdentityConflict {
  field: 'cpf' | 'phone' | 'email'
  recordId?: number | string
}

function parseNeighborhoods(raw: string | string[] | null | undefined) {
  if (Array.isArray(raw)) {
    return normalizeNeighborhoodsInput(raw)
  }

  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return normalizeNeighborhoodsInput(parsed)
      }
    } catch {
      return normalizeNeighborhoodsInput(raw.split(','))
    }
  }

  return []
}

function parseUnavailableDates(raw: string | string[] | null | undefined) {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item || '').trim()).filter(Boolean).sort()
  }

  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return parsed.map((item) => String(item || '').trim()).filter(Boolean).sort()
      }
    } catch {
      return raw.split(',').map((item) => item.trim()).filter(Boolean).sort()
    }
  }

  return []
}

export function normalizeNeighborhoodsInput(
  raw: string[] | string | null | undefined
) {
  const values = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : []

  const seen = new Set<string>()
  const result: string[] = []

  for (const item of values) {
    const trimmed = String(item || '').trim()
    const normalized = trimmed.toLocaleLowerCase('pt-BR')
    if (!trimmed || seen.has(normalized)) continue
    seen.add(normalized)
    result.push(trimmed)
  }

  return result
}

export function serializeCandidateNeighborhoods(
  raw: string[] | string | null | undefined
) {
  return JSON.stringify(normalizeNeighborhoodsInput(raw))
}

export function serializeCandidate(candidate: CandidateRecordLike): SerializedCandidate {
  const neighborhoodsList = parseNeighborhoods(candidate.neighborhoods)

  return {
    id: candidate.id,
    fullName: candidate.fullName || '',
    professionalType: candidate.professionalType || '',
    cpf: candidate.cpf || '',
    phone: candidate.phone || '',
    email: candidate.email || '',
    professionalRegistration: candidate.professionalRegistration || null,
    city: candidate.city || '',
    neighborhoods: serializeCandidateNeighborhoods(neighborhoodsList),
    neighborhoodsList,
    weeklyAvailability: normalizeCandidateWeeklyAvailability(candidate.weeklyAvailability),
    preferredHours: normalizeProfessionalAvailabilitySlots(candidate.preferredHours),
    avoidHours: normalizeProfessionalAvailabilitySlots(candidate.avoidHours),
    unavailableDates: parseUnavailableDates(candidate.unavailableDates),
    status: candidate.status || 'NOVO',
    source: candidate.source || 'SITE_PUBLICO',
    notes: candidate.notes || null,
    interviewDate: candidate.interviewDate || null,
    interviewNotes: candidate.interviewNotes || null,
    createdAt: candidate.createdAt,
    updatedAt: candidate.updatedAt,
  }
}

export function findIdentityConflict(
  records: IdentityComparable[],
  target: IdentityComparable,
  options?: { excludeId?: number | string | null }
): IdentityConflict | null {
  const targetCpf = normalizeCPF(target.cpf || '')
  const targetPhone = normalizePhone(target.phone || '')
  const targetEmail = normalizeEmail(target.email || '')

  if (!targetCpf && !targetPhone && !targetEmail) {
    return null
  }

  for (const record of records) {
    if (options?.excludeId != null && String(record.id) === String(options.excludeId)) {
      continue
    }

    if (targetCpf && normalizeCPF(record.cpf || '') === targetCpf) {
      return { field: 'cpf', recordId: record.id }
    }

    if (targetPhone && normalizePhone(record.phone || '') === targetPhone) {
      return { field: 'phone', recordId: record.id }
    }

    if (targetEmail && normalizeEmail(record.email || '') === targetEmail) {
      return { field: 'email', recordId: record.id }
    }
  }

  return null
}
