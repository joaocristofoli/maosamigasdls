import {
  CARE_TYPE,
  normalizeCareType,
  normalizeServiceSelections,
  type ServiceSelection,
} from '@/lib/service-catalog'
import {
  calculateHoursBetween,
  countScheduleOccurrencesInRange,
  deriveScheduleMetrics,
  type ScheduleDay,
} from '@/lib/schedule-utils'

export interface ServiceScheduleDay extends ScheduleDay {
  serviceCode: string
}

export interface ParsedCareNeedsData {
  careType: string
  services: ServiceSelection[]
  additionalServices: ServiceSelection[]
  shiftType: string
  hoursPerDay: number
  shiftsPerMonth: number
  notes: string
}

export interface ParsedCareScheduleData {
  days: ScheduleDay[]
  serviceDays: ServiceScheduleDay[]
  startDate: string
  endDate: string
  isIndefinite: boolean
  monthlyExceptions: number[]
  yearlyExceptions: string[]
  notes: string
}

export interface CarePlanSnapshot {
  careType: string
  hasShiftComponent: boolean
  hasServiceComponent: boolean
  shiftDays: ScheduleDay[]
  serviceDays: ServiceScheduleDay[]
  startDate: string
  endDate: string
  isIndefinite: boolean
  monthlyExceptions: number[]
  yearlyExceptions: string[]
  notes: string
  services: ServiceSelection[]
  additionalServices: ServiceSelection[]
  shiftMetrics: ReturnType<typeof deriveScheduleMetrics>
}

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function normalizeScheduleDays(raw: unknown): ScheduleDay[] {
  if (!Array.isArray(raw)) return []

  return raw
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return null
      const slot = entry as Partial<ScheduleDay>
      const day = Number(slot.day)
      const start = typeof slot.start === 'string' ? slot.start : ''
      const end = typeof slot.end === 'string' ? slot.end : ''
      if (!Number.isInteger(day) || day < 0 || day > 6 || !start || !end) return null

      return {
        day,
        start,
        end,
        hours: Number(slot.hours || calculateHoursBetween(start, end)),
      } satisfies ScheduleDay
    })
    .filter((entry): entry is ScheduleDay => entry !== null)
    .sort((left, right) => {
      if (left.day !== right.day) return left.day - right.day
      if (left.start !== right.start) return left.start.localeCompare(right.start)
      return left.end.localeCompare(right.end)
    })
}

function normalizeServiceScheduleDays(
  raw: unknown,
  selectedServices: ServiceSelection[],
): ServiceScheduleDay[] {
  const singleServiceCode = selectedServices.length === 1 ? selectedServices[0].code : ''

  if (!Array.isArray(raw)) return []

  return raw
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return null
      const slot = entry as Partial<ServiceScheduleDay>
      const day = Number(slot.day)
      const start = typeof slot.start === 'string' ? slot.start : ''
      const end = typeof slot.end === 'string' ? slot.end : ''
      const rawCode = typeof slot.serviceCode === 'string' ? slot.serviceCode.trim() : ''
      if (!Number.isInteger(day) || day < 0 || day > 6 || !start || !end) return null

      return {
        day,
        start,
        end,
        hours: Number(slot.hours || calculateHoursBetween(start, end)),
        serviceCode: rawCode || singleServiceCode,
      } satisfies ServiceScheduleDay
    })
    .filter((entry): entry is ServiceScheduleDay => entry !== null)
    .sort((left, right) => {
      if (left.day !== right.day) return left.day - right.day
      if (left.start !== right.start) return left.start.localeCompare(right.start)
      if (left.end !== right.end) return left.end.localeCompare(right.end)
      return left.serviceCode.localeCompare(right.serviceCode)
    })
}

export function parseCareNeedsData(raw: string | null | undefined): ParsedCareNeedsData {
  const parsed = parseJson<Record<string, unknown>>(raw, {})
  const careType = normalizeCareType(parsed.careType) || ''

  return {
    careType,
    services: normalizeServiceSelections(parsed.services),
    additionalServices: normalizeServiceSelections(parsed.additionalServices),
    shiftType: typeof parsed.shiftType === 'string' ? parsed.shiftType : '',
    hoursPerDay: Number(parsed.hoursPerDay || 0),
    shiftsPerMonth: Number(parsed.shiftsPerMonth || 0),
    notes: typeof parsed.notes === 'string' ? parsed.notes : '',
  }
}

