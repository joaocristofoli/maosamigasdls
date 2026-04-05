'use client'

import { useSession } from 'next-auth/react'
import { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import { fetchJson, fetchMutation, ApiError } from '@/lib/api'
import ServiceExecutionManager from '@/components/ServiceExecutionManager'
import { buildCarePlanSnapshot, type ServiceScheduleDay } from '@/lib/care-plan'
import {
  availabilityPriorityOrder,
  getAvailabilityPriorityResult,
  getPatientCityLabel,
  professionalMatchesPatientCity,
} from '@/lib/allocation-match'
import {
  CARE_TYPE,
  normalizeCareType,
  type ServiceSelection,
} from '@/lib/service-catalog'
import {
  slotsForDay,
} from '@/lib/professional-availability'
import {
  ACCEPTANCE_STATUS,
  CONFIRMED_OPERATIONAL_STATUSES,
  COVERED_OPERATIONAL_STATUSES,
  OPERATIONAL_STATUS,
  normalizeOperationalStatus,
} from '@/lib/operational-status'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface Patient {
  id: number
  name: string
  cpf: string
  phone: string
  city?: string | null
  state?: string | null
  status: string
  excludeDates: string | null
  scheduleDays: string | null
  scheduleNotes: string | null
  paymentDay: number | null
  monthlyValue: number | null
}

interface Professional {
  id: number
  name: string
  type: 'ENFERMEIRO' | 'TECNICO_ENFERMAGEM' | 'CUIDADOR'
  city?: string | null
  cityLabel?: string
  acceptedCities?: string[] | string | null
  acceptedCitiesList?: string[]
  gender: string | null
  status: string
  availableHours: string | null
  preferredHours: string | null
  avoidHours: string | null
  unavailableDates: string | null
}

interface AvailableHour {
  day: number
  start: string
  end: string
  overnight?: boolean
}

// Scored professional for smart selector
interface ScoredProfessional {
  professional: Professional
  score: number
  tier: 'ideal' | 'viable' | 'restricted' | 'blocked'
  flags: ProfessionalFlag[]
}

interface ProfessionalFlag {
  type: 'positive' | 'warning' | 'danger' | 'info'
  label: string
  detail?: string
}

interface Shift {
  id: number
  patientId: number
  professionalId: number
  date: string
  startTime: string
  endTime: string
  hours: number
  status: string
  notes: string | null
  acceptanceStatus: string | null
  acceptanceToken: string | null
  groupToken: string | null
  inviteSentAt: string | null
  respondedAt: string | null
  allocationType: string | null
  overrideApplied: boolean
  overrideReason: string | null
  payOverrideAmount: number | null
  payOverrideReason: string | null
  patient: { id: number; name: string }
  professional: { id: number; name: string; type: string }
}

interface ServiceExecution {
  id: number
  patientId: number
  professionalId: number
  serviceType: string
  executionDate: string
  startTime: string | null
  endTime: string | null
  durationHours: number | null
  status: string
  acceptanceStatus: string | null
  acceptanceToken: string | null
  groupToken: string | null
  inviteSentAt: string | null
  respondedAt: string | null
  notes: string | null
  professional: { id: number; name: string; type: string }
}

interface DayPlannerState {
  date: string
  day: number
  requiresShift: boolean
  requiresService: boolean
  shifts: Shift[]
  services: ServiceExecution[]
}

type InviteResourceKind = 'shift' | 'service'

type ShiftSubmitAction = 'keep' | 'draft' | 'scheduled' | 'invite'

interface PreviewShift {
  date: string
  startTime: string
  endTime: string
  hours: number
  professionalId: number
  professionalName: string
  professionalType: string
}

interface Payment {
  id: number
  patientId: number
  dueDate: string
  value: number
  status: 'PENDENTE' | 'PAGO' | 'ATRASADO'
  paidAt: string | null
  notes: string | null
  patient: { id: number; name: string }
}

interface Evaluation {
  id: number
  patientId: number
  status: string
  recommendedProfType: string | null
  careNeeds: string | null
  careSchedule: string | null
  matchPreferences: string | null
  riskLevel: string | null
  diagnoses: string | null
}

interface ScheduleDay {
  day: number | string
  start?: string
  end?: string
  hours?: number
}

interface MatchPreferencesData {
  preferredGender?: string
  requirements?: string[]
  avoidTraits?: string[]
  notes?: string
}

interface PatientStats {
  daysNeeded: number
  daysCovered: number
  coverage: number
  totalShifts: number
  totalHours: number
  drafts: number
  pendingAcceptance: number
  refused: number
  gaps: number
  confirmed: number
  urgencyLevel: 'critical' | 'warning' | 'waiting' | 'neutral' | 'complete'
  urgencyOrder: number
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
]
const WEEKDAY_HEADERS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

const PROF_TYPE_COLORS: Record<string, string> = {
  ENFERMEIRO: 'bg-blue-50 text-blue-800 border-blue-200',
  TECNICO_ENFERMAGEM: 'bg-purple-50 text-purple-800 border-purple-200',
  CUIDADOR: 'bg-green-50 text-green-800 border-green-200',
}
const PROF_TYPE_LABELS: Record<string, string> = {
  ENFERMEIRO: 'Enfermeiro(a)',
  TECNICO_ENFERMAGEM: 'Tec. Enfermagem',
  CUIDADOR: 'Cuidador(a)',
}
const PROF_TYPE_SHORT: Record<string, string> = {
  ENFERMEIRO: 'Enf.',
  TECNICO_ENFERMAGEM: 'Tec.',
  CUIDADOR: 'Cuid.',
}
const RISK_LABELS: Record<string, string> = {
  CRITICO: 'CRÍTICO',
  ALTO: 'ALTO',
  MEDIO: 'MÉDIO',
  BAIXO: 'BAIXO',
}

const URGENCY_BORDER: Record<string, string> = {
  critical: 'border-l-4 border-l-red-500',
  warning: 'border-l-4 border-l-amber-500',
  waiting: 'border-l-4 border-l-blue-500',
  neutral: 'border-l-4 border-l-slate-300',
  complete: 'border-l-4 border-l-emerald-500',
}
const URGENCY_DOT: Record<string, string> = {
  critical: 'bg-red-500',
  warning: 'bg-amber-500',
  waiting: 'bg-blue-500',
  neutral: 'bg-slate-300',
  complete: 'bg-emerald-500',
}

const COVERAGE_BAR_COLOR = (pct: number) => {
  if (pct === 0) return 'bg-slate-300'
  if (pct <= 30) return 'bg-red-500'
  if (pct <= 70) return 'bg-amber-500'
  if (pct < 100) return 'bg-blue-500'
  return 'bg-emerald-500'
}
// Cell background tint based on day coverage — communicates status at a glance
const CELL_BG_TINT = (pct: number, hasGaps: boolean) => {
  if (hasGaps) return 'bg-red-50/60'
  if (pct === 100) return 'bg-emerald-50/50'
  if (pct >= 70) return 'bg-blue-50/40'
  if (pct >= 30) return 'bg-amber-50/40'
  if (pct > 0) return 'bg-red-50/40'
  return ''
}
const COVERAGE_TEXT_COLOR = (pct: number) => {
  if (pct === 0) return 'text-slate-400'
  if (pct <= 30) return 'text-red-600'
  if (pct <= 70) return 'text-amber-600'
  if (pct < 100) return 'text-blue-600'
  return 'text-emerald-600'
}

const ACCEPTANCE_LABELS: Record<string, { label: string; color: string }> = {
  PENDENTE: { label: 'Aguardando', color: 'bg-amber-100 text-amber-700' },
  ACEITO: { label: 'Aceito', color: 'bg-green-100 text-green-700' },
  RECUSADO: { label: 'Recusado', color: 'bg-red-100 text-red-700' },
  EXPIRADO: { label: 'Expirado', color: 'bg-slate-100 text-slate-500' },
}

const PAYMENT_STATUS_STYLES: Record<string, string> = {
  PENDENTE: 'bg-yellow-100 text-yellow-800',
  PAGO: 'bg-green-100 text-green-800',
  ATRASADO: 'bg-red-100 text-red-800',
}
const PAYMENT_STATUS_LABELS: Record<string, string> = {
  PENDENTE: 'Pendente',
  PAGO: 'Pago',
  ATRASADO: 'Atrasado',
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate()
}
function getFirstDayOfWeek(year: number, month: number): number {
  return new Date(year, month - 1, 1).getDay()
}
function fmtDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}
function formatCurrency(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}
function formatCurrencyInput(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return ''
  return value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
function parseCurrencyInput(rawValue: string): number {
  const digits = rawValue.replace(/\D/g, '')
  if (!digits) return 0
  return Number(digits) / 100
}
function formatDateBR(dateStr: string): string {
  const [y, m, d] = dateStr.split('-')
  return `${d}/${m}/${y}`
}
function abbreviateName(name: string): string {
  const parts = name.split(' ')
  if (parts.length <= 1) return name
  return `${parts[0]} ${parts[parts.length - 1][0]}.`
}
function calculateHours(start: string, end: string): number {
  const [sh, sm] = start.split(':').map(Number)
  const [eh, em] = end.split(':').map(Number)
  const diff = (eh * 60 + em) - (sh * 60 + sm)
  return Math.max(0, Math.round((diff / 60) * 100) / 100)
}
function parseJSON<T>(str: string | null | undefined, fallback: T): T {
  if (!str) return fallback
  try { return JSON.parse(str) } catch { return fallback }
}
function getDayOfWeek(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(y, m - 1, d).getDay()
}
function getDayName(dateStr: string): string {
  return DAY_NAMES[getDayOfWeek(dateStr)]
}
/** Check if a scheduleDays entry matches a given date. Supports both string[] and ScheduleDay[] formats */
function matchesScheduleDay(scheduleDaysRaw: string | null, dateStr: string): boolean {
  const parsed = parseJSON<(string | ScheduleDay)[]>(scheduleDaysRaw, [])
  const dayIndex = getDayOfWeek(dateStr)
  const dayName = DAY_NAMES[dayIndex]
  return parsed.some(sd => {
    if (typeof sd === 'string') {
      // Normalize accents: "Terça" matches "Terca", "Sábado" matches "Sabado"
      const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      return normalize(sd) === normalize(dayName)
    }
    return sd.day === dayIndex
  })
}
function getScheduleDayNames(scheduleDaysRaw: string | null): string[] {
  const parsed = parseJSON<(string | ScheduleDay)[]>(scheduleDaysRaw, [])
  return parsed.map(sd => {
    if (typeof sd === 'string') return sd
    return DAY_NAMES[sd.day as number] || ''
  }).filter(Boolean)
}

async function copyTextWithFallback(text: string): Promise<'copied' | 'manual'> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return 'copied'
  }

  if (typeof document !== 'undefined') {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', 'true')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    textarea.style.pointerEvents = 'none'
    document.body.appendChild(textarea)
    textarea.focus()
    textarea.select()

    try {
      if (document.execCommand('copy')) {
        return 'copied'
      }
    } finally {
      document.body.removeChild(textarea)
    }
  }

  if (typeof window !== 'undefined' && typeof window.prompt === 'function') {
    window.prompt('Copie o link abaixo:', text)
    return 'manual'
  }

  throw new Error('Nao foi possivel copiar o link')
}

function resolvePatientCareType(evaluation: Evaluation | null | undefined) {
  if (!evaluation?.careNeeds) return CARE_TYPE.PLANTAO
  try {
    const parsed = JSON.parse(evaluation.careNeeds || '{}')
    return normalizeCareType(parsed.careType) || CARE_TYPE.PLANTAO
  } catch {
    return CARE_TYPE.PLANTAO
  }
}

function getPatientDayRequirements(
  patient: Patient,
  evaluation: Evaluation | null | undefined,
  dateStr: string,
) {
  const excludeDates = parseJSON<string[]>(patient.excludeDates, [])
  if (excludeDates.includes(dateStr)) {
    return { shiftSlots: [] as ScheduleDay[], serviceSlots: [] as ServiceScheduleDay[] }
  }

  const dayOfWeek = getDayOfWeek(dateStr)
  if (evaluation?.careNeeds || evaluation?.careSchedule) {
    const snapshot = buildCarePlanSnapshot(evaluation?.careNeeds, evaluation?.careSchedule)
    const shiftSlots = snapshot.hasShiftComponent
      ? snapshot.shiftDays.filter((slot) => slot.day === dayOfWeek)
      : []
    const serviceSlots = snapshot.hasServiceComponent
      ? snapshot.serviceDays.filter((slot) => slot.day === dayOfWeek)
      : []
    return { shiftSlots, serviceSlots }
  }

  const fallbackSchedule = parseJSON<ScheduleDay[]>(patient.scheduleDays, [])
  return {
    shiftSlots: fallbackSchedule.filter((slot) => Number(slot.day) === dayOfWeek),
    serviceSlots: [] as ServiceScheduleDay[],
  }
}

function serviceSlotCovered(
  slot: ServiceScheduleDay,
  executions: ServiceExecution[],
) {
  return executions.some((execution) => {
    if (execution.serviceType !== slot.serviceCode) return false
    if (!slot.start || !slot.end) return true
    if (!execution.startTime || !execution.endTime) return false
    return timesOverlap(slot.start, slot.end, execution.startTime, execution.endTime)
  })
}

/** Compute per-patient stats for a given month */
function computePatientStats(
  patient: Patient,
  shifts: Shift[],
  serviceExecutions: ServiceExecution[],
  evaluation: Evaluation | null | undefined,
  year: number,
  month: number,
): PatientStats {
  const careType = resolvePatientCareType(evaluation)

  const daysInMonth = getDaysInMonth(year, month)
  let daysNeeded = 0
  let daysCovered = 0

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = fmtDate(year, month, d)
    const { shiftSlots, serviceSlots } = getPatientDayRequirements(patient, evaluation, dateStr)
    const requiresShift = shiftSlots.length > 0
    const requiresService = serviceSlots.length > 0
    if (!requiresShift && !requiresService) continue

    daysNeeded++

    const dayShifts = shifts.filter(
      (shift) =>
        shift.patientId === patient.id &&
        shift.date === dateStr &&
        COVERED_OPERATIONAL_STATUSES.has(
          normalizeOperationalStatus(shift.status, shift.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO,
        )
    )
    const dayServices = serviceExecutions.filter(
      (execution) =>
        execution.patientId === patient.id &&
        execution.executionDate === dateStr &&
        COVERED_OPERATIONAL_STATUSES.has(
          normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO,
        )
    )

    const shiftCovered = !requiresShift || dayShifts.length > 0
    const serviceCovered =
      !requiresService || serviceSlots.every((slot) => serviceSlotCovered(slot, dayServices))

    if (shiftCovered && serviceCovered) {
      daysCovered++
    }
  }

  const patientShifts = shifts.filter((shift) => shift.patientId === patient.id)
  const patientServiceExecutions = serviceExecutions.filter(
    (execution) => execution.patientId === patient.id
  )
  const coverage = daysNeeded > 0 ? Math.round((daysCovered / daysNeeded) * 100) : -1

  const normalizedShiftStatuses = patientShifts.map((shift) =>
    normalizeOperationalStatus(shift.status, shift.acceptanceStatus),
  )
  const normalizedServiceStatuses = patientServiceExecutions.map((execution) =>
    normalizeOperationalStatus(execution.status, execution.acceptanceStatus),
  )
  const allNormalizedStatuses = [...normalizedShiftStatuses, ...normalizedServiceStatuses].filter(Boolean)

  const drafts = allNormalizedStatuses.filter((status) => status === OPERATIONAL_STATUS.RASCUNHO).length
  const pendingAcceptance = allNormalizedStatuses.filter((status) => status === OPERATIONAL_STATUS.AGUARDANDO_ACEITE).length
  const refused = allNormalizedStatuses.filter((status) => status === OPERATIONAL_STATUS.RECUSADO).length
  const confirmed = allNormalizedStatuses.filter(
    (status) => status && CONFIRMED_OPERATIONAL_STATUSES.has(status as any),
  ).length
  const gaps = Math.max(0, daysNeeded - daysCovered)

  let urgencyLevel: PatientStats['urgencyLevel'] = 'complete'
  let urgencyOrder = 5
  if (daysNeeded === 0) {
    urgencyLevel = 'neutral'
    urgencyOrder = 4
  } else if (gaps > 0 || refused > 0) {
    urgencyLevel = 'critical'
    urgencyOrder = 1
  } else if (drafts > 0) {
    urgencyLevel = 'warning'
    urgencyOrder = 2
  } else if (pendingAcceptance > 0) {
    urgencyLevel = 'waiting'
    urgencyOrder = 3
  }

  return {
    daysNeeded,
    daysCovered,
    coverage,
    totalShifts: careType === CARE_TYPE.HIBRIDO
      ? patientShifts.length + patientServiceExecutions.length
      : careType === CARE_TYPE.SERVICO
      ? patientServiceExecutions.length
      : patientShifts.length,
    totalHours: careType === CARE_TYPE.HIBRIDO
      ? patientShifts.reduce((sum, shift) => sum + shift.hours, 0)
        + patientServiceExecutions.reduce((sum, execution) => sum + (execution.durationHours || 0), 0)
      : careType === CARE_TYPE.SERVICO
      ? patientServiceExecutions.reduce((sum, execution) => sum + (execution.durationHours || 0), 0)
      : patientShifts.reduce((s, sh) => s + sh.hours, 0),
    drafts,
    pendingAcceptance,
    refused,
    gaps,
    confirmed,
    urgencyLevel,
    urgencyOrder,
  }
}

// ---------------------------------------------------------------------------
// Professional Scoring & Smart Selector Logic
// ---------------------------------------------------------------------------

const PROF_HIERARCHY: Record<string, number> = {
  CUIDADOR: 1,
  TECNICO_ENFERMAGEM: 2,
  ENFERMEIRO: 3,
}

