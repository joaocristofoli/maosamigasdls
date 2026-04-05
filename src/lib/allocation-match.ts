import { type CarePlanSnapshot } from '@/lib/care-plan'
import {
  compareCityLabels,
  formatPatientCityLabel,
  parseAssignedCityValues,
} from '@/lib/city-utils'
import {
  normalizeProfessionalAvailabilitySlots,
  slotsCoverTimeRange,
  slotsOverlapTimeRange,
  summarizeProfessionalAvailabilitySlots,
} from '@/lib/professional-availability'

export type AvailabilityPriority = 'preferred' | 'available' | 'avoid' | 'blocked'

export interface AvailabilityPriorityResult {
  priority: AvailabilityPriority
  preferred: boolean
  available: boolean
  avoid: boolean
  unavailableDate: boolean
  outsideWindow: boolean
  missingWeeklyWindows: boolean
  preferredDescriptions: string[]
  availableDescriptions: string[]
  avoidDescriptions: string[]
  preferredPartial: boolean
  availablePartial: boolean
  avoidPartial: boolean
}

interface PatientCityLike {
  city?: string | null
  state?: string | null
}

interface PatientExceptionsLike {
  excludeDates?: string | null
}

interface ProfessionalCoverageLike {
  city?: string | null
  acceptedCities?: string[] | string | null
  acceptedCitiesList?: string[] | null
  preferredHours?: string | null
  availableHours?: string | null
  avoidHours?: string | null
  unavailableDates?: string | null
}

function parseJsonArray(raw: string | null | undefined) {
  if (!raw) return [] as string[]
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.map((value) => String(value || '').trim()).filter(Boolean) : []
  } catch {
    return []
  }
}

function normalizeStringList(values: string[]) {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean))).sort()
}

export function getPatientCityLabel(patient: PatientCityLike | null | undefined) {
  return formatPatientCityLabel(patient?.city, patient?.state)
}

export function getUnifiedPatientExcludedDates(
  snapshot: CarePlanSnapshot | null | undefined,
  patient: PatientExceptionsLike | null | undefined,
) {
  const legacyDates = parseJsonArray(patient?.excludeDates)
  const yearlyDates = snapshot?.yearlyExceptions || []
  return normalizeStringList([...legacyDates, ...yearlyDates])
}

export function isPatientDateExcluded(
  snapshot: CarePlanSnapshot | null | undefined,
  patient: PatientExceptionsLike | null | undefined,
  dateStr: string,
) {
  if (!dateStr) return false
  const explicitDates = getUnifiedPatientExcludedDates(snapshot, patient)
  if (explicitDates.includes(dateStr)) return true

  const dayOfMonth = Number(dateStr.split('-')[2] || 0)
  if (dayOfMonth > 0 && snapshot?.monthlyExceptions?.includes(dayOfMonth)) {
    return true
  }

  return false
}

export function getProfessionalCoveredCities(professional: ProfessionalCoverageLike | null | undefined) {
  const cities = Array.isArray(professional?.acceptedCitiesList)
    ? professional.acceptedCitiesList
    : Array.isArray(professional?.acceptedCities)
      ? professional?.acceptedCities
      : parseAssignedCityValues(professional?.acceptedCities)

  if (professional?.city) {
    cities.unshift(professional.city)
  }

  return normalizeStringList(parseAssignedCityValues(cities))
}

export function professionalMatchesPatientCity(
  professional: ProfessionalCoverageLike | null | undefined,
  patientCityLabel: string,
) {
  if (!patientCityLabel) return true
  const coveredCities = getProfessionalCoveredCities(professional)
  if (coveredCities.length === 0) return false
  return coveredCities.some((cityLabel) => compareCityLabels(cityLabel, patientCityLabel))
}

function getSlotDescriptions(
  raw: string | null | undefined,
  dayOfWeek: number,
) {
  return summarizeProfessionalAvailabilitySlots(raw, dayOfWeek)
}

