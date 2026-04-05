'use client'

import { ReactNode, useId, isValidElement, cloneElement, Children } from 'react'
import { AlertCircle } from 'lucide-react'

interface FormFieldProps {
  label: string
  required?: boolean
  error?: string
  children: ReactNode
  className?: string
  id?: string
}

export function FormField({ label, required, error, children, className = '', id }: FormFieldProps) {
  const autoId = useId()
  const fieldId = id || autoId

  // Try to inject id into the child input element
  const enhancedChildren = Children.map(children, (child) => {
    if (isValidElement(child) && typeof child.type === 'string' &&
        ['input', 'select', 'textarea'].includes(child.type)) {
      return cloneElement(child as React.ReactElement<{ id?: string }>, { id: fieldId })
    }
    return child
  })

  return (
    <div className={className}>
      <label htmlFor={fieldId} className="mb-1 block text-sm font-medium text-slate-700">
        {label}
        {required && <span className="text-red-500"> *</span>}
      </label>
      {enhancedChildren}
      {error && (
        <div className="mt-1 flex items-center gap-1 text-xs text-red-600">
          <AlertCircle className="h-3 w-3 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  )
}