function scoreProfessionals(
  professionals: Professional[],
  shiftDate: string,
  shiftStart: string,
  shiftEnd: string,
  patient: Patient | null,
  patientId: number | null,
  allShifts: Shift[],
  allServiceExecutions: ServiceExecution[],
  evaluation: Evaluation | null | undefined,
  editingShiftId: number | null,
): ScoredProfessional[] {
  if (!shiftDate) {
    // No date selected yet — return all active sorted by name, no scoring
    return professionals
      .filter(p => p.status === 'ATIVO')
      .map(p => ({
        professional: p,
        score: 50,
        tier: 'viable' as const,
        flags: [{ type: 'info' as const, label: 'Selecione data para ver compatibilidade' }],
      }))
      .sort((a, b) => a.professional.name.localeCompare(b.professional.name))
  }

  const shiftDow = getDayOfWeek(shiftDate)
  const shiftHours = shiftStart && shiftEnd ? calculateHours(shiftStart, shiftEnd) : 0
  const dayName = DAY_NAMES[shiftDow]
  const patientCityLabel = getPatientCityLabel(patient)

  // Parse evaluation data
  const recommendedType = evaluation?.recommendedProfType || null
  const matchPrefs = parseJSON<MatchPreferencesData>(evaluation?.matchPreferences, {})
  const preferredGender = matchPrefs.preferredGender || 'INDIFERENTE'

  // Get all active allocations for this date (excluding the one being edited)
  const dateShifts = allShifts.filter(s =>
    s.date === shiftDate &&
    COVERED_OPERATIONAL_STATUSES.has(normalizeOperationalStatus(s.status, s.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO) &&
    s.id !== editingShiftId
  )
  const dateServiceExecutions = allServiceExecutions.filter((execution) =>
    execution.executionDate === shiftDate &&
    COVERED_OPERATIONAL_STATUSES.has(normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO)
  )

  // Get shifts around the date for rest rule checking (±3 days)
  const [sy, sm, sd] = shiftDate.split('-').map(Number)
  const shiftDateObj = new Date(sy, sm - 1, sd)
  const nearbyShifts = allShifts.filter(s => {
    if (s.status === 'CANCELADO' || s.id === editingShiftId) return false
    const [dy, dm, dd] = s.date.split('-').map(Number)
    const d = new Date(dy, dm - 1, dd)
    const diff = Math.abs(d.getTime() - shiftDateObj.getTime())
    return diff <= 3 * 24 * 60 * 60 * 1000 // 3 days
  })

  const results: ScoredProfessional[] = []

  for (const prof of professionals) {
    if (prof.status !== 'ATIVO') continue

    let score = 50 // Base score
    const flags: ProfessionalFlag[] = []
    let blocked = false
    const availability = getAvailabilityPriorityResult(prof, shiftDate, shiftDow, shiftStart, shiftEnd)

    if (availability.unavailableDate) {
      flags.push({ type: 'danger', label: 'Data indisponível', detail: `Profissional marcou ${formatDateBR(shiftDate)} como indisponível` })
      score -= 100
      blocked = true
    } else if (availability.priority === 'preferred') {
      flags.push({ type: 'positive', label: 'Horário preferido' })
      score += 18
    } else if (availability.priority === 'available') {
      flags.push({ type: 'positive', label: 'Horário compatível' })
      score += 10
    } else if (availability.priority === 'avoid') {
      flags.push({
        type: 'warning',
        label: 'Horário a evitar',
        detail: availability.avoidDescriptions.join(', ') || `Faixa marcada como a evitar em ${dayName}`,
      })
      score -= 12
    } else if (availability.outsideWindow) {
      const windows = availability.availableDescriptions.length > 0
        ? availability.availableDescriptions.join(', ')
        : availability.preferredDescriptions.length > 0
          ? availability.preferredDescriptions.join(', ')
          : availability.avoidDescriptions.join(', ')
      flags.push({
        type: 'danger',
        label: windows ? 'Fora da janela' : `Indisponível ${dayName}`,
        detail: windows ? `Faixas registradas: ${windows}` : `Não tem disponibilidade configurada para ${dayName}`,
      })
      score -= 80
      blocked = true
    } else if (availability.missingWeeklyWindows) {
      flags.push({ type: 'danger', label: 'Sem agenda semanal', detail: 'Profissional não possui horários semanais configurados' })
      score -= 80
      blocked = true
    }

    if (!professionalMatchesPatientCity(prof, patientCityLabel)) {
      flags.push({ type: 'danger', label: 'Fora da cidade', detail: 'Profissional não atende a cidade do paciente' })
      score -= 100
      blocked = true
    } else if (patientCityLabel) {
      flags.push({ type: 'positive', label: 'Cidade compatível' })
      score += 6
    }

    // ── 3. Time overlap with existing shifts on same date ──
    if (shiftStart && shiftEnd) {
      const profDateShifts = dateShifts.filter(s => s.professionalId === prof.id)
      for (const existing of profDateShifts) {
        const overlap = timesOverlap(shiftStart, shiftEnd, existing.startTime, existing.endTime)
        if (overlap) {
          const patientName = existing.patient?.name || 'outro paciente'
          flags.push({ type: 'danger', label: 'Conflito de agenda', detail: `Já tem plantão ${existing.startTime}-${existing.endTime} com ${patientName}` })
          score -= 100
          blocked = true
          break
        }
      }
      if (profDateShifts.length > 0 && !flags.some(f => f.label === 'Conflito de agenda')) {
        flags.push({ type: 'info', label: 'Outro plantão no dia', detail: `Já tem ${profDateShifts.length} plantão(ões) neste dia` })
      }

      const profDateServices = dateServiceExecutions.filter(
        (execution) =>
          execution.professionalId === prof.id &&
          execution.startTime &&
          execution.endTime
      )
      for (const execution of profDateServices) {
        const overlap = timesOverlap(shiftStart, shiftEnd, execution.startTime!, execution.endTime!)
        if (overlap) {
          flags.push({
            type: 'danger',
            label: 'Conflito com serviço',
            detail: `Já tem serviço ${execution.startTime}-${execution.endTime}`,
          })
          score -= 100
          blocked = true
          break
        }
      }
    }

    // ── 4. Rest rule violations ──
    if (shiftStart && shiftEnd && shiftHours > 0) {
      const profNearby = nearbyShifts.filter(s => s.professionalId === prof.id && s.date !== shiftDate)
      for (const existing of profNearby) {
        const violates = violatesRestRule(
          shiftDate, shiftStart, shiftEnd, shiftHours,
          existing.date, existing.startTime, existing.endTime, existing.hours
        )
        if (violates) {
          const restDesc = shiftHours >= 12 ? '36h' : '11h'
          flags.push({ type: 'warning', label: 'Descanso insuficiente', detail: `Viola regra de ${restDesc} de descanso (plantão em ${formatDateBR(existing.date)})` })
          score -= 40
          break // Only flag once
        }
      }
    }

    // ── 5. Professional type match ──
    if (recommendedType) {
      const recLevel = PROF_HIERARCHY[recommendedType] || 0
      const profLevel = PROF_HIERARCHY[prof.type] || 0
      if (prof.type === recommendedType) {
        flags.push({ type: 'positive', label: 'Tipo recomendado', detail: `${PROF_TYPE_LABELS[recommendedType]} conforme avaliação` })
        score += 20
      } else if (profLevel > recLevel) {
        flags.push({ type: 'info', label: 'Acima do recomendado', detail: `${PROF_TYPE_LABELS[prof.type]} (recomendado: ${PROF_TYPE_LABELS[recommendedType]})` })
        score += 5 // Above minimum is ok, but suboptimal cost-wise
      } else {
        flags.push({ type: 'warning', label: 'Tipo inferior', detail: `${PROF_TYPE_LABELS[prof.type]} mas recomendado ${PROF_TYPE_LABELS[recommendedType]}` })
        score -= 30
      }
    }

    // ── 6. Gender preference match ──
    if (preferredGender && preferredGender !== 'INDIFERENTE' && prof.gender) {
      if (prof.gender === preferredGender) {
        flags.push({ type: 'positive', label: 'Gênero preferido', detail: `Paciente prefere ${preferredGender === 'M' ? 'masculino' : 'feminino'}` })
        score += 15
      } else {
        flags.push({ type: 'warning', label: 'Gênero divergente', detail: `Paciente prefere ${preferredGender === 'M' ? 'masculino' : 'feminino'}` })
        score -= 10
      }
    }

    // ── 7. Already working with this patient this month (continuity bonus) ──
    if (patientId) {
      const patientShiftsThisMonth = allShifts.filter(s =>
        s.patientId === patientId &&
        s.professionalId === prof.id &&
        COVERED_OPERATIONAL_STATUSES.has(normalizeOperationalStatus(s.status, s.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO)
      )
      if (patientShiftsThisMonth.length > 0) {
        flags.push({ type: 'positive', label: 'Já atende este paciente', detail: `${patientShiftsThisMonth.length} plantão(ões) este mês` })
        score += 15
      }
    }

    // Determine tier
    let tier: ScoredProfessional['tier'] = 'ideal'
    if (blocked) {
      tier = 'blocked'
    } else if (availability.priority === 'avoid') {
      tier = 'restricted'
    } else if (availability.priority === 'available') {
      tier = 'viable'
    }

    results.push({ professional: prof, score, tier, flags })
  }

  // Sort: ideal first → viable → restricted → blocked, within each tier by score desc
  const tierOrder = { ideal: 0, viable: 1, restricted: 2, blocked: 3 }
  results.sort((a, b) => {
    if (tierOrder[a.tier] !== tierOrder[b.tier]) return tierOrder[a.tier] - tierOrder[b.tier]
    const priorityDiff =
      availabilityPriorityOrder(
        getAvailabilityPriorityResult(a.professional, shiftDate, shiftDow, shiftStart, shiftEnd).priority
      ) -
      availabilityPriorityOrder(
        getAvailabilityPriorityResult(b.professional, shiftDate, shiftDow, shiftStart, shiftEnd).priority
      )
    if (priorityDiff !== 0) return priorityDiff
    return b.score - a.score
  })

  return results
}

function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

function timesOverlap(s1: string, e1: string, s2: string, e2: string): boolean {
  return timeToMinutes(s1) < timeToMinutes(e2) && timeToMinutes(s2) < timeToMinutes(e1)
}

function violatesRestRule(
  pDate: string, pStart: string, pEnd: string, pHours: number,
  eDate: string, eStart: string, eEnd: string, eHours: number
): boolean {
  const toDateTime = (d: string, t: string) => {
    const [y, mo, da] = d.split('-').map(Number)
    const [h, m] = t.split(':').map(Number)
    return new Date(y, mo - 1, da, h, m)
  }
  const pStartDt = toDateTime(pDate, pStart)
  const pEndDt = toDateTime(pDate, pEnd)
  const eStartDt = toDateTime(eDate, eStart)
  const eEndDt = toDateTime(eDate, eEnd)

  const gapAfterE = pStartDt.getTime() - eEndDt.getTime()
  const gapAfterP = eStartDt.getTime() - pEndDt.getTime()

  if (gapAfterE < 0 && gapAfterP < 0) return true // Overlap

  if (gapAfterE >= 0) {
    const restMs = eHours >= 12 ? 36 * 3600000 : 11 * 3600000
    if (gapAfterE < restMs) return true
  }
  if (gapAfterP >= 0) {
    const restMs = pHours >= 12 ? 36 * 3600000 : 11 * 3600000
    if (gapAfterP < restMs) return true
  }
  return false
}

// Tier visual constants
const TIER_STYLES = {
  ideal: { bg: 'bg-emerald-50', border: 'border-emerald-200', dot: 'bg-emerald-500', label: 'Ideal', labelColor: 'text-emerald-700 bg-emerald-100' },
  viable: { bg: 'bg-white', border: 'border-slate-200', dot: 'bg-blue-400', label: 'Viável', labelColor: 'text-blue-700 bg-blue-50' },
  restricted: { bg: 'bg-amber-50', border: 'border-amber-200', dot: 'bg-amber-500', label: 'Ressalva', labelColor: 'text-amber-700 bg-amber-100' },
  blocked: { bg: 'bg-red-50', border: 'border-red-200', dot: 'bg-red-400', label: 'Indisponível', labelColor: 'text-red-700 bg-red-100' },
}

const FLAG_ICON = {
  positive: '✓',
  warning: '⚠',
  danger: '✕',
  info: 'ℹ',
}
const FLAG_COLOR = {
  positive: 'text-emerald-600',
  warning: 'text-amber-600',
  danger: 'text-red-600',
  info: 'text-slate-500',
}

// ---------------------------------------------------------------------------
// Small Components
// ---------------------------------------------------------------------------

function Toast({ message, type, onClose }: { message: string; type: 'success' | 'error' | 'info'; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 5000)
    return () => clearTimeout(t)
  }, [onClose])
  const colors = {
    success: 'bg-green-50 border-green-400 text-green-800',
    error: 'bg-red-50 border-red-400 text-red-800',
    info: 'bg-blue-50 border-blue-400 text-blue-800',
  }
  return (
    <div className={`fixed top-4 right-4 z-[100] max-w-md border-l-4 p-4 rounded shadow-lg ${colors[type]}`}>
      <div className="flex justify-between items-start gap-2">
        <p className="text-sm">{message}</p>
        <button onClick={onClose} className="text-current opacity-60 hover:opacity-100 font-bold">&times;</button>
      </div>
    </div>
  )
}

