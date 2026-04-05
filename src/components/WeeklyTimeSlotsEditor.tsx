'use client'

import { Plus, X } from 'lucide-react'

export interface WeeklyTimeSlot {
  day: number
  start: string
  end: string
}

const DAY_NAMES = ['Domingo', 'Segunda', 'Terca', 'Quarta', 'Quinta', 'Sexta', 'Sabado']

export default function WeeklyTimeSlotsEditor({
  label,
  description,
  slots,
  onChange,
  emptyLabel = 'Nenhuma faixa cadastrada neste dia.',
  disabled = false,
}: {
  label: string
  description: string
  slots: WeeklyTimeSlot[]
  onChange: (slots: WeeklyTimeSlot[]) => void
  emptyLabel?: string
  disabled?: boolean
}) {
  function addSlot(day: number) {
    onChange([...slots, { day, start: '08:00', end: '18:00' }])
  }

  function removeSlot(index: number) {
    onChange(slots.filter((_, currentIndex) => currentIndex !== index))
  }

  function updateSlot(index: number, field: 'start' | 'end', value: string) {
    onChange(
      slots.map((slot, currentIndex) =>
        currentIndex === index ? { ...slot, [field]: value } : slot
      )
    )
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
      <div className="mb-3">
        <h4 className="text-sm font-semibold text-slate-800">{label}</h4>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">{description}</p>
      </div>

      <div className="space-y-2">
        {DAY_NAMES.map((dayName, dayIndex) => {
          const daySlots = slots
            .map((slot, slotIndex) => ({ ...slot, _index: slotIndex }))
            .filter((slot) => slot.day === dayIndex)

          return (
            <div key={dayName} className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-slate-700">{dayName}</span>
                <button
                  type="button"
                  onClick={() => addSlot(dayIndex)}
                  disabled={disabled}
                  className="inline-flex items-center gap-1 rounded-lg bg-teal-50 px-2.5 py-1.5 text-xs font-medium text-teal-700 transition hover:bg-teal-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Faixa
                </button>
              </div>

              {daySlots.length === 0 ? (
                <p className="mt-2 text-xs text-slate-400">{emptyLabel}</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {daySlots.map((slot) => (
                    <div key={slot._index} className="flex flex-wrap items-center gap-2">
                      <input
                        type="time"
                        value={slot.start}
                        disabled={disabled}
                        onChange={(event) => updateSlot(slot._index, 'start', event.target.value)}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500 disabled:bg-slate-100"
                      />
                      <span className="text-xs text-slate-400">ate</span>
                      <input
                        type="time"
                        value={slot.end}
                        disabled={disabled}
                        onChange={(event) => updateSlot(slot._index, 'end', event.target.value)}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500 disabled:bg-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => removeSlot(slot._index)}
                        disabled={disabled}
                        className="rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                        title="Remover faixa"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
