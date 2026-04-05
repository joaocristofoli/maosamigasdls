'use client'

import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Clock3, Plus, X } from 'lucide-react'
import {
  CANDIDATE_WEEKDAY_NAMES,
  normalizeCandidateWeeklyAvailability,
  summarizeCandidateWeeklyAvailability,
  type CandidateAvailabilityDay,
} from '@/lib/candidate-availability'

interface CandidateWeeklyAvailabilityEditorProps {
  value: CandidateAvailabilityDay[]
  onChange: (value: CandidateAvailabilityDay[]) => void
  disabled?: boolean
}

interface AvailabilityBlock {
  id: string
  startDay: number
  startTime: string
  endDayAbsolute: number
  endTime: string
}

interface MinuteInterval {
  start: number
  end: number
}

const DAY_MINUTES = 24 * 60
const WEEK_MINUTES = 7 * DAY_MINUTES
const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/

const END_DAY_OPTIONS = Array.from({ length: 14 }, (_, absoluteDay) => ({
  value: absoluteDay,
  label:
    absoluteDay < 7
      ? CANDIDATE_WEEKDAY_NAMES[absoluteDay]
      : `${CANDIDATE_WEEKDAY_NAMES[absoluteDay % 7]} (próxima semana)`,
}))

function createBlockId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `periodo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function toMinutes(time: string) {
  if (!timeRegex.test(time)) return 0
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}

function toHHMM(totalMinutes: number) {
  const safeMinutes = Math.max(0, Math.min(DAY_MINUTES - 1, totalMinutes))
  const hours = Math.floor(safeMinutes / 60)
  const minutes = safeMinutes % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

function createDefaultBlock(): AvailabilityBlock {
  return {
    id: createBlockId(),
    startDay: 1,
    startTime: '08:00',
    endDayAbsolute: 1,
    endTime: '18:00',
  }
}

function mergeIntervals(rawIntervals: MinuteInterval[]) {
  if (rawIntervals.length === 0) return []

  const intervals = [...rawIntervals]
    .filter((interval) => interval.end > interval.start)
    .sort((a, b) => a.start - b.start)

  if (intervals.length === 0) return []

  const merged: MinuteInterval[] = [intervals[0]]

  for (let i = 1; i < intervals.length; i += 1) {
    const current = intervals[i]
    const last = merged[merged.length - 1]

    if (current.start <= last.end) {
      last.end = Math.max(last.end, current.end)
      continue
    }

    merged.push({ ...current })
  }

  return merged
}

function weeklyToBlocks(raw: CandidateAvailabilityDay[]) {
  const normalized = normalizeCandidateWeeklyAvailability(raw)
  const intervals: MinuteInterval[] = []

  for (const day of normalized) {
    const dayOffset = day.day * DAY_MINUTES

    if (day.mode === 'INDISPONIVEL') continue

    if (day.mode === 'DIA_TODO') {
      intervals.push({ start: dayOffset, end: dayOffset + DAY_MINUTES })
      continue
    }

    for (const slot of day.slots) {
      if (!timeRegex.test(slot.start) || !timeRegex.test(slot.end)) continue

      const start = toMinutes(slot.start)
      const end = toMinutes(slot.end)
      const overnight = Boolean(slot.overnight || end <= start)

      if (overnight) {
        intervals.push({ start: dayOffset + start, end: dayOffset + DAY_MINUTES })
        if (end > 0) {
          const nextDay = ((day.day + 1) % 7) * DAY_MINUTES
          intervals.push({ start: nextDay, end: nextDay + end })
        }
      } else if (end > start) {
        intervals.push({ start: dayOffset + start, end: dayOffset + end })
      }
    }
  }

  let merged = mergeIntervals(intervals)

  if (merged.length > 1) {
    const first = merged[0]
    const last = merged[merged.length - 1]

    if (first.start === 0 && last.end === WEEK_MINUTES) {
      merged = [
        { start: last.start, end: first.end + WEEK_MINUTES },
        ...merged.slice(1, -1),
      ]
    }
  }

  return merged.map((interval) => {
    const startDay = Math.floor(interval.start / DAY_MINUTES) % 7
    const startTime = toHHMM(interval.start % DAY_MINUTES)

    const endAtBoundary = interval.end % DAY_MINUTES === 0
    const endDayAbsolute = endAtBoundary
      ? Math.floor(interval.end / DAY_MINUTES) - 1
      : Math.floor(interval.end / DAY_MINUTES)
    const endTime = endAtBoundary ? '23:59' : toHHMM(interval.end % DAY_MINUTES)

    return {
      id: createBlockId(),
      startDay,
      startTime,
      endDayAbsolute: Math.max(0, Math.min(13, endDayAbsolute)),
      endTime,
    } as AvailabilityBlock
  })
}

function blocksToWeekly(rawBlocks: AvailabilityBlock[]) {
  const perDayIntervals: MinuteInterval[][] = Array.from({ length: 7 }, () => [])

  for (const block of rawBlocks) {
    if (!Number.isInteger(block.startDay) || block.startDay < 0 || block.startDay > 6) continue
    if (!Number.isInteger(block.endDayAbsolute) || block.endDayAbsolute < 0 || block.endDayAbsolute > 13) continue
    if (!timeRegex.test(block.startTime) || !timeRegex.test(block.endTime)) continue

    const startAbsolute = block.startDay * DAY_MINUTES + toMinutes(block.startTime)
    const endAbsolute = block.endDayAbsolute * DAY_MINUTES + toMinutes(block.endTime)

    if (endAbsolute <= startAbsolute) continue
    if (endAbsolute - startAbsolute > WEEK_MINUTES) continue

    let cursor = startAbsolute
    while (cursor < endAbsolute) {
      const currentDayAbsolute = Math.floor(cursor / DAY_MINUTES)
      const dayStartAbsolute = currentDayAbsolute * DAY_MINUTES
      const dayEndAbsolute = dayStartAbsolute + DAY_MINUTES
      const segmentEnd = Math.min(endAbsolute, dayEndAbsolute)

      const day = currentDayAbsolute % 7
      const localStart = cursor - dayStartAbsolute
      const localEnd = segmentEnd - dayStartAbsolute
      const normalizedEnd = localEnd >= DAY_MINUTES ? DAY_MINUTES - 1 : localEnd

      if (normalizedEnd > localStart) {
        perDayIntervals[day].push({ start: localStart, end: normalizedEnd })
      }

      cursor = segmentEnd
    }
  }

  return CANDIDATE_WEEKDAY_NAMES.map((_, day) => {
    const merged = mergeIntervals(
      perDayIntervals[day].map((interval) => ({
        start: interval.start,
        end: interval.end + 1,
      }))
    ).map((interval) => ({
      start: interval.start,
      end: Math.min(DAY_MINUTES - 1, interval.end - 1),
    }))

    if (merged.length === 0) {
      return {
        day,
        mode: 'INDISPONIVEL',
        slots: [],
      } as CandidateAvailabilityDay
    }

    const isDayLong = merged.length === 1 && merged[0].start === 0 && merged[0].end >= DAY_MINUTES - 1
    if (isDayLong) {
      return {
        day,
        mode: 'DIA_TODO',
        slots: [],
      } as CandidateAvailabilityDay
    }

    return {
      day,
      mode: 'FAIXAS',
      slots: merged.map((interval) => ({
        start: toHHMM(interval.start),
        end: toHHMM(interval.end),
        overnight: false,
      })),
    } as CandidateAvailabilityDay
  })
}

function blockValidationMessage(block: AvailabilityBlock) {
  if (!timeRegex.test(block.startTime) || !timeRegex.test(block.endTime)) {
    return 'Informe horários válidos no formato HH:MM.'
  }

  const startAbsolute = block.startDay * DAY_MINUTES + toMinutes(block.startTime)
  const endAbsolute = block.endDayAbsolute * DAY_MINUTES + toMinutes(block.endTime)

  if (endAbsolute <= startAbsolute) {
    return 'O fim precisa ser depois do início. Se continuar na semana seguinte, selecione "(próxima semana)".'
  }

  if (endAbsolute - startAbsolute > WEEK_MINUTES) {
    return 'Cada período pode ter no máximo 7 dias de duração.'
  }

  return null
}

function blockPreviewLabel(block: AvailabilityBlock) {
  const startLabel = `${CANDIDATE_WEEKDAY_NAMES[block.startDay]}, ${block.startTime}`
  const endLabel = `${END_DAY_OPTIONS[block.endDayAbsolute]?.label || CANDIDATE_WEEKDAY_NAMES[block.endDayAbsolute % 7]}, ${block.endTime}`
  return `${startLabel} → ${endLabel}`
}

export default function CandidateWeeklyAvailabilityEditor({
  value,
  onChange,
  disabled = false,
}: CandidateWeeklyAvailabilityEditorProps) {
  const initialBlocks = useMemo(() => weeklyToBlocks(value), [value])
  const [blocks, setBlocks] = useState<AvailabilityBlock[]>(initialBlocks)

  const weeklyAvailability = useMemo(() => blocksToWeekly(blocks), [blocks])
  const currentSignature = useMemo(
    () => JSON.stringify(normalizeCandidateWeeklyAvailability(value)),
    [value]
  )
  const nextSignature = useMemo(() => JSON.stringify(weeklyAvailability), [weeklyAvailability])

  const blockErrors = useMemo(() => {
    return blocks.reduce<Record<string, string>>((acc, block) => {
      const message = blockValidationMessage(block)
      if (message) acc[block.id] = message
      return acc
    }, {})
  }, [blocks])

  const weeklySummary = useMemo(() => {
    return summarizeCandidateWeeklyAvailability(weeklyAvailability).filter(
      (entry) => entry.description !== 'Indisponível'
    )
  }, [weeklyAvailability])

  useEffect(() => {
    if (currentSignature !== nextSignature) {
      onChange(weeklyAvailability)
    }
  }, [currentSignature, nextSignature, onChange, weeklyAvailability])

  function updateBlock(id: string, updater: (block: AvailabilityBlock) => AvailabilityBlock) {
    setBlocks((current) => current.map((block) => (block.id === id ? updater(block) : block)))
  }

  function addBlock() {
    setBlocks((current) => [...current, createDefaultBlock()])
  }

  function removeBlock(id: string) {
    setBlocks((current) => current.filter((block) => block.id !== id))
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 rounded-lg bg-teal-100 p-2 text-teal-700">
            <CalendarDays className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-800">Preencha por período contínuo</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Exemplo: <strong>Quarta 17:00</strong> até <strong>Sábado 19:00</strong>.
              O sistema transforma automaticamente em agenda semanal para o match da alocação.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        {blocks.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-5">
            <p className="text-sm text-slate-600">
              Nenhum período adicionado ainda. Clique em <strong>Adicionar período</strong> para começar.
            </p>
          </div>
        )}

        {blocks.map((block, index) => {
          const blockError = blockErrors[block.id]

          return (
            <div key={block.id} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-800">Período {index + 1}</p>
                {blocks.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeBlock(block.id)}
                    disabled={disabled}
                    className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-500 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="grid gap-3 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Início</p>
                  <div className="space-y-2">
                    <div>
                      <p className="mb-1 text-[11px] font-medium text-slate-500">Dia</p>
                      <select
                        value={block.startDay}
                        disabled={disabled}
                        onChange={(event) => {
                          const newStartDay = Number(event.target.value)
                          updateBlock(block.id, (current) => ({
                            ...current,
                            startDay: newStartDay,
                          }))
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500 disabled:bg-slate-100"
                      >
                        {CANDIDATE_WEEKDAY_NAMES.map((label, day) => (
                          <option key={label} value={day}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <p className="mb-1 text-[11px] font-medium text-slate-500">Horário</p>
                      <div className="relative">
                        <Clock3 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type="time"
                          value={block.startTime}
                          disabled={disabled}
                          onChange={(event) => {
                            updateBlock(block.id, (current) => ({
                              ...current,
                              startTime: event.target.value,
                            }))
                          }}
                          className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500 disabled:bg-slate-100"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Fim</p>
                  <div className="space-y-2">
                    <div>
                      <p className="mb-1 text-[11px] font-medium text-slate-500">Dia</p>
                      <select
                        value={block.endDayAbsolute}
                        disabled={disabled}
                        onChange={(event) => {
                          const newEndDayAbsolute = Number(event.target.value)
                          updateBlock(block.id, (current) => ({
                            ...current,
                            endDayAbsolute: newEndDayAbsolute,
                          }))
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500 disabled:bg-slate-100"
                      >
                        {END_DAY_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <p className="mb-1 text-[11px] font-medium text-slate-500">Horário</p>
                      <div className="relative">
                        <Clock3 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type="time"
                          value={block.endTime}
                          disabled={disabled}
                          onChange={(event) => {
                            updateBlock(block.id, (current) => ({
                              ...current,
                              endTime: event.target.value,
                            }))
                          }}
                          className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500 disabled:bg-slate-100"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <p className="mt-3 rounded-lg bg-slate-50 px-2.5 py-2 text-xs text-slate-600">{blockPreviewLabel(block)}</p>
              {blockError && <p className="mt-2 text-xs font-medium text-red-600">{blockError}</p>}
            </div>
          )
        })}
      </div>

      <button
        type="button"
        disabled={disabled}
        onClick={addBlock}
        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-medium text-teal-700 ring-1 ring-teal-200 transition hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
      >
        <Plus className="h-4 w-4" />
        Adicionar período
      </button>

      <div className="rounded-2xl border border-emerald-100 bg-emerald-50/70 p-4">
        <p className="text-sm font-semibold text-emerald-800">Resumo para o match da alocação</p>
        {weeklySummary.length === 0 ? (
          <p className="mt-1 text-xs text-emerald-700">
            Nenhum período válido informado ainda.
          </p>
        ) : (
          <div className="mt-2 grid gap-2 md:grid-cols-2">
            {weeklySummary.map((item) => (
              <div key={item.day} className="rounded-lg border border-emerald-100 bg-white px-3 py-2">
                <p className="text-xs font-semibold text-slate-700">{item.label}</p>
                <p className="text-xs text-slate-500">{item.description}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
