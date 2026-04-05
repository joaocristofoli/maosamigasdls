'use client'

import { Plus, X } from 'lucide-react'
import { useState } from 'react'

export default function UnavailableDatesEditor({
  label = 'Datas especificas bloqueadas',
  description = 'Use para viagens, ferias, consultas ou qualquer dia em que a pessoa nao podera trabalhar.',
  dates,
  onChange,
  disabled = false,
}: {
  label?: string
  description?: string
  dates: string[]
  onChange: (dates: string[]) => void
  disabled?: boolean
}) {
  const [newDate, setNewDate] = useState('')

  function addDate() {
    if (!newDate || dates.includes(newDate)) return
    onChange([...dates, newDate].sort())
    setNewDate('')
  }

  function removeDate(date: string) {
    onChange(dates.filter((currentDate) => currentDate !== date))
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
      <div className="mb-3">
        <h4 className="text-sm font-semibold text-slate-800">{label}</h4>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">{description}</p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          type="date"
          value={newDate}
          disabled={disabled}
          onChange={(event) => setNewDate(event.target.value)}
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500 disabled:bg-slate-100"
        />
        <button
          type="button"
          onClick={addDate}
          disabled={disabled}
          className="inline-flex items-center justify-center gap-1 rounded-lg bg-teal-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
          Adicionar
        </button>
      </div>

      {dates.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {dates.map((date) => (
            <span
              key={date}
              className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200"
            >
              {date.split('-').reverse().join('/')}
              <button
                type="button"
                onClick={() => removeDate(date)}
                disabled={disabled}
                className="rounded-full p-0.5 text-slate-400 transition hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-xs text-slate-400">Nenhuma data bloqueada cadastrada.</p>
      )}
    </div>
  )
}