function Spinner() {
  return (
    <div className="flex items-center justify-center py-12">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-200 border-t-teal-600" />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main Page
// ---------------------------------------------------------------------------

export default function AlocaçãoPage() {
  const { data: session, status: sessionStatus } = useSession()
  const userRole = (session?.user as any)?.role

  // ── Core navigation state ──
  const [globalView, setGlobalView] = useState<'patients' | 'calendar'>(() => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('alocacao_view') as 'patients' | 'calendar') || 'patients'
    }
    return 'patients'
  })
  const [selectedPatientId, setSelectedPatientId] = useState<number | null>(null)

  // ── Month navigation ──
  const today = new Date()
  const [year, setYear] = useState(today.getFullYear())
  const [month, setMonth] = useState(today.getMonth() + 1)

  // ── Data ──
  const [patients, setPatients] = useState<Patient[]>([])
  const [professionals, setProfessionals] = useState<Professional[]>([])
  const [shifts, setShifts] = useState<Shift[]>([])
  const [serviceExecutions, setServiceExecutions] = useState<ServiceExecution[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [evaluationsMap, setEvaluationsMap] = useState<Map<number, Evaluation>>(new Map())

  // ── Loading / saving ──
  const [loadingPatients, setLoadingPatients] = useState(true)
  const [loadingShifts, setLoadingShifts] = useState(true)
  const [loadingPayments, setLoadingPayments] = useState(true)
  const [saving, setSaving] = useState(false)

  // ── Search & filters ──
  const [searchQuery, setSearchQuery] = useState('')
  const [filterUrgency, setFilterUrgency] = useState('')
  const [calendarHighlightPatient, setCalendarHighlightPatient] = useState('')
  const [calendarHighlightProf, setCalendarHighlightProf] = useState('')
  const [calViewMode, setCalViewMode] = useState<'compact' | 'detailed'>('compact')
  const [hoveredCalDay, setHoveredCalDay] = useState<string | null>(null)

  // ── Modals ──
  const [showShiftModal, setShowShiftModal] = useState(false)
  const [editingShift, setEditingShift] = useState<Shift | null>(null)
  const [showAutoAssignModal, setShowAutoAssignModal] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [showBatchConfirmModal, setShowBatchConfirmModal] = useState(false)
  const [showBatchConfirmServiceModal, setShowBatchConfirmServiceModal] = useState(false)
  const [previewShifts, setPreviewShifts] = useState<PreviewShift[] | null>(null)
  const [previewErrors, setPreviewErrors] = useState<string[]>([])
  const [serviceCreateRequest, setServiceCreateRequest] = useState<{
    token: number
    executionDate: string
    serviceCode?: string
  } | null>(null)
  const [serviceEditRequest, setServiceEditRequest] = useState<{
    token: number
    executionId: number
  } | null>(null)
  const [dayPlanner, setDayPlanner] = useState<DayPlannerState | null>(null)
  const [showDayPlannerClearConfirm, setShowDayPlannerClearConfirm] = useState(false)
  const [profDropdownOpen, setProfDropdownOpen] = useState(false)
  const [profSearchQuery, setProfSearchQuery] = useState('')
  const profDropdownRef = useRef<HTMLDivElement>(null)
  const [expandedProfFlags, setExpandedProfFlags] = useState<number | null>(null)

  // Override password flow
  const [showOverrideModal, setShowOverrideModal] = useState(false)
  const [overridePassword, setOverridePassword] = useState('')
  const [overrideViolations, setOverrideViolations] = useState<string[]>([])
  const [overrideError, setOverrideError] = useState('')

  // Grouped invite modal
  const [groupInviteModalState, setGroupInviteModalState] = useState<{
    professionalId: number
    kind: InviteResourceKind
  } | null>(null)
  const [useShiftPayOverride, setUseShiftPayOverride] = useState(false)
  const [pendingShiftSubmitAction, setPendingShiftSubmitAction] = useState<ShiftSubmitAction>('draft')

  // ── Shift form ──
  const [shiftForm, setShiftForm] = useState({
    patientId: '',
    professionalId: '',
    date: '',
    startTime: '07:00',
    endTime: '19:00',
    notes: '',
    status: 'RASCUNHO',
    payOverrideAmount: 0,
    payOverrideReason: '',
  })
  // ── Auto-assign form ──
  const [autoForm, setAutoForm] = useState({
    patientId: '',
    startDate: '',
    endDate: '',
    mode: 'fill_all' as 'fill_all' | 'fill_gaps',
    professionalType: '',
    preferredGender: 'INDIFERENTE',
  })

  // ── Workspace sidebar collapsed states ──
  const [professionalsOpen, setProfessionalsOpen] = useState(true)
  const [invitesOpen, setInvitesOpen] = useState(true)
  const [paymentsOpen, setPaymentsOpen] = useState(false)

  // ── Contract period ──
  const [contractPeriod, setContractPeriod] = useState<{ startDate: string | null; endDate: string | null } | null>(null)

  // ── Toast ──
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null)

  // ── Derived ──
  const monthStr = `${year}-${String(month).padStart(2, '0')}`
  const todayStr = fmtDate(today.getFullYear(), today.getMonth() + 1, today.getDate())

  const activePatients = useMemo(() => {
    return patients.filter(p =>
      ['CONTRATADO', 'ALOCACAO_PENDENTE', 'ATIVO'].includes(p.status)
    )
  }, [patients])

  // Compute stats for all active patients
  const patientStatsMap = useMemo(() => {
    const map = new Map<number, PatientStats>()
    activePatients.forEach(p => {
      map.set(p.id, computePatientStats(p, shifts, serviceExecutions, evaluationsMap.get(p.id) || null, year, month))
    })
    return map
  }, [activePatients, shifts, serviceExecutions, evaluationsMap, year, month])

  // Sorted patients for cards view
  const sortedPatients = useMemo(() => {
    let list = [...activePatients]
    // Apply search filter
    if (searchQuery) {
      const q = searchQuery.toLowerCase()
      list = list.filter(p => p.name.toLowerCase().includes(q))
    }
    // Apply urgency filter
    if (filterUrgency) {
      list = list.filter(p => {
        const stats = patientStatsMap.get(p.id)
        return stats?.urgencyLevel === filterUrgency
      })
    }
    // Sort by urgency
    list.sort((a, b) => {
      const sa = patientStatsMap.get(a.id)
      const sb = patientStatsMap.get(b.id)
      const diff = (sa?.urgencyOrder ?? 5) - (sb?.urgencyOrder ?? 5)
      if (diff !== 0) return diff
      return a.name.localeCompare(b.name)
    })
    return list
  }, [activePatients, searchQuery, filterUrgency, patientStatsMap])

  // Global metrics
  const globalMetrics = useMemo(() => {
    const total = activePatients.length
    let fullyC = 0
    let totalDrafts = 0
    let totalPending = 0
    activePatients.forEach(p => {
      const s = patientStatsMap.get(p.id)
      if (s) {
        if (s.coverage >= 100) fullyC++
        totalDrafts += s.drafts
        totalPending += s.pendingAcceptance
      }
    })
    return { total, fullyCovered: fullyC, totalDrafts, totalPending }
  }, [activePatients, patientStatsMap])

  // Selected patient data (for N2)
  const selectedPatient = useMemo(() => {
    if (!selectedPatientId) return null
    return patients.find(p => p.id === selectedPatientId) || null
  }, [selectedPatientId, patients])

  const selectedPatientEval = useMemo(() => {
    if (!selectedPatientId) return null
    return evaluationsMap.get(selectedPatientId) || null
  }, [selectedPatientId, evaluationsMap])

  const selectedPatientCareType = useMemo(() => {
    return resolvePatientCareType(selectedPatientEval)
  }, [selectedPatientEval])
  const selectedPatientHasShiftComponent = useMemo(() => {
    return selectedPatientCareType === CARE_TYPE.PLANTAO || selectedPatientCareType === CARE_TYPE.HIBRIDO
  }, [selectedPatientCareType])
  const selectedPatientHasServiceComponent = useMemo(() => {
    return selectedPatientCareType === CARE_TYPE.SERVICO || selectedPatientCareType === CARE_TYPE.HIBRIDO
  }, [selectedPatientCareType])

  const selectedPatientStats = useMemo(() => {
    if (!selectedPatientId) return null
    return patientStatsMap.get(selectedPatientId) || null
  }, [selectedPatientId, patientStatsMap])

  // Scored professionals for the smart selector in the shift modal
  const scoredProfessionals = useMemo(() => {
    const patientIdNum = shiftForm.patientId ? Number(shiftForm.patientId) : null
    const eval_ = patientIdNum ? evaluationsMap.get(patientIdNum) || null : null
    const patient = patientIdNum ? patients.find((item) => item.id === patientIdNum) || null : null
    return scoreProfessionals(
      professionals,
      shiftForm.date,
      shiftForm.startTime,
      shiftForm.endTime,
      patient,
      patientIdNum,
      shifts,
      serviceExecutions,
      eval_,
      editingShift?.id || null,
    )
  }, [professionals, shiftForm.date, shiftForm.startTime, shiftForm.endTime, shiftForm.patientId, patients, shifts, serviceExecutions, evaluationsMap, editingShift])

  // Filtered scored professionals by search
  const filteredScoredProfessionals = useMemo(() => {
    if (!profSearchQuery) return scoredProfessionals
    const q = profSearchQuery.toLowerCase()
    return scoredProfessionals.filter(sp =>
      sp.professional.name.toLowerCase().includes(q) ||
      PROF_TYPE_LABELS[sp.professional.type]?.toLowerCase().includes(q) ||
      PROF_TYPE_SHORT[sp.professional.type]?.toLowerCase().includes(q)
    )
  }, [scoredProfessionals, profSearchQuery])

  const selectedPatientShifts = useMemo(() => {
    if (!selectedPatientId) return []
    return shifts.filter(s => s.patientId === selectedPatientId)
  }, [shifts, selectedPatientId])

  const selectedPatientServiceExecutions = useMemo(() => {
    if (!selectedPatientId) return []
    return serviceExecutions.filter((execution) => execution.patientId === selectedPatientId)
  }, [serviceExecutions, selectedPatientId])

  const selectedPatientPayments = useMemo(() => {
    if (!selectedPatientId) return []
    return payments.filter(p => p.patientId === selectedPatientId)
  }, [payments, selectedPatientId])

  // Shifts grouped by date (for calendars)
  const shiftsByDate = useMemo(() => {
    const map = new Map<string, Shift[]>()
    shifts.forEach(s => {
      const arr = map.get(s.date) || []
      arr.push(s)
      map.set(s.date, arr)
    })
    return map
  }, [shifts])

  const serviceExecutionsByDate = useMemo(() => {
    const map = new Map<string, ServiceExecution[]>()
    serviceExecutions.forEach((execution) => {
      const arr = map.get(execution.executionDate) || []
      arr.push(execution)
      map.set(execution.executionDate, arr)
    })
    return map
  }, [serviceExecutions])

  // Calendar grid
  const calendarData = useMemo(() => {
    const daysInMonth = getDaysInMonth(year, month)
    const firstDay = getFirstDayOfWeek(year, month)
    const weeks: (number | null)[][] = []
    let currentWeek: (number | null)[] = []
    for (let i = 0; i < firstDay; i++) currentWeek.push(null)
    for (let day = 1; day <= daysInMonth; day++) {
      currentWeek.push(day)
      if (currentWeek.length === 7) { weeks.push(currentWeek); currentWeek = [] }
    }
    if (currentWeek.length > 0) {
      while (currentWeek.length < 7) currentWeek.push(null)
      weeks.push(currentWeek)
    }
    return weeks
  }, [year, month])

  // Draft and invite counts for selected patient
  const wpDraftCount = useMemo(() => {
    if (!selectedPatientHasShiftComponent) return 0
    return selectedPatientShifts.filter(s => s.status === 'RASCUNHO').length
  }, [selectedPatientHasShiftComponent, selectedPatientShifts])

  const wpServiceDraftCount = useMemo(() => {
    if (!selectedPatientHasServiceComponent) return 0
    return selectedPatientServiceExecutions.filter((execution) => {
      const normalized = normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO
      return normalized === OPERATIONAL_STATUS.RASCUNHO
    }).length
  }, [selectedPatientHasServiceComponent, selectedPatientServiceExecutions])

  const wpScheduledNoInvite = useMemo(() => {
    if (!selectedPatientHasShiftComponent) return 0
    return selectedPatientShifts.filter(s =>
      ![OPERATIONAL_STATUS.CANCELADO, OPERATIONAL_STATUS.REALIZADO, OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA].includes(s.status as any) &&
      !s.acceptanceToken &&
      s.acceptanceStatus !== ACCEPTANCE_STATUS.PENDENTE &&
      s.acceptanceStatus !== ACCEPTANCE_STATUS.ACEITO
    ).length
  }, [selectedPatientHasShiftComponent, selectedPatientShifts])

  const wpServiceScheduledNoInvite = useMemo(() => {
    if (!selectedPatientHasServiceComponent) return 0
    return selectedPatientServiceExecutions.filter((execution) => {
      const normalized = normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO
      return normalized !== OPERATIONAL_STATUS.CANCELADO &&
      normalized !== OPERATIONAL_STATUS.REALIZADO &&
      normalized !== OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA &&
      !execution.acceptanceToken &&
      execution.acceptanceStatus !== ACCEPTANCE_STATUS.PENDENTE &&
      execution.acceptanceStatus !== ACCEPTANCE_STATUS.ACEITO
    }).length
  }, [selectedPatientHasServiceComponent, selectedPatientServiceExecutions])

  const wpPendingInvites = useMemo(() => {
    if (!selectedPatientHasShiftComponent) return []
    return selectedPatientShifts.filter(s =>
      s.acceptanceStatus === ACCEPTANCE_STATUS.PENDENTE && s.status !== OPERATIONAL_STATUS.CANCELADO
    )
  }, [selectedPatientHasShiftComponent, selectedPatientShifts])

  const wpPendingServiceInvites = useMemo(() => {
    if (!selectedPatientHasServiceComponent) return []
    return selectedPatientServiceExecutions.filter((execution) => {
      const normalized = normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO
      return execution.acceptanceStatus === ACCEPTANCE_STATUS.PENDENTE && normalized !== OPERATIONAL_STATUS.CANCELADO
    })
  }, [selectedPatientHasServiceComponent, selectedPatientServiceExecutions])

  const wpPendingInviteGroups = useMemo(() => {
    if (!selectedPatientHasShiftComponent) return []
    const grouped = new Map<number, { professional: Shift['professional']; shifts: Shift[] }>()
    for (const shift of wpPendingInvites) {
      const existing = grouped.get(shift.professionalId)
      if (existing) {
        existing.shifts.push(shift)
      } else {
        grouped.set(shift.professionalId, {
          professional: shift.professional,
          shifts: [shift],
        })
      }
    }
    return Array.from(grouped.values()).filter(group => group.shifts.length > 1)
  }, [selectedPatientHasShiftComponent, wpPendingInvites])

  const wpPendingServiceInviteGroups = useMemo(() => {
    if (!selectedPatientHasServiceComponent) return []
    const grouped = new Map<number, { professional: ServiceExecution['professional']; executions: ServiceExecution[] }>()
    for (const execution of wpPendingServiceInvites) {
      const existing = grouped.get(execution.professionalId)
      if (existing) {
        existing.executions.push(execution)
      } else {
        grouped.set(execution.professionalId, {
          professional: execution.professional,
          executions: [execution],
        })
      }
    }
    return Array.from(grouped.values()).filter(group => group.executions.length > 1)
  }, [selectedPatientHasServiceComponent, wpPendingServiceInvites])

  // Workspace: professionals working this month for selected patient
  const wpProfessionals = useMemo(() => {
    if (!selectedPatientId) return []
    const profMap = new Map<number, { prof: { id: number; name: string; type: string }; shifts: number; hours: number }>()
    if (selectedPatientHasServiceComponent) {
      selectedPatientServiceExecutions.filter((execution) =>
        COVERED_OPERATIONAL_STATUSES.has(normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO)
      ).forEach((execution) => {
        const existing = profMap.get(execution.professionalId)
        if (existing) {
          existing.shifts++
          existing.hours += execution.durationHours || 0
        } else {
          profMap.set(execution.professionalId, {
            prof: execution.professional,
            shifts: 1,
            hours: execution.durationHours || 0,
          })
        }
      })
    }
    if (selectedPatientHasShiftComponent) {
      selectedPatientShifts.filter((shift) =>
        COVERED_OPERATIONAL_STATUSES.has(normalizeOperationalStatus(shift.status, shift.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO)
      ).forEach(s => {
        const existing = profMap.get(s.professionalId)
        if (existing) {
          existing.shifts++
          existing.hours += s.hours
        } else {
          profMap.set(s.professionalId, { prof: s.professional, shifts: 1, hours: s.hours })
        }
      })
    }
    return Array.from(profMap.values()).sort((a, b) => b.shifts - a.shifts)
  }, [selectedPatientHasServiceComponent, selectedPatientHasShiftComponent, selectedPatientId, selectedPatientServiceExecutions, selectedPatientShifts])

  // ── Close prof dropdown on outside click ──
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (profDropdownRef.current && !profDropdownRef.current.contains(e.target as Node)) {
        setProfDropdownOpen(false)
      }
    }
    if (profDropdownOpen) document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [profDropdownOpen])

  // ── URL sync ──
  const initialUrlRead = useRef(false)
  useEffect(() => {
    if (initialUrlRead.current) return
    initialUrlRead.current = true
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const pid = params.get('patient')
    if (pid) setSelectedPatientId(parseInt(pid, 10))
    const v = params.get('view')
    if (v === 'patients' || v === 'calendar') setGlobalView(v)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams()
    if (selectedPatientId) {
      params.set('patient', String(selectedPatientId))
    } else {
      params.set('view', globalView)
    }
    const newUrl = `${window.location.pathname}?${params.toString()}`
    window.history.replaceState(null, '', newUrl)
  }, [selectedPatientId, globalView])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('alocacao_view', globalView)
    }
  }, [globalView])

  // ── Data fetching ──
  const fetchPatients = useCallback(async () => {
    setLoadingPatients(true)
    try { setPatients(await fetchJson<Patient[]>('/api/patients')) }
    catch (err) { console.error('Erro ao buscar pacientes:', err) }
    finally { setLoadingPatients(false) }
  }, [])

  const fetchProfessionals = useCallback(async () => {
    try { setProfessionals(await fetchJson<Professional[]>('/api/professionals')) }
    catch (err) { console.error('Erro ao buscar profissionais:', err) }
  }, [])

  const fetchShifts = useCallback(async () => {
    setLoadingShifts(true)
    try {
      const params = new URLSearchParams({ month: monthStr })
      setShifts(await fetchJson<Shift[]>(`/api/shifts?${params.toString()}`))
    } catch (err) { console.error('Erro ao buscar plantoes:', err) }
    finally { setLoadingShifts(false) }
  }, [monthStr])

  const fetchServiceExecutions = useCallback(async () => {
    try {
      const params = new URLSearchParams({ month: monthStr })
      setServiceExecutions(await fetchJson<ServiceExecution[]>(`/api/service-executions?${params.toString()}`))
    } catch (err) { console.error('Erro ao buscar execucoes de servico:', err) }
  }, [monthStr])

  const fetchPayments = useCallback(async () => {
    setLoadingPayments(true)
    try {
      const params = new URLSearchParams({ month: monthStr })
      setPayments(await fetchJson<Payment[]>(`/api/payments?${params.toString()}`))
    } catch (err) { console.error('Erro ao buscar pagamentos:', err) }
    finally { setLoadingPayments(false) }
  }, [monthStr])

  const fetchEvaluations = useCallback(async () => {
    try {
      const evals = await fetchJson<Evaluation[]>('/api/evaluations')
      const map = new Map<number, Evaluation>()
      evals.forEach(e => {
        if (e.status === 'CONCLUIDA') {
          const existing = map.get(e.patientId)
          if (!existing || e.id > existing.id) map.set(e.patientId, e)
        }
      })
      setEvaluationsMap(map)
    } catch (err) { console.error('Erro ao buscar avaliacoes:', err) }
  }, [])

  useEffect(() => {
    if (userRole === 'ADMIN') { fetchPatients(); fetchProfessionals(); fetchEvaluations() }
  }, [userRole, fetchPatients, fetchProfessionals, fetchEvaluations])

  useEffect(() => {
    if (userRole === 'ADMIN') fetchShifts()
  }, [userRole, fetchShifts])

  useEffect(() => {
    if (userRole === 'ADMIN') fetchServiceExecutions()
  }, [userRole, fetchServiceExecutions])

  useEffect(() => {
    if (userRole === 'ADMIN') fetchPayments()
  }, [userRole, fetchPayments])

  // ── Month nav ──
  function prevMonth() {
    if (month === 1) { setMonth(12); setYear(y => y - 1) } else setMonth(m => m - 1)
  }
  function nextMonth() {
    if (month === 12) { setMonth(1); setYear(y => y + 1) } else setMonth(m => m + 1)
  }
  function goToToday() {
    setYear(today.getFullYear()); setMonth(today.getMonth() + 1)
  }

  // ── Fetch contract period for selected patient ──
  const fetchContractPeriod = async (patientId: number) => {
    try {
      const contracts = await fetchJson<any[]>(`/api/contracts`)
      const activeContract = contracts.find((c: any) => c.patientId === patientId && c.status === 'ASSINADO')
      if (activeContract) {
        setContractPeriod({ startDate: activeContract.startDate, endDate: activeContract.endDate })
      } else {
        setContractPeriod(null)
      }
    } catch {
      setContractPeriod(null)
    }
  }

  // ── N1 → N2 ──
  function openPatientWorkspace(patientId: number) {
    setSelectedPatientId(patientId)
    fetchContractPeriod(patientId)
  }
  function closeWorkspace() {
    setSelectedPatientId(null)
    setContractPeriod(null)
  }
  function switchPatient(patientId: number) {
    setSelectedPatientId(patientId)
    fetchContractPeriod(patientId)
  }

  // ── Shift CRUD ──
  function openAddShift(day: number, prefillPatientId?: number) {
    const dateStr = fmtDate(year, month, day)
    const pid = prefillPatientId ?? selectedPatientId
    // Pre-fill times from schedule
    let startTime = '07:00'
    let endTime = '19:00'
    if (pid) {
      const patient = patients.find(p => p.id === pid)
      if (patient) {
        const scheduleDaysParsed = parseJSON<(string | ScheduleDay)[]>(patient.scheduleDays, [])
        const dow = getDayOfWeek(dateStr)
        const match = scheduleDaysParsed.find(sd => typeof sd !== 'string' && sd.day === dow) as ScheduleDay | undefined
        if (match && match.start && match.end) { startTime = match.start; endTime = match.end }
      }
    }
    setEditingShift(null)
    setUseShiftPayOverride(false)
    setPendingShiftSubmitAction('draft')
    setShiftForm({
      patientId: pid ? String(pid) : '',
      professionalId: '',
      date: dateStr,
      startTime,
      endTime,
      notes: '',
      status: 'RASCUNHO',
      payOverrideAmount: 0,
      payOverrideReason: '',
    })
    setShowShiftModal(true)
  }

  function openEditShift(shift: Shift) {
    setEditingShift(shift)
    setUseShiftPayOverride(shift.payOverrideAmount != null)
    setPendingShiftSubmitAction('keep')
    setShiftForm({
      patientId: String(shift.patientId),
      professionalId: String(shift.professionalId),
      date: shift.date,
      startTime: shift.startTime,
      endTime: shift.endTime,
      notes: shift.notes || '',
      status: shift.status,
      payOverrideAmount: shift.payOverrideAmount ?? 0,
      payOverrideReason: shift.payOverrideReason || '',
    })
    setShowShiftModal(true)
  }

  function openCreateServiceForDate(executionDate: string, serviceCode?: string) {
    setServiceEditRequest(null)
    setServiceCreateRequest({
      token: Date.now(),
      executionDate,
      serviceCode,
    })
  }

  function openEditServiceExecution(executionId: number) {
    setServiceCreateRequest(null)
    setServiceEditRequest({
      token: Date.now(),
      executionId,
    })
  }

  async function handleSaveShift(submitAction: ShiftSubmitAction = 'keep', overridePwd?: string) {
    if (!shiftForm.patientId || !shiftForm.professionalId || !shiftForm.date || !shiftForm.startTime || !shiftForm.endTime) {
      setToast({ message: 'Preencha todos os campos obrigatorios', type: 'error' }); return
    }
    const patientIdNum = Number(shiftForm.patientId)
    const professionalIdNum = Number(shiftForm.professionalId)
    if (!Number.isFinite(patientIdNum) || patientIdNum <= 0 || !Number.isFinite(professionalIdNum) || professionalIdNum <= 0) {
      setToast({ message: 'Paciente/profissional inválido', type: 'error' }); return
    }
    const hours = calculateHours(shiftForm.startTime, shiftForm.endTime)
    if (hours <= 0) { setToast({ message: 'Horario de fim deve ser posterior ao de inicio', type: 'error' }); return }
    setPendingShiftSubmitAction(submitAction)
    setSaving(true)
    try {
      const effectiveStatus =
        submitAction === 'draft'
          ? OPERATIONAL_STATUS.RASCUNHO
          : submitAction === 'scheduled'
            ? OPERATIONAL_STATUS.CONFIRMADO
            : submitAction === 'invite'
              ? OPERATIONAL_STATUS.AGUARDANDO_ACEITE
              : shiftForm.status
      const payload: any = {
        patientId: patientIdNum,
        professionalId: professionalIdNum,
        date: shiftForm.date,
        startTime: shiftForm.startTime,
        endTime: shiftForm.endTime,
        hours,
        status: effectiveStatus,
        notes: shiftForm.notes || null,
        allocationType: 'MANUAL',
        payOverrideAmount: useShiftPayOverride ? shiftForm.payOverrideAmount : null,
        payOverrideReason: useShiftPayOverride ? (shiftForm.payOverrideReason || null) : null,
      }
      if (overridePwd) payload.overridePassword = overridePwd
      const url = editingShift ? `/api/shifts/${editingShift.id}` : '/api/shifts'
      const method = editingShift ? 'PUT' : 'POST'

      // eslint-disable-next-line no-restricted-globals -- Need raw response for 409 override flow
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (res.status === 409) {
        // Override required
        const data = await res.json()
        if (data.error === 'OVERRIDE_REQUIRED' && data.violations) {
          setOverrideViolations(data.violations)
          setOverridePassword('')
          setOverrideError('')
          setShowOverrideModal(true)
          setSaving(false)
          return
        }
      }

      if (res.status === 403) {
        const data = await res.json()
        if (data.error === 'Senha de override incorreta') {
          setOverrideError('Senha incorreta. Tente novamente.')
          setSaving(false)
          return
        }
      }

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new ApiError(res.status, data.error || `Erro HTTP ${res.status}`)
      }

      const savedShift = await res.json() as Shift

      if (submitAction === 'invite') {
        await fetchMutation(`/api/shifts/${savedShift.id}`, 'PUT', {
          status: OPERATIONAL_STATUS.AGUARDANDO_ACEITE,
          acceptanceStatus: ACCEPTANCE_STATUS.PENDENTE,
        })
      }

      setShowOverrideModal(false)
      setOverrideViolations([])
      const isOverride = !!overridePwd
      const toastMessage = submitAction === 'invite'
        ? (editingShift
          ? (isOverride ? 'Plantão atualizado com override e convite gerado' : 'Plantão atualizado e convite gerado')
          : (isOverride ? 'Plantão criado com override e convite gerado' : 'Plantão criado e convite gerado'))
        : submitAction === 'scheduled'
          ? (editingShift
            ? (isOverride ? 'Plantão atualizado com override e mantido agendado' : 'Plantão atualizado e mantido agendado')
            : (isOverride ? 'Plantão criado com override e já agendado' : 'Plantão criado e já agendado'))
          : editingShift
            ? (isOverride ? 'Plantão atualizado com override' : 'Plantão atualizado')
            : (isOverride ? 'Plantão criado com override (rascunho)' : 'Plantão criado como rascunho')
      setToast({ message: toastMessage, type: 'success' })
      setShowShiftModal(false)
      fetchShifts()
    } catch (err) {
      setToast({ message: err instanceof ApiError ? err.message : 'Erro ao salvar plantao', type: 'error' })
    } finally { setSaving(false) }
  }

  function handleOverrideConfirm() {
    if (!overridePassword) { setOverrideError('Digite a senha'); return }
    handleSaveShift(pendingShiftSubmitAction, overridePassword)
  }

  async function handleDeleteShift() {
    if (!editingShift) return
    setSaving(true)
    try {
      await fetchMutation(`/api/shifts/${editingShift.id}`, 'DELETE')
      setToast({ message: 'Plantao excluido', type: 'success' })
      setShowShiftModal(false); setShowDeleteConfirm(false); fetchShifts()
    } catch (err) {
      setToast({ message: err instanceof ApiError ? err.message : 'Erro ao excluir plantao', type: 'error' })
    } finally { setSaving(false) }
  }

  async function handleClearDayAllocations() {
    if (!dayPlanner) return
    setSaving(true)
    try {
      for (const shift of dayPlanner.shifts) {
        await fetchMutation(`/api/shifts/${shift.id}`, 'DELETE')
      }
      for (const execution of dayPlanner.services) {
        await fetchMutation(`/api/service-executions/${execution.id}`, 'DELETE')
      }
      setToast({ message: `Agenda de ${formatDateBR(dayPlanner.date)} deixada vaga`, type: 'success' })
      setShowDayPlannerClearConfirm(false)
      setDayPlanner(null)
      await Promise.all([fetchShifts(), fetchServiceExecutions()])
    } catch (err) {
      setToast({ message: err instanceof ApiError ? err.message : 'Erro ao limpar as alocações do dia', type: 'error' })
    } finally {
      setSaving(false)
    }
  }

  // ── Auto-assign ──
  function openAutoAssign(mode: 'fill_all' | 'fill_gaps' = 'fill_all') {
    const firstDay = fmtDate(year, month, 1)
    const lastDay = fmtDate(year, month, getDaysInMonth(year, month))
    let profType = ''
    let prefGender = 'INDIFERENTE'
    if (selectedPatientEval) {
      profType = selectedPatientEval.recommendedProfType || ''
      const mp = parseJSON<MatchPreferencesData>(selectedPatientEval.matchPreferences, {})
      prefGender = mp.preferredGender || 'INDIFERENTE'
    }
    // Default dates from contract period if available
    let startDate = firstDay
    let endDate = lastDay
    if (contractPeriod) {
      if (contractPeriod.startDate) {
        startDate = contractPeriod.startDate > todayStr ? contractPeriod.startDate : todayStr
        // Clamp to current month if contract start is before it
        if (startDate < firstDay) startDate = firstDay
      }
      if (contractPeriod.endDate) {
        endDate = contractPeriod.endDate < lastDay ? contractPeriod.endDate : lastDay
      }
    }
    setAutoForm({
      patientId: selectedPatientId ? String(selectedPatientId) : '',
      startDate, endDate,
      mode, professionalType: profType, preferredGender: prefGender,
    })
    setPreviewShifts(null); setPreviewErrors([]); setShowAutoAssignModal(true)
  }

  function getWorkspaceBounds() {
    const firstDay = fmtDate(year, month, 1)
    const lastDay = fmtDate(year, month, getDaysInMonth(year, month))

    let startDate = firstDay
    let endDate = lastDay

    if (contractPeriod) {
      if (contractPeriod.startDate) {
        startDate = contractPeriod.startDate > todayStr ? contractPeriod.startDate : todayStr
        if (startDate < firstDay) startDate = firstDay
      }
      if (contractPeriod.endDate) {
        endDate = contractPeriod.endDate < lastDay ? contractPeriod.endDate : lastDay
      }
    }

    return { startDate, endDate }
  }

  async function handleAutoPreview() {
    if (!autoForm.patientId) { setToast({ message: 'Selecione um paciente', type: 'error' }); return }
    setSaving(true)
    try {
      const data = await fetchMutation<{ preview: boolean; shifts: PreviewShift[]; created: number; skipped: number; errors: string[] }>('/api/shifts/auto-assign', 'POST', {
        patientId: autoForm.patientId, startDate: autoForm.startDate, endDate: autoForm.endDate,
        mode: `${autoForm.mode}_preview`, professionalType: autoForm.professionalType || undefined,
        preferredGender: autoForm.preferredGender || undefined,
      })
      setPreviewShifts(data.shifts || []); setPreviewErrors(data.errors || [])
    } catch (err) {
      setToast({ message: err instanceof ApiError ? err.message : 'Erro de conexao', type: 'error' })
    } finally { setSaving(false) }
  }

  async function handleAutoConfirm() {
    if (!previewShifts || previewShifts.length === 0) return
    setSaving(true)
    try {
      const data = await fetchMutation<{ created: number; errors: string[] }>('/api/shifts/auto-assign', 'POST', {
        patientId: autoForm.patientId, startDate: autoForm.startDate, endDate: autoForm.endDate,
        mode: autoForm.mode, professionalType: autoForm.professionalType || undefined,
        preferredGender: autoForm.preferredGender || undefined,
      })
      setToast({ message: `${data.created} turno(s) criado(s) como rascunho`, type: 'success' })
      setShowAutoAssignModal(false); setPreviewShifts(null); fetchShifts()
    } catch (err) {
      setToast({ message: err instanceof ApiError ? err.message : 'Erro de conexao', type: 'error' })
    } finally { setSaving(false) }
  }

  async function handleAutoServiceAssign(mode: 'fill_all' | 'fill_gaps' = 'fill_all') {
    if (!selectedPatientId) return
    const { startDate, endDate } = getWorkspaceBounds()
    let professionalType = ''
    let preferredGender = 'INDIFERENTE'

    if (selectedPatientEval) {
      professionalType = selectedPatientEval.recommendedProfType || ''
      const matchPrefs = parseJSON<MatchPreferencesData>(selectedPatientEval.matchPreferences, {})
      preferredGender = matchPrefs.preferredGender || 'INDIFERENTE'
    }

    setSaving(true)
    try {
      const result = await fetchMutation<{ created: number; skipped: number; errors: string[] }>(
        '/api/service-executions/auto-assign',
        'POST',
        {
          patientId: selectedPatientId,
          startDate,
          endDate,
          mode,
          professionalType: professionalType || undefined,
          preferredGender: preferredGender || undefined,
        }
      )

      const baseMessage = `${result.created} serviço(s) criado(s) em rascunho`
      if (result.errors.length > 0) {
        setToast({
          message: `${baseMessage}. ${result.errors.length} pendência(s) ficaram sem profissional.`,
          type: 'info',
        })
      } else {
        setToast({ message: baseMessage, type: 'success' })
      }

      fetchServiceExecutions()
    } catch (err) {
      setToast({ message: err instanceof ApiError ? err.message : 'Erro ao preencher serviços automaticamente', type: 'error' })
    } finally {
      setSaving(false)
    }
  }

  // ── Batch operations ──
  async function handleConfirmAllDrafts() {
    const drafts = selectedPatientShifts.filter(s => s.status === 'RASCUNHO')
    if (drafts.length === 0) { setToast({ message: 'Nenhum rascunho para confirmar', type: 'info' }); return }
    setSaving(true)
    let confirmed = 0; let errors = 0
    for (const draft of drafts) {
      try { await fetchMutation(`/api/shifts/${draft.id}`, 'PUT', { status: OPERATIONAL_STATUS.CONFIRMADO }); confirmed++ }
      catch { errors++ }
    }
    setToast({ message: `${confirmed} turno(s) confirmado(s)${errors > 0 ? `, ${errors} erro(s)` : ''}`, type: errors > 0 ? 'info' : 'success' })
    setShowBatchConfirmModal(false); setSaving(false); fetchShifts()
  }

  async function handleConfirmAllServiceDrafts() {
    const drafts = selectedPatientServiceExecutions.filter((execution) => {
      const normalized = normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO
      return normalized === OPERATIONAL_STATUS.RASCUNHO
    })
    if (drafts.length === 0) {
      setToast({ message: 'Nenhum rascunho de serviço para confirmar', type: 'info' })
      return
    }
    setSaving(true)
    let confirmed = 0
    let errors = 0
    for (const draft of drafts) {
      try {
        await fetchMutation(`/api/service-executions/${draft.id}`, 'PUT', { status: OPERATIONAL_STATUS.CONFIRMADO })
        confirmed++
      } catch {
        errors++
      }
    }
    setToast({
      message: `${confirmed} serviço(s) confirmado(s)${errors > 0 ? `, ${errors} erro(s)` : ''}`,
      type: errors > 0 ? 'info' : 'success',
    })
    setShowBatchConfirmServiceModal(false)
    setSaving(false)
    fetchServiceExecutions()
  }

  // Send individual invites (one token per shift)
  async function handleSendInvites() {
    const scheduled = selectedPatientShifts.filter(s =>
      ![OPERATIONAL_STATUS.CANCELADO, OPERATIONAL_STATUS.REALIZADO, OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA].includes(s.status as any) &&
      !s.acceptanceToken &&
      s.acceptanceStatus !== ACCEPTANCE_STATUS.PENDENTE &&
      s.acceptanceStatus !== ACCEPTANCE_STATUS.ACEITO
    )
    if (scheduled.length === 0) { setToast({ message: 'Nenhum plantão elegível para convite', type: 'info' }); return }
    setSaving(true)
    let sent = 0
    for (const s of scheduled) {
      try { await fetchMutation(`/api/shifts/${s.id}`, 'PUT', { acceptanceStatus: ACCEPTANCE_STATUS.PENDENTE }); sent++ }
      catch { /* continue */ }
    }
    setToast({ message: `${sent} convite(s) unitário(s) gerado(s). Copie os links e envie via WhatsApp.`, type: 'success' })
    setSaving(false); fetchShifts()
  }

  async function handleSendServiceInvites() {
    const scheduled = selectedPatientServiceExecutions.filter((execution) => {
      const normalized = normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO
      return normalized !== OPERATIONAL_STATUS.CANCELADO &&
      normalized !== OPERATIONAL_STATUS.REALIZADO &&
      normalized !== OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA &&
      !execution.acceptanceToken &&
      execution.acceptanceStatus !== ACCEPTANCE_STATUS.PENDENTE &&
      execution.acceptanceStatus !== ACCEPTANCE_STATUS.ACEITO
    })
    if (scheduled.length === 0) {
      setToast({ message: 'Nenhum serviço elegível para convite', type: 'info' })
      return
    }
    setSaving(true)
    let sent = 0
    for (const execution of scheduled) {
      try {
        await fetchMutation(`/api/service-executions/${execution.id}`, 'PUT', {
          acceptanceStatus: ACCEPTANCE_STATUS.PENDENTE,
        })
        sent++
      } catch {
        // continue
      }
    }
    setToast({ message: `${sent} convite(s) unitário(s) de serviço gerado(s). Copie os links e envie via WhatsApp.`, type: 'success' })
    setSaving(false)
    fetchServiceExecutions()
  }

  // Send single invite for a specific shift
  async function handleSendSingleInvite(shiftId: number) {
    setSaving(true)
    try {
      await fetchMutation(`/api/shifts/${shiftId}`, 'PUT', { acceptanceStatus: ACCEPTANCE_STATUS.PENDENTE })
      setToast({ message: 'Convite unitário gerado. Copie o link e envie via WhatsApp.', type: 'success' })
      fetchShifts()
    } catch (err) {
      setToast({ message: err instanceof ApiError ? err.message : 'Erro ao gerar convite', type: 'error' })
    } finally { setSaving(false) }
  }

  async function handleSendSingleServiceInvite(executionId: number) {
    setSaving(true)
    try {
      await fetchMutation(`/api/service-executions/${executionId}`, 'PUT', { acceptanceStatus: ACCEPTANCE_STATUS.PENDENTE })
      setToast({ message: 'Convite unitário de serviço gerado. Copie o link e envie via WhatsApp.', type: 'success' })
      fetchServiceExecutions()
    } catch (err) {
      setToast({ message: err instanceof ApiError ? err.message : 'Erro ao gerar convite de serviço', type: 'error' })
    } finally { setSaving(false) }
  }

  // Send grouped invite (one link for all shifts of same patient+professional)
  function openGroupInviteModal(profId: number, kind: InviteResourceKind) {
    setGroupInviteModalState({ professionalId: profId, kind })
  }

  async function handleSendGroupInvite() {
    if (!groupInviteModalState || !selectedPatientId) return
    const { professionalId, kind } = groupInviteModalState
    const eligibleShifts = kind === 'shift'
      ? selectedPatientShifts.filter(s =>
          s.professionalId === professionalId &&
          ![OPERATIONAL_STATUS.CANCELADO, OPERATIONAL_STATUS.REALIZADO, OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA].includes(s.status as any) &&
          s.acceptanceStatus !== ACCEPTANCE_STATUS.PENDENTE &&
          s.acceptanceStatus !== ACCEPTANCE_STATUS.ACEITO
        )
      : []
    const eligibleServices = kind === 'service'
      ? selectedPatientServiceExecutions.filter((execution) => {
          const normalized = normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO
          return execution.professionalId === professionalId &&
            normalized !== OPERATIONAL_STATUS.CANCELADO &&
            normalized !== OPERATIONAL_STATUS.REALIZADO &&
            normalized !== OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA &&
            execution.acceptanceStatus !== ACCEPTANCE_STATUS.PENDENTE &&
            execution.acceptanceStatus !== ACCEPTANCE_STATUS.ACEITO
        })
      : []

    if (kind === 'shift' && eligibleShifts.length === 0) {
      setToast({ message: 'Nenhum plantão elegível para convite agrupado', type: 'info' })
      setGroupInviteModalState(null)
      return
    }
    if (kind === 'service' && eligibleServices.length === 0) {
      setToast({ message: 'Nenhum serviço elegível para convite agrupado', type: 'info' })
      setGroupInviteModalState(null)
      return
    }
    setSaving(true)
    try {
      const result = kind === 'shift'
        ? await fetchMutation<{ groupToken: string; updated: number; professionalName: string }>(
            '/api/shifts/invite-group',
            'POST',
            { shiftIds: eligibleShifts.map(s => s.id) }
          )
        : await fetchMutation<{ groupToken: string; updated: number; professionalName: string }>(
            '/api/service-executions/invite-group',
            'POST',
            { executionIds: eligibleServices.map(execution => execution.id) }
          )
      const groupLink = `${window.location.origin}/aceite/${result.groupToken}`
      const copyResult = await copyTextWithFallback(groupLink)
      const resourceLabel = kind === 'shift' ? 'plantão(ões)' : 'serviço(s)'
      setToast({
        message: copyResult === 'copied'
          ? `Convite agrupado com ${result.updated} ${resourceLabel} gerado e link copiado!`
          : `Convite agrupado com ${result.updated} ${resourceLabel} gerado. O link foi exibido para cópia manual.`,
        type: 'success',
      })
      setGroupInviteModalState(null)
      if (kind === 'shift') {
        fetchShifts()
      } else {
        fetchServiceExecutions()
      }
    } catch (err) {
      setToast({ message: err instanceof ApiError ? err.message : 'Erro ao gerar convite agrupado', type: 'error' })
    } finally { setSaving(false) }
  }

  async function handleCopyPendingGroupedInvite(professionalId: number, kind: InviteResourceKind) {
    const groupedPendingShifts = kind === 'shift'
      ? wpPendingInvites.filter(s => s.professionalId === professionalId)
      : []
    const groupedPendingServices = kind === 'service'
      ? wpPendingServiceInvites.filter(execution => execution.professionalId === professionalId)
      : []
    const groupedPending = kind === 'shift' ? groupedPendingShifts : groupedPendingServices
    if (groupedPending.length < 2) {
      setToast({ message: 'Nao ha convites pendentes suficientes para agrupamento', type: 'info' })
      return
    }

    setSaving(true)
    try {
      const existingGroupTokens = Array.from(new Set(groupedPending.map(item => item.groupToken).filter(Boolean)))
      let groupToken: string | null = existingGroupTokens.length === 1 ? existingGroupTokens[0] ?? null : null

      if (!groupToken) {
        const result = kind === 'shift'
          ? await fetchMutation<{ groupToken: string; updated: number; professionalName: string }>(
              '/api/shifts/invite-group',
              'POST',
              { shiftIds: groupedPendingShifts.map(s => s.id) }
            )
          : await fetchMutation<{ groupToken: string; updated: number; professionalName: string }>(
              '/api/service-executions/invite-group',
              'POST',
              { executionIds: groupedPendingServices.map(execution => execution.id) }
            )
        groupToken = result.groupToken
        if (kind === 'shift') {
          await fetchShifts()
        } else {
          await fetchServiceExecutions()
        }
      }

      if (!groupToken) {
        throw new Error('Nao foi possivel gerar token agrupado')
      }

      const groupLink = `${window.location.origin}/aceite/${groupToken}`
      const copyResult = await copyTextWithFallback(groupLink)
      const resourceLabel = kind === 'shift' ? 'plantoes' : 'serviços'
      setToast({
        message: copyResult === 'copied'
          ? `Link agrupado copiado (${groupedPending.length} ${resourceLabel}).`
          : `Link agrupado exibido para copia manual (${groupedPending.length} ${resourceLabel}).`,
        type: 'success',
      })
    } catch (err) {
      setToast({ message: err instanceof ApiError ? err.message : 'Erro ao copiar convite agrupado', type: 'error' })
    } finally {
      setSaving(false)
    }
  }

  // ── Payments ──
  async function handleGeneratePayments(source: 'fixed' | 'shifts' = 'fixed') {
    setSaving(true)
    try {
      const data = await fetchMutation<{ generated: number; skipped: number }>('/api/payments/generate', 'POST', {
        month: monthStr, source, patientId: selectedPatientId || undefined,
      })
      setToast({ message: `${data.generated} pagamento(s) gerado(s), ${data.skipped} pulado(s)`, type: 'success' })
      fetchPayments()
    } catch (err) {
      setToast({ message: err instanceof ApiError ? err.message : 'Erro de conexao', type: 'error' })
    } finally { setSaving(false) }
  }

  async function handleMarkAsPaid(paymentId: number) {
    try {
      await fetchMutation(`/api/payments/${paymentId}`, 'PUT', { status: 'PAGO', paidAt: todayStr })
      setToast({ message: 'Pagamento marcado como pago', type: 'success' }); fetchPayments()
    } catch (err) {
      setToast({ message: err instanceof ApiError ? err.message : 'Erro', type: 'error' })
    }
  }

  async function handleDeletePayment(paymentId: number) {
    try {
      await fetchMutation(`/api/payments/${paymentId}`, 'DELETE')
      setToast({ message: 'Pagamento excluido', type: 'success' }); fetchPayments()
    } catch (err) {
      setToast({ message: err instanceof ApiError ? err.message : 'Erro', type: 'error' })
    }
  }

  // ── Access check ──
  if (sessionStatus === 'loading') return <Spinner />
  if (userRole !== 'ADMIN') {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-8 text-center max-w-md">
          <h2 className="text-xl font-semibold text-slate-800 mb-2">Acesso Restrito</h2>
          <p className="text-slate-500">Esta pagina e exclusiva para administradores.</p>
        </div>
      </div>
    )
  }

  // =====================================================================
  // RENDER
  // =====================================================================

  const isWorkspace = selectedPatientId !== null

  return (
    <div className="space-y-4">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* ================================================================= */}
      {/* SHARED HEADER                                                      */}
      {/* ================================================================= */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
        {/* Line 1: Title / breadcrumb + month nav + toggle/search */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-center gap-3">
            {isWorkspace ? (
              <button
                onClick={closeWorkspace}
                className="flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:text-teal-900 transition-colors"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
                Visao Global
              </button>
            ) : null}
            <h1 className="text-2xl font-bold text-slate-800">
              {isWorkspace ? (
                <span className="flex items-center gap-2">
                  <span className="text-slate-400 font-normal text-lg">Alocação</span>
                  <svg className="w-4 h-4 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                  {selectedPatient?.name}
                </span>
              ) : 'Alocação'}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            {/* Month nav */}
            <div className="flex items-center gap-1">
              <button onClick={prevMonth} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
              </button>
              <span className="text-sm font-semibold text-slate-800 min-w-[140px] text-center">
                {MONTH_NAMES[month - 1]} {year}
              </span>
              <button onClick={nextMonth} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
              </button>
              <button onClick={goToToday} className="ml-1 px-2.5 py-1 text-[11px] font-medium bg-slate-100 text-slate-600 rounded-lg hover:bg-slate-200">Hoje</button>
            </div>

            {/* Search (N1) */}
            {!isWorkspace && (
              <div className="relative">
                <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Buscar paciente..."
                  className="pl-8 pr-3 py-1.5 w-48 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-teal-500"
                />
              </div>
            )}

            {/* Patient switcher (N2) */}
            {isWorkspace && (
              <select
                value={selectedPatientId ?? ''}
                onChange={e => switchPatient(parseInt(e.target.value, 10))}
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-teal-500"
              >
                {activePatients.map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            )}

            {/* Toggle (N1 only) */}
            {!isWorkspace && (
              <div className="flex rounded-lg border border-slate-300 overflow-hidden">
                <button
                  onClick={() => setGlobalView('patients')}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                    globalView === 'patients'
                      ? 'bg-slate-800 text-white'
                      : 'bg-white text-slate-500 hover:bg-slate-50'
                  }`}
                  title="Visualizar por pacientes"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" /></svg>
                </button>
                <button
                  onClick={() => setGlobalView('calendar')}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                    globalView === 'calendar'
                      ? 'bg-slate-800 text-white'
                      : 'bg-white text-slate-500 hover:bg-slate-50'
                  }`}
                  title="Visualizar por calendario"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Line 2: Metrics */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
          {isWorkspace ? (
            <>
              <MetricCard label={selectedPatientCareType === CARE_TYPE.HIBRIDO ? "Atendimentos no mês" : selectedPatientCareType === CARE_TYPE.SERVICO ? "Serviços no mês" : "Turnos no mês"} value={String(selectedPatientStats?.totalShifts ?? 0)} />
              <MetricCard label="Rascunhos" value={String(selectedPatientStats?.drafts ?? 0)} accent={selectedPatientStats?.drafts ? 'amber' : undefined} />
              <MetricCard label="Aguard. aceite" value={String(selectedPatientStats?.pendingAcceptance ?? 0)} accent={selectedPatientStats?.pendingAcceptance ? 'blue' : undefined} />
              <MetricCard label="Cobertura" value={`${Math.max(0, selectedPatientStats?.coverage ?? 0)}%`} accent={selectedPatientStats?.coverage === 100 ? 'emerald' : undefined}>
                <div className="w-full h-1.5 bg-slate-200 rounded-full mt-1">
                  <div className={`h-full rounded-full ${COVERAGE_BAR_COLOR(Math.max(0, selectedPatientStats?.coverage ?? 0))}`} style={{ width: `${Math.max(0, Math.min(100, selectedPatientStats?.coverage ?? 0))}%` }} />
                </div>
              </MetricCard>
            </>
          ) : (
            <>
              <MetricCard label="Pacientes ativos" value={String(globalMetrics.total)} />
              <MetricCard label="Cobertos 100%" value={String(globalMetrics.fullyCovered)} accent={globalMetrics.fullyCovered === globalMetrics.total ? 'emerald' : undefined} />
              <MetricCard label="Rascunhos pendentes" value={String(globalMetrics.totalDrafts)} accent={globalMetrics.totalDrafts ? 'amber' : undefined} />
              <MetricCard label="Aguard. aceite" value={String(globalMetrics.totalPending)} accent={globalMetrics.totalPending ? 'blue' : undefined} />
            </>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* N1: GLOBAL VIEWS                                                   */}
      {/* ================================================================= */}
      {!isWorkspace && (
        <div className="transition-opacity duration-150">
          {/* ── MODE A: PATIENTS CARDS ── */}
          {globalView === 'patients' && (
            <div className="space-y-4">
              {/* Filters */}
              <div className="flex flex-wrap gap-2">
                <select value={filterUrgency} onChange={e => setFilterUrgency(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white">
                  <option value="">Todas urgências</option>
                  <option value="critical">Com gaps/recusas</option>
                  <option value="warning">Com rascunhos</option>
                  <option value="waiting">Aguardando aceite</option>
                  <option value="complete">Completos</option>
                  <option value="neutral">Sem agenda</option>
                </select>
              </div>

              {/* Cards grid */}
              {loadingPatients || loadingShifts ? <Spinner /> : sortedPatients.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
                  <p className="text-slate-500">Nenhum paciente encontrado.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {sortedPatients.map(patient => {
                    const stats = patientStatsMap.get(patient.id)!
                    const ev = evaluationsMap.get(patient.id)
                    return (
                      <PatientCard
                        key={patient.id}
                        patient={patient}
                        stats={stats}
                        evaluation={ev}
                        onClick={() => openPatientWorkspace(patient.id)}
                      />
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* ── MODE B: GLOBAL CALENDAR ── */}
          {globalView === 'calendar' && (
            <div className="space-y-4">
              {/* Toolbar: filters + view mode toggle */}
              <div className="flex flex-wrap items-center gap-2">
                <select value={calendarHighlightPatient} onChange={e => setCalendarHighlightPatient(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-teal-500 focus:border-teal-500">
                  <option value="">Todos os pacientes</option>
                  {activePatients.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <select value={calendarHighlightProf} onChange={e => setCalendarHighlightProf(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm bg-white focus:ring-2 focus:ring-teal-500 focus:border-teal-500">
                  <option value="">Todos os profissionais</option>
                  {professionals.filter(p => p.status === 'ATIVO').map(p => <option key={p.id} value={p.id}>{p.name} ({PROF_TYPE_SHORT[p.type]})</option>)}
                </select>
                <div className="ml-auto flex items-center rounded-lg border border-slate-300 overflow-hidden">
                  <button onClick={() => setCalViewMode('compact')} className={`px-2.5 py-1.5 text-[11px] font-medium transition-colors ${calViewMode === 'compact' ? 'bg-slate-800 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'}`} title="Modo compacto">Compacto</button>
                  <button onClick={() => setCalViewMode('detailed')} className={`px-2.5 py-1.5 text-[11px] font-medium transition-colors ${calViewMode === 'detailed' ? 'bg-slate-800 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'}`} title="Modo detalhado">Detalhado</button>
                </div>
                {/* Legend inline */}
                <div className="hidden lg:flex items-center gap-3 ml-2 text-[10px] text-slate-400">
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-50 border border-emerald-200" />100%</span>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-amber-50 border border-amber-200" />Parcial</span>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-red-50 border border-red-200" />Gaps</span>
                </div>
              </div>

              {/* Calendar grid */}
              {loadingShifts ? <Spinner /> : (
                <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                  {/* Weekday headers */}
                  <div className="grid grid-cols-7 border-b border-slate-200">
                    {WEEKDAY_HEADERS.map((d, i) => (
                      <div key={d} className={`py-2 text-center text-[11px] font-semibold uppercase tracking-wider ${i === 0 || i === 6 ? 'text-slate-400 bg-slate-50' : 'text-slate-600'}`}>
                        {d}
                      </div>
                    ))}
                  </div>

                  {/* Weeks */}
                  {calendarData.map((week, wi) => (
                    <div key={wi} className="grid grid-cols-7 border-b border-slate-100 last:border-b-0">
                      {week.map((day, di) => {
                        if (day === null) return <div key={di} className={`${calViewMode === 'compact' ? 'min-h-[90px]' : 'min-h-[130px]'} bg-slate-50/50`} />

                        const dateStr = fmtDate(year, month, day)
                        const isToday = dateStr === todayStr
                        const isWeekend = di === 0 || di === 6
                        const dayShifts = (shiftsByDate.get(dateStr) || []).filter((shift) =>
                          COVERED_OPERATIONAL_STATUSES.has(normalizeOperationalStatus(shift.status, shift.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO)
                        )
                        const dayServiceExecutions = (serviceExecutionsByDate.get(dateStr) || []).filter(
                          (execution) =>
                            COVERED_OPERATIONAL_STATUSES.has(normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO)
                        )
                        const isHovered = hoveredCalDay === dateStr

                        // Highlight filter
                        const hlPatient = calendarHighlightPatient ? parseInt(calendarHighlightPatient) : null
                        const hlProf = calendarHighlightProf ? parseInt(calendarHighlightProf) : null

                        // Compute day stats
                        type PatientDayInfo = { id: number; name: string; covered: boolean; status: string | null; acceptStatus: string | null; prof: string | null; matchesFilter: boolean }
                        const patientDayList: PatientDayInfo[] = []
                        activePatients.forEach(p => {
                          const evaluation = evaluationsMap.get(p.id) || null
                          const { shiftSlots, serviceSlots } = getPatientDayRequirements(p, evaluation, dateStr)
                          const requiresShift = shiftSlots.length > 0
                          const requiresService = serviceSlots.length > 0
                          if (!requiresShift && !requiresService) return

                          const patientShiftsOnDate = dayShifts.filter((shift) => shift.patientId === p.id)
                          const patientServicesOnDate = dayServiceExecutions.filter(
                            (execution) => execution.patientId === p.id
                          )
                          const shiftCovered = !requiresShift || patientShiftsOnDate.length > 0
                          const serviceCovered =
                            !requiresService || serviceSlots.every((slot) => serviceSlotCovered(slot, patientServicesOnDate))
                          const covered = shiftCovered && serviceCovered
                          const representativeShift = patientShiftsOnDate[0]
                          const representativeService = patientServicesOnDate[0]
                          const matchesPatientFilter = !hlPatient || hlPatient === p.id
                          const matchesProfFilter = !hlProf || patientShiftsOnDate.some((shift) => shift.professionalId === hlProf) || patientServicesOnDate.some((execution) => execution.professionalId === hlProf)
                          patientDayList.push({
                            id: p.id,
                            name: p.name,
                            covered,
                            status: normalizeOperationalStatus(
                              representativeShift?.status || representativeService?.status || null,
                              representativeShift?.acceptanceStatus || representativeService?.acceptanceStatus || null,
                            ),
                            acceptStatus: representativeShift?.acceptanceStatus || representativeService?.acceptanceStatus || null,
                            prof: representativeShift
                              ? abbreviateName(representativeShift.professional.name)
                              : representativeService
                              ? abbreviateName(representativeService.professional.name)
                              : null,
                            matchesFilter: matchesPatientFilter && matchesProfFilter,
                          })
                        })

                        const patientsNeeding = patientDayList.length
                        const patientsCovered = patientDayList.filter(p => p.covered).length
                        const gapsCount = patientsNeeding - patientsCovered
                        const draftsCount = patientDayList.filter(p => p.status === OPERATIONAL_STATUS.RASCUNHO).length
                        const pendingCount = patientDayList.filter(p => p.status === OPERATIONAL_STATUS.AGUARDANDO_ACEITE).length
                        const confirmedCount = patientDayList.filter(
                          (p) => p.status && CONFIRMED_OPERATIONAL_STATUSES.has(p.status as any),
                        ).length
                        const dayPct = patientsNeeding > 0 ? Math.round((patientsCovered / patientsNeeding) * 100) : -1

                        // Sort: gaps first, then drafts, then pending, then confirmed
                        const sortedPatients = [...patientDayList].sort((a, b) => {
                          const score = (p: PatientDayInfo) => {
                            if (!p.covered) return 0 // GAP — top
                            if (p.status === OPERATIONAL_STATUS.RASCUNHO) return 1
                            if (p.status === OPERATIONAL_STATUS.AGUARDANDO_ACEITE) return 2
                            return 3 // confirmed
                          }
                          return score(a) - score(b)
                        })

                        // When filter is active, show only matching, don't dim
                        const hasFilter = !!hlPatient || !!hlProf
                        const visiblePatients = hasFilter ? sortedPatients.filter(p => p.matchesFilter) : sortedPatients

                        // Cell background — status heatmap
                        const cellBg = patientsNeeding === 0
                          ? (isWeekend ? 'bg-slate-50/70' : 'bg-white')
                          : CELL_BG_TINT(dayPct, gapsCount > 0)

                        return (
                          <div
                            key={di}
                            className={`${calViewMode === 'compact' ? 'min-h-[90px]' : 'min-h-[130px]'} p-1.5 border-r border-slate-100 last:border-r-0 relative transition-colors ${cellBg} ${isToday ? 'ring-2 ring-inset ring-teal-500' : ''} group`}
                            onMouseEnter={() => setHoveredCalDay(dateStr)}
                            onMouseLeave={() => setHoveredCalDay(null)}
                          >
                            {/* Row 1: Day number + coverage bar */}
                            <div className="flex items-center gap-1.5 mb-1.5">
                              <span className={`text-xs font-semibold flex-shrink-0 ${
                                isToday ? 'bg-teal-600 text-white w-6 h-6 rounded-full flex items-center justify-center' : isWeekend ? 'text-slate-400' : 'text-slate-700'
                              }`}>{day}</span>
                              {patientsNeeding > 0 && (
                                <>
                                  <div className="flex-1 h-1.5 bg-slate-200/80 rounded-full overflow-hidden">
                                    <div className={`h-full rounded-full transition-all ${COVERAGE_BAR_COLOR(dayPct)}`} style={{ width: `${Math.max(0, Math.min(100, dayPct))}%` }} />
                                  </div>
                                  <span className={`text-[10px] font-semibold flex-shrink-0 ${COVERAGE_TEXT_COLOR(dayPct)}`}>{patientsCovered}/{patientsNeeding}</span>
                                </>
                              )}
                            </div>

                            {/* Row 2: Status badges (compact mode) */}
                            {calViewMode === 'compact' && patientsNeeding > 0 && (
                              <div className="flex flex-wrap items-center gap-1 mb-1">
                                {confirmedCount > 0 && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded-full">
                                    ✓{confirmedCount}
                                  </span>
                                )}
                                {gapsCount > 0 && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-red-700 bg-red-100 px-1.5 py-0.5 rounded-full">
                                    ●{gapsCount}
                                  </span>
                                )}
                                {draftsCount > 0 && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded-full">
                                    *{draftsCount}
                                  </span>
                                )}
                                {pendingCount > 0 && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-blue-700 bg-blue-100 px-1.5 py-0.5 rounded-full">
                                    !{pendingCount}
                                  </span>
                                )}
                              </div>
                            )}

                            {/* Row 3: Patient lines (detailed mode or hover popover) */}
                            {calViewMode === 'detailed' && (
                              <div className="space-y-px">
                                {visiblePatients.slice(0, 5).map(p => (
                                  <div
                                    key={p.id}
                                    onClick={() => openPatientWorkspace(p.id)}
                                    className={`text-[11px] leading-snug cursor-pointer rounded px-1 py-0.5 flex items-center gap-1 transition-colors ${
                                      p.covered
                                        ? 'hover:bg-teal-50/80'
                                        : 'hover:bg-red-50/80'
                                    }`}
                                  >
                                    {/* Status dot */}
                                    <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                                      !p.covered ? 'bg-red-400' :
                                      p.status === OPERATIONAL_STATUS.RASCUNHO ? 'bg-amber-400' :
                                      p.status === OPERATIONAL_STATUS.AGUARDANDO_ACEITE ? 'bg-blue-400' :
                                      'bg-emerald-500'
                                    }`} />
                                    {/* Patient name */}
                                    <span className={`font-medium truncate ${!p.covered ? 'text-red-600' : 'text-slate-700'}`}>
                                      {abbreviateName(p.name)}
                                    </span>
                                    {/* Professional (if covered) */}
                                    {p.prof && (
                                      <span className="text-slate-400 truncate text-[10px] hidden xl:inline">{p.prof}</span>
                                    )}
                                    {/* Gap label */}
                                    {!p.covered && (
                                      <span className="text-[9px] font-bold text-red-500 flex-shrink-0">GAP</span>
                                    )}
                                  </div>
                                ))}
                                {/* Overflow */}
                                {visiblePatients.length > 5 && (
                                  <div className="text-[10px] text-slate-400 font-medium px-1 py-0.5">
                                    +{visiblePatients.length - 5} paciente{visiblePatients.length - 5 > 1 ? 's' : ''}
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Compact mode: show top gaps as mini-list when hovered */}
                            {calViewMode === 'compact' && isHovered && patientsNeeding > 0 && (
                              <div className="absolute z-30 left-0 right-0 top-full mt-px bg-white border border-slate-200 rounded-b-lg shadow-lg p-2 space-y-px" style={{ minWidth: '180px' }}>
                                <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1 px-1">
                                  {formatDateBR(dateStr)} · {patientsCovered}/{patientsNeeding} cobertos
                                </div>
                                {sortedPatients.slice(0, 10).map(p => (
                                  <div
                                    key={p.id}
                                    onClick={() => openPatientWorkspace(p.id)}
                                    className="text-[11px] leading-snug cursor-pointer rounded px-1.5 py-1 flex items-center gap-1.5 hover:bg-teal-50 transition-colors"
                                  >
                                    <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                                      !p.covered ? 'bg-red-400' :
                                      p.status === OPERATIONAL_STATUS.RASCUNHO ? 'bg-amber-400' :
                                      p.status === OPERATIONAL_STATUS.AGUARDANDO_ACEITE ? 'bg-blue-400' :
                                      'bg-emerald-500'
                                    }`} />
                                    <span className={`font-medium ${!p.covered ? 'text-red-600' : 'text-slate-700'}`}>
                                      {abbreviateName(p.name)}
                                    </span>
                                    {p.prof && <span className="text-slate-400 text-[10px]">{p.prof}</span>}
                                    {!p.covered && <span className="text-[9px] font-bold text-red-500 ml-auto">GAP</span>}
                                    {p.status === OPERATIONAL_STATUS.RASCUNHO && <span className="text-[9px] font-medium text-amber-600 ml-auto">Rascunho</span>}
                                    {p.status === OPERATIONAL_STATUS.AGUARDANDO_ACEITE && <span className="text-[9px] font-medium text-blue-600 ml-auto">Aguardando</span>}
                                  </div>
                                ))}
                                {sortedPatients.length > 10 && (
                                  <div className="text-[10px] text-slate-400 px-1.5 pt-1">+{sortedPatients.length - 10} mais</div>
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  ))}
                </div>
              )}

              {/* Legend */}
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 lg:hidden">
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-emerald-50 border border-emerald-200" /> Coberto</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-red-50 border border-red-200" /> Gaps</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-amber-50 border border-amber-200" /> Parcial</span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-flex items-center text-[10px] font-semibold text-emerald-700 bg-emerald-100 px-1 rounded-full">✓</span> Confirmado
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-flex items-center text-[10px] font-semibold text-red-700 bg-red-100 px-1 rounded-full">●</span> Gap
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-flex items-center text-[10px] font-semibold text-amber-700 bg-amber-100 px-1 rounded-full">*</span> Rascunho
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-flex items-center text-[10px] font-semibold text-blue-700 bg-blue-100 px-1 rounded-full">!</span> Aguard. aceite
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* N2: PATIENT WORKSPACE                                              */}
      {/* ================================================================= */}
      {isWorkspace && selectedPatient && (
        <div className="space-y-4 transition-opacity duration-150">
          {/* ZONE A: Patient Context */}
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
            <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <h2 className="text-xl font-bold text-slate-800">{selectedPatient.name}</h2>
                  <span className="text-[10px] font-medium rounded-full px-2 py-0.5 bg-emerald-100 text-emerald-700">{selectedPatient.status}</span>
                  {selectedPatientEval?.riskLevel && (
                    <span className={`text-[10px] font-medium rounded-full px-2 py-0.5 ${
                      selectedPatientEval.riskLevel === 'CRITICO' ? 'bg-red-100 text-red-700' :
                      selectedPatientEval.riskLevel === 'ALTO' ? 'bg-orange-100 text-orange-700' :
                      selectedPatientEval.riskLevel === 'MEDIO' ? 'bg-yellow-100 text-yellow-700' :
                      'bg-green-100 text-green-700'
                    }`}>Risco {RISK_LABELS[selectedPatientEval.riskLevel] || selectedPatientEval.riskLevel}</span>
                  )}
                </div>
                <div className="text-sm text-slate-500 space-y-0.5">
                  {selectedPatientEval?.recommendedProfType && (
                    <p>{PROF_TYPE_LABELS[selectedPatientEval.recommendedProfType] || selectedPatientEval.recommendedProfType} recomendado
                      {(() => {
                        const mp = parseJSON<MatchPreferencesData>(selectedPatientEval?.matchPreferences, {})
                        return mp.preferredGender && mp.preferredGender !== 'INDIFERENTE' ? ` · Genero ${mp.preferredGender === 'F' ? 'feminino' : 'masculino'} preferido` : ''
                      })()}
                    </p>
                  )}
                  {(() => {
                    const snapshot = buildCarePlanSnapshot(selectedPatientEval?.careNeeds, selectedPatientEval?.careSchedule)
                    const shiftNames = Array.from(new Set(snapshot.shiftDays.map((slot) => DAY_NAMES[slot.day as number])))
                    const serviceNames = Array.from(new Set(snapshot.serviceDays.map((slot) => DAY_NAMES[slot.day as number])))
                    if (shiftNames.length === 0 && serviceNames.length === 0) {
                      const names = getScheduleDayNames(selectedPatient.scheduleDays)
                      if (names.length === 0) return <p className="italic text-slate-400">Sem agenda configurada</p>
                      return <p>Agenda: {names.map(n => n.substring(0, 3)).join(', ')}</p>
                    }

                    return (
                      <>
                        {shiftNames.length > 0 && <p>Plantões: {shiftNames.map((name) => name.substring(0, 3)).join(', ')}</p>}
                        {serviceNames.length > 0 && <p>Serviços: {serviceNames.map((name) => name.substring(0, 3)).join(', ')}</p>}
                      </>
                    )
                  })()}
                  {(() => {
                    const excl = parseJSON<string[]>(selectedPatient.excludeDates, [])
                    if (excl.length === 0) return null
                    return <p>Excecoes: {excl.slice(0, 5).map(formatDateBR).join(', ')}{excl.length > 5 ? ` +${excl.length - 5}` : ''}</p>
                  })()}
                </div>
              </div>
            </div>
          </div>

          {/* ZONE B: Actions Bar */}
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
            <div className="flex flex-wrap items-center gap-2">
              {selectedPatientHasServiceComponent && (
                <span className="inline-flex items-center rounded-full bg-purple-50 px-3 py-2 text-xs font-medium text-purple-700 border border-purple-200">
                  {selectedPatientHasShiftComponent
                    ? 'Caso híbrido: clique em qualquer dia para decidir entre plantão, serviço ou ambos.'
                    : 'Caso principal de serviço: clique no dia ou use a coluna lateral para agendar o serviço real.'}
                </span>
              )}
              {selectedPatientHasShiftComponent && (
                <>
                  <button onClick={() => openAutoAssign('fill_all')} className="px-3 py-2 text-xs font-medium bg-teal-600 text-white rounded-lg hover:bg-teal-700 transition-colors">
                    {selectedPatientHasServiceComponent ? 'Preencher Plantões' : 'Preencher Tudo'}
                  </button>
                  {(selectedPatientStats?.gaps ?? 0) > 0 && (selectedPatientStats?.totalShifts ?? 0) > 0 && (
                    <button onClick={() => openAutoAssign('fill_gaps')} className="px-3 py-2 text-xs font-medium bg-teal-50 text-teal-700 border border-teal-300 rounded-lg hover:bg-teal-100 transition-colors">
                      {selectedPatientHasServiceComponent ? 'Completar Plantões' : 'Completar Vazios'}
                    </button>
                  )}
                  {wpDraftCount > 0 && (
                    <button onClick={() => setShowBatchConfirmModal(true)} className="px-3 py-2 text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200 rounded-lg hover:bg-amber-100 transition-colors">
                      Confirmar {wpDraftCount} Rascunho(s)
                    </button>
                  )}
                  {wpScheduledNoInvite > 0 && (
                    <button onClick={handleSendInvites} disabled={saving} className="px-3 py-2 text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors disabled:opacity-50">
                      Gerar Convites ({wpScheduledNoInvite})
                    </button>
                  )}
                </>
              )}
              {selectedPatientHasServiceComponent && (
                <>
                  <button onClick={() => handleAutoServiceAssign('fill_all')} disabled={saving} className="px-3 py-2 text-xs font-medium bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors disabled:opacity-50">
                    {selectedPatientHasShiftComponent ? 'Preencher Serviços' : 'Preencher Tudo'}
                  </button>
                  <button onClick={() => handleAutoServiceAssign('fill_gaps')} disabled={saving} className="px-3 py-2 text-xs font-medium bg-purple-50 text-purple-700 border border-purple-200 rounded-lg hover:bg-purple-100 transition-colors disabled:opacity-50">
                    {selectedPatientHasShiftComponent ? 'Completar Serviços' : 'Completar Vazios'}
                  </button>
                  {wpServiceDraftCount > 0 && (
                    <button onClick={() => setShowBatchConfirmServiceModal(true)} className="px-3 py-2 text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200 rounded-lg hover:bg-amber-100 transition-colors">
                      {selectedPatientHasShiftComponent ? `Confirmar ${wpServiceDraftCount} Rascunho(s) de serviço` : `Confirmar ${wpServiceDraftCount} Rascunho(s)`}
                    </button>
                  )}
                  {wpServiceScheduledNoInvite > 0 && (
                    <button onClick={handleSendServiceInvites} disabled={saving} className="px-3 py-2 text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors disabled:opacity-50">
                      {selectedPatientHasShiftComponent ? `Gerar Convites Serviços (${wpServiceScheduledNoInvite})` : `Gerar Convites (${wpServiceScheduledNoInvite})`}
                    </button>
                  )}
                </>
              )}

              {/* Completion message */}
              {selectedPatientStats && selectedPatientStats.coverage >= 100 && selectedPatientStats.drafts === 0 && selectedPatientStats.pendingAcceptance === 0 && (
                <span className="text-sm font-medium text-emerald-600 flex items-center gap-1 ml-auto">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                  Agenda de {MONTH_NAMES[month - 1]} completa
                </span>
              )}
            </div>
          </div>

          {/* ZONE C: Work Area (sidebar + calendar) */}
          <div className="flex flex-col gap-4 items-start lg:flex-row">
            {/* Sidebar */}
            <div className="w-full lg:w-[260px] flex-shrink-0 space-y-4">
              {/* Professionals this month */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200">
                <button onClick={() => setProfessionalsOpen(!professionalsOpen)} className="w-full p-4 flex items-center justify-between text-left">
                  <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                    {selectedPatientCareType === CARE_TYPE.PLANTAO ? 'Cuidadores do Mês' : 'Profissionais do Mês'}
                    <span className="ml-1.5 inline-flex px-1.5 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-600 font-bold">{wpProfessionals.length}</span>
                  </span>
                  <svg className={`w-4 h-4 text-slate-400 transition-transform ${professionalsOpen ? 'rotate-90' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                </button>
                {professionalsOpen && (
                  <div className="px-4 pb-4">
                    {wpProfessionals.length === 0 ? (
                      <p className="text-xs text-slate-400 italic">Nenhum profissional alocado</p>
                    ) : (
                      <div className="space-y-2.5">
                        {wpProfessionals.map(({ prof, shifts: sc, hours }) => {
                          const eligibleShiftForGroup = selectedPatientShifts.filter(s =>
                            s.professionalId === prof.id &&
                            s.status !== OPERATIONAL_STATUS.CANCELADO &&
                            s.acceptanceStatus !== ACCEPTANCE_STATUS.PENDENTE &&
                            s.acceptanceStatus !== ACCEPTANCE_STATUS.ACEITO
                          ).length
                          const eligibleServiceForGroup = selectedPatientServiceExecutions.filter((execution) => {
                            const normalized = normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO
                            return execution.professionalId === prof.id &&
                              normalized !== OPERATIONAL_STATUS.CANCELADO &&
                              normalized !== OPERATIONAL_STATUS.REALIZADO &&
                              normalized !== OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA &&
                              execution.acceptanceStatus !== ACCEPTANCE_STATUS.PENDENTE &&
                              execution.acceptanceStatus !== ACCEPTANCE_STATUS.ACEITO
                          }).length
                          return (
                            <div key={prof.id} className="flex items-start gap-2">
                              <span className={`mt-0.5 w-2 h-2 rounded-full flex-shrink-0 ${
                                prof.type === 'ENFERMEIRO' ? 'bg-blue-500' : prof.type === 'TECNICO_ENFERMAGEM' ? 'bg-purple-500' : 'bg-green-500'
                              }`} />
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-slate-700">{prof.name}</p>
                                <p className="text-xs text-slate-400">{PROF_TYPE_SHORT[prof.type]} · {sc} {selectedPatientCareType === CARE_TYPE.PLANTAO ? 'turnos' : 'atendimentos'} · {hours}h</p>
                                <div className="mt-1 flex flex-wrap gap-1.5">
                                  {selectedPatientHasShiftComponent && eligibleShiftForGroup > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => openGroupInviteModal(prof.id, 'shift')}
                                      className="text-[10px] font-medium text-blue-600 hover:text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200 hover:bg-blue-100 transition-colors"
                                    >
                                      Convite agrupado plantões ({eligibleShiftForGroup})
                                    </button>
                                  )}
                                  {selectedPatientHasServiceComponent && eligibleServiceForGroup > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => openGroupInviteModal(prof.id, 'service')}
                                      className="text-[10px] font-medium text-violet-600 hover:text-violet-700 bg-violet-50 px-2 py-0.5 rounded-full border border-violet-200 hover:bg-violet-100 transition-colors"
                                    >
                                      Convite agrupado serviços ({eligibleServiceForGroup})
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {selectedPatientHasServiceComponent && (
                <ServiceExecutionManager
                  patientId={selectedPatientId!}
                  month={monthStr}
                  professionals={professionals}
                  allShifts={shifts}
                  allServiceExecutions={serviceExecutions}
                  evaluation={selectedPatientEval}
                  patientCityLabel={selectedPatient ? getPatientCityLabel(selectedPatient) : ''}
                  createRequest={serviceCreateRequest}
                  editRequest={serviceEditRequest}
                  variant="sidebar"
                  onChanged={fetchServiceExecutions}
                />
              )}

              {/* Pending invites */}
              {(wpPendingInvites.length > 0 || wpPendingServiceInvites.length > 0) && (
                <div className="bg-white rounded-xl shadow-sm border border-slate-200">
                  <button onClick={() => setInvitesOpen(!invitesOpen)} className="w-full p-4 flex items-center justify-between text-left">
                    <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                      Convites Pendentes
                      <span className="ml-1.5 inline-flex px-1.5 py-0.5 rounded-full text-[10px] bg-amber-100 text-amber-700 font-bold">{wpPendingInvites.length + wpPendingServiceInvites.length}</span>
                    </span>
                    <svg className={`w-4 h-4 text-slate-400 transition-transform ${invitesOpen ? 'rotate-90' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                  </button>
                  {invitesOpen && (
                    <div className="px-4 pb-4 space-y-3">
                      {wpPendingInvites.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Plantões</p>
                          {wpPendingInvites.map(s => (
                            <div key={`shift-${s.id}`} className="flex items-center justify-between text-xs">
                              <div>
                                <p className="font-medium text-slate-700">{abbreviateName(s.professional.name)}</p>
                                <p className="text-slate-400">{formatDateBR(s.date)} · {s.startTime}-{s.endTime}</p>
                              </div>
                              {s.acceptanceToken && (
                                <button
                                  type="button"
                                  onClick={async (e) => {
                                    e.preventDefault()
                                    e.stopPropagation()
                                    try {
                                      const copyResult = await copyTextWithFallback(`${window.location.origin}/aceite/${s.acceptanceToken}`)
                                      setToast({
                                        message: copyResult === 'copied'
                                          ? 'Link copiado!'
                                          : 'Link exibido para cópia manual.',
                                        type: 'info',
                                      })
                                    } catch {
                                      setToast({ message: 'Nao foi possivel copiar o link.', type: 'error' })
                                    }
                                  }}
                                  className="px-2 py-1 text-[10px] font-medium bg-green-50 text-green-700 border border-green-200 rounded hover:bg-green-100"
                                >Copiar</button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {wpPendingServiceInvites.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Serviços</p>
                          {wpPendingServiceInvites.map(execution => (
                            <div key={`service-${execution.id}`} className="flex items-center justify-between text-xs">
                              <div>
                                <p className="font-medium text-slate-700">{abbreviateName(execution.professional.name)}</p>
                                <p className="text-slate-400">{formatDateBR(execution.executionDate)} · {execution.startTime || '--:--'}-{execution.endTime || '--:--'}</p>
                              </div>
                              {execution.acceptanceToken && (
                                <button
                                  type="button"
                                  onClick={async (e) => {
                                    e.preventDefault()
                                    e.stopPropagation()
                                    try {
                                      const copyResult = await copyTextWithFallback(`${window.location.origin}/aceite/${execution.acceptanceToken}`)
                                      setToast({
                                        message: copyResult === 'copied'
                                          ? 'Link copiado!'
                                          : 'Link exibido para cópia manual.',
                                        type: 'info',
                                      })
                                    } catch {
                                      setToast({ message: 'Nao foi possivel copiar o link.', type: 'error' })
                                    }
                                  }}
                                  className="px-2 py-1 text-[10px] font-medium bg-green-50 text-green-700 border border-green-200 rounded hover:bg-green-100"
                                >Copiar</button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {(wpPendingInviteGroups.length > 0 || wpPendingServiceInviteGroups.length > 0) && (
                        <div className="pt-2 border-t border-slate-200 space-y-2">
                          <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Convites agrupados</p>
                          {wpPendingInviteGroups.map(group => (
                            <div key={`shift-group-${group.professional.id}`} className="flex items-center justify-between text-xs">
                              <div>
                                <p className="font-medium text-slate-700">{abbreviateName(group.professional.name)}</p>
                                <p className="text-slate-400">{group.shifts.length} plantões pendentes</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleCopyPendingGroupedInvite(group.professional.id, 'shift')}
                                disabled={saving}
                                className="px-2 py-1 text-[10px] font-medium bg-blue-50 text-blue-700 border border-blue-200 rounded hover:bg-blue-100 disabled:opacity-50"
                              >
                                Copiar agrupado
                              </button>
                            </div>
                          ))}
                          {wpPendingServiceInviteGroups.map(group => (
                            <div key={`service-group-${group.professional.id}`} className="flex items-center justify-between text-xs">
                              <div>
                                <p className="font-medium text-slate-700">{abbreviateName(group.professional.name)}</p>
                                <p className="text-slate-400">{group.executions.length} serviços pendentes</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleCopyPendingGroupedInvite(group.professional.id, 'service')}
                                disabled={saving}
                                className="px-2 py-1 text-[10px] font-medium bg-violet-50 text-violet-700 border border-violet-200 rounded hover:bg-violet-100 disabled:opacity-50"
                              >
                                Copiar agrupado
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Payments */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200">
                <button onClick={() => setPaymentsOpen(!paymentsOpen)} className="w-full p-4 flex items-center justify-between text-left">
                  <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                    Pagamentos
                    <span className="ml-1.5 inline-flex px-1.5 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-600 font-bold">{selectedPatientPayments.length}</span>
                  </span>
                  <svg className={`w-4 h-4 text-slate-400 transition-transform ${paymentsOpen ? 'rotate-90' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                </button>
                {paymentsOpen && (
                  <div className="px-4 pb-4 space-y-3">
                    {selectedPatientPayments.length > 0 ? (
                      <>
                        <div className="text-xs space-y-1">
                          <div className="flex justify-between"><span className="text-slate-500">Total:</span><span className="font-medium text-slate-700">{formatCurrency(selectedPatientPayments.reduce((a, p) => a + p.value, 0))}</span></div>
                          <div className="flex justify-between"><span className="text-slate-500">Pendente:</span><span className="font-medium text-amber-600">{formatCurrency(selectedPatientPayments.filter(p => p.status !== 'PAGO').reduce((a, p) => a + p.value, 0))}</span></div>
                          <div className="flex justify-between"><span className="text-slate-500">Pago:</span><span className="font-medium text-emerald-600">{formatCurrency(selectedPatientPayments.filter(p => p.status === 'PAGO').reduce((a, p) => a + p.value, 0))}</span></div>
                        </div>
                        <div className="space-y-1.5">
                          {selectedPatientPayments.map(pay => {
                            const overdue = pay.status === 'PENDENTE' && pay.dueDate < todayStr
                            const ds = overdue ? 'ATRASADO' : pay.status
                            return (
                              <div key={pay.id} className="flex items-center justify-between text-xs">
                                <div>
                                  <span className={`${overdue ? 'text-red-600' : 'text-slate-600'}`}>{formatDateBR(pay.dueDate)}</span>
                                  <span className="text-slate-400 mx-1">·</span>
                                  <span className="font-medium text-slate-700">{formatCurrency(pay.value)}</span>
                                </div>
                                <div className="flex items-center gap-1">
                                  <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-medium ${PAYMENT_STATUS_STYLES[ds]}`}>{PAYMENT_STATUS_LABELS[ds]}</span>
                                  {pay.status !== 'PAGO' && (
                                    <button onClick={() => handleMarkAsPaid(pay.id)} className="text-[9px] text-green-700 hover:underline">Pago</button>
                                  )}
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </>
                    ) : (
                      <p className="text-xs text-slate-400 italic">Nenhum pagamento este mes</p>
                    )}
                    <div className="flex gap-1.5 pt-1">
                      <button onClick={() => handleGeneratePayments('fixed')} disabled={saving} className="flex-1 px-2 py-1.5 text-[10px] font-medium bg-teal-600 text-white rounded hover:bg-teal-700 disabled:opacity-50">Gerar (Fixo)</button>
                      {selectedPatientHasShiftComponent && (
                        <button onClick={() => handleGeneratePayments('shifts')} disabled={saving} className="flex-1 px-2 py-1.5 text-[10px] font-medium bg-teal-50 text-teal-700 border border-teal-300 rounded hover:bg-teal-100 disabled:opacity-50">Gerar (Turnos)</button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Editable Calendar */}
            <div className="flex-1 min-w-0">
              {/* Contract period banner */}
              {contractPeriod && (
                <div className="mb-3 flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2 text-sm">
                  <span className="font-medium text-teal-800">Vigência:</span>
                  <span className="text-teal-700">
                    {contractPeriod.startDate ? new Date(contractPeriod.startDate + 'T12:00:00').toLocaleDateString('pt-BR') : '—'}
                    {' → '}
                    {contractPeriod.endDate ? new Date(contractPeriod.endDate + 'T12:00:00').toLocaleDateString('pt-BR') : 'Indeterminado'}
                  </span>
                  {contractPeriod.endDate && new Date(contractPeriod.endDate) < new Date() && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">Contrato Vencido</span>
                  )}
                </div>
              )}
              {loadingShifts ? <Spinner /> : (
                <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                  {/* Weekday headers */}
                  <div className="grid grid-cols-7 border-b border-slate-200">
                    {WEEKDAY_HEADERS.map((d, i) => (
                      <div key={d} className={`py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider ${i === 0 || i === 6 ? 'text-slate-400 bg-slate-50' : 'text-slate-600'}`}>{d}</div>
                    ))}
                  </div>

                  {/* Calendar cells */}
                  {calendarData.map((week, wi) => (
                    <div key={wi} className="grid grid-cols-7 border-b border-slate-100 last:border-b-0">
                      {week.map((day, di) => {
                        if (day === null) return <div key={di} className="min-h-[120px] bg-slate-50/50" />

                        const dateStr = fmtDate(year, month, day)
                        const isToday = dateStr === todayStr
                        const isWeekend = di === 0 || di === 6
                        const excludeDates = parseJSON<string[]>(selectedPatient.excludeDates, [])
                        const isExcluded = excludeDates.includes(dateStr)
                        const { shiftSlots: requiredShiftSlots, serviceSlots: requiredServiceSlots } =
                          getPatientDayRequirements(selectedPatient, selectedPatientEval, dateStr)
                        const requiresShift = requiredShiftSlots.length > 0
                        const requiresService = requiredServiceSlots.length > 0
                        const isScheduled = (requiresShift || requiresService) && !isExcluded

                        const dayShifts = selectedPatientShifts.filter(s => s.date === dateStr && s.status !== 'CANCELADO')
                        const dayServices = selectedPatientServiceExecutions.filter(
                          (execution) => execution.executionDate === dateStr && execution.status !== 'CANCELADO'
                        )
                        const hasShift = dayShifts.length > 0
                        const hasServiceExecution = requiredServiceSlots.length > 0
                          ? requiredServiceSlots.every((slot) => serviceSlotCovered(slot, dayServices))
                          : dayServices.length > 0
                        const hasCoverage = (!requiresShift || hasShift) && (!requiresService || hasServiceExecution)
                        const isGap = isScheduled && !hasCoverage

                        // Check if day falls outside contract period
                        const isOutsideContract = contractPeriod && (() => {
                          if (contractPeriod.startDate && dateStr < contractPeriod.startDate) return true
                          if (contractPeriod.endDate && dateStr > contractPeriod.endDate) return true
                          return false
                        })()

                        let cellBg = isWeekend ? 'bg-slate-50/70' : 'bg-white'
                        if (isExcluded) cellBg = 'bg-slate-100'
                        else if (isOutsideContract) cellBg = 'bg-slate-100'
                        else if (isGap) cellBg = 'bg-red-50/30'

                        const canManageDay =
                          !isExcluded &&
                          !isOutsideContract &&
                          (selectedPatientHasShiftComponent || selectedPatientHasServiceComponent)

                        return (
                          <div
                            key={di}
                            onClick={() => {
                              if (!canManageDay) return
                              setDayPlanner({
                                date: dateStr,
                                day,
                                requiresShift,
                                requiresService,
                                shifts: dayShifts,
                                services: dayServices,
                              })
                              setShowDayPlannerClearConfirm(false)
                            }}
                            className={`min-h-[120px] p-1.5 border-r border-slate-100 last:border-r-0 relative group transition-colors ${cellBg} ${
                              isToday ? 'ring-2 ring-inset ring-teal-500' : ''
                            } ${isOutsideContract ? 'opacity-40' : ''} ${canManageDay ? 'cursor-pointer hover:bg-teal-50/30' : ''}`}
                          >
                            {/* Day number */}
                            <div className="flex items-center justify-between mb-1">
                              <span className={`text-xs font-medium ${
                                isToday ? 'bg-teal-600 text-white w-6 h-6 rounded-full flex items-center justify-center' : isWeekend ? 'text-slate-400' : 'text-slate-700'
                              }`}>{day}</span>
                            </div>

                            {/* Service cards */}
                            {selectedPatientHasServiceComponent && dayServices.map((execution) => {
                              const normalizedServiceStatus =
                                normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO
                              const isDraftService = normalizedServiceStatus === OPERATIONAL_STATUS.RASCUNHO
                              const profTypeColor = PROF_TYPE_COLORS[execution.professional.type] || 'bg-slate-100 text-slate-700 border-slate-200'
                              const serviceDuration = execution.startTime && execution.endTime
                                ? calculateHours(execution.startTime, execution.endTime)
                                : execution.durationHours

                              return (
                                <div
                                  key={execution.id}
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    openEditServiceExecution(execution.id)
                                  }}
                                  className={`mb-1 px-2 py-1.5 rounded-lg text-xs cursor-pointer hover:opacity-80 transition-opacity border ${
                                    isDraftService
                                      ? 'border-dashed border-slate-300 bg-slate-50'
                                      : `border-solid ${profTypeColor}`
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className={`font-medium ${isDraftService ? 'text-slate-500' : ''}`}>
                                      {isDraftService && <span className="text-amber-500 mr-0.5">*</span>}
                                      {execution.acceptanceStatus === ACCEPTANCE_STATUS.PENDENTE && <span className="text-blue-500 mr-0.5">!</span>}
                                      {execution.acceptanceStatus === ACCEPTANCE_STATUS.ACEITO && <span className="text-emerald-600 mr-0.5">&#10003;</span>}
                                      {execution.acceptanceStatus === ACCEPTANCE_STATUS.RECUSADO && <span className="text-red-500 mr-0.5">✕</span>}
                                      {execution.professional.name}
                                    </span>
                                  </div>
                                  <p className="text-[10px] opacity-70 mt-0.5">
                                    {PROF_TYPE_SHORT[execution.professional.type]} · {execution.startTime || '--:--'}-{execution.endTime || '--:--'}
                                    {serviceDuration ? ` · ${serviceDuration}h` : ''}
                                  </p>
                                  <p className="text-[10px] opacity-70 mt-0.5">{execution.serviceType}</p>
                                  {isDraftService && <span className="text-[9px] font-medium text-amber-600 mt-1 inline-flex">Rascunho</span>}
                                </div>
                              )
                            })}

                            {/* Shift cards */}
                            {selectedPatientHasShiftComponent && dayShifts.map(shift => {
                              const isDraft = shift.status === 'RASCUNHO'
                              const profTypeColor = PROF_TYPE_COLORS[shift.professional.type] || 'bg-slate-100 text-slate-700 border-slate-200'
                              return (
                                <div
                                  key={shift.id}
                                  onClick={e => { e.stopPropagation(); openEditShift(shift) }}
                                  className={`mb-1 px-2 py-1.5 rounded-lg text-xs cursor-pointer hover:opacity-80 transition-opacity border ${
                                    isDraft
                                      ? 'border-dashed border-slate-300 bg-slate-50'
                                      : `border-solid ${profTypeColor}`
                                  }`}
                                >
                                  <div className="flex items-center justify-between">
                                    <span className={`font-medium ${isDraft ? 'text-slate-500' : ''}`}>
                                      {isDraft && <span className="text-amber-500 mr-0.5">*</span>}
                                      {shift.acceptanceStatus === ACCEPTANCE_STATUS.PENDENTE && <span className="text-blue-500 mr-0.5">!</span>}
                                      {shift.acceptanceStatus === ACCEPTANCE_STATUS.ACEITO && <span className="text-emerald-600 mr-0.5">&#10003;</span>}
                                      {shift.acceptanceStatus === ACCEPTANCE_STATUS.RECUSADO && <span className="text-red-500 mr-0.5">✕</span>}
                                      {shift.overrideApplied && <span className="text-amber-600 mr-0.5" title={shift.overrideReason || 'Override aplicado'}>⚡</span>}
                                      {shift.professional.name}
                                    </span>
                                  </div>
                                  <p className="text-[10px] opacity-70 mt-0.5">{PROF_TYPE_SHORT[shift.professional.type]} · {shift.startTime}-{shift.endTime} · {shift.hours}h{shift.overrideApplied ? ' · OVR' : ''}</p>
                                </div>
                              )
                            })}

                            {/* Gap indicator */}
                            {isGap && (
                              <div className="text-center mt-2">
                                <p className="text-[10px] text-red-400 italic">Sem cobertura</p>
                                <p className="text-[9px] text-red-300">GAP</p>
                              </div>
                            )}

                            {/* Excluded indicator */}
                            {isExcluded && (
                              <p className="text-[10px] text-slate-400 italic mt-2 text-center">Excluido</p>
                            )}

                            {/* Outside contract indicator */}
                            {isOutsideContract && !isExcluded && (
                              <p className="text-[10px] text-slate-400 italic mt-2 text-center">Fora da vigência</p>
                            )}

                            {/* No schedule (e.g. weekend without schedule) */}
                            {!isScheduled && !isExcluded && !hasCoverage && null}

                            {/* Add button on hover for gaps */}
                            {isGap && (
                              <div className="absolute bottom-1.5 right-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                                <div className="w-6 h-6 bg-teal-600 rounded-full flex items-center justify-center text-white text-sm shadow-sm">+</div>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  ))}
                </div>
              )}

              {/* Legend */}
              <div className="flex flex-wrap gap-4 text-xs text-slate-500 mt-3">
                <span className="flex items-center gap-1"><span className="text-emerald-600">&#10003;</span> Aceito</span>
                <span className="flex items-center gap-1"><span className="text-amber-500 font-bold">*</span> Rascunho</span>
                <span className="flex items-center gap-1"><span className="text-blue-500 font-bold">!</span> Aguard. aceite</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-blue-50 border border-blue-200" /> Enf.</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-purple-50 border border-purple-200" /> Tec.</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-green-50 border border-green-200" /> Cuid.</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-red-50/50 border border-red-200" /> Gap</span>
              </div>

              {/* Next patient suggestion */}
              {selectedPatientStats && selectedPatientStats.coverage >= 100 && selectedPatientStats.drafts === 0 && (
                (() => {
                  const nextP = sortedPatients.find(p => p.id !== selectedPatientId && (patientStatsMap.get(p.id)?.urgencyLevel === 'critical' || patientStatsMap.get(p.id)?.urgencyLevel === 'warning'))
                  if (!nextP) return null
                  const ns = patientStatsMap.get(nextP.id)
                  return (
                    <div className="mt-3 text-sm text-slate-500 flex items-center gap-2">
                      Proximo paciente com pendencias:
                      <button onClick={() => switchPatient(nextP.id)} className="font-medium text-teal-700 hover:text-teal-900 underline">
                        {nextP.name} ({ns?.coverage ?? 0}%)
                      </button>
                    </div>
                  )
                })()
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: Add/Edit Shift                                              */}
      {/* ================================================================= */}
      {showShiftModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => { setShowShiftModal(false); setShowDeleteConfirm(false) }} />
          <div className="relative bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-slate-800">{editingShift ? 'Editar Plantao' : 'Novo Plantao'}</h3>
                <button type="button" onClick={() => { setShowShiftModal(false); setShowDeleteConfirm(false) }} className="text-slate-400 hover:text-slate-600">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>

              {/* Patient */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Paciente *</label>
                <select value={shiftForm.patientId} onChange={e => setShiftForm(f => ({ ...f, patientId: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-teal-500">
                  <option value="">Selecione...</option>
                  {activePatients.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>

              {/* Professional — Smart Selector */}
              <div ref={profDropdownRef} className="relative">
                <label className="block text-sm font-medium text-slate-700 mb-1">Profissional *</label>
                {/* Trigger button */}
                <button
                  type="button"
                  onClick={() => { setProfDropdownOpen(!profDropdownOpen); setProfSearchQuery(''); setExpandedProfFlags(null) }}
                  className={`w-full px-3 py-2 border rounded-lg text-sm text-left flex items-center justify-between transition-colors ${
                    profDropdownOpen ? 'border-teal-500 ring-2 ring-teal-500/20' : 'border-slate-300 hover:border-slate-400'
                  }`}
                >
                  {shiftForm.professionalId ? (() => {
                    const sp = scoredProfessionals.find(s => s.professional.id === Number(shiftForm.professionalId))
                    if (!sp) return <span className="text-slate-400">Selecione...</span>
                    const ts = TIER_STYLES[sp.tier]
                    return (
                      <span className="flex items-center gap-2 min-w-0">
                        <span className={`w-2 h-2 rounded-full flex-shrink-0 ${ts.dot}`} />
                        <span className="truncate">{sp.professional.name}</span>
                        <span className="text-xs text-slate-400 flex-shrink-0">({PROF_TYPE_SHORT[sp.professional.type]})</span>
                        {sp.tier !== 'ideal' && sp.tier !== 'viable' && (
                          <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium flex-shrink-0 ${ts.labelColor}`}>{ts.label}</span>
                        )}
                      </span>
                    )
                  })() : <span className="text-slate-400">Selecione um profissional...</span>}
                  <svg className={`w-4 h-4 text-slate-400 transition-transform flex-shrink-0 ${profDropdownOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                </button>

                {/* Dropdown panel */}
                {profDropdownOpen && (
                  <div className="absolute z-50 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-xl max-h-[420px] flex flex-col overflow-hidden">
                    {/* Search */}
                    <div className="p-2 border-b border-slate-100">
                      <input
                        type="text"
                        value={profSearchQuery}
                        onChange={e => setProfSearchQuery(e.target.value)}
                        placeholder="Buscar profissional..."
                        className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:ring-1 focus:ring-teal-500 focus:border-teal-500 outline-none"
                        autoFocus
                      />
                    </div>
                    {/* Legend */}
                    <div className="px-3 py-1.5 border-b border-slate-100 flex items-center gap-3 text-[10px] text-slate-400">
                      <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />Ideal</span>
                      <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-blue-400" />Viável</span>
                      <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-amber-500" />Ressalva</span>
                      <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-red-400" />Indisponível</span>
                    </div>
                    {/* List */}
                    <div className="overflow-y-auto flex-1">
                      {filteredScoredProfessionals.length === 0 ? (
                        <div className="px-4 py-6 text-center text-sm text-slate-400">Nenhum profissional encontrado</div>
                      ) : (
                        filteredScoredProfessionals.map((sp, idx) => {
                          const ts = TIER_STYLES[sp.tier]
                          const isSelected = Number(shiftForm.professionalId) === sp.professional.id
                          const isExpanded = expandedProfFlags === sp.professional.id
                          const positiveFlags = sp.flags.filter(f => f.type === 'positive')
                          const negativeFlags = sp.flags.filter(f => f.type === 'danger' || f.type === 'warning')
                          const infoFlags = sp.flags.filter(f => f.type === 'info')
                          // Show separator between tiers
                          const prevTier = idx > 0 ? filteredScoredProfessionals[idx - 1].tier : null
                          const showSep = prevTier && prevTier !== sp.tier

                          return (
                            <div key={sp.professional.id}>
                              {showSep && (
                                <div className="border-t border-slate-200 mx-3" />
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setShiftForm(f => ({ ...f, professionalId: String(sp.professional.id) }))
                                  setProfDropdownOpen(false)
                                  setProfSearchQuery('')
                                }}
                                className={`w-full text-left px-3 py-2.5 transition-colors ${
                                  isSelected ? 'bg-teal-50 border-l-2 border-l-teal-500' :
                                  sp.tier === 'blocked' ? 'opacity-60 hover:opacity-80 hover:bg-slate-50' :
                                  'hover:bg-slate-50'
                                }`}
                              >
                                <div className="flex items-start gap-2">
                                  {/* Tier dot */}
                                  <span className={`w-2 h-2 rounded-full mt-1.5 flex-shrink-0 ${ts.dot}`} />
                                  {/* Main content */}
                                  <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2">
                                      <span className={`text-sm font-medium truncate ${sp.tier === 'blocked' ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                                        {sp.professional.name}
                                      </span>
                                      <span className={`text-[10px] px-1.5 py-0.5 rounded border flex-shrink-0 ${PROF_TYPE_COLORS[sp.professional.type] || 'bg-slate-50 text-slate-600 border-slate-200'}`}>
                                        {PROF_TYPE_SHORT[sp.professional.type]}
                                      </span>
                                      {sp.professional.gender && (
                                        <span className="text-[10px] text-slate-400 flex-shrink-0">{sp.professional.gender === 'M' ? '♂' : '♀'}</span>
                                      )}
                                    </div>
                                    {/* Inline flags summary */}
                                    <div className="flex flex-wrap items-center gap-1 mt-1">
                                      {positiveFlags.slice(0, 3).map((f, i) => (
                                        <span key={i} className="inline-flex items-center gap-0.5 text-[10px] text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded-full">
                                          <span>✓</span> {f.label}
                                        </span>
                                      ))}
                                      {negativeFlags.slice(0, 2).map((f, i) => (
                                        <span key={i} className={`inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full ${
                                          f.type === 'danger' ? 'text-red-600 bg-red-50' : 'text-amber-600 bg-amber-50'
                                        }`}>
                                          <span>{f.type === 'danger' ? '✕' : '⚠'}</span> {f.label}
                                        </span>
                                      ))}
                                      {infoFlags.slice(0, 1).map((f, i) => (
                                        <span key={i} className="inline-flex items-center gap-0.5 text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-full">
                                          {f.label}
                                        </span>
                                      ))}
                                      {/* Show more flags indicator */}
                                      {sp.flags.length > 3 && (
                                        <button
                                          type="button"
                                          onClick={(e) => { e.stopPropagation(); setExpandedProfFlags(isExpanded ? null : sp.professional.id) }}
                                          className="text-[10px] text-teal-600 hover:text-teal-700 font-medium px-1"
                                        >
                                          {isExpanded ? 'menos' : `+${sp.flags.length - 3}`}
                                        </button>
                                      )}
                                    </div>
                                    {/* Expanded flag details */}
                                    {isExpanded && (
                                      <div className="mt-1.5 space-y-0.5 text-[10px] bg-slate-50 rounded-lg p-2">
                                        {sp.flags.map((f, i) => (
                                          <div key={i} className={`flex items-start gap-1 ${FLAG_COLOR[f.type]}`}>
                                            <span className="flex-shrink-0 mt-0.5">{FLAG_ICON[f.type]}</span>
                                            <span><strong>{f.label}</strong>{f.detail ? `: ${f.detail}` : ''}</span>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                  {/* Tier badge on far right */}
                                  <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-medium flex-shrink-0 mt-0.5 ${ts.labelColor}`}>
                                    {ts.label}
                                  </span>
                                </div>
                              </button>
                            </div>
                          )
                        })
                      )}
                    </div>
                    {/* Footer summary */}
                    <div className="px-3 py-1.5 border-t border-slate-100 text-[10px] text-slate-400 flex items-center justify-between">
                      <span>{filteredScoredProfessionals.filter(s => s.tier === 'ideal').length} ideais · {filteredScoredProfessionals.filter(s => s.tier === 'viable').length} viáveis · {filteredScoredProfessionals.filter(s => s.tier === 'restricted').length} com ressalva · {filteredScoredProfessionals.filter(s => s.tier === 'blocked').length} indisponíveis</span>
                      <span>{filteredScoredProfessionals.length} total</span>
                    </div>
                  </div>
                )}

                {/* Warning if selected professional has issues */}
                {shiftForm.professionalId && (() => {
                  const sp = scoredProfessionals.find(s => s.professional.id === Number(shiftForm.professionalId))
                  if (!sp || sp.tier === 'ideal' || sp.tier === 'viable') return null
                  const dangerFlags = sp.flags.filter(f => f.type === 'danger')
                  const warnFlags = sp.flags.filter(f => f.type === 'warning')
                  if (dangerFlags.length === 0 && warnFlags.length === 0) return null
                  return (
                    <div className={`mt-2 rounded-lg p-2.5 text-xs space-y-1 ${sp.tier === 'blocked' ? 'bg-red-50 border border-red-200' : 'bg-amber-50 border border-amber-200'}`}>
                      <p className={`font-semibold ${sp.tier === 'blocked' ? 'text-red-700' : 'text-amber-700'}`}>
                        {sp.tier === 'blocked' ? '⚠ Profissional com restrições graves' : '⚠ Profissional com ressalvas'}
                      </p>
                      {[...dangerFlags, ...warnFlags].map((f, i) => (
                        <p key={i} className={f.type === 'danger' ? 'text-red-600' : 'text-amber-600'}>
                          {f.type === 'danger' ? '✕' : '⚠'} {f.label}{f.detail ? ` — ${f.detail}` : ''}
                        </p>
                      ))}
                      {sp.tier === 'blocked' && (
                        <p className="text-red-500 text-[10px] mt-1">Você pode continuar, mas o servidor poderá rejeitar este plantão.</p>
                      )}
                    </div>
                  )
                })()}
              </div>

              {/* Date */}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Data *</label>
                <input type="date" value={shiftForm.date} onChange={e => setShiftForm(f => ({ ...f, date: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-teal-500" />
                {/* Warning if date is outside contract period */}
                {contractPeriod && shiftForm.date && (() => {
                  const outside = (contractPeriod.startDate && shiftForm.date < contractPeriod.startDate) || (contractPeriod.endDate && shiftForm.date > contractPeriod.endDate)
                  if (!outside) return null
                  return (
                    <div className="mt-2 rounded-lg p-2.5 text-xs bg-amber-50 border border-amber-200">
                      <p className="font-semibold text-amber-700">⚠ Data fora da vigência do contrato</p>
                      <p className="text-amber-600 mt-0.5">
                        Vigência: {contractPeriod.startDate ? new Date(contractPeriod.startDate + 'T12:00:00').toLocaleDateString('pt-BR') : '—'}
                        {' → '}
                        {contractPeriod.endDate ? new Date(contractPeriod.endDate + 'T12:00:00').toLocaleDateString('pt-BR') : 'Indeterminado'}
                      </p>
                      <p className="text-amber-500 text-[10px] mt-1">O servidor poderá rejeitar este plantão por estar fora do período contratual.</p>
                    </div>
                  )
                })()}
              </div>

              {/* Time */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Inicio *</label>
                  <input type="time" value={shiftForm.startTime} onChange={e => setShiftForm(f => ({ ...f, startTime: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-teal-500" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Fim *</label>
                  <input type="time" value={shiftForm.endTime} onChange={e => setShiftForm(f => ({ ...f, endTime: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-teal-500" />
                </div>
              </div>

              {shiftForm.startTime && shiftForm.endTime && (
                <div className="bg-slate-50 rounded-lg px-3 py-2 flex items-center gap-2">
                  <svg className="w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                  <span className="text-sm text-slate-600">
                    Duracao: <strong>{calculateHours(shiftForm.startTime, shiftForm.endTime)}h</strong>
                    {calculateHours(shiftForm.startTime, shiftForm.endTime) >= 12 && <span className="text-amber-600 ml-2 text-xs">(Regra: 36h descanso)</span>}
                    {calculateHours(shiftForm.startTime, shiftForm.endTime) < 12 && calculateHours(shiftForm.startTime, shiftForm.endTime) > 0 && <span className="text-blue-600 ml-2 text-xs">(Regra: 11h descanso)</span>}
                  </span>
                </div>
              )}

              {editingShift && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Status</label>
                  <select value={shiftForm.status} onChange={e => setShiftForm(f => ({ ...f, status: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-teal-500">
                    <option value="RASCUNHO">Rascunho</option>
                    <option value="AGUARDANDO_ACEITE">Aguardando aceite</option>
                    <option value="CONFIRMADO">Confirmado</option>
                    <option value="RECUSADO">Recusado</option>
                    <option value="NAO_REALIZADO">Não realizado</option>
                    <option value="REALIZADO">Realizado</option>
                    <option value="REALIZADO_COM_DIVERGENCIA">Realizado com divergência</option>
                    <option value="CANCELADO">Cancelado</option>
                  </select>
                </div>
              )}

              {editingShift && (
                <div className="bg-slate-50 rounded-lg p-3 space-y-2">
                  {/* Acceptance status */}
                  {editingShift.acceptanceStatus ? (
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-slate-600">Status do Aceite</p>
                      <div className="flex items-center gap-2">
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${ACCEPTANCE_LABELS[editingShift.acceptanceStatus]?.color || 'bg-slate-100 text-slate-500'}`}>
                          {ACCEPTANCE_LABELS[editingShift.acceptanceStatus]?.label || editingShift.acceptanceStatus}
                        </span>
                        {editingShift.acceptanceToken && (
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.preventDefault()
                              e.stopPropagation()
                              try {
                                const copyResult = await copyTextWithFallback(`${window.location.origin}/aceite/${editingShift!.acceptanceToken}`)
                                setToast({
                                  message: copyResult === 'copied'
                                    ? 'Link copiado!'
                                    : 'Link exibido para cópia manual.',
                                  type: 'info',
                                })
                              } catch {
                                setToast({ message: 'Nao foi possivel copiar o link.', type: 'error' })
                              }
                            }}
                            className="text-[10px] text-teal-600 hover:text-teal-700 font-medium"
                          >
                            Copiar link
                          </button>
                        )}
                        {editingShift.groupToken && (
                          <span className="text-[10px] text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded-full">Agrupado</span>
                        )}
                      </div>
                    </div>
                  ) : (
                    /* No invite yet — offer to send one */
                    editingShift.status !== OPERATIONAL_STATUS.CANCELADO &&
                    editingShift.status !== OPERATIONAL_STATUS.REALIZADO &&
                    editingShift.status !== OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA &&
                    !editingShift.acceptanceToken && (
                      <div className="flex items-center justify-between">
                        <p className="text-xs text-slate-500">Nenhum convite enviado</p>
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            await handleSendSingleInvite(editingShift!.id)
                            setShowShiftModal(false)
                          }}
                          disabled={saving}
                          className="text-[10px] font-medium text-blue-600 hover:text-blue-700 bg-blue-50 px-2 py-1 rounded border border-blue-200 hover:bg-blue-100"
                        >Enviar Convite Unitário</button>
                      </div>
                    )
                  )}

                  {/* Override info */}
                  {editingShift.overrideApplied && (
                    <div className="bg-amber-50 rounded-lg p-2 border border-amber-200">
                      <p className="text-[10px] font-semibold text-amber-700">⚡ OVERRIDE APLICADO</p>
                      {editingShift.overrideReason && (
                        <p className="text-[10px] text-amber-600 mt-0.5">{editingShift.overrideReason}</p>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Observacoes</label>
                <textarea value={shiftForm.notes} onChange={e => setShiftForm(f => ({ ...f, notes: e.target.value }))} rows={3} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-teal-500 resize-none" placeholder="Observacoes opcionais..." />
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={useShiftPayOverride}
                    onChange={(e) => setUseShiftPayOverride(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                  />
                  Definir valor excepcional para este plantão
                </label>
                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600">Valor excepcional do plantão (R$)</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formatCurrencyInput(shiftForm.payOverrideAmount)}
                      onChange={e => setShiftForm(f => ({ ...f, payOverrideAmount: parseCurrencyInput(e.target.value) }))}
                      disabled={!useShiftPayOverride}
                      className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-1 ${useShiftPayOverride ? 'border-slate-300 text-slate-700 focus:border-teal-500 focus:ring-teal-500' : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'}`}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600">Motivo do override</span>
                    <input
                      type="text"
                      value={shiftForm.payOverrideReason}
                      onChange={e => setShiftForm(f => ({ ...f, payOverrideReason: e.target.value }))}
                      disabled={!useShiftPayOverride}
                      className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-1 ${useShiftPayOverride ? 'border-slate-300 text-slate-700 focus:border-teal-500 focus:ring-teal-500' : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'}`}
                      placeholder="Urgência, cobertura crítica, feriado..."
                    />
                  </label>
                </div>
                <p className="mt-2 text-[11px] text-slate-500">
                  Esse valor tem prioridade máxima no contas a pagar do profissional e não altera proposta, contrato ou cobrança do paciente.
                </p>
              </div>

              <div className="flex items-center justify-between pt-2">
                <div>
                  {editingShift && !showDeleteConfirm && (
                    <button type="button" onClick={() => setShowDeleteConfirm(true)} className="text-sm text-red-600 hover:text-red-700 font-medium">Deixar vaga</button>
                  )}
                  {showDeleteConfirm && (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-red-600">Remover este plantão e deixar o dia sem cobertura?</span>
                      <button type="button" onClick={handleDeleteShift} disabled={saving} className="text-xs px-2 py-1 bg-red-600 text-white rounded hover:bg-red-700 disabled:opacity-50">Sim</button>
                      <button type="button" onClick={() => setShowDeleteConfirm(false)} className="text-xs px-2 py-1 bg-slate-200 text-slate-700 rounded hover:bg-slate-300">Nao</button>
                    </div>
                  )}
                </div>
                <div className="flex gap-3">
                  <button type="button" onClick={() => { setShowShiftModal(false); setShowDeleteConfirm(false) }} className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800">Cancelar</button>
                  {!editingShift && (
                    <button type="button" onClick={() => handleSaveShift('draft')} disabled={saving} className="px-4 py-2 text-sm font-medium bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 disabled:opacity-50">{saving ? 'Salvando...' : 'Salvar rascunho'}</button>
                  )}
                  {!editingShift && (
                    <button type="button" onClick={() => handleSaveShift('scheduled')} disabled={saving} className="px-4 py-2 text-sm font-medium bg-teal-50 text-teal-700 border border-teal-200 rounded-lg hover:bg-teal-100 disabled:opacity-50">{saving ? 'Salvando...' : 'Salvar agendado'}</button>
                  )}
                  {editingShift &&
                    editingShift.status !== OPERATIONAL_STATUS.CANCELADO &&
                    editingShift.status !== OPERATIONAL_STATUS.REALIZADO &&
                    editingShift.status !== OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA &&
                    !editingShift.acceptanceToken && (
                    <button type="button" onClick={() => handleSaveShift('invite')} disabled={saving} className="px-4 py-2 text-sm font-medium bg-blue-50 text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50">{saving ? 'Salvando...' : 'Salvar e gerar convite'}</button>
                  )}
                  <button type="button" onClick={() => handleSaveShift(editingShift ? 'keep' : 'invite')} disabled={saving} className="px-5 py-2 text-sm font-medium bg-teal-600 text-white rounded-lg hover:bg-teal-700 disabled:opacity-50">{saving ? 'Salvando...' : editingShift ? 'Salvar alterações' : 'Salvar e gerar convite'}</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: Day Planner                                                 */}
      {/* ================================================================= */}
      {dayPlanner && (
        <div className="fixed inset-0 z-[55] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => {
              setDayPlanner(null)
              setShowDayPlannerClearConfirm(false)
            }}
          />
          <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="p-6 space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-lg font-semibold text-slate-800">Planejar {formatDateBR(dayPlanner.date)}</h3>
                  <p className="text-sm text-slate-500 mt-1">
                    {selectedPatient?.name} · {getDayName(dayPlanner.date)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDayPlanner(null)
                    setShowDayPlannerClearConfirm(false)
                  }}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium border ${dayPlanner.requiresShift ? 'border-teal-200 bg-teal-50 text-teal-700' : 'border-slate-200 bg-slate-50 text-slate-500'}`}>
                  {dayPlanner.requiresShift ? 'Plantão previsto no plano' : 'Sem plantão previsto no plano'}
                </span>
                <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium border ${dayPlanner.requiresService ? 'border-purple-200 bg-purple-50 text-purple-700' : 'border-slate-200 bg-slate-50 text-slate-500'}`}>
                  {dayPlanner.requiresService ? 'Serviço previsto no plano' : 'Sem serviço previsto no plano'}
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {selectedPatientHasShiftComponent && (
                  <button
                    type="button"
                    onClick={() => {
                      setDayPlanner(null)
                      setShowDayPlannerClearConfirm(false)
                      openAddShift(dayPlanner.day, selectedPatientId!)
                    }}
                    className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-left hover:bg-teal-100 transition-colors"
                  >
                    <p className="text-sm font-semibold text-teal-800">Novo plantão</p>
                    <p className="mt-1 text-xs text-teal-700">Escolha profissional, horário e decida se fica em rascunho, agendado ou com convite.</p>
                  </button>
                )}
                {selectedPatientHasServiceComponent && (
                  <button
                    type="button"
                    onClick={() => {
                      setDayPlanner(null)
                      setShowDayPlannerClearConfirm(false)
                      openCreateServiceForDate(dayPlanner.date)
                    }}
                    className="rounded-xl border border-purple-200 bg-purple-50 px-4 py-3 text-left hover:bg-purple-100 transition-colors"
                  >
                    <p className="text-sm font-semibold text-purple-800">Novo serviço</p>
                    <p className="mt-1 text-xs text-purple-700">Crie uma execução operacional manual para este dia, mesmo fora da recorrência padrão.</p>
                  </button>
                )}
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-slate-700">Plantões do dia</h4>
                    <span className="text-xs text-slate-400">{dayPlanner.shifts.length}</span>
                  </div>
                  {dayPlanner.shifts.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-400">
                      Nenhum plantão alocado neste dia.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {dayPlanner.shifts.map((shift) => (
                        <button
                          key={shift.id}
                          type="button"
                          onClick={() => {
                            setDayPlanner(null)
                            setShowDayPlannerClearConfirm(false)
                            openEditShift(shift)
                          }}
                          className="w-full rounded-xl border border-slate-200 px-4 py-3 text-left hover:bg-slate-50 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-semibold text-slate-800">{shift.professional.name}</p>
                              <p className="mt-1 text-xs text-slate-500">{PROF_TYPE_LABELS[shift.professional.type] || shift.professional.type} · {shift.startTime}-{shift.endTime} · {shift.hours}h</p>
                            </div>
                            <span className="text-[11px] font-medium text-slate-500">{shift.status}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-slate-700">Serviços do dia</h4>
                    <span className="text-xs text-slate-400">{dayPlanner.services.length}</span>
                  </div>
                  {dayPlanner.services.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-400">
                      Nenhum serviço operacional lançado neste dia.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {dayPlanner.services.map((execution) => (
                        <button
                          key={execution.id}
                          type="button"
                          onClick={() => {
                            setDayPlanner(null)
                            setShowDayPlannerClearConfirm(false)
                            openEditServiceExecution(execution.id)
                          }}
                          className="w-full rounded-xl border border-purple-200 bg-purple-50/40 px-4 py-3 text-left hover:bg-purple-50 transition-colors"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-semibold text-slate-800">{execution.professional.name}</p>
                              <p className="mt-1 text-xs text-slate-500">{execution.serviceType} · {execution.startTime || '--:--'}-{execution.endTime || '--:--'}</p>
                            </div>
                            <span className="text-[11px] font-medium text-slate-500">{execution.status}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {(dayPlanner.shifts.length > 0 || dayPlanner.services.length > 0) && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-4">
                  {!showDayPlannerClearConfirm ? (
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-sm font-semibold text-red-700">Deixar este dia vago</p>
                        <p className="mt-1 text-xs text-red-600">Remove os plantões e serviços já lançados neste dia, deixando a cobertura em aberto.</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowDayPlannerClearConfirm(true)}
                        className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
                      >
                        Limpar o dia
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-sm text-red-700">Confirmar limpeza total das alocações de {formatDateBR(dayPlanner.date)}?</p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setShowDayPlannerClearConfirm(false)}
                          className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={handleClearDayAllocations}
                          disabled={saving}
                          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          {saving ? 'Limpando...' : 'Confirmar'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: Override Password                                           */}
      {/* ================================================================= */}
      {showOverrideModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" />
          <div className="relative bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-md">
            <div className="p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                  <svg className="w-5 h-5 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-slate-800">Override Necessário</h3>
                  <p className="text-sm text-slate-500 mt-1">
                    O profissional selecionado possui restrições que impedem o agendamento normal. Para prosseguir, insira a senha de override.
                  </p>
                </div>
              </div>

              <div className="bg-red-50 rounded-lg p-3 border border-red-200 space-y-1">
                <p className="text-xs font-semibold text-red-700">Restrições detectadas:</p>
                {overrideViolations.map((v, i) => (
                  <p key={i} className="text-xs text-red-600">✕ {v}</p>
                ))}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Senha de Override</label>
                <input
                  type="password"
                  value={overridePassword}
                  onChange={e => { setOverridePassword(e.target.value); setOverrideError('') }}
                  onKeyDown={e => e.key === 'Enter' && handleOverrideConfirm()}
                  placeholder="Digite a senha..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                  autoFocus
                />
                {overrideError && (
                  <p className="text-xs text-red-600 mt-1">{overrideError}</p>
                )}
              </div>

              <div className="bg-amber-50 rounded-lg p-2.5 border border-amber-200">
                <p className="text-[10px] text-amber-700">
                  ⚠ Este plantão será marcado como <strong>OVERRIDE</strong> para fins de auditoria. As restrições detectadas serão registradas no sistema.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  onClick={() => { setShowOverrideModal(false); setOverrideViolations([]); setOverridePassword(''); setOverrideError('') }}
                  className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800 font-medium"
                >Cancelar</button>
                <button
                  onClick={handleOverrideConfirm}
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50"
                >
                  {saving ? 'Salvando...' : 'Confirmar Override'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: Grouped Invite Confirmation                                 */}
      {/* ================================================================= */}
      {groupInviteModalState && (() => {
        const { professionalId, kind } = groupInviteModalState
        const prof = professionals.find(p => p.id === professionalId)
        const eligibleShifts = kind === 'shift'
          ? selectedPatientShifts.filter(s =>
              s.professionalId === professionalId &&
              s.status !== OPERATIONAL_STATUS.CANCELADO &&
              s.acceptanceStatus !== ACCEPTANCE_STATUS.PENDENTE &&
              s.acceptanceStatus !== ACCEPTANCE_STATUS.ACEITO
            )
          : []
        const eligibleServices = kind === 'service'
          ? selectedPatientServiceExecutions.filter((execution) => {
              const normalized = normalizeOperationalStatus(execution.status, execution.acceptanceStatus) || OPERATIONAL_STATUS.RASCUNHO
              return execution.professionalId === professionalId &&
                normalized !== OPERATIONAL_STATUS.CANCELADO &&
                normalized !== OPERATIONAL_STATUS.REALIZADO &&
                normalized !== OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA &&
                execution.acceptanceStatus !== ACCEPTANCE_STATUS.PENDENTE &&
                execution.acceptanceStatus !== ACCEPTANCE_STATUS.ACEITO
            })
          : []
        const eligibleCount = kind === 'shift' ? eligibleShifts.length : eligibleServices.length
        const totalHours = kind === 'shift'
          ? eligibleShifts.reduce((a, s) => a + s.hours, 0)
          : eligibleServices.reduce((a, execution) => a + (execution.durationHours || 0), 0)
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/50" onClick={() => setGroupInviteModalState(null)} />
            <div className="relative bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-md max-h-[80vh] overflow-y-auto">
              <div className="p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold text-slate-800">Convite Agrupado</h3>
                  <button onClick={() => setGroupInviteModalState(null)} className="text-slate-400 hover:text-slate-600">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                  </button>
                </div>

                <div className="bg-blue-50 rounded-lg p-3 border border-blue-200">
                  <p className="text-sm text-blue-800">
                    Um único link será gerado para que <strong>{prof?.name}</strong> aceite ou recuse todos os {eligibleCount} {kind === 'shift' ? 'plantões' : 'serviços'} de uma vez.
                  </p>
                </div>

                <div>
                  <p className="text-xs font-semibold text-slate-600 mb-2">Paciente: {selectedPatient?.name}</p>
                  <p className="text-xs font-semibold text-slate-600 mb-2">{kind === 'shift' ? 'Plantões incluídos:' : 'Serviços incluídos:'}</p>
                  <div className="space-y-1.5 max-h-[200px] overflow-y-auto">
                    {kind === 'shift' ? eligibleShifts.map(s => (
                      <div key={`shift-${s.id}`} className="flex items-center justify-between text-xs bg-slate-50 rounded-lg px-3 py-2">
                        <span className="font-medium text-slate-700">{formatDateBR(s.date)} ({getDayName(s.date)})</span>
                        <span className="text-slate-500">{s.startTime}-{s.endTime} · {s.hours}h</span>
                      </div>
                    )) : eligibleServices.map(execution => (
                      <div key={`service-${execution.id}`} className="flex items-center justify-between text-xs bg-slate-50 rounded-lg px-3 py-2">
                        <span className="font-medium text-slate-700">{formatDateBR(execution.executionDate)} ({getDayName(execution.executionDate)})</span>
                        <span className="text-slate-500">{execution.startTime || '--:--'}-{execution.endTime || '--:--'} · {execution.durationHours || 0}h</span>
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-slate-400 mt-2 text-right">
                    Total: {totalHours}h em {eligibleCount} {kind === 'shift' ? 'plantões' : 'serviços'}
                  </p>
                </div>

                {eligibleCount === 0 ? (
                  <p className="text-sm text-amber-600">Nenhum {kind === 'shift' ? 'plantão' : 'serviço'} elegível para convite agrupado.</p>
                ) : (
                  <div className="flex items-center justify-end gap-3 pt-2">
                    <button
                      onClick={() => setGroupInviteModalState(null)}
                      className="px-4 py-2 text-sm text-slate-600 hover:text-slate-800 font-medium"
                    >Cancelar</button>
                    <button
                      onClick={handleSendGroupInvite}
                      disabled={saving}
                      className="px-4 py-2 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
                    >
                      {saving ? 'Gerando...' : `Gerar Convite (${eligibleCount} ${kind === 'shift' ? 'plantões' : 'serviços'})`}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )
      })()}

      {/* ================================================================= */}
      {/* MODAL: Auto-assign with Preview                                    */}
      {/* ================================================================= */}
      {showAutoAssignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => { setShowAutoAssignModal(false); setPreviewShifts(null) }} />
          <div className="relative bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-slate-800">Auto-Escala {previewShifts ? '- Preview' : ''}</h3>
                <button onClick={() => { setShowAutoAssignModal(false); setPreviewShifts(null) }} className="text-slate-400 hover:text-slate-600">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>

              {!previewShifts ? (
                <>
                  <p className="text-sm text-slate-500">Configure os parametros e veja uma previa antes de criar os turnos.</p>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Modo</label>
                    <div className="flex gap-2">
                      <button onClick={() => setAutoForm(f => ({ ...f, mode: 'fill_all' }))} className={`flex-1 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${autoForm.mode === 'fill_all' ? 'bg-teal-50 border-teal-300 text-teal-700' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}>Preencher Todos</button>
                      <button onClick={() => setAutoForm(f => ({ ...f, mode: 'fill_gaps' }))} className={`flex-1 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${autoForm.mode === 'fill_gaps' ? 'bg-teal-50 border-teal-300 text-teal-700' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}>Complementar Vazios</button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Paciente *</label>
                    <select value={autoForm.patientId} onChange={e => setAutoForm(f => ({ ...f, patientId: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-teal-500">
                      <option value="">Selecione...</option>
                      {activePatients.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Data Inicio</label>
                      <input type="date" value={autoForm.startDate} onChange={e => setAutoForm(f => ({ ...f, startDate: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-teal-500" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Data Fim</label>
                      <input type="date" value={autoForm.endDate} onChange={e => setAutoForm(f => ({ ...f, endDate: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-teal-500" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Tipo Profissional</label>
                      <select value={autoForm.professionalType} onChange={e => setAutoForm(f => ({ ...f, professionalType: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-teal-500">
                        <option value="">Qualquer</option>
                        <option value="ENFERMEIRO">Enfermeiro(a)</option>
                        <option value="TECNICO_ENFERMAGEM">Tec. Enfermagem</option>
                        <option value="CUIDADOR">Cuidador(a)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Genero Preferido</label>
                      <select value={autoForm.preferredGender} onChange={e => setAutoForm(f => ({ ...f, preferredGender: e.target.value }))} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-teal-500">
                        <option value="INDIFERENTE">Indiferente</option>
                        <option value="M">Masculino</option>
                        <option value="F">Feminino</option>
                      </select>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="bg-teal-50 border border-teal-200 rounded-lg p-4">
                    <div className="flex items-center gap-2 mb-1">
                      <svg className="w-5 h-5 text-teal-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                      <span className="text-sm font-medium text-teal-800">Preview: {previewShifts.length} turno(s) propostos</span>
                    </div>
                    <p className="text-xs text-teal-600">Revise a escala abaixo. Nada foi salvo ainda.</p>
                  </div>
                  <div className="max-h-[40vh] overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                    {previewShifts.map((shift, i) => (
                      <div key={i} className="p-3 flex items-center justify-between text-sm">
                        <div>
                          <span className="font-medium text-slate-800">{formatDateBR(shift.date)}</span>
                          <span className="text-slate-400 mx-2">|</span>
                          <span className="text-slate-600">{shift.startTime}-{shift.endTime} ({shift.hours}h)</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-medium ${PROF_TYPE_COLORS[shift.professionalType]}`}>{PROF_TYPE_SHORT[shift.professionalType]}</span>
                          <span className="text-xs text-slate-700">{shift.professionalName}</span>
                        </div>
                      </div>
                    ))}
                    {previewShifts.length === 0 && <div className="p-6 text-center text-sm text-slate-400">Nenhum turno pode ser criado com os parametros selecionados.</div>}
                  </div>
                  {previewErrors.length > 0 && (
                    <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                      <p className="text-xs font-medium text-amber-700 mb-1">Avisos ({previewErrors.length}):</p>
                      <div className="max-h-24 overflow-y-auto space-y-0.5">
                        {previewErrors.map((err, i) => <p key={i} className="text-xs text-amber-600">- {err}</p>)}
                      </div>
                    </div>
                  )}
                </>
              )}

              <div className="flex justify-between gap-3 pt-2">
                {previewShifts ? (
                  <>
                    <button onClick={() => setPreviewShifts(null)} className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800">Voltar</button>
                    <div className="flex gap-3">
                      <button onClick={() => { setShowAutoAssignModal(false); setPreviewShifts(null) }} className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800">Cancelar</button>
                      <button onClick={handleAutoConfirm} disabled={saving || previewShifts.length === 0} className="px-5 py-2 text-sm font-medium bg-teal-600 text-white rounded-lg hover:bg-teal-700 disabled:opacity-50">{saving ? 'Criando...' : `Criar ${previewShifts.length} Rascunho(s)`}</button>
                    </div>
                  </>
                ) : (
                  <>
                    <div />
                    <div className="flex gap-3">
                      <button onClick={() => { setShowAutoAssignModal(false); setPreviewShifts(null) }} className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800">Cancelar</button>
                      <button onClick={handleAutoPreview} disabled={saving} className="px-5 py-2 text-sm font-medium bg-teal-600 text-white rounded-lg hover:bg-teal-700 disabled:opacity-50">{saving ? 'Calculando...' : 'Gerar Preview'}</button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: Batch confirm drafts                                        */}
      {/* ================================================================= */}
      {showBatchConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setShowBatchConfirmModal(false)} />
          <div className="relative bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-md">
            <div className="p-6 space-y-4">
              <h3 className="text-lg font-semibold text-slate-800">Confirmar Rascunhos</h3>
              <p className="text-sm text-slate-600">Tem certeza que deseja confirmar <strong>{wpDraftCount}</strong> rascunho(s) de <strong>{selectedPatient?.name}</strong>?</p>
              <p className="text-xs text-slate-400">Os turnos serão movidos de Rascunho para Confirmado.</p>
              <div className="flex justify-end gap-3 pt-2">
                <button onClick={() => setShowBatchConfirmModal(false)} className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800">Cancelar</button>
                <button onClick={handleConfirmAllDrafts} disabled={saving} className="px-5 py-2 text-sm font-medium bg-teal-600 text-white rounded-lg hover:bg-teal-700 disabled:opacity-50">{saving ? 'Confirmando...' : 'Confirmar Todos'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showBatchConfirmServiceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setShowBatchConfirmServiceModal(false)} />
          <div className="relative bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-md">
            <div className="p-6 space-y-4">
              <h3 className="text-lg font-semibold text-slate-800">Confirmar Rascunhos</h3>
              <p className="text-sm text-slate-600">Tem certeza que deseja confirmar <strong>{wpServiceDraftCount}</strong> rascunho(s) de serviço de <strong>{selectedPatient?.name}</strong>?</p>
              <p className="text-xs text-slate-400">Os serviços serão movidos de Rascunho para Confirmado.</p>
              <div className="flex justify-end gap-3 pt-2">
                <button onClick={() => setShowBatchConfirmServiceModal(false)} className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800">Cancelar</button>
                <button onClick={handleConfirmAllServiceDrafts} disabled={saving} className="px-5 py-2 text-sm font-medium bg-teal-600 text-white rounded-lg hover:bg-teal-700 disabled:opacity-50">{saving ? 'Confirmando...' : 'Confirmar Todos'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function MetricCard({ label, value, accent, children }: { label: string; value: string; accent?: 'amber' | 'blue' | 'emerald'; children?: React.ReactNode }) {
  const accentClass = accent === 'amber' ? 'border-amber-200 bg-amber-50/50' : accent === 'blue' ? 'border-blue-200 bg-blue-50/50' : accent === 'emerald' ? 'border-emerald-200 bg-emerald-50/50' : 'border-slate-200'
  return (
    <div className={`rounded-lg border p-3 ${accentClass}`}>
      <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">{label}</p>
      <p className="text-2xl font-bold text-slate-800 mt-0.5">{value}</p>
      {children}
    </div>
  )
}

function PatientCard({ patient, stats, evaluation, onClick }: {
  patient: Patient
  stats: PatientStats
  evaluation?: Evaluation
  onClick: () => void
}) {
  const coverageDisplay = stats.coverage < 0 ? null : stats.coverage
  const pendencies: string[] = []
  if (stats.gaps > 0) pendencies.push(`${stats.gaps} gap${stats.gaps > 1 ? 's' : ''}`)
  if (stats.refused > 0) pendencies.push(`${stats.refused} recusado${stats.refused > 1 ? 's' : ''}`)
  if (stats.drafts > 0) pendencies.push(`${stats.drafts} rascunho${stats.drafts > 1 ? 's' : ''}`)
  if (stats.pendingAcceptance > 0) pendencies.push(`${stats.pendingAcceptance} aguard. aceite`)

  return (
    <div
      onClick={onClick}
      className={`bg-white rounded-xl shadow-sm border border-slate-200 p-5 cursor-pointer transition-all duration-150 hover:shadow-md hover:-translate-y-0.5 ${URGENCY_BORDER[stats.urgencyLevel]}`}
    >
      {/* Name + badges */}
      <div className="flex items-start justify-between mb-1">
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full flex-shrink-0 ${URGENCY_DOT[stats.urgencyLevel]}`} />
          <span className="text-base font-semibold text-slate-800">{patient.name}</span>
        </div>
        <span className="text-[10px] font-medium rounded-full px-2 py-0.5 bg-emerald-100 text-emerald-700 flex-shrink-0">{patient.status === 'ATIVO' ? 'Ativo' : patient.status === 'ALOCACAO_PENDENTE' ? 'Aloc. Pend.' : 'Contratado'}</span>
      </div>

      {/* Type + risk */}
      <div className="text-xs text-slate-500 mb-3">
        {evaluation?.recommendedProfType && <span>{PROF_TYPE_SHORT[evaluation.recommendedProfType] || evaluation.recommendedProfType}</span>}
        {evaluation?.riskLevel && <span> · {RISK_LABELS[evaluation.riskLevel] || evaluation.riskLevel}</span>}
        {!evaluation && <span className="italic">Sem avaliacao</span>}
      </div>

      {/* Coverage bar */}
      {coverageDisplay !== null ? (
        <div className="mb-3">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-slate-500">{stats.daysCovered}/{stats.daysNeeded} dias</span>
            <span className={`text-sm font-bold ${COVERAGE_TEXT_COLOR(coverageDisplay)}`}>{coverageDisplay}%</span>
          </div>
          <div className="w-full h-2 bg-slate-200 rounded-full">
            <div className={`h-full rounded-full transition-all ${COVERAGE_BAR_COLOR(coverageDisplay)}`} style={{ width: `${Math.min(100, coverageDisplay)}%` }} />
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-400 italic mb-3">Sem agenda configurada</p>
      )}

      {/* Pendencies */}
      {pendencies.length > 0 ? (
        <p className="text-xs text-slate-600">{pendencies.join(' · ')}</p>
      ) : coverageDisplay !== null && coverageDisplay >= 100 ? (
        <p className="text-xs text-emerald-600 font-medium flex items-center gap-1">
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
          Completo
        </p>
      ) : null}
    </div>
  )
}
