'use client'

import { CalendarDays, LayoutGrid } from 'lucide-react'

type FinancialViewMode = 'cards' | 'calendar'

export default function FinancialViewToggle({
  value,
  onChange,
}: {
  value: FinancialViewMode
  onChange: (value: FinancialViewMode) => void
}) {
  return (
    <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 shadow-sm">
      <button
        type="button"
        onClick={() => onChange('cards')}
        className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
          value === 'cards'
            ? 'bg-white text-teal-700 shadow-sm'
            : 'text-slate-600 hover:text-slate-800'
        }`}
      >
        <LayoutGrid className="h-4 w-4" />
        Cards
      </button>
      <button
        type="button"
        onClick={() => onChange('calendar')}
        className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
          value === 'calendar'
            ? 'bg-white text-teal-700 shadow-sm'
            : 'text-slate-600 hover:text-slate-800'
        }`}
      >
        <CalendarDays className="h-4 w-4" />
        Calendário
      </button>
    </div>
  )
}
