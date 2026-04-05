'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2, MapPin, X } from 'lucide-react'
import { fetchJson as getJson } from '@/lib/api'

interface CityOption {
  label: string
  cityName: string
  stateCode: string
}

interface CityAutocompleteProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
}

export default function CityAutocomplete({
  value,
  onChange,
  placeholder = 'Digite a cidade',
  disabled = false,
  className = '',
}: CityAutocompleteProps) {
  const [query, setQuery] = useState(value)
  const [options, setOptions] = useState<CityOption[]>([])
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const requestIdRef = useRef(0)

  useEffect(() => {
    setQuery(value)
  }, [value])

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
            setOptions(data)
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
  }, [open, query])

  function handleSelect(option: CityOption) {
    onChange(option.label)
    setQuery(option.label)
    setOpen(false)
  }

  function handleBlur() {
    window.setTimeout(() => {
      setOpen(false)
      setQuery(value)
    }, 120)
  }

  return (
    <div className="relative">
      <div className="relative">
        <MapPin className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={query}
          disabled={disabled}
          onFocus={() => setOpen(true)}
          onBlur={handleBlur}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
            if (!e.target.value.trim()) {
              onChange('')
            }
          }}
          placeholder={placeholder}
          className={`w-full rounded-lg border border-slate-300 py-2 pl-10 pr-10 text-sm text-slate-700 transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20 disabled:cursor-not-allowed disabled:bg-slate-100 ${className}`}
        />
        {value && !disabled && (
          <button
            type="button"
            onClick={() => {
              onChange('')
              setQuery('')
              setOpen(false)
            }}
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        )}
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
              Nenhuma cidade encontrada.
            </div>
          ) : (
            options.map((option) => (
              <button
                key={option.label}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleSelect(option)}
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
