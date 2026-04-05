export const CANDIDATE_WEEKDAY_NAMES = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
] as const

export const CANDIDATE_DAY_MODES = ['INDISPONIVEL', 'DIA_TODO', 'FAIXAS'] as const

export type CandidateDayMode = (typeof CANDIDATE_DAY_MODES)[number]

export interface CandidateAvailabilitySlot {
  start: string
  end: string
  overnight: boolean
}

export interface CandidateAvailabilityDay {
  day: number
  mode: CandidateDayMode
  slots: CandidateAvailabilitySlot[]
}

const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/

function isTimeValid(value: string) {
  return timeRegex.test(value)
}

function normalizeSlot(raw: unknown): CandidateAvailabilitySlot | null {
  if (!raw || typeof raw !== 'object') return null

  const slot = raw as Partial<CandidateAvailabilitySlot>
  const start = typeof slot.start === 'string' ? slot.start : ''
  const end = typeof slot.end === 'string' ? slot.end : ''
  const overnight = Boolean(slot.overnight)

  if (!isTimeValid(start) || !isTimeValid(end)) return null

  return {
    start,
    end,
    overnight,
  }
}

export function createEmptyAvailabilityDay(day: number): CandidateAvailabilityDay {
  return {
    day,
    mode: 'INDISPONIVEL',
    slots: [],
  }
}

export function createDefaultWeeklyAvailability(): CandidateAvailabilityDay[] {
  return CANDIDATE_WEEKDAY_NAMES.map((_, day) => createEmptyAvailabilityDay(day))
}

export function normalizeCandidateWeeklyAvailability(
  raw: unknown
): CandidateAvailabilityDay[] {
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

  const byDay = new Map<number, CandidateAvailabilityDay>()

  for (const entry of parsed) {
    if (!entry || typeof entry !== 'object') continue

    const dayValue = Number((entry as { day?: unknown }).day)
    if (!Number.isInteger(dayValue) || dayValue < 0 || dayValue > 6) continue

    const rawMode = (entry as { mode?: unknown }).mode
    const mode = CANDIDATE_DAY_MODES.includes(rawMode as CandidateDayMode)
      ? (rawMode as CandidateDayMode)
      : 'INDISPONIVEL'

    const rawSlots = Array.isArray((entry as { slots?: unknown[] }).slots)
      ? (entry as { slots?: unknown[] }).slots || []
      : []

    const slots = rawSlots
      .map(normalizeSlot)
      .filter((slot): slot is CandidateAvailabilitySlot => Boolean(slot))

    byDay.set(dayValue, {
      day: dayValue,
      mode,
      slots: mode === 'FAIXAS' ? slots : [],
    })
  }

  return CANDIDATE_WEEKDAY_NAMES.map((_, day) => {
    const value = byDay.get(day)
    return value ? value : createEmptyAvailabilityDay(day)
  })
}

function slotLabel(slot: CandidateAvailabilitySlot) {
  return slot.overnight
    ? `${slot.start} - ${slot.end} (vira madrugada)`
    : `${slot.start} - ${slot.end}`
}

export function validateCandidateWeeklyAvailability(
  raw: unknown
): string | null {
  const weeklyAvailability = normalizeCandidateWeeklyAvailability(raw)
  let availableDays = 0

  for (const day of weeklyAvailability) {
    if (day.mode === 'INDISPONIVEL') continue

    availableDays += 1

    if (day.mode === 'DIA_TODO') continue

    if (day.slots.length === 0) {
      return `Informe ao menos uma faixa de horário para ${CANDIDATE_WEEKDAY_NAMES[day.day]}`
    }

    for (const slot of day.slots) {
      if (!isTimeValid(slot.start) || !isTimeValid(slot.end)) {
        return `Há horários inválidos em ${CANDIDATE_WEEKDAY_NAMES[day.day]}`
      }

      if (slot.start === slot.end) {
        return `Os horários em ${CANDIDATE_WEEKDAY_NAMES[day.day]} não podem ter início e fim iguais`
      }

      if (!slot.overnight && slot.start > slot.end) {
        return `A faixa ${slotLabel(slot)} em ${CANDIDATE_WEEKDAY_NAMES[day.day]} precisa marcar que atravessa a madrugada`
      }

      if (slot.overnight && slot.start < slot.end) {
        return `A faixa ${slotLabel(slot)} em ${CANDIDATE_WEEKDAY_NAMES[day.day]} está marcada como madrugada, mas termina no mesmo dia`
      }
    }
  }

  if (availableDays === 0) {
    return 'Informe pelo menos um dia disponível na semana'
  }

  return null
}

export function serializeCandidateWeeklyAvailability(raw: unknown): string {
  return JSON.stringify(normalizeCandidateWeeklyAvailability(raw))
}

export function summarizeCandidateWeeklyAvailability(raw: unknown) {
  return normalizeCandidateWeeklyAvailability(raw).map((day) => {
    if (day.mode === 'INDISPONIVEL') {
      return {
        day: day.day,
        label: CANDIDATE_WEEKDAY_NAMES[day.day],
        description: 'Indisponível',
      }
    }

    if (day.mode === 'DIA_TODO') {
      return {
        day: day.day,
        label: CANDIDATE_WEEKDAY_NAMES[day.day],
        description: 'Disponível o dia todo',
      }
    }

    return {
      day: day.day,
      label: CANDIDATE_WEEKDAY_NAMES[day.day],
      description: day.slots.map(slotLabel).join(', '),
    }
  })
}