export function parseCareScheduleData(
  raw: string | null | undefined,
  careTypeRaw?: unknown,
  selectedServices: ServiceSelection[] = [],
): ParsedCareScheduleData {
  const parsed = parseJson<Record<string, unknown>>(raw, {})
  const careType = normalizeCareType(careTypeRaw) || ''
  const shiftDays = normalizeScheduleDays(parsed.days)
  const explicitServiceDays = normalizeServiceScheduleDays(parsed.serviceDays, selectedServices)
  const fallbackServiceDays =
    careType === CARE_TYPE.SERVICO
      ? normalizeServiceScheduleDays(parsed.days, selectedServices)
      : []

  return {
    days: shiftDays,
    serviceDays: explicitServiceDays.length > 0 ? explicitServiceDays : fallbackServiceDays,
    startDate: typeof parsed.startDate === 'string' ? parsed.startDate : '',
    endDate: typeof parsed.endDate === 'string' ? parsed.endDate : '',
    isIndefinite: Boolean(parsed.isIndefinite),
    monthlyExceptions: Array.isArray(parsed.monthlyExceptions)
      ? parsed.monthlyExceptions.map((value) => Number(value)).filter((value) => Number.isInteger(value))
      : [],
    yearlyExceptions: Array.isArray(parsed.yearlyExceptions)
      ? parsed.yearlyExceptions.filter((value): value is string => typeof value === 'string')
      : [],
    notes: typeof parsed.notes === 'string' ? parsed.notes : '',
  }
}

export function buildCarePlanSnapshot(
  careNeedsRaw: string | null | undefined,
  careScheduleRaw: string | null | undefined,
): CarePlanSnapshot {
  const careNeeds = parseCareNeedsData(careNeedsRaw)
  const careSchedule = parseCareScheduleData(careScheduleRaw, careNeeds.careType, careNeeds.services)
  const careType = normalizeCareType(careNeeds.careType) || ''
  const hasShiftComponent = careType === CARE_TYPE.PLANTAO || careType === CARE_TYPE.HIBRIDO
  const hasServiceComponent = careType === CARE_TYPE.SERVICO || careType === CARE_TYPE.HIBRIDO
  const shiftDays = hasShiftComponent ? careSchedule.days : []
  const serviceDays = hasServiceComponent ? careSchedule.serviceDays : []

  return {
    careType,
    hasShiftComponent,
    hasServiceComponent,
    shiftDays,
    serviceDays,
    startDate: careSchedule.startDate,
    endDate: careSchedule.endDate,
    isIndefinite: careSchedule.isIndefinite,
    monthlyExceptions: careSchedule.monthlyExceptions,
    yearlyExceptions: careSchedule.yearlyExceptions,
    notes: careSchedule.notes,
    services: careNeeds.services,
    additionalServices: careNeeds.additionalServices,
    shiftMetrics: deriveScheduleMetrics(shiftDays),
  }
}

export function buildPersistedCareSchedule(
  careTypeRaw: unknown,
  schedule: {
    days?: ScheduleDay[]
    serviceDays?: ServiceScheduleDay[]
    startDate?: string
    endDate?: string
    isIndefinite?: boolean
    monthlyExceptions?: number[]
    yearlyExceptions?: string[]
    notes?: string
  },
) {
  const careType = normalizeCareType(careTypeRaw) || ''
  const shiftDays = normalizeScheduleDays(schedule.days)
  const serviceDays = normalizeServiceScheduleDays(schedule.serviceDays, [])

  return {
    days: careType === CARE_TYPE.SERVICO ? serviceDays : shiftDays,
    serviceDays: careType === CARE_TYPE.PLANTAO ? [] : serviceDays,
    startDate: schedule.startDate || '',
    endDate: schedule.endDate || '',
    isIndefinite: Boolean(schedule.isIndefinite),
    monthlyExceptions: Array.isArray(schedule.monthlyExceptions) ? schedule.monthlyExceptions : [],
    yearlyExceptions: Array.isArray(schedule.yearlyExceptions) ? schedule.yearlyExceptions : [],
    notes: schedule.notes || '',
  }
}

export function getLegacyPatientScheduleDays(
  careNeedsRaw: string | null | undefined,
  careScheduleRaw: string | null | undefined,
): ScheduleDay[] | ServiceScheduleDay[] {
  const snapshot = buildCarePlanSnapshot(careNeedsRaw, careScheduleRaw)
  if (snapshot.careType === CARE_TYPE.SERVICO) {
    return snapshot.serviceDays
  }
  return snapshot.shiftDays
}

export function getServiceOccurrencesByCodeInRange(
  serviceDays: ServiceScheduleDay[],
  startDate: string,
  endDate: string,
): Record<string, number> {
  const counts: Record<string, number> = {}
  if (!startDate || !endDate) return counts

  for (const slot of serviceDays) {
    if (!slot.serviceCode) continue
    const occurrences = countScheduleOccurrencesInRange([slot], startDate, endDate)
    if (occurrences <= 0) continue
    counts[slot.serviceCode] = (counts[slot.serviceCode] || 0) + occurrences
  }

  return counts
}
