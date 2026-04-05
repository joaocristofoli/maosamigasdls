/**
 * UTILITÁRIO DE DERIVAÇÃO DE AGENDA — Fonte de verdade para métricas derivadas
 *
 * Deriva automaticamente hoursPerDay, shiftsPerMonth, isNight e shiftTypeLabel
 * a partir da agenda real do paciente (dias da semana + horários).
 *
 * Usado por: wizard de avaliação, proposta, contrato, alocação.
 */

export interface ScheduleDay {
  day: number      // 0=Dom, 1=Seg, ..., 6=Sáb
  start: string    // "07:00"
  end: string      // "19:00"
  hours: number    // Duração em horas
}

export interface DerivedScheduleMetrics {
  hoursPerDay: number        // Média das horas dos dias selecionados
  shiftsPerMonth: number     // Quantidade estimada de plantões/atendimentos por mês
  isNight: boolean           // Algum dia tem período noturno (18h-06h)
  shiftTypeLabel: string     // "Diurno", "Noturno", "Misto" — para exibição
  shiftType: string          // "DIURNO", "NOTURNO", "INTEGRAL" — compatibilidade legado
  totalWeeklyHours: number   // Total de horas por semana
  selectedDaysCount: number  // Quantidade de dias únicos com atendimento
  slotsPerWeek: number       // Quantidade total de faixas/slots na semana
}

function parseIsoDateToUtc(dateIso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])

  const parsed = new Date(Date.UTC(year, month - 1, day))
  if (Number.isNaN(parsed.getTime())) return null
  return parsed
}

/**
 * Calcula horas entre dois horários no formato "HH:MM".
 * Suporta horários que cruzam meia-noite (ex: 18:00 até 06:00 = 12h).
 */
export function calculateHoursBetween(start: string, end: string): number {
  const [sh, sm] = start.split(':').map(Number)
  const [eh, em] = end.split(':').map(Number)

  const startMinutes = sh * 60 + sm
  const endMinutes = eh * 60 + em

  let diff = endMinutes - startMinutes
  if (diff <= 0) {
    // Cruza meia-noite (ex: 18:00 → 06:00)
    diff += 24 * 60
  }

  return Math.round((diff / 60) * 100) / 100
}

/**
 * Determina se um horário está no período noturno (18h-06h).
 */
function isNightShift(start: string, end: string): boolean {
  const startHour = parseInt(start.split(':')[0], 10)
  const endHour = parseInt(end.split(':')[0], 10)

  // Noturno se: começa >= 18h, ou começa < 6h, ou termina <= 6h com cruzamento de meia-noite
  if (startHour >= 18) return true
  if (startHour < 6) return true
  if (endHour <= 6 && endHour > 0 && startHour > endHour) return true

  return false
}

/**
 * Deriva métricas de agenda a partir dos dias selecionados.
 *
 * @param days Array de dias com horários (da agenda real)
 * @returns Métricas derivadas compatíveis com o sistema legado
 */
export function deriveScheduleMetrics(days: ScheduleDay[]): DerivedScheduleMetrics {
  // Defaults seguros quando não há agenda
  if (!days || days.length === 0) {
    return {
      hoursPerDay: 12,
      shiftsPerMonth: 20,
      isNight: false,
      shiftTypeLabel: 'Diurno',
      shiftType: 'DIURNO',
      totalWeeklyHours: 0,
      selectedDaysCount: 0,
      slotsPerWeek: 0,
    }
  }

  // Recalcular horas reais de cada dia
  const daysWithRealHours = days.map(d => ({
    ...d,
    hours: d.hours > 0 ? d.hours : calculateHoursBetween(d.start, d.end),
  }))

  const groupedByDay = new Map<number, { hours: number; isNight: boolean }>()
  for (const day of daysWithRealHours) {
    const current = groupedByDay.get(day.day) || { hours: 0, isNight: false }
    groupedByDay.set(day.day, {
      hours: current.hours + day.hours,
      isNight: current.isNight || isNightShift(day.start, day.end),
    })
  }

  const dayGroups = Array.from(groupedByDay.values())
  const selectedDaysCount = dayGroups.length
  const slotsPerWeek = daysWithRealHours.length

  // Média de horas por dia útil de atendimento
  const totalHours = dayGroups.reduce((sum, d) => sum + d.hours, 0)
  const hoursPerDay = Math.round(totalHours / Math.max(1, selectedDaysCount))

  // Plantões por mês: dias por semana × 4.33 (média de semanas por mês)
  const shiftsPerMonth = Math.round(selectedDaysCount * 4.33)

  // Total semanal
  const totalWeeklyHours = Math.round(totalHours * 100) / 100

  // Detecção de noturno
  const nightDays = dayGroups.filter(d => d.isNight)
  const isNight = nightDays.length > 0
  const allNight = nightDays.length === dayGroups.length

  // Detecção de integral (>= 20h em algum dia)
  const hasIntegral = dayGroups.some(d => d.hours >= 20)

  // Label para exibição
  let shiftTypeLabel: string
  let shiftType: string

  if (hasIntegral) {
    shiftTypeLabel = 'Integral (24h)'
    shiftType = 'INTEGRAL'
  } else if (allNight) {
    shiftTypeLabel = 'Noturno'
    shiftType = 'NOTURNO'
  } else if (isNight) {
    shiftTypeLabel = 'Misto (Diurno/Noturno)'
    shiftType = 'NOTURNO' // Legado: se tem noturno, marca como noturno para adicional
  } else {
    shiftTypeLabel = 'Diurno'
    shiftType = 'DIURNO'
  }

  return {
    hoursPerDay: Math.max(1, Math.min(24, hoursPerDay)),
    shiftsPerMonth: Math.max(1, shiftsPerMonth),
    isNight,
    shiftTypeLabel,
    shiftType,
    totalWeeklyHours,
    selectedDaysCount,
    slotsPerWeek,
  }
}

/**
 * Conta quantas ocorrências da agenda semanal existem no intervalo [startDate, endDate].
 * Cada slot semanal conta como 1 ocorrência no dia correspondente.
 *
 * Exemplo:
 * - agenda com Seg 08:00-12:00 e Seg 14:00-18:00 => 2 ocorrências por segunda-feira.
 */
export function countScheduleOccurrencesInRange(
  days: Pick<ScheduleDay, 'day'>[],
  startDate: string,
  endDate: string,
): number {
  if (!days || days.length === 0 || !startDate || !endDate) return 0

  const start = parseIsoDateToUtc(startDate)
  const end = parseIsoDateToUtc(endDate)
  if (!start || !end || start.getTime() > end.getTime()) return 0

  const slotsByWeekday = new Map<number, number>()
  for (const slot of days) {
    if (!Number.isInteger(slot.day) || slot.day < 0 || slot.day > 6) continue
    slotsByWeekday.set(slot.day, (slotsByWeekday.get(slot.day) || 0) + 1)
  }
  if (slotsByWeekday.size === 0) return 0

  let occurrences = 0
  const cursor = new Date(start.getTime())

  while (cursor.getTime() <= end.getTime()) {
    occurrences += slotsByWeekday.get(cursor.getUTCDay()) || 0
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }

  return occurrences
}

/**
 * Gera campos legados de careNeeds a partir da agenda real.
 * Usa para manter retrocompatibilidade ao salvar.
 */
export function deriveLegacyCareNeedsFields(days: ScheduleDay[]) {
  const metrics = deriveScheduleMetrics(days)
  return {
    shiftType: metrics.shiftType,
    hoursPerDay: metrics.hoursPerDay,
    shiftsPerMonth: metrics.shiftsPerMonth,
  }
}
