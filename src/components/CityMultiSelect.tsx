'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2, MapPin, X } from 'lucide-react'
import { fetchJson as getJson } from '@/lib/api'

interface CityOption {
  label: string
  cityName: string
  stateCode: string
}

interface CityMultiSelectProps {
  value: string[]
  onChange: (value: string[]) => void
  placeholder?: string
  disabled?: boolean
}

export default function CityMultiSelect({
  value,
  onChange,
  placeholder = 'Digite para buscar cidades',
  disabled = false,
}: CityMultiSelectProps) {
  const [query, setQuery] = useState('')
  const [options, setOptions] = useState<CityOption[]>([])
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const requestIdRef = useRef(0)

  useEffect(() => {
    const trimmed = query.trim()
    if (!open || !trimmed) {
      setOptions([])
      return
    }

      const timeout = setTimeout(async () => {
        const requestId = ++requestIdRef.current
        setLoading(true)
        try {
          const data = await getJson<CityOption[]>(`/api/cities?query=${encodeURIComponent(trimmed)}&limit=12`)
          if (requestId === requestIdRef.current) {
            setOptions(data.filter((option) => !value.includes(option.label)))
          }
      } catch {
        if (requestId === requestIdRef.current) {
          setOptions([])
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false)
        }
      }
    }, 150)

    return () => clearTimeout(timeout)
  }, [open, query, value])

  function addCity(option: CityOption) {
    if (value.includes(option.label)) return
    onChange([...value, option.label])
    setQuery('')
    setOpen(false)
  }

  function removeCity(label: string) {
    onChange(value.filter((item) => item !== label))
  }

  function handleBlur() {
    window.setTimeout(() => {
      setOpen(false)
      setQuery('')
    }, 120)
  }

  return (
    <div className="relative">
      <div className="flex min-h-[44px] flex-wrap items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 focus-within:border-teal-500 focus-within:ring-2 focus-within:ring-teal-500/20">
        {value.map((item) => (
          <span
            key={item}
            className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-700"
          >
            {item}
            {!disabled && (
              <button
                type="button"
                onClick={() => removeCity(item)}
                className="rounded-full p-0.5 text-teal-500 transition hover:bg-teal-100 hover:text-teal-700"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </span>
        ))}
        <div className="relative min-w-[180px] flex-1">
          <MapPin className="absolute left-0 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            disabled={disabled}
            onFocus={() => setOpen(true)}
            onBlur={handleBlur}
            onChange={(e) => {
              setQuery(e.target.value)
              setOpen(true)
            }}
            placeholder={placeholder}
            className="w-full border-0 bg-transparent py-1 pl-6 pr-2 text-sm text-slate-700 outline-none placeholder:text-slate-400 disabled:cursor-not-allowed"
          />
        </div>
      </div>

      {open && (query.trim() || loading) && (
        <div className="absolute z-30 mt-2 max-h-64 w-full overflow-auto rounded-xl border border-slate-200 bg-white shadow-xl">
          {loading ? (
            <div className="flex items-center gap-2 px-4 py-3 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Buscando cidades...
            </div>
          ) : options.length === 0 ? (
            <div className="px-4 py-3 text-sm text-slate-500">
              Nenhuma cidade disponível para adicionar.
            </div>
          ) : (
            options.map((option) => (
              <button
                key={option.label}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => addCity(option)}
                className="flex w-full items-center justify-between px-4 py-3 text-left text-sm text-slate-700 transition hover:bg-teal-50 hover:text-teal-700"
              >
                <span>{option.label}</span>
                <span className="text-xs text-slate-400">{option.stateCode}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}
