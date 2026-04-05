/**
 * Regras de negócio para plantões (shifts).
 *
 * Regra de descanso CONDICIONAL:
 *   - Plantão < 12h  → descanso mínimo de 11h
 *   - Plantão = 12h  → descanso mínimo de 36h
 *
 * Usado pelas APIs de shifts e auto-assign.
 */

// Parse time string "HH:MM" to minutes since midnight
export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

// Get day of week (0=Sunday) from date string "YYYY-MM-DD"
export function getDayOfWeek(dateStr: string): number {
  const [year, month, day] = dateStr.split('-').map(Number)
  return new Date(year, month - 1, day).getDay()
}

// Convert date + time to a Date object
export function toDateTime(dateStr: string, timeStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number)
  const [hours, minutes] = timeStr.split(':').map(Number)
  return new Date(year, month - 1, day, hours, minutes)
}

// Check time overlap on same date
export function timesOverlap(
  start1: string, end1: string,
  start2: string, end2: string
): boolean {
  return timeToMinutes(start1) < timeToMinutes(end2) && timeToMinutes(start2) < timeToMinutes(end1)
}

/**
 * Calcula as horas de um plantão a partir dos horários de início e fim.
 */
export function calculateShiftHours(startTime: string, endTime: string): number {
  const diff = timeToMinutes(endTime) - timeToMinutes(startTime)
  return Math.max(0, Math.round((diff / 60) * 100) / 100)
}

/**
 * Regra de descanso condicional:
 *   - Plantão de 12h → 36h de descanso
 *   - Plantão < 12h  → 11h de descanso
 *
 * Retorna true se VIOLA a regra (descanso insuficiente).
 */
export function violatesRestRule(
  proposedDate: string,
  proposedStart: string,
  proposedEnd: string,
  proposedHours: number,
  existingDate: string,
  existingStart: string,
  existingEnd: string,
  existingHours: number
): boolean {
  const proposedStartDt = toDateTime(proposedDate, proposedStart)
  const proposedEndDt = toDateTime(proposedDate, proposedEnd)
  const existingStartDt = toDateTime(existingDate, existingStart)
  const existingEndDt = toDateTime(existingDate, existingEnd)

  // Se overlap, sempre viola
  const gapAfterExisting = proposedStartDt.getTime() - existingEndDt.getTime()
  const gapAfterProposed = existingStartDt.getTime() - proposedEndDt.getTime()

  if (gapAfterExisting < 0 && gapAfterProposed < 0) {
    return true // Overlap
  }

  // Determinar qual descanso mínimo aplicar baseado no plantão que TERMINA primeiro
  // O descanso é determinado pela duração do plantão que gerou o descanso

  // Caso 1: existente termina antes → descanso depende da duração do existente
  if (gapAfterExisting >= 0) {
    const requiredRestMs = getRequiredRestMs(existingHours)
    if (gapAfterExisting < requiredRestMs) {
      return true
    }
  }

  // Caso 2: proposto termina antes → descanso depende da duração do proposto
  if (gapAfterProposed >= 0) {
    const requiredRestMs = getRequiredRestMs(proposedHours)
    if (gapAfterProposed < requiredRestMs) {
      return true
    }
  }

  return false
}

/**
 * Retorna o tempo de descanso mínimo em milliseconds
 * baseado na duração do plantão.
 */
export function getRequiredRestMs(shiftHours: number): number {
  if (shiftHours >= 12) {
    return 36 * 60 * 60 * 1000 // 36h
  }
  return 11 * 60 * 60 * 1000 // 11h
}

/**
 * Retorna descrição legível da regra de descanso.
 */
export function getRestRuleDescription(shiftHours: number): string {
  if (shiftHours >= 12) {
    return '36 horas'
  }
  return '11 horas'
}

/**
 * Gera array de datas entre startDate e endDate (inclusive).
 */
export function generateDateRange(startDate: string, endDate: string): string[] {
  const dates: string[] = []
  const [sy, sm, sd] = startDate.split('-').map(Number)
  const [ey, em, ed] = endDate.split('-').map(Number)
  const current = new Date(sy, sm - 1, sd)
  const end = new Date(ey, em - 1, ed)

  while (current <= end) {
    const y = current.getFullYear()
    const m = String(current.getMonth() + 1).padStart(2, '0')
    const d = String(current.getDate()).padStart(2, '0')
    dates.push(`${y}-${m}-${d}`)
    current.setDate(current.getDate() + 1)
  }

  return dates
}

/**
 * Gera um token único para aceite de plantão.
 * Usa crypto.randomUUID() para segurança adequada.
 */
export function generateAcceptanceToken(): string {
  return crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '').slice(0, 8)
}

export function generateToken(): string { return require('crypto').randomUUID().replace(/-/g, '') + require('crypto').randomUUID().replace(/-/g, '').slice(0, 8); }