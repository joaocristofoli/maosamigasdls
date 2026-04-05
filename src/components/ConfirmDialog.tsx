'use client'

import { useEffect, useCallback } from 'react'
import { AlertCircle, Loader2 } from 'lucide-react'

interface ConfirmDialogProps {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  onConfirm: () => void
  onCancel: () => void
  variant?: 'danger' | 'warning' | 'info' | 'default'
  loading?: boolean
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  onConfirm,
  onCancel,
  variant = 'default',
  loading = false,
}: ConfirmDialogProps) {
  const handleEscape = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape' && !loading) onCancel()
  }, [onCancel, loading])

  useEffect(() => {
    if (!open) return
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [open, handleEscape])

  if (!open) return null

  const colorMap = {
    danger: { bg: 'bg-red-100', text: 'text-red-600', btn: 'bg-red-600 text-white hover:bg-red-700 focus:ring-red-500' },
    warning: { bg: 'bg-amber-100', text: 'text-amber-600', btn: 'bg-amber-600 text-white hover:bg-amber-700 focus:ring-amber-500' },
    info: { bg: 'bg-blue-100', text: 'text-blue-600', btn: 'bg-blue-600 text-white hover:bg-blue-700 focus:ring-blue-500' },
    default: { bg: 'bg-teal-100', text: 'text-teal-600', btn: 'bg-teal-600 text-white hover:bg-teal-700 focus:ring-teal-500' },
  }

  const colors = colorMap[variant]

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="confirm-dialog-title">
      <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-start gap-3">
          <div className={`rounded-full p-2 ${colors.bg}`}>
            <AlertCircle className={`h-5 w-5 ${colors.text}`} />
          </div>
          <div>
            <h3 id="confirm-dialog-title" className="text-base font-semibold text-slate-800">{title}</h3>
            <p className="mt-1 text-sm text-slate-500">{message}</p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-3">
          <button
            onClick={onCancel}
            disabled={loading}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:opacity-50 ${colors.btn}`}
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export default ConfirmDialog
