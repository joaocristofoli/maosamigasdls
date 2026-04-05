'use client'

import { useSession } from 'next-auth/react'
import { useEffect, useState, useCallback } from 'react'
import {
  DollarSign,
  Percent,
  TrendingUp,
  Clock,
  CreditCard,
  Tag,
  Wrench,
  ChevronDown,
  ChevronUp,
  Plus,
  Trash2,
  Save,
  Loader2,
  Check,
  Info,
  Pencil,
  X,
} from 'lucide-react'
import { fetchJson, fetchMutation } from '@/lib/api'

/* ───────────────────────────── Types ───────────────────────────── */

interface PaymentRate {
  id: string
  method: 'PIX' | 'Boleto' | 'Cartão Crédito'
  period: 'Semanal' | 'Mensal'
  rate: number
  active: boolean
}

interface MiniCost {
  id: string
  code: string
  name: string
  value: number
  scalesWithHours: boolean
  singleCharge: boolean
  activeByDefault: boolean
  optionalOnClose: boolean
}

interface ServiceType {
  id: string
  code: string
  name: string
  category: 'PLANTAO' | 'SERVICO' | 'SERVICO_ADICIONAL_PLANTAO'
  baseHours: number | null
  defaultDurationHours: number | null
  fixedValue: number | null
  usePricing: boolean
  allowedProfessionalTypes: Array<'CUIDADOR' | 'TECNICO_ENFERMAGEM' | 'ENFERMEIRO'>
  active: boolean
}

interface PricingData {
  baseValues: {
    cuidador12h: number
    tecnicoEnf12h: number
    enfermeiro12h: number
  }
  percentageAdditionals: {
    segundoPaciente: number
    noturno: number
    fimDeSemana: number
    feriado: number
    altoRisco: number
    acidenteTrabalho: number
    adicionalAtividade: number
    atScalesWithHours: boolean
    aaScalesWithHours: boolean
  }
  marginAndProfit: {
    margin: number
    fixedProfit: number
    iss: number
    fixedProfitScalesWithHours: boolean
    applyRateBeforeDiscount: boolean
  }
  hourFactors: number[]
  paymentRates: PaymentRate[]
  miniCosts: MiniCost[]
}

// Initial empty state — real data MUST come from the API (no divergent defaults)
const EMPTY_PRICING: PricingData = {
  baseValues: { cuidador12h: 0, tecnicoEnf12h: 0, enfermeiro12h: 0 },
  percentageAdditionals: {
    segundoPaciente: 0, noturno: 0, fimDeSemana: 0, feriado: 0,
    altoRisco: 0, acidenteTrabalho: 0, adicionalAtividade: 0,
    atScalesWithHours: false, aaScalesWithHours: false,
  },
  marginAndProfit: {
    margin: 0, fixedProfit: 0, iss: 0,
    fixedProfitScalesWithHours: false, applyRateBeforeDiscount: false,
  },
  hourFactors: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  paymentRates: [],
  miniCosts: [],
}

/* ───────────────────────────── Helpers ───────────────────────────── */

function uid() {
  return Math.random().toString(36).slice(2, 10)
}

/* ───────────────────────── Collapsible Section ────────────────────── */

function Section({
  icon,
  title,
  subtitle,
  defaultOpen = true,
  children,
}: {
  icon: React.ReactNode
  title: string
  subtitle: string
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between px-6 py-5 text-left"
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-full bg-teal-100 text-teal-600">
            {icon}
          </span>
          <div>
            <h3 className="text-base font-semibold text-slate-800">{title}</h3>
            <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>
          </div>
        </div>
        {open ? (
          <ChevronUp className="h-5 w-5 text-slate-400" />
        ) : (
          <ChevronDown className="h-5 w-5 text-slate-400" />
        )}
      </button>

      {open && <div className="border-t border-slate-100 px-6 pb-6 pt-5">{children}</div>}
    </div>
  )
}