export function getAvailabilityPriorityResult(
  professional: ProfessionalCoverageLike,
  date: string,
  dayOfWeek: number,
  startTime: string,
  endTime: string,
): AvailabilityPriorityResult {
  const unavailableDates = parseJsonArray(professional.unavailableDates)
  const unavailableDate = unavailableDates.includes(date)

  const preferredDescriptions = getSlotDescriptions(professional.preferredHours, dayOfWeek)
  const availableDescriptions = getSlotDescriptions(professional.availableHours, dayOfWeek)
  const avoidDescriptions = getSlotDescriptions(professional.avoidHours, dayOfWeek)

  const preferred = Boolean(
    professional.preferredHours
      && slotsCoverTimeRange(professional.preferredHours, dayOfWeek, startTime, endTime),
  )
  const available = Boolean(
    professional.availableHours
      && slotsCoverTimeRange(professional.availableHours, dayOfWeek, startTime, endTime),
  )
  const avoid = Boolean(
    professional.avoidHours
      && slotsCoverTimeRange(professional.avoidHours, dayOfWeek, startTime, endTime),
  )

  const preferredPartial = Boolean(
    professional.preferredHours
      && !preferred
      && slotsOverlapTimeRange(professional.preferredHours, dayOfWeek, startTime, endTime),
  )
  const availablePartial = Boolean(
    professional.availableHours
      && !available
      && slotsOverlapTimeRange(professional.availableHours, dayOfWeek, startTime, endTime),
  )
  const avoidPartial = Boolean(
    professional.avoidHours
      && !avoid
      && slotsOverlapTimeRange(professional.avoidHours, dayOfWeek, startTime, endTime),
  )

  const hasWeeklyWindows =
    normalizeProfessionalAvailabilitySlots(professional.preferredHours).length > 0
    || normalizeProfessionalAvailabilitySlots(professional.availableHours).length > 0
    || normalizeProfessionalAvailabilitySlots(professional.avoidHours).length > 0

  if (unavailableDate) {
    return {
      priority: 'blocked',
      preferred,
      available,
      avoid,
      unavailableDate: true,
      outsideWindow: false,
      missingWeeklyWindows: false,
      preferredDescriptions,
      availableDescriptions,
      avoidDescriptions,
      preferredPartial,
      availablePartial,
      avoidPartial,
    }
  }

  if (preferred) {
    return {
      priority: 'preferred',
      preferred: true,
      available,
      avoid,
      unavailableDate: false,
      outsideWindow: false,
      missingWeeklyWindows: false,
      preferredDescriptions,
      availableDescriptions,
      avoidDescriptions,
      preferredPartial,
      availablePartial,
      avoidPartial,
    }
  }

  if (avoid) {
    return {
      priority: 'avoid',
      preferred: false,
      available,
      avoid: true,
      unavailableDate: false,
      outsideWindow: false,
      missingWeeklyWindows: false,
      preferredDescriptions,
      availableDescriptions,
      avoidDescriptions,
      preferredPartial,
      availablePartial,
      avoidPartial,
    }
  }

  if (available) {
    return {
      priority: 'available',
      preferred: false,
      available: true,
      avoid,
      unavailableDate: false,
      outsideWindow: false,
      missingWeeklyWindows: false,
      preferredDescriptions,
      availableDescriptions,
      avoidDescriptions,
      preferredPartial,
      availablePartial,
      avoidPartial,
    }
  }

  return {
    priority: 'blocked',
    preferred: false,
    available: false,
    avoid: false,
    unavailableDate: false,
    outsideWindow: hasWeeklyWindows,
    missingWeeklyWindows: !hasWeeklyWindows,
    preferredDescriptions,
    availableDescriptions,
    avoidDescriptions,
    preferredPartial,
    availablePartial,
    avoidPartial,
  }
}

export function availabilityPriorityOrder(priority: AvailabilityPriority) {
  switch (priority) {
    case 'preferred':
      return 0
    case 'available':
      return 1
    case 'avoid':
      return 2
    default:
      return 3
  }
}
