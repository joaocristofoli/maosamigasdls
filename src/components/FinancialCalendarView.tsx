'use client'

import { useMemo, useState } from 'react'
import { CalendarDays, X } from 'lucide-react'

export interface FinancialCalendarItem {
  id: number | string
  date: string
  status: string
  title: string
  subtitle: string
  amountLabel: string
  statusLabel: string
  badgeClassName: string
  accentClassName: string
  extraLabel?: string | null
  selectable?: boolean
  selected?: boolean
}

function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate()
}

function firstDayOfWeek(year: number, month: number) {
  return new Date(year, month - 1, 1).getDay()
}

function fmtDate(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function formatDate(dateStr: string) {
  const [year, month, day] = dateStr.split('-')
  return `${day}/${month}/${year}`
}

const WEEKDAY_HEADERS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

export default function FinancialCalendarView({
  month,
  items,
  onItemClick,
  onToggleSelect,
}: {
  month: string
  items: FinancialCalendarItem[]
  onItemClick: (item: FinancialCalendarItem) => void
  onToggleSelect?: (item: FinancialCalendarItem) => void
}) {
  const [expandedDay, setExpandedDay] = useState<string | null>(null)
  const [year, monthNumber] = month.split('-').map(Number)

  const weeks = useMemo(() => {
    const totalDays = daysInMonth(year, monthNumber)
    const firstDay = firstDayOfWeek(year, monthNumber)
    const rows: Array<Array<number | null>> = []
    let currentRow: Array<number | null> = []
    for (let index = 0; index < firstDay; index += 1) currentRow.push(null)
    for (let day = 1; day <= totalDays; day += 1) {
      currentRow.push(day)
      if (currentRow.length === 7) {
        rows.push(currentRow)
        currentRow = []
      }
    }
    if (currentRow.length > 0) {
      while (currentRow.length < 7) currentRow.push(null)
      rows.push(currentRow)
    }
    return rows
  }, [monthNumber, year])

  const itemsByDate = useMemo(() => {
    const grouped = new Map<string, FinancialCalendarItem[]>()
    for (const item of items) {
      const currentItems = grouped.get(item.date) || []
      currentItems.push(item)
      grouped.set(item.date, currentItems)
    }
    for (const [date, groupedItems] of Array.from(grouped.entries())) {
      grouped.set(date, groupedItems.sort((left, right) => {
        if (left.selected !== right.selected) return left.selected ? -1 : 1
        return left.title.localeCompare(right.title)
      }))
    }
    return grouped
  }, [items])

  const expandedDayItems = expandedDay ? (itemsByDate.get(expandedDay) || []) : []

  return (
    <>
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-slate-500" />
            <h3 className="text-sm font-semibold text-slate-800">Calendário Financeiro</h3>
          </div>
          <p className="mt-1 text-xs text-slate-500">Clique em um lançamento para ver detalhes e executar ações.</p>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[980px]">
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
              {WEEKDAY_HEADERS.map((weekday) => (
                <div key={weekday} className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {weekday}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7">
              {weeks.flat().map((day, index) => {
                const dateStr = day == null ? null : fmtDate(year, monthNumber, day)
                const dayItems = dateStr ? (itemsByDate.get(dateStr) || []) : []
                const visibleItems = dayItems.slice(0, 3)
                const overflowCount = Math.max(0, dayItems.length - visibleItems.length)
                const isToday = dateStr === new Date().toISOString().slice(0, 10)

                return (
                  <div
                    key={`${dateStr || 'empty'}-${index}`}
                    className={`min-h-[180px] border-b border-r border-slate-200 p-2 last:border-r-0 ${
                      day == null ? 'bg-slate-50/60' : 'bg-white'
                    }`}
                  >
                    {day != null && (
                      <>
                        <div className="mb-2 flex items-center justify-between">
                          <span className={`inline-flex h-7 min-w-7 items-center justify-center rounded-full px-2 text-sm font-semibold ${isToday ? 'bg-teal-600 text-white' : 'text-slate-700'}`}>
                            {day}
                          </span>
                          {dayItems.length > 0 && (
                            <span className="text-[10px] font-medium text-slate-400">{dayItems.length} item(ns)</span>
                          )}
                        </div>

                        <div className="space-y-1.5">
                          {visibleItems.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => onItemClick(item)}
                              className={`w-full rounded-lg border-l-4 bg-slate-50 px-2.5 py-2 text-left transition hover:bg-slate-100 ${item.accentClassName} ${item.selected ? 'ring-2 ring-teal-500/30' : ''}`}
                            >
                              <div className="flex items-start gap-2">
                                {item.selectable && onToggleSelect && (
                                  <input
                                    type="checkbox"
                                    checked={Boolean(item.selected)}
                                    onChange={(event) => {
                                      event.stopPropagation()
                                      onToggleSelect(item)
                                    }}
                                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                                  />
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-xs font-semibold text-slate-800">{item.title}</div>
                                  <div className="mt-0.5 truncate text-[11px] text-slate-500">{item.subtitle}</div>
                                  <div className="mt-1 flex items-center justify-between gap-2">
                                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${item.badgeClassName}`}>
                                      {item.statusLabel}
                                    </span>
                                    <span className="text-[11px] font-semibold text-slate-700">{item.amountLabel}</span>
                                  </div>
                                  {item.extraLabel ? <div className="mt-1 truncate text-[10px] text-slate-400">{item.extraLabel}</div> : null}
                                </div>
                              </div>
                            </button>
                          ))}

                          {overflowCount > 0 && (
                            <button
                              type="button"
                              onClick={() => setExpandedDay(dateStr)}
                              className="w-full rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2.5 py-1.5 text-left text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                            >
                              +{overflowCount} lançamento(s) neste dia
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {expandedDay && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-800">Lançamentos do dia</h3>
                <p className="mt-1 text-sm text-slate-500">{formatDate(expandedDay)} · {expandedDayItems.length} item(ns)</p>
              </div>
              <button
                type="button"
                onClick={() => setExpandedDay(null)}
                className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="max-h-[70vh] space-y-2 overflow-y-auto p-6">
              {expandedDayItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onItemClick(item)}
                  className={`w-full rounded-xl border border-slate-200 bg-slate-50 p-4 text-left transition hover:bg-slate-100 ${item.selected ? 'ring-2 ring-teal-500/30' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800">{item.title}</p>
                      <p className="mt-1 text-xs text-slate-500">{item.subtitle}</p>
                      {item.extraLabel ? <p className="mt-1 text-[11px] text-slate-400">{item.extraLabel}</p> : null}
                    </div>
                    <div className="text-right">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-medium ${item.badgeClassName}`}>{item.statusLabel}</span>
                      <p className="mt-2 text-sm font-semibold text-slate-800">{item.amountLabel}</p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
