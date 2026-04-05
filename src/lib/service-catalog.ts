export const CARE_TYPE = {
  PLANTAO: 'PLANTAO',
  SERVICO: 'SERVICO',
  HIBRIDO: 'HIBRIDO',
} as const

export const SERVICE_CATEGORY = {
  PLANTAO: 'PLANTAO',
  SERVICO: 'SERVICO',
  SERVICO_ADICIONAL_PLANTAO: 'SERVICO_ADICIONAL_PLANTAO',
} as const

export const PROFESSIONAL_TYPES = [
  'CUIDADOR',
  'TECNICO_ENFERMAGEM',
  'ENFERMEIRO',
] as const

export type CareType = (typeof CARE_TYPE)[keyof typeof CARE_TYPE]
export type ServiceCategory = (typeof SERVICE_CATEGORY)[keyof typeof SERVICE_CATEGORY]
export type ProfessionalType = (typeof PROFESSIONAL_TYPES)[number]

export interface ServiceSelection {
  code: string
  name?: string | null
  category?: ServiceCategory | null
  quantity?: number | null
  durationHours?: number | null
  fixedValue?: number | null
  allowedProfessionalTypes?: ProfessionalType[]
}

function positiveNumber(value: unknown): number | null {
  const numeric = Number(value)
  if (!Number.isFinite(numeric) || numeric <= 0) return null
  return Math.round(numeric * 100) / 100
}

export function normalizeCareType(raw: unknown): CareType | null {
  if (raw === CARE_TYPE.PLANTAO) return CARE_TYPE.PLANTAO
  if (raw === CARE_TYPE.SERVICO || raw === 'SERVICO_AVULSO' || raw === 'AVULSO') {
    return CARE_TYPE.SERVICO
  }
  if (raw === CARE_TYPE.HIBRIDO || raw === 'MISTO' || raw === 'MIXTO') {
    return CARE_TYPE.HIBRIDO
  }
  return null
}

export function normalizeServiceCategory(raw: unknown): ServiceCategory | null {
  if (raw === SERVICE_CATEGORY.PLANTAO) return SERVICE_CATEGORY.PLANTAO
  if (raw === SERVICE_CATEGORY.SERVICO || raw === 'SERVICO_AVULSO' || raw === 'AVULSO') {
    return SERVICE_CATEGORY.SERVICO
  }
  if (raw === SERVICE_CATEGORY.SERVICO_ADICIONAL_PLANTAO || raw === 'ADICIONAL_PLANTAO') {
    return SERVICE_CATEGORY.SERVICO_ADICIONAL_PLANTAO
  }
  return null
}

export function normalizeAllowedProfessionalTypes(raw: unknown): ProfessionalType[] {
  let parsed = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = raw.split(',').map((item) => item.trim()).filter(Boolean)
    }
  }

  if (!Array.isArray(parsed)) {
    return [...PROFESSIONAL_TYPES]
  }

  const normalized = parsed.filter(
    (item): item is ProfessionalType =>
      typeof item === 'string' && PROFESSIONAL_TYPES.includes(item as ProfessionalType)
  )

  return normalized.length > 0 ? normalized : [...PROFESSIONAL_TYPES]
}

export function normalizeServiceSelection(
  raw: unknown,
  fallbackCategory: ServiceCategory = SERVICE_CATEGORY.SERVICO
): ServiceSelection | null {
  if (!raw) return null

  if (typeof raw === 'string') {
    const code = raw.trim()
    if (!code) return null
    return {
      code,
      category: fallbackCategory,
      quantity: 1,
      durationHours: null,
      fixedValue: null,
      allowedProfessionalTypes: [...PROFESSIONAL_TYPES],
    }
  }

  if (typeof raw !== 'object') return null

  const input = raw as Record<string, unknown>
  const code = typeof input.code === 'string' ? input.code.trim() : ''
  if (!code) return null

  const category = normalizeServiceCategory(input.category) || fallbackCategory
  const quantity = Math.max(1, Math.round(Number(input.quantity || 1) || 1))

  return {
    code,
    name: typeof input.name === 'string' ? input.name.trim() || null : null,
    category,
    quantity,
    durationHours: positiveNumber(input.durationHours),
    fixedValue: input.fixedValue == null ? null : Number(input.fixedValue),
    allowedProfessionalTypes: normalizeAllowedProfessionalTypes(input.allowedProfessionalTypes),
  }
}

export function normalizeServiceSelections(
  raw: unknown,
  fallbackCategory: ServiceCategory = SERVICE_CATEGORY.SERVICO
): ServiceSelection[] {
  let parsed = raw
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = raw
    }
  }

  const array = Array.isArray(parsed) ? parsed : parsed ? [parsed] : []
  return array
    .map((item) => normalizeServiceSelection(item, fallbackCategory))
    .filter((item): item is ServiceSelection => Boolean(item))
}

export function serializeServiceSelections(selections: ServiceSelection[]) {
  return JSON.stringify(
    selections.map((selection) => ({
      code: selection.code,
      name: selection.name || null,
      category: normalizeServiceCategory(selection.category) || null,
      quantity: Math.max(1, Math.round(Number(selection.quantity || 1) || 1)),
      durationHours: positiveNumber(selection.durationHours),
      fixedValue: selection.fixedValue == null ? null : Number(selection.fixedValue),
      allowedProfessionalTypes: normalizeAllowedProfessionalTypes(selection.allowedProfessionalTypes),
    }))
  )
}

export function splitSelectionsByCategory(selections: ServiceSelection[]) {
  return {
    services: selections.filter(
      (selection) => normalizeServiceCategory(selection.category) === SERVICE_CATEGORY.SERVICO
    ),
    plantaoAdditionalServices: selections.filter(
      (selection) =>
        normalizeServiceCategory(selection.category) === SERVICE_CATEGORY.SERVICO_ADICIONAL_PLANTAO
    ),
  }
}

export function defaultDurationHoursForServiceType(serviceType: {
  category?: unknown
  defaultDurationHours?: unknown
  baseHours?: unknown
}) {
  const normalizedCategory = normalizeServiceCategory(serviceType.category)
  const explicitDefault = positiveNumber(serviceType.defaultDurationHours)
  if (explicitDefault != null) return explicitDefault

  if (normalizedCategory === SERVICE_CATEGORY.PLANTAO) {
    return positiveNumber(serviceType.baseHours) ?? 12
  }

  return positiveNumber(serviceType.baseHours) ?? 1
}

export function normalizeServiceTypeRecord<T extends Record<string, unknown>>(serviceType: T) {
  return {
    ...serviceType,
    category: normalizeServiceCategory(serviceType.category) || SERVICE_CATEGORY.SERVICO,
    allowedProfessionalTypes: normalizeAllowedProfessionalTypes(
      serviceType.allowedProfessionalTypes
    ),
    defaultDurationHours: defaultDurationHoursForServiceType(serviceType),
  }
}

export function careTypeLabel(raw: unknown) {
  const normalized = normalizeCareType(raw)
  if (normalized === CARE_TYPE.SERVICO) return 'Serviço'
  if (normalized === CARE_TYPE.HIBRIDO) return 'Híbrido'
  return 'Plantão'
}

export function serviceCategoryLabel(raw: unknown) {
  const normalized = normalizeServiceCategory(raw)
  if (normalized === SERVICE_CATEGORY.PLANTAO) return 'Plantão'
  if (normalized === SERVICE_CATEGORY.SERVICO_ADICIONAL_PLANTAO) {
    return 'Serviço Adicional de Plantão'
  }
  return 'Serviço'
}
