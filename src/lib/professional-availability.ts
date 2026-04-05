import {
  normalizeCandidateWeeklyAvailability,
  type CandidateAvailabilityDay,
} from '@/lib/candidate-availability'
import { timeToMinutes } from '@/lib/shift-rules'

export interface ProfessionalAvailabilitySlot {
  day: number
  start: string
  end: string
  overnight?: boolean
}

function isValidSlot(slot: any): slot is ProfessionalAvailabilitySlot {
  return Boolean(
    slot &&
    Number.isInteger(slot.day) &&
    slot.day >= 0 &&
    slot.day <= 6 &&
    typeof slot.start === 'string' &&
    typeof slot.end === 'string'
  )
}

export function normalizeProfessionalAvailabilitySlots(
  raw: string | ProfessionalAvailabilitySlot[] | null | undefined
): ProfessionalAvailabilitySlot[] {
  const parsed = (() => {
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw)
      } catch {
        return []
      }
    }

    return Array.isArray(raw) ? raw : []
  })()

  return parsed
    .filter(isValidSlot)
    .map((slot: ProfessionalAvailabilitySlot) => ({
      day: Number(slot.day),
      start: slot.start,
      end: slot.end,
      overnight: Boolean(slot.overnight || timeToMinutes(slot.end) <= timeToMinutes(slot.start)),
    }))
}

export function serializeProfessionalAvailabilitySlots(
  slots: ProfessionalAvailabilitySlot[]
) {
  return JSON.stringify(
    normalizeProfessionalAvailabilitySlots(slots).map((slot) => ({
      day: slot.day,
      start: slot.start,
      end: slot.end,
      overnight: Boolean(slot.overnight),
    }))
  )
}

function getSlotWindowsForQueryDay(
  slot: ProfessionalAvailabilitySlot,
  queryDay: number
) {
  const start = timeToMinutes(slot.start)
  const end = timeToMinutes(slot.end)
  const overnight = Boolean(slot.overnight || end <= start)
  const previousDay = (queryDay + 6) % 7

  if (slot.day === queryDay) {
    return [{
      start,
      end: overnight ? end + 24 * 60 : end,
    }]
  }

  if (overnight && slot.day === previousDay) {
    return [{
      start: 0,
      end,
    }]
  }

  return []
}

function toRangeEnd(startMinutes: number, endMinutes: number) {
  return endMinutes <= startMinutes ? endMinutes + 24 * 60 : endMinutes
}

export function slotCoversTimePoint(
  slots: ProfessionalAvailabilitySlot[] | string | null | undefined,
  day: number,
  minutes: number
) {
  const normalized = normalizeProfessionalAvailabilitySlots(slots as any)

  return normalized.some((slot) =>
    getSlotWindowsForQueryDay(slot, day).some((window) => minutes >= window.start && minutes <= window.end)
  )
}

export function slotsCoverTimeRange(
  slots: ProfessionalAvailabilitySlot[] | string | null | undefined,
  day: number,
  startTime: string,
  endTime: string
) {
  const normalized = normalizeProfessionalAvailabilitySlots(slots as any)
  const startMinutes = timeToMinutes(startTime)
  const endMinutes = toRangeEnd(startMinutes, timeToMinutes(endTime))

  return normalized.some((slot) =>
    getSlotWindowsForQueryDay(slot, day).some((window) => startMinutes >= window.start && endMinutes <= window.end)
  )
}

export function slotsOverlapTimeRange(
  slots: ProfessionalAvailabilitySlot[] | string | null | undefined,
  day: number,
  startTime: string,
  endTime: string
) {
  const normalized = normalizeProfessionalAvailabilitySlots(slots as any)
  const startMinutes = timeToMinutes(startTime)
  const endMinutes = toRangeEnd(startMinutes, timeToMinutes(endTime))

  return normalized.some((slot) =>
    getSlotWindowsForQueryDay(slot, day).some((window) => startMinutes < window.end && endMinutes > window.start)
  )
}

export function slotsForDay(
  slots: ProfessionalAvailabilitySlot[] | string | null | undefined,
  day: number
): ProfessionalAvailabilitySlot[] {
  return normalizeProfessionalAvailabilitySlots(slots as any).filter((slot) => {
    if (slot.day === day) return true
    return Boolean(slot.overnight) && slot.day === (day + 6) % 7
  })
}

export function summarizeProfessionalAvailabilitySlots(
  slots: ProfessionalAvailabilitySlot[] | string | null | undefined,
  day: number
) {
  return slotsForDay(slots, day).map((slot) =>
    `${slot.start}-${slot.end}${slot.overnight ? ' (madrugada)' : ''}`
  )
}

function mapCandidateDayToProfessionalSlots(day: CandidateAvailabilityDay) {
  if (day.mode === 'INDISPONIVEL') {
    return [] as ProfessionalAvailabilitySlot[]
  }

  if (day.mode === 'DIA_TODO') {
    return [{
      day: day.day,
      start: '00:00',
      end: '23:59',
      overnight: false,
    }]
  }

  return day.slots.map((slot) => ({
    day: day.day,
    start: slot.start,
    end: slot.end,
    overnight: Boolean(slot.overnight),
  }))
}

export function mapCandidateAvailabilityToProfessionalSlots(
  raw: string | CandidateAvailabilityDay[] | null | undefined
): ProfessionalAvailabilitySlot[] {
  return normalizeCandidateWeeklyAvailability(raw).flatMap(mapCandidateDayToProfessionalSlots)
}