/* ────────────────────────── Toggle Switch ─────────────────────────── */

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2.5">
      <div
        role="switch"
        aria-checked={checked}
        tabIndex={0}
        onClick={() => onChange(!checked)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onChange(!checked)
          }
        }}
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-teal-500' : 'bg-slate-300'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
          }`}
        />
      </div>
      <span className="text-sm text-slate-600">{label}</span>
    </label>
  )
}

/* ───────────────────────── Input helpers ──────────────────────────── */

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <label className="mb-1.5 block text-xs font-medium text-slate-500">{children}</label>
}

function NumberInput({
  label,
  value,
  onChange,
  prefix,
  suffix,
  className = '',
}: {
  label: string
  value: number
  onChange: (v: number) => void
  prefix?: string
  suffix?: string
  className?: string
}) {
  const isCurrency = prefix === 'R$'

  function formatCurrencyInput(nextValue: number) {
    return nextValue.toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  }

  function parseCurrencyInput(rawValue: string) {
    const digits = rawValue.replace(/\D/g, '')
    if (!digits) return 0
    return Number(digits) / 100
  }

  return (
    <div className={className}>
      <FieldLabel>{label}</FieldLabel>
      <div className="relative">
        {prefix && (
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">
            {prefix}
          </span>
        )}
        <input
          type={isCurrency ? 'text' : 'number'}
          inputMode={isCurrency ? 'numeric' : 'decimal'}
          step={isCurrency ? undefined : 'any'}
          value={isCurrency ? formatCurrencyInput(value) : value}
          onChange={(e) => onChange(isCurrency ? parseCurrencyInput(e.target.value) : (parseFloat(e.target.value) || 0))}
          className={`w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-700 outline-none transition focus:border-teal-400 focus:ring-2 focus:ring-teal-100 ${
            prefix ? 'pl-8' : ''
          } ${suffix ? 'pr-8' : ''}`}
        />
        {suffix && (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">
            {suffix}
          </span>
        )}
      </div>
    </div>
  )
}

function TextInput({
  label,
  value,
  onChange,
  placeholder,
  className = '',
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  className?: string
}) {
  return (
    <div className={className}>
      <FieldLabel>{label}</FieldLabel>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-700 outline-none transition focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
      />
    </div>
  )
}

function SelectInput({
  label,
  value,
  onChange,
  options,
  className = '',
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
  className?: string
}) {
  return (
    <div className={className}>
      <FieldLabel>{label}</FieldLabel>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-700 outline-none transition focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}

function Hint({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-3 flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500">
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-500" />
      <span>{children}</span>
    </p>
  )
}

/* ───────────────────────── Toast ──────────────────────────────────── */

function Toast({ message, type }: { message: string; type: 'success' | 'error' }) {
  return (
    <div
      className={`fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium text-white shadow-lg transition-all ${
        type === 'success' ? 'bg-teal-600' : 'bg-red-600'
      }`}
    >
      {type === 'success' ? (
        <Check className="h-4 w-4" />
      ) : (
        <X className="h-4 w-4" />
      )}
      {message}
    </div>
  )
}

/* ═══════════════════════════ MAIN PAGE ═══════════════════════════ */

export default function PrecificacaoPage() {
  const { data: session, status } = useSession()
  const userRole = (session?.user as any)?.role

  const [pricing, setPricing] = useState<PricingData>(EMPTY_PRICING)
  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)

  // Service type form
  const [showServiceForm, setShowServiceForm] = useState(false)
  const [editingService, setEditingService] = useState<ServiceType | null>(null)
  const [serviceForm, setServiceForm] = useState({
    code: '',
    name: '',
    category: 'PLANTAO' as 'PLANTAO' | 'SERVICO' | 'SERVICO_ADICIONAL_PLANTAO',
    baseHours: 12,
    defaultDurationHours: 1,
    fixedValue: 0,
    allowedProfessionalTypes: ['CUIDADOR', 'TECNICO_ENFERMAGEM', 'ENFERMEIRO'] as Array<'CUIDADOR' | 'TECNICO_ENFERMAGEM' | 'ENFERMEIRO'>,
    active: true,
  })

  /* ───────── Show toast ───────── */
  const flash = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 2500)
  }, [])

  /* ───────── API ↔ Frontend mapping ───────── */
  function apiToFrontend(api: any): PricingData {
    const additionals = api.additionals || {}
    const marginConfig = api.marginConfig || {}
    const baseValues = api.baseValues || {}
    const hourlyFactors = api.hourlyFactors || {}
    const paymentFees = api.paymentFees || []
    const miniCostsRaw = api.miniCosts || []

    // All values come from the API (canonical source). No divergent frontend defaults.
    return {
      baseValues: {
        cuidador12h: baseValues.CUIDADOR ?? 0,
        tecnicoEnf12h: baseValues.TECNICO_ENFERMAGEM ?? 0,
        enfermeiro12h: baseValues.ENFERMEIRO ?? 0,
      },
      percentageAdditionals: {
        segundoPaciente: additionals.segundoPaciente ?? 0,
        noturno: additionals.noturno ?? 0,
        fimDeSemana: additionals.fimDeSemana ?? 0,
        feriado: additionals.feriado ?? 0,
        altoRisco: additionals.altoRisco ?? 0,
        acidenteTrabalho: additionals.acidenteTrabalho ?? 0,
        adicionalAtividade: additionals.adicionalAtividade ?? 0,
        atScalesWithHours: additionals.atEscalaComHoras ?? false,
        aaScalesWithHours: additionals.aaEscalaComHoras ?? false,
      },
      marginAndProfit: {
        margin: marginConfig.margem ?? 0,
        fixedProfit: marginConfig.lucroFixo ?? 0,
        iss: marginConfig.iss ?? 0,
        fixedProfitScalesWithHours: marginConfig.lucroFixoEscalaComHoras ?? false,
        applyRateBeforeDiscount: marginConfig.aplicarTaxaAntesDesconto ?? false,
      },
      hourFactors: Object.keys(hourlyFactors).length > 0
        ? Object.keys(hourlyFactors).sort((a, b) => Number(a) - Number(b)).map((k) => hourlyFactors[k])
        : EMPTY_PRICING.hourFactors,
      paymentRates: paymentFees.map((pf: any, i: number) => ({
        id: pf.id || `pf-${i}`,
        method: pf.method === 'Cartão' ? 'Cartão Crédito' as const : pf.method,
        period: pf.period,
        rate: pf.rate,
        active: pf.active ?? true,
      })),
      miniCosts: miniCostsRaw.map((mc: any, i: number) => ({
        id: mc.id || `mc-${i}`,
        code: mc.code,
        name: mc.name,
        value: mc.value,
        scalesWithHours: mc.scaleWithHours ?? mc.scalesWithHours ?? false,
        singleCharge: mc.singleCharge ?? false,
        activeByDefault: mc.activeByDefault ?? true,
        optionalOnClose: mc.optionalOnClose ?? true,
      })),
    }
  }

  function frontendToApi(p: PricingData) {
    const hourlyFactors: Record<string, number> = {}
    p.hourFactors.forEach((v, i) => { hourlyFactors[String(i + 1)] = v })

    return {
      baseValues: {
        CUIDADOR: p.baseValues.cuidador12h,
        TECNICO_ENFERMAGEM: p.baseValues.tecnicoEnf12h,
        ENFERMEIRO: p.baseValues.enfermeiro12h,
      },
      additionals: {
        segundoPaciente: p.percentageAdditionals.segundoPaciente,
        noturno: p.percentageAdditionals.noturno,
        fimDeSemana: p.percentageAdditionals.fimDeSemana,
        feriado: p.percentageAdditionals.feriado,
        altoRisco: p.percentageAdditionals.altoRisco,
        acidenteTrabalho: p.percentageAdditionals.acidenteTrabalho,
        adicionalAtividade: p.percentageAdditionals.adicionalAtividade,
        atEscalaComHoras: p.percentageAdditionals.atScalesWithHours,
        aaEscalaComHoras: p.percentageAdditionals.aaScalesWithHours,
      },
      marginConfig: {
        margem: p.marginAndProfit.margin,
        lucroFixo: p.marginAndProfit.fixedProfit,
        iss: p.marginAndProfit.iss,
        lucroFixoEscalaComHoras: p.marginAndProfit.fixedProfitScalesWithHours,
        aplicarTaxaAntesDesconto: p.marginAndProfit.applyRateBeforeDiscount,
      },
      hourlyFactors,
      paymentFees: p.paymentRates.map((pr) => ({
        method: pr.method === 'Cartão Crédito' ? 'Cartão' : pr.method,
        period: pr.period,
        rate: pr.rate,
        active: pr.active,
      })),
      miniCosts: p.miniCosts.map((mc) => ({
        code: mc.code,
        name: mc.name,
        value: mc.value,
        scaleWithHours: mc.scalesWithHours,
        singleCharge: mc.singleCharge,
        activeByDefault: mc.activeByDefault,
        optionalOnClose: mc.optionalOnClose,
      })),
    }
  }

  /* ───────── Fetch pricing ───────── */
  const fetchPricing = useCallback(async () => {
    try {
      const data = await fetchJson<any>('/api/pricing')
      setPricing(apiToFrontend(data))
      setLoadError(false)
    } catch {
      setLoadError(true)
    }
  }, [])

  /* ───────── Fetch service types ───────── */
  const fetchServiceTypes = useCallback(async () => {
    try {
      const data = await fetchJson<ServiceType[]>('/api/service-types')
      setServiceTypes(data)
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    async function load() {
      setLoading(true)
      await Promise.all([fetchPricing(), fetchServiceTypes()])
      setLoading(false)
    }
    load()
  }, [fetchPricing, fetchServiceTypes])

  /* ───────── Save pricing ───────── */
  const savePricing = useCallback(async () => {
    setSaving(true)
    try {
      await fetchMutation('/api/pricing', 'PUT', frontendToApi(pricing))
      setDirty(false)
      flash('Salvo com sucesso!')
    } catch (error) {
      flash(error instanceof Error ? error.message : 'Erro ao salvar', 'error')
    } finally {
      setSaving(false)
    }
  }, [pricing, flash])

  /* ───────── Updaters ───────── */
  function update<K extends keyof PricingData>(section: K, value: PricingData[K]) {
    setPricing((prev) => ({ ...prev, [section]: value }))
    setDirty(true)
  }

  function updateBase(key: keyof PricingData['baseValues'], v: number) {
    update('baseValues', { ...pricing.baseValues, [key]: v })
  }

  function updatePerc(key: keyof PricingData['percentageAdditionals'], v: number | boolean) {
    update('percentageAdditionals', { ...pricing.percentageAdditionals, [key]: v })
  }

  function updateMargin(key: keyof PricingData['marginAndProfit'], v: number | boolean) {
    update('marginAndProfit', { ...pricing.marginAndProfit, [key]: v })
  }

  function updateHourFactor(index: number, v: number) {
    const next = [...pricing.hourFactors]
    next[index] = v
    update('hourFactors', next)
  }

  /* ───── Payment rates ───── */
  function addPaymentRate() {
    const newRate: PaymentRate = { id: uid(), method: 'PIX', period: 'Mensal', rate: 0, active: true }
    update('paymentRates', [...pricing.paymentRates, newRate])
  }

  function updatePaymentRate(id: string, patch: Partial<PaymentRate>) {
    update(
      'paymentRates',
      pricing.paymentRates.map((r) => (r.id === id ? { ...r, ...patch } : r))
    )
  }

  function removePaymentRate(id: string) {
    update(
      'paymentRates',
      pricing.paymentRates.filter((r) => r.id !== id)
    )
  }

  /* ───── Mini costs ───── */
  function addMiniCost() {
    const newCost: MiniCost = {
      id: uid(),
      code: '',
      name: '',
      value: 0,
      scalesWithHours: false,
      singleCharge: false,
      activeByDefault: true,
      optionalOnClose: false,
    }
    update('miniCosts', [...pricing.miniCosts, newCost])
  }

  function updateMiniCost(id: string, patch: Partial<MiniCost>) {
    update(
      'miniCosts',
      pricing.miniCosts.map((c) => (c.id === id ? { ...c, ...patch } : c))
    )
  }

  function removeMiniCost(id: string) {
    update(
      'miniCosts',
      pricing.miniCosts.filter((c) => c.id !== id)
    )
  }

  /* ───── Service types CRUD ───── */
  function openNewServiceForm() {
    setEditingService(null)
    setServiceForm({
      code: '',
      name: '',
      category: 'PLANTAO',
      baseHours: 12,
      defaultDurationHours: 1,
      fixedValue: 0,
      allowedProfessionalTypes: ['CUIDADOR', 'TECNICO_ENFERMAGEM', 'ENFERMEIRO'],
      active: true,
    })
    setShowServiceForm(true)
  }

  function openEditServiceForm(st: ServiceType) {
    setEditingService(st)
    setServiceForm({
      code: st.code,
      name: st.name,
      category: st.category,
      baseHours: st.baseHours ?? 12,
      defaultDurationHours: st.defaultDurationHours ?? 1,
      fixedValue: st.fixedValue ?? 0,
      allowedProfessionalTypes: st.allowedProfessionalTypes?.length > 0
        ? st.allowedProfessionalTypes
        : ['CUIDADOR', 'TECNICO_ENFERMAGEM', 'ENFERMEIRO'],
      active: st.active,
    })
    setShowServiceForm(true)
  }

  async function saveServiceType() {
    const isPlantao = serviceForm.category === 'PLANTAO'
    const body = {
      ...serviceForm,
      baseHours: isPlantao ? serviceForm.baseHours : null,
      defaultDurationHours: isPlantao ? serviceForm.baseHours : serviceForm.defaultDurationHours,
      usePricing: isPlantao,
      fixedValue: serviceForm.fixedValue,
      allowedProfessionalTypes: serviceForm.allowedProfessionalTypes,
    }
    try {
      if (editingService) {
        const updated = await fetchMutation<ServiceType>(`/api/service-types/${editingService.id}`, 'PUT', body)
        setServiceTypes((prev) => prev.map((s) => (s.id === editingService.id ? updated : s)))
        flash('Tipo de serviço atualizado!')
      } else {
        const created = await fetchMutation<ServiceType>('/api/service-types', 'POST', body)
        setServiceTypes((prev) => [...prev, created])
        flash('Tipo de serviço criado!')
      }
      setShowServiceForm(false)
    } catch {
      flash('Erro de conexão', 'error')
    }
  }

  async function deleteServiceType(id: string) {
    try {
      await fetchMutation(`/api/service-types/${id}`, 'DELETE')
      setServiceTypes((prev) => prev.filter((s) => s.id !== id))
      flash('Tipo de serviço excluído!')
    } catch {
      flash('Erro de conexão', 'error')
    }
  }

  async function toggleServiceActive(st: ServiceType) {
    try {
      const updated = await fetchMutation<ServiceType>(`/api/service-types/${st.id}`, 'PUT', { ...st, active: !st.active })
      setServiceTypes((prev) => prev.map((s) => (s.id === st.id ? updated : s)))
    } catch {
      // ignore
    }
  }

  function toggleAllowedProfessionalType(type: 'CUIDADOR' | 'TECNICO_ENFERMAGEM' | 'ENFERMEIRO') {
    setServiceForm((current) => {
      const exists = current.allowedProfessionalTypes.includes(type)
      const next = exists
        ? current.allowedProfessionalTypes.filter((item) => item !== type)
        : [...current.allowedProfessionalTypes, type]

      return {
        ...current,
        allowedProfessionalTypes: next.length > 0 ? next : current.allowedProfessionalTypes,
      }
    })
  }

  /* ───────── Guards ───────── */
  if (status === 'loading' || loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-teal-500" />
          <p className="text-sm text-slate-500">Carregando configurações...</p>
        </div>
      </div>
    )
  }

  if (userRole !== 'ADMIN') {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="rounded-xl border border-red-200 bg-red-50 px-8 py-6 text-center">
          <p className="text-lg font-semibold text-red-700">Acesso restrito</p>
          <p className="mt-1 text-sm text-red-500">
            Apenas administradores podem acessar esta página.
          </p>
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="rounded-xl border border-red-200 bg-red-50 px-8 py-6 text-center">
          <p className="text-lg font-semibold text-red-700">Erro ao carregar configuração</p>
          <p className="mt-1 text-sm text-red-500">
            Não foi possível carregar a configuração de precificação do servidor.
          </p>
          <button
            onClick={() => { setLoading(true); fetchPricing().finally(() => setLoading(false)) }}
            className="mt-4 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 transition"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    )
  }

  /* ═══════════════════════════ RENDER ═══════════════════════════ */

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-16">
      {/* Toast */}
      {toast && <Toast message={toast.message} type={toast.type} />}

      {/* ─── Header ─── */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Configuração de Precificação</h1>
          <p className="mt-1 text-sm text-slate-500">
            Gerencie todos os valores, adicionais, taxas e regras
          </p>
        </div>

        <button
          onClick={savePricing}
          disabled={saving || !dirty}
          className={`inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-medium text-white shadow-sm transition ${
            dirty
              ? 'bg-teal-600 hover:bg-teal-700 active:bg-teal-800'
              : 'cursor-not-allowed bg-slate-300'
          }`}
        >
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Salvando...
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              Salvar Alterações
            </>
          )}
        </button>
      </div>

      {/* ═══════════ 1. Valores Base ═══════════ */}
      <Section
        icon={<DollarSign className="h-5 w-5" />}
        title="Valores Base por Plantão de 12h"
        subtitle="Valor pago ao profissional por um plantão completo de 12 horas"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <NumberInput
            label="Cuidador (12h) R$"
            value={pricing.baseValues.cuidador12h}
            onChange={(v) => updateBase('cuidador12h', v)}
            prefix="R$"
          />
          <NumberInput
            label="Técnico Enf. (12h) R$"
            value={pricing.baseValues.tecnicoEnf12h}
            onChange={(v) => updateBase('tecnicoEnf12h', v)}
            prefix="R$"
          />
          <NumberInput
            label="Enfermeiro (12h) R$"
            value={pricing.baseValues.enfermeiro12h}
            onChange={(v) => updateBase('enfermeiro12h', v)}
            prefix="R$"
          />
        </div>
        <Hint>
          Esses valores são multiplicados pelo fator de horas (seção abaixo) para calcular plantões
          menores ou maiores que 12h.
        </Hint>
      </Section>

      {/* ═══════════ 2. Adicionais Percentuais ═══════════ */}
      <Section
        icon={<Percent className="h-5 w-5" />}
        title="Adicionais Percentuais"
        subtitle="Percentuais aplicados sobre o valor base em situações especiais"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <NumberInput
            label="2º Paciente (%)"
            value={pricing.percentageAdditionals.segundoPaciente}
            onChange={(v) => updatePerc('segundoPaciente', v)}
            suffix="%"
          />
          <NumberInput
            label="Noturno (%)"
            value={pricing.percentageAdditionals.noturno}
            onChange={(v) => updatePerc('noturno', v)}
            suffix="%"
          />
          <NumberInput
            label="Fim de Semana (%)"
            value={pricing.percentageAdditionals.fimDeSemana}
            onChange={(v) => updatePerc('fimDeSemana', v)}
            suffix="%"
          />
          <NumberInput
            label="Feriado (%)"
            value={pricing.percentageAdditionals.feriado}
            onChange={(v) => updatePerc('feriado', v)}
            suffix="%"
          />
          <NumberInput
            label="Alto Risco (%)"
            value={pricing.percentageAdditionals.altoRisco}
            onChange={(v) => updatePerc('altoRisco', v)}
            suffix="%"
          />
          <NumberInput
            label="AT - Acidente Trabalho (%)"
            value={pricing.percentageAdditionals.acidenteTrabalho}
            onChange={(v) => updatePerc('acidenteTrabalho', v)}
            suffix="%"
          />
          <NumberInput
            label="AA - Adicional Atividade (%)"
            value={pricing.percentageAdditionals.adicionalAtividade}
            onChange={(v) => updatePerc('adicionalAtividade', v)}
            suffix="%"
          />
        </div>

        <div className="mt-5 flex flex-wrap gap-6">
          <Toggle
            label="AT escala com horas"
            checked={pricing.percentageAdditionals.atScalesWithHours}
            onChange={(v) => updatePerc('atScalesWithHours', v)}
          />
          <Toggle
            label="AA escala com horas"
            checked={pricing.percentageAdditionals.aaScalesWithHours}
            onChange={(v) => updatePerc('aaScalesWithHours', v)}
          />
        </div>
      </Section>

      {/* ═══════════ 3. Margem e Lucro ═══════════ */}
      <Section
        icon={<TrendingUp className="h-5 w-5" />}
        title="Margem e Lucro"
        subtitle="Percentual de margem e lucro fixo da empresa sobre cada plantão"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <NumberInput
            label="Margem (%)"
            value={pricing.marginAndProfit.margin}
            onChange={(v) => updateMargin('margin', v)}
            suffix="%"
          />
          <NumberInput
            label="Lucro Fixo (R$)"
            value={pricing.marginAndProfit.fixedProfit}
            onChange={(v) => updateMargin('fixedProfit', v)}
            prefix="R$"
          />
          <NumberInput
            label="ISS (Imposto sobre Serviço) (%)"
            value={pricing.marginAndProfit.iss}
            onChange={(v) => updateMargin('iss', v)}
            suffix="%"
          />
        </div>

        <div className="mt-5 flex flex-wrap gap-6">
          <Toggle
            label="Lucro fixo escala com horas"
            checked={pricing.marginAndProfit.fixedProfitScalesWithHours}
            onChange={(v) => updateMargin('fixedProfitScalesWithHours', v)}
          />
          <Toggle
            label="Aplicar taxa antes do desconto"
            checked={pricing.marginAndProfit.applyRateBeforeDiscount}
            onChange={(v) => updateMargin('applyRateBeforeDiscount', v)}
          />
        </div>
      </Section>

      {/* ═══════════ 4. Fator por Hora ═══════════ */}
      <Section
        icon={<Clock className="h-5 w-5" />}
        title="Fator por Hora"
        subtitle="Fator multiplicador para calcular plantões de 1h a 12h — proporcional ao valor base"
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
          {pricing.hourFactors.map((factor, i) => (
            <div key={i}>
              <FieldLabel>{i + 1}h</FieldLabel>
              <div className="relative">
                <input
                  type="number"
                  step="any"
                  value={factor}
                  onChange={(e) => updateHourFactor(i, parseFloat(e.target.value) || 0)}
                  className="w-full rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 pr-8 text-sm text-teal-800 outline-none transition focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-teal-400">
                  %
                </span>
              </div>
            </div>
          ))}
        </div>
        <Hint>
          12h = 100% (valor cheio). 6h = 60% do valor. Os valores acima são percentuais sobre o
          plantão padrão de 12h.
        </Hint>
      </Section>

      {/* ═══════════ 5. Taxas de Pagamento ═══════════ */}
      <Section
        icon={<CreditCard className="h-5 w-5" />}
        title="Taxas de Pagamento"
        subtitle="Taxa percentual cobrada do cliente por método e período de pagamento"
      >
        {pricing.paymentRates.length === 0 && (
          <p className="mb-4 text-sm text-slate-400">Nenhuma taxa cadastrada.</p>
        )}

        <div className="space-y-3">
          {pricing.paymentRates.map((rate) => (
            <div
              key={rate.id}
              className="flex flex-col gap-3 rounded-lg border border-slate-100 bg-slate-50 p-4 sm:flex-row sm:items-end"
            >
              <SelectInput
                label="Método"
                value={rate.method}
                onChange={(v) => updatePaymentRate(rate.id, { method: v as PaymentRate['method'] })}
                options={[
                  { value: 'PIX', label: 'PIX' },
                  { value: 'Boleto', label: 'Boleto' },
                  { value: 'Cartão Crédito', label: 'Cartão Crédito' },
                ]}
                className="sm:w-44"
              />
              <SelectInput
                label="Período"
                value={rate.period}
                onChange={(v) => updatePaymentRate(rate.id, { period: v as PaymentRate['period'] })}
                options={[
                  { value: 'Semanal', label: 'Semanal' },
                  { value: 'Mensal', label: 'Mensal' },
                ]}
                className="sm:w-36"
              />
              <NumberInput
                label="Taxa (%)"
                value={rate.rate}
                onChange={(v) => updatePaymentRate(rate.id, { rate: v })}
                suffix="%"
                className="sm:w-28"
              />
              <div className="flex items-end gap-3 pb-0.5">
                <Toggle
                  label="Ativa"
                  checked={rate.active}
                  onChange={(v) => updatePaymentRate(rate.id, { active: v })}
                />
                <button
                  onClick={() => removePaymentRate(rate.id)}
                  className="rounded-lg p-2 text-red-400 transition hover:bg-red-50 hover:text-red-600"
                  title="Excluir"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <button
          onClick={addPaymentRate}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-teal-300 px-4 py-2 text-sm font-medium text-teal-600 transition hover:border-teal-400 hover:bg-teal-50"
        >
          <Plus className="h-4 w-4" />
          Adicionar taxa
        </button>
      </Section>

      {/* ═══════════ 6. Minicustos ═══════════ */}
      <Section
        icon={<Tag className="h-5 w-5" />}
        title="Minicustos"
        subtitle="Custos operacionais extras adicionados ao valor do plantão (visita, reserva técnica, etc.)"
      >
        {pricing.miniCosts.length === 0 && (
          <p className="mb-4 text-sm text-slate-400">Nenhum minicusto cadastrado.</p>
        )}

        <div className="space-y-4">
          {pricing.miniCosts.map((cost) => (
            <div
              key={cost.id}
              className="rounded-lg border border-slate-200 bg-slate-50 p-4"
            >
              <div className="flex items-start justify-between">
                <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
                  <TextInput
                    label="Tipo (código)"
                    value={cost.code}
                    onChange={(v) => updateMiniCost(cost.id, { code: v })}
                    placeholder="VIS"
                  />
                  <TextInput
                    label="Nome"
                    value={cost.name}
                    onChange={(v) => updateMiniCost(cost.id, { name: v })}
                    placeholder="Visita domiciliar"
                  />
                  <NumberInput
                    label="Valor (R$)"
                    value={cost.value}
                    onChange={(v) => updateMiniCost(cost.id, { value: v })}
                    prefix="R$"
                  />
                </div>
                <button
                  onClick={() => removeMiniCost(cost.id)}
                  className="ml-3 mt-6 rounded-lg p-2 text-red-400 transition hover:bg-red-50 hover:text-red-600"
                  title="Excluir"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 flex flex-wrap gap-x-6 gap-y-3">
                <Toggle
                  label="Escala com horas"
                  checked={cost.scalesWithHours}
                  onChange={(v) => updateMiniCost(cost.id, { scalesWithHours: v })}
                />
                <Toggle
                  label="Cobrança única"
                  checked={cost.singleCharge}
                  onChange={(v) => updateMiniCost(cost.id, { singleCharge: v })}
                />
                <Toggle
                  label="Ativo por padrão"
                  checked={cost.activeByDefault}
                  onChange={(v) => updateMiniCost(cost.id, { activeByDefault: v })}
                />
                <Toggle
                  label="Opcional no fechamento"
                  checked={cost.optionalOnClose}
                  onChange={(v) => updateMiniCost(cost.id, { optionalOnClose: v })}
                />
              </div>
            </div>
          ))}
        </div>

        <button
          onClick={addMiniCost}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-teal-300 px-4 py-2 text-sm font-medium text-teal-600 transition hover:border-teal-400 hover:bg-teal-50"
        >
          <Plus className="h-4 w-4" />
          Adicionar minicusto
        </button>
      </Section>

      {/* ═══════════ 7. Tipos de Serviço ═══════════ */}
      <Section
        icon={<Wrench className="h-5 w-5" />}
        title="Tipos de Serviço"
        subtitle="Configure os tipos de serviço oferecidos (plantões e serviços avulsos)"
        defaultOpen={false}
      >
        {/* Table */}
        {serviceTypes.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left">
                  <th className="pb-2 pr-4 font-medium text-slate-500">Código</th>
                  <th className="pb-2 pr-4 font-medium text-slate-500">Nome</th>
                  <th className="pb-2 pr-4 font-medium text-slate-500">Categoria</th>
                  <th className="pb-2 pr-4 font-medium text-slate-500">Duração Padrão</th>
                  <th className="pb-2 pr-4 font-medium text-slate-500">Preço</th>
                  <th className="pb-2 pr-4 font-medium text-slate-500">Profissionais</th>
                  <th className="pb-2 pr-4 font-medium text-slate-500">Status</th>
                  <th className="pb-2 font-medium text-slate-500">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {serviceTypes.map((st) => (
                  <tr key={st.id} className="group">
                    <td className="py-3 pr-4 font-mono text-xs text-slate-600">{st.code}</td>
                    <td className="py-3 pr-4 text-slate-700">{st.name}</td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          st.category === 'PLANTAO'
                            ? 'bg-teal-100 text-teal-700'
                            : st.category === 'SERVICO_ADICIONAL_PLANTAO'
                              ? 'bg-orange-100 text-orange-700'
                            : 'bg-amber-100 text-amber-700'
                        }`}
                      >
                        {st.category === 'PLANTAO'
                          ? 'Plantão'
                          : st.category === 'SERVICO_ADICIONAL_PLANTAO'
                            ? 'Serviço Adicional de Plantão'
                            : 'Serviço'}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-slate-600">
                      {st.category === 'PLANTAO'
                        ? `${st.baseHours ?? st.defaultDurationHours ?? 0}h`
                        : `${st.defaultDurationHours ?? 0}h`}
                    </td>
                    <td className="py-3 pr-4 text-slate-600">
                      {(st.fixedValue || 0) > 0
                        ? (st.fixedValue || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
                        : '—'}
                    </td>
                    <td className="py-3 pr-4 text-slate-600">
                      <div className="flex flex-wrap gap-1">
                        {st.allowedProfessionalTypes.map((type) => (
                          <span key={type} className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                            {type === 'TECNICO_ENFERMAGEM' ? 'Téc.' : type === 'ENFERMEIRO' ? 'Enf.' : 'Cuidador'}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      <Toggle
                        label=""
                        checked={st.active}
                        onChange={() => toggleServiceActive(st)}
                      />
                    </td>
                    <td className="py-3">
                      <div className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
                        <button
                          onClick={() => openEditServiceForm(st)}
                          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                          title="Editar"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => deleteServiceType(st.id)}
                          className="rounded-lg p-1.5 text-red-400 transition hover:bg-red-50 hover:text-red-600"
                          title="Excluir"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mb-4 text-sm text-slate-400">Nenhum tipo de serviço cadastrado.</p>
        )}

        {/* Inline form */}
        {showServiceForm && (
          <div className="mt-4 rounded-lg border border-teal-200 bg-teal-50/50 p-4">
            <h4 className="mb-3 text-sm font-semibold text-slate-700">
              {editingService ? 'Editar Tipo de Serviço' : 'Novo Tipo de Serviço'}
            </h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
              <TextInput
                label="Código"
                value={serviceForm.code}
                onChange={(v) => setServiceForm((f) => ({ ...f, code: v }))}
                placeholder="PLT12"
              />
              <TextInput
                label="Nome"
                value={serviceForm.name}
                onChange={(v) => setServiceForm((f) => ({ ...f, name: v }))}
                placeholder="Plantão 12h"
              />
              <SelectInput
                label="Categoria"
                value={serviceForm.category}
                onChange={(v) =>
                  setServiceForm((f) => {
                    const nextCategory = v as 'PLANTAO' | 'SERVICO' | 'SERVICO_ADICIONAL_PLANTAO'
                    return {
                      ...f,
                      category: nextCategory,
                      baseHours: nextCategory === 'PLANTAO' ? f.baseHours || 12 : 12,
                      defaultDurationHours: nextCategory === 'PLANTAO' ? f.baseHours || 12 : f.defaultDurationHours || 1,
                    }
                  })
                }
                options={[
                  { value: 'PLANTAO', label: 'Plantão' },
                  { value: 'SERVICO', label: 'Serviço' },
                  { value: 'SERVICO_ADICIONAL_PLANTAO', label: 'Serviço Adicional de Plantão' },
                ]}
              />
              <NumberInput
                label={serviceForm.category === 'PLANTAO' ? 'Horas Base' : 'Duração Padrão (h)'}
                value={serviceForm.category === 'PLANTAO' ? serviceForm.baseHours : serviceForm.defaultDurationHours}
                onChange={(v) => setServiceForm((f) => (
                  serviceForm.category === 'PLANTAO'
                    ? { ...f, baseHours: v, defaultDurationHours: v }
                    : { ...f, defaultDurationHours: v }
                ))}
              />
              <NumberInput
                label={serviceForm.category === 'PLANTAO' ? 'Valor Fixo (R$)' : 'Preço do Serviço (R$)'}
                value={serviceForm.fixedValue}
                onChange={(v) => setServiceForm((f) => ({ ...f, fixedValue: v }))}
                prefix="R$"
              />
              <div className="sm:col-span-2 md:col-span-3">
                <label className="mb-2 block text-xs font-medium uppercase tracking-wider text-slate-500">Tipos profissionais permitidos</label>
                <div className="flex flex-wrap gap-2">
                  {([
                    { value: 'CUIDADOR', label: 'Cuidador' },
                    { value: 'TECNICO_ENFERMAGEM', label: 'Técnico de Enfermagem' },
                    { value: 'ENFERMEIRO', label: 'Enfermeiro' },
                  ] as const).map((option) => {
                    const selected = serviceForm.allowedProfessionalTypes.includes(option.value)
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => toggleAllowedProfessionalType(option.value)}
                        className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                          selected
                            ? 'border-teal-500 bg-teal-50 text-teal-700'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {option.label}
                      </button>
                    )
                  })}
                </div>
              </div>
              <div className="flex items-end pb-0.5">
                <Toggle
                  label="Ativo"
                  checked={serviceForm.active}
                  onChange={(v) => setServiceForm((f) => ({ ...f, active: v }))}
                />
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <button
                onClick={saveServiceType}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-teal-700"
              >
                {editingService ? 'Atualizar' : 'Criar'}
              </button>
              <button
                onClick={() => setShowServiceForm(false)}
                className="rounded-lg px-4 py-2 text-sm font-medium text-slate-500 transition hover:bg-slate-100"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {!showServiceForm && (
          <button
            onClick={openNewServiceForm}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-teal-300 px-4 py-2 text-sm font-medium text-teal-600 transition hover:border-teal-400 hover:bg-teal-50"
          >
            <Plus className="h-4 w-4" />
            Novo Tipo de Serviço
          </button>
        )}
      </Section>
    </div>
  )
}
