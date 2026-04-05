'use client'

import { useEffect, useMemo, useState, useCallback } from 'react'
import { useSession } from 'next-auth/react'
import {
  Loader2,
  ShieldAlert,
  Wallet,
  ArrowDownCircle,
  ArrowUpCircle,
  RefreshCcw,
  CheckCircle2,
  AlertTriangle,
  Clock3,
  History,
  Pencil,
  Layers3,
  Landmark,
  Calendar,
  X,
} from 'lucide-react'
import ConfirmDialog from '@/components/ConfirmDialog'
import EmptyState from '@/components/EmptyState'
import FinancialViewToggle from '@/components/FinancialViewToggle'
import FinancialCalendarView, { type FinancialCalendarItem } from '@/components/FinancialCalendarView'
import { useToast } from '@/components/Toast'
import { fetchJson, fetchMutation } from '@/lib/api'
import { formatCurrency } from '@/lib/validation'

interface PatientOption {
  id: number
  name: string
}

interface ProfessionalOption {
  id: number
  name: string
  type: string
}

interface ReceivablePayment {
  id: number
  patientId: number
  dueDate: string
  value: number
  status: 'PENDENTE' | 'PAGO' | 'ATRASADO'
  paidAt: string | null
  notes: string | null
  patient: { id: number; name: string }
}

interface ProfessionalPayable {
  id: number
  professionalId: number
  patientId: number | null
  proposalId: number | null
  contractId: number | null
  shiftId: number | null
  serviceExecutionId: number | null
  sourceType: 'SHIFT' | 'SERVICE'
  sourceDate: string
  dueDate: string
  competence: string
  status: 'PREVISTO' | 'PENDENTE' | 'ELEGIVEL' | 'PAGO' | 'VENCIDO' | 'CANCELADO' | 'AJUSTADO' | 'CONTESTADO'
  amount: number
  calculationBase: string | null
  pricingSnapshot: string | null
  contractSnapshot: string | null
  notes: string | null
  paidAt: string | null
  paymentBatchId: number | null
  adjustmentReason: string | null
  cancellationReason: string | null
  professional: { id: number; name: string; type: string }
  patient: { id: number; name: string } | null
  proposal: { id: number; value: number; careType: string | null; contractType: string | null } | null
  contract: { id: number; status: string; startDate: string | null; endDate: string | null } | null
  shift: { id: number; date: string; startTime: string; endTime: string; hours: number; status: string; payOverrideAmount: number | null; payOverrideReason: string | null } | null
  serviceExecution: { id: number; serviceType: string; executionDate: string; startTime?: string | null; endTime?: string | null; durationHours?: number | null; status: string; payOverrideAmount: number | null; payOverrideReason: string | null } | null
  paymentBatch: { id: number; reference: string; paymentDate: string; status: string } | null
  audits: Array<{
    id: number
    action: string
    previousStatus: string | null
    newStatus: string | null
    previousAmount: number | null
    newAmount: number | null
    reason: string | null
    createdAt: string
    actorUser: { id: number; name: string } | null
  }>
}

interface PaymentBatch {
  id: number
  reference: string
  paymentDate: string
  status: string
  notes: string | null
  createdAt: string
  createdByUser: { id: number; name: string }
  payables: Array<{ id: number; amount: number; status: string }>
}

const RECEIVABLE_STATUS_STYLES: Record<string, string> = {
  PENDENTE: 'bg-amber-100 text-amber-700',
  PAGO: 'bg-emerald-100 text-emerald-700',
  ATRASADO: 'bg-red-100 text-red-700',
}

const PAYABLE_STATUS_STYLES: Record<string, string> = {
  PREVISTO: 'bg-slate-100 text-slate-700',
  PENDENTE: 'bg-blue-100 text-blue-700',
  ELEGIVEL: 'bg-emerald-100 text-emerald-700',
  PAGO: 'bg-teal-100 text-teal-700',
  VENCIDO: 'bg-red-100 text-red-700',
  CANCELADO: 'bg-slate-200 text-slate-600',
  AJUSTADO: 'bg-amber-100 text-amber-700',
  CONTESTADO: 'bg-purple-100 text-purple-700',
}

function todayStr() {
  const date = new Date()
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function currentMonthStr() {
  return todayStr().slice(0, 7)
}

function formatDate(dateStr: string | null | undefined) {
  if (!dateStr) return '—'
  const [year, month, day] = dateStr.split('-')
  if (!year || !month || !day) return dateStr
  return `${day}/${month}/${year}`
}

function parseCalculationBase(raw: string | null) {
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function moneyInputToNumber(raw: string) {
  const digits = raw.replace(/\D/g, '')
  if (!digits) return 0
  return Number(digits) / 100
}

function numberToMoneyInput(value: number | null | undefined) {
  if (value == null || Number.isNaN(value)) return ''
  return value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function sourceLabel(payable: ProfessionalPayable) {
  if (payable.sourceType === 'SHIFT' && payable.shift) {
    return `Plantão ${payable.shift.startTime}-${payable.shift.endTime} (${payable.shift.hours}h)`
  }
  if (payable.sourceType === 'SERVICE' && payable.serviceExecution) {
    if (payable.serviceExecution.startTime && payable.serviceExecution.endTime) {
      return `Serviço ${payable.serviceExecution.serviceType} ${payable.serviceExecution.startTime}-${payable.serviceExecution.endTime}`
    }
    return `Serviço ${payable.serviceExecution.serviceType}`
  }
  return payable.sourceType
}

function sourcePriorityLabel(payable: ProfessionalPayable) {
  const calc = parseCalculationBase(payable.calculationBase)
  const priority = calc?.priorityApplied || calc?.calculationMode || ''
  if (priority === 'SOURCE_OVERRIDE') return 'Override da execução'
  if (priority === 'PROFESSIONAL_OVERRIDE' || priority === 'PROFESSIONAL_OVERRIDE_BASE') return 'Override do profissional'
  if (priority === 'PRICING_DEFAULT' || priority === 'PRICING_BASE_HOUR_FACTOR' || priority === 'SERVICE_FIXED') return 'Padrão da precificação'
  return 'Base calculada'
}

function MetricCard({
  label,
  value,
  icon,
  tone,
}: {
  label: string
  value: string
  icon: React.ReactNode
  tone: 'emerald' | 'blue' | 'amber' | 'red' | 'slate'
}) {
  const toneMap = {
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-100',
    blue: 'bg-blue-50 text-blue-700 border-blue-100',
    amber: 'bg-amber-50 text-amber-700 border-amber-100',
    red: 'bg-red-50 text-red-700 border-red-100',
    slate: 'bg-slate-50 text-slate-700 border-slate-100',
  }

  return (
    <div className={`rounded-xl border p-4 ${toneMap[tone]}`}>
      <div className="flex items-center gap-3">
        <div className="rounded-lg bg-white/70 p-2">{icon}</div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wider opacity-75">{label}</p>
          <p className="mt-1 text-xl font-bold">{value}</p>
        </div>
      </div>
    </div>
  )
}

function LegendChip({ label, className }: { label: string; className: string }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${className}`}>{label}</span>
}

export default function FinanceiroPage() {
  const { data: session, status } = useSession()
  const { showToast } = useToast()
  const userRole = (session?.user as any)?.role
  const [tab, setTab] = useState<'receber' | 'pagar'>('receber')
  const [receivableView, setReceivableView] = useState<'cards' | 'calendar'>('cards')
  const [payableView, setPayableView] = useState<'cards' | 'calendar'>('cards')

  const [patients, setPatients] = useState<PatientOption[]>([])
  const [professionals, setProfessionals] = useState<ProfessionalOption[]>([])

  const [receivableMonth, setReceivableMonth] = useState(currentMonthStr())
  const [receivableStatus, setReceivableStatus] = useState('')
  const [receivablePatientId, setReceivablePatientId] = useState('')
  const [receivables, setReceivables] = useState<ReceivablePayment[]>([])
  const [receivablesLoading, setReceivablesLoading] = useState(true)
  const [receivablesGenerating, setReceivablesGenerating] = useState(false)
  const [receivableDeleteTarget, setReceivableDeleteTarget] = useState<ReceivablePayment | null>(null)
  const [receivableDetail, setReceivableDetail] = useState<ReceivablePayment | null>(null)

  const [payableCompetence, setPayableCompetence] = useState(currentMonthStr())
  const [payableStatus, setPayableStatus] = useState('')
  const [payableProfessionalId, setPayableProfessionalId] = useState('')
  const [payableSourceType, setPayableSourceType] = useState('')
  const [payables, setPayables] = useState<ProfessionalPayable[]>([])
  const [payablesLoading, setPayablesLoading] = useState(true)
  const [payablesSyncing, setPayablesSyncing] = useState(false)
  const [selectedPayables, setSelectedPayables] = useState<number[]>([])
  const [payableDetail, setPayableDetail] = useState<ProfessionalPayable | null>(null)
  const [batches, setBatches] = useState<PaymentBatch[]>([])
  const [historyTarget, setHistoryTarget] = useState<ProfessionalPayable | null>(null)
  const [adjustTarget, setAdjustTarget] = useState<ProfessionalPayable | null>(null)
  const [batchModalOpen, setBatchModalOpen] = useState(false)
  const [processingBatch, setProcessingBatch] = useState(false)
  const [adjustSaving, setAdjustSaving] = useState(false)
  const [adjustForm, setAdjustForm] = useState({
    amount: '',
    status: 'AJUSTADO',
    reason: '',
    notes: '',
  })
  const [batchForm, setBatchForm] = useState({
    paymentDate: todayStr(),
    notes: '',
  })

  const fetchLookupData = useCallback(async () => {
    try {
      const [patientData, professionalData] = await Promise.all([
        fetchJson<PatientOption[]>('/api/patients'),
        fetchJson<ProfessionalOption[]>('/api/professionals'),
      ])
      setPatients(patientData)
      setProfessionals(professionalData)
    } catch (error) {
      console.error('Erro ao carregar lookups financeiros:', error)
      showToast('Erro ao carregar filtros do financeiro', 'error')
    }
  }, [showToast])

  const fetchReceivables = useCallback(async () => {
    setReceivablesLoading(true)
    try {
      const params = new URLSearchParams({ month: receivableMonth })
      if (receivableStatus) params.set('status', receivableStatus)
      if (receivablePatientId) params.set('patientId', receivablePatientId)
      const data = await fetchJson<ReceivablePayment[]>(`/api/payments?${params.toString()}`)
      setReceivables(data)
    } catch (error) {
      console.error('Erro ao carregar contas a receber:', error)
      showToast('Erro ao carregar contas a receber', 'error')
    } finally {
      setReceivablesLoading(false)
    }
  }, [receivableMonth, receivablePatientId, receivableStatus, showToast])

  const fetchPayables = useCallback(async () => {
    setPayablesLoading(true)
    try {
      const params = new URLSearchParams({ competence: payableCompetence })
      if (payableStatus) params.set('status', payableStatus)
      if (payableProfessionalId) params.set('professionalId', payableProfessionalId)
      if (payableSourceType) params.set('sourceType', payableSourceType)
      const data = await fetchJson<ProfessionalPayable[]>(`/api/professional-payables?${params.toString()}`)
      setPayables(data)
      setSelectedPayables((current) => current.filter((id) => data.some((payable) => payable.id === id)))
    } catch (error) {
      console.error('Erro ao carregar contas a pagar:', error)
      showToast('Erro ao carregar contas a pagar', 'error')
    } finally {
      setPayablesLoading(false)
    }
  }, [payableCompetence, payableProfessionalId, payableSourceType, payableStatus, showToast])

  const fetchBatches = useCallback(async () => {
    try {
      const data = await fetchJson<PaymentBatch[]>('/api/professional-payment-batches')
      setBatches(data)
    } catch (error) {
      console.error('Erro ao carregar lotes:', error)
      showToast('Erro ao carregar lotes de pagamento', 'error')
    }
  }, [showToast])

  async function syncPayables() {
    setPayablesSyncing(true)
    try {
      await fetchMutation('/api/professional-payables/sync', 'POST', {})
      showToast('Contas a pagar sincronizadas com a operação', 'success')
      fetchPayables()
      fetchBatches()
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Erro ao sincronizar contas a pagar', 'error')
    } finally {
      setPayablesSyncing(false)
    }
  }

  useEffect(() => {
    if (userRole === 'ADMIN') fetchLookupData()
  }, [fetchLookupData, userRole])

  useEffect(() => {
    if (userRole === 'ADMIN') fetchReceivables()
  }, [fetchReceivables, userRole])

  useEffect(() => {
    if (userRole === 'ADMIN') {
      fetchPayables()
      fetchBatches()
    }
  }, [fetchBatches, fetchPayables, userRole])

  const receivableSummary = useMemo(() => {
    const overdueTotal = receivables
      .filter((payment) => payment.status !== 'PAGO' && payment.dueDate < todayStr())
      .reduce((sum, payment) => sum + payment.value, 0)

    return {
      total: receivables.reduce((sum, payment) => sum + payment.value, 0),
      paid: receivables.filter((payment) => payment.status === 'PAGO').reduce((sum, payment) => sum + payment.value, 0),
      pending: receivables.filter((payment) => payment.status !== 'PAGO').reduce((sum, payment) => sum + payment.value, 0),
      overdue: overdueTotal,
    }
  }, [receivables])

  const payableSummary = useMemo(() => ({
    total: payables.reduce((sum, payable) => sum + payable.amount, 0),
    projected: payables.filter((payable) => payable.status === 'PREVISTO').reduce((sum, payable) => sum + payable.amount, 0),
    open: payables.filter((payable) => ['ELEGIVEL', 'PENDENTE', 'VENCIDO', 'AJUSTADO', 'CONTESTADO'].includes(payable.status)).reduce((sum, payable) => sum + payable.amount, 0),
    paid: payables.filter((payable) => payable.status === 'PAGO').reduce((sum, payable) => sum + payable.amount, 0),
    overdue: payables.filter((payable) => payable.status === 'VENCIDO').reduce((sum, payable) => sum + payable.amount, 0),
  }), [payables])

  const payableByProfessional = useMemo(() => {
    const totals = new Map<number, { name: string; amount: number; count: number }>()
    for (const payable of payables.filter((item) => item.status !== 'CANCELADO')) {
      const current = totals.get(payable.professionalId) || { name: payable.professional.name, amount: 0, count: 0 }
      current.amount += payable.amount
      current.count += 1
      totals.set(payable.professionalId, current)
    }
    return Array.from(totals.entries())
      .map(([id, summary]) => ({ id, ...summary }))
      .sort((left, right) => right.amount - left.amount)
      .slice(0, 6)
  }, [payables])

  const receivableCalendarItems = useMemo<FinancialCalendarItem[]>(() => receivables.map((payment) => {
    const derivedStatus = payment.status === 'PENDENTE' && payment.dueDate < todayStr() ? 'ATRASADO' : payment.status
    return {
      id: payment.id,
      date: payment.dueDate,
      status: derivedStatus,
      title: payment.patient.name,
      subtitle: payment.notes || 'Conta a receber do paciente',
      amountLabel: formatCurrency(payment.value),
      statusLabel: derivedStatus,
      badgeClassName: RECEIVABLE_STATUS_STYLES[derivedStatus],
      accentClassName: derivedStatus === 'ATRASADO' ? 'border-l-red-400' : derivedStatus === 'PAGO' ? 'border-l-emerald-400' : 'border-l-amber-400',
      extraLabel: payment.paidAt ? `Pago em ${formatDate(payment.paidAt)}` : `Vence em ${formatDate(payment.dueDate)}`,
    }
  }), [receivables])

  const payableCalendarItems = useMemo<FinancialCalendarItem[]>(() => payables.map((payable) => ({
    id: payable.id,
    date: payable.dueDate,
    status: payable.status,
    title: payable.professional.name,
    subtitle: `${payable.patient?.name || 'Sem paciente fechado'} · ${sourceLabel(payable)}`,
    amountLabel: formatCurrency(payable.amount),
    statusLabel: payable.status,
    badgeClassName: PAYABLE_STATUS_STYLES[payable.status] || 'bg-slate-100 text-slate-700',
    accentClassName: payable.status === 'VENCIDO' ? 'border-l-red-400' : payable.status === 'PAGO' ? 'border-l-teal-400' : payable.status === 'PREVISTO' ? 'border-l-slate-300' : 'border-l-emerald-400',
    extraLabel: sourcePriorityLabel(payable),
    selectable: !['PREVISTO', 'PAGO', 'CANCELADO'].includes(payable.status),
    selected: selectedPayables.includes(payable.id),
  })), [payables, selectedPayables])

  async function handleGenerateReceivables(source: 'fixed' | 'shifts') {
    setReceivablesGenerating(true)
    try {
      const response = await fetchMutation<{ generated: number; skipped: number }>('/api/payments/generate', 'POST', {
        month: receivableMonth,
        source,
      })
      showToast(`${response.generated} contas a receber geradas, ${response.skipped} ignoradas`, 'success')
      fetchReceivables()
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Erro ao gerar contas a receber', 'error')
    } finally {
      setReceivablesGenerating(false)
    }
  }

  async function handleMarkReceivableAsPaid(paymentId: number) {
    try {
      await fetchMutation(`/api/payments/${paymentId}`, 'PUT', {
        status: 'PAGO',
        paidAt: todayStr(),
      })
      showToast('Conta a receber marcada como paga', 'success')
      setReceivableDetail(null)
      fetchReceivables()
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Erro ao marcar recebimento', 'error')
    }
  }

  async function handleDeleteReceivable() {
    if (!receivableDeleteTarget) return
    try {
      await fetchMutation(`/api/payments/${receivableDeleteTarget.id}`, 'DELETE')
      setReceivableDeleteTarget(null)
      setReceivableDetail(null)
      showToast('Conta a receber excluída', 'success')
      fetchReceivables()
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Erro ao excluir conta a receber', 'error')
    }
  }

  function togglePayableSelection(payableId: number) {
    setSelectedPayables((current) => current.includes(payableId) ? current.filter((id) => id !== payableId) : [...current, payableId])
  }

  async function handleMarkPayableAsPaid(payable: ProfessionalPayable) {
    try {
      await fetchMutation(`/api/professional-payables/${payable.id}`, 'PUT', {
        status: 'PAGO',
        paidAt: todayStr(),
        notes: payable.notes,
      })
      setPayableDetail(null)
      showToast('Conta a pagar marcada como paga', 'success')
      fetchPayables()
      fetchBatches()
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Erro ao marcar pagamento', 'error')
    }
  }

  function openAdjustModal(payable: ProfessionalPayable) {
    setAdjustTarget(payable)
    setAdjustForm({
      amount: numberToMoneyInput(payable.amount),
      status: payable.status === 'CONTESTADO' ? 'CONTESTADO' : payable.status === 'CANCELADO' ? 'CANCELADO' : 'AJUSTADO',
      reason: '',
      notes: payable.notes || '',
    })
  }

  async function handleAdjustPayable() {
    if (!adjustTarget) return
    if (!adjustForm.reason.trim()) {
      showToast('Informe o motivo da alteração', 'error')
      return
    }

    setAdjustSaving(true)
    try {
      await fetchMutation(`/api/professional-payables/${adjustTarget.id}`, 'PUT', {
        amount: moneyInputToNumber(adjustForm.amount),
        status: adjustForm.status,
        notes: adjustForm.notes || null,
        adjustmentReason: adjustForm.status === 'AJUSTADO' ? adjustForm.reason : null,
        cancellationReason: adjustForm.status === 'CANCELADO' ? adjustForm.reason : null,
        contestReason: adjustForm.status === 'CONTESTADO' ? adjustForm.reason : null,
      })
      setAdjustTarget(null)
      setPayableDetail(null)
      showToast('Conta a pagar atualizada', 'success')
      fetchPayables()
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Erro ao ajustar conta a pagar', 'error')
    } finally {
      setAdjustSaving(false)
    }
  }

  async function handleProcessBatch() {
    if (selectedPayables.length === 0) {
      showToast('Selecione ao menos um lançamento', 'error')
      return
    }

    setProcessingBatch(true)
    try {
      const response = await fetchMutation<{ processed: number; skipped: number }>('/api/professional-payment-batches', 'POST', {
        payableIds: selectedPayables,
        paymentDate: batchForm.paymentDate,
        notes: batchForm.notes || null,
      })
      setSelectedPayables([])
      setBatchModalOpen(false)
      setPayableDetail(null)
      showToast(`Lote processado: ${response.processed} pagamento(s), ${response.skipped} ignorado(s)`, 'success')
      fetchPayables()
      fetchBatches()
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Erro ao processar lote', 'error')
    } finally {
      setProcessingBatch(false)
    }
  }

  if (status === 'loading') {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
      </div>
    )
  }

  if (userRole !== 'ADMIN') {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2">
        <ShieldAlert className="h-10 w-10 text-slate-400" />
        <div className="text-lg font-semibold text-slate-700">Acesso Negado</div>
        <p className="text-sm text-slate-500">Você não tem permissão para acessar o módulo financeiro.</p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Financeiro</h1>
          <p className="mt-1 text-sm text-slate-500">Contas a receber do paciente e contas a pagar do profissional em trilhas separadas.</p>
        </div>
        <div className="inline-flex rounded-xl bg-slate-100 p-1 shadow-sm">
          <button onClick={() => setTab('receber')} className={`rounded-lg px-4 py-2 text-sm font-medium transition ${tab === 'receber' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600 hover:text-slate-800'}`}>Contas a Receber</button>
          <button onClick={() => setTab('pagar')} className={`rounded-lg px-4 py-2 text-sm font-medium transition ${tab === 'pagar' ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600 hover:text-slate-800'}`}>Contas a Pagar</button>
        </div>
      </div>

      {tab === 'receber' ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard label="Total do Mês" value={formatCurrency(receivableSummary.total)} icon={<Wallet className="h-5 w-5" />} tone="blue" />
            <MetricCard label="Pendentes" value={formatCurrency(receivableSummary.pending)} icon={<ArrowDownCircle className="h-5 w-5" />} tone="amber" />
            <MetricCard label="Recebido" value={formatCurrency(receivableSummary.paid)} icon={<CheckCircle2 className="h-5 w-5" />} tone="emerald" />
            <MetricCard label="Atrasado" value={formatCurrency(receivableSummary.overdue)} icon={<AlertTriangle className="h-5 w-5" />} tone="red" />
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr,1fr,1fr,auto]">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 xl:col-span-3">
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600">Competência</span>
                  <input type="month" value={receivableMonth} onChange={(e) => setReceivableMonth(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600">Status</span>
                  <select value={receivableStatus} onChange={(e) => setReceivableStatus(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500">
                    <option value="">Todos</option>
                    <option value="PENDENTE">Pendente</option>
                    <option value="PAGO">Pago</option>
                    <option value="ATRASADO">Atrasado</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600">Paciente</span>
                  <select value={receivablePatientId} onChange={(e) => setReceivablePatientId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500">
                    <option value="">Todos</option>
                    {patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.name}</option>)}
                  </select>
                </label>
              </div>

              <div className="flex flex-col items-stretch justify-end gap-2 sm:flex-row xl:flex-col">
                <FinancialViewToggle value={receivableView} onChange={setReceivableView} />
                <div className="flex gap-2">
                  <button onClick={() => handleGenerateReceivables('fixed')} disabled={receivablesGenerating} className="flex-1 rounded-lg bg-teal-600 px-3 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50">Gerar Fixo</button>
                  <button onClick={() => handleGenerateReceivables('shifts')} disabled={receivablesGenerating} className="flex-1 rounded-lg border border-teal-300 bg-teal-50 px-3 py-2 text-sm font-medium text-teal-700 hover:bg-teal-100 disabled:opacity-50">Gerar por Plantão</button>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <LegendChip label="Pendente" className={RECEIVABLE_STATUS_STYLES.PENDENTE} />
            <LegendChip label="Pago" className={RECEIVABLE_STATUS_STYLES.PAGO} />
            <LegendChip label="Atrasado" className={RECEIVABLE_STATUS_STYLES.ATRASADO} />
          </div>

          {receivablesLoading ? (
            <div className="flex h-48 items-center justify-center rounded-xl border border-slate-200 bg-white shadow-sm">
              <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
            </div>
          ) : receivables.length === 0 ? (
            <EmptyState icon={ArrowDownCircle} title="Nenhuma conta a receber" description="Use a geração mensal para criar os recebíveis do paciente." />
          ) : receivableView === 'cards' ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {receivables.map((payment) => {
                const derivedStatus = payment.status === 'PENDENTE' && payment.dueDate < todayStr() ? 'ATRASADO' : payment.status
                return (
                  <div key={payment.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-800">{payment.patient.name}</p>
                        <p className="mt-1 text-xs text-slate-500">Vencimento em {formatDate(payment.dueDate)}</p>
                      </div>
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${RECEIVABLE_STATUS_STYLES[derivedStatus]}`}>{derivedStatus}</span>
                    </div>
                    <div className="mt-4 flex items-end justify-between gap-4">
                      <div>
                        <p className="text-xs uppercase tracking-wider text-slate-400">Valor</p>
                        <p className="mt-1 text-2xl font-bold text-slate-800">{formatCurrency(payment.value)}</p>
                      </div>
                      <div className="text-right text-xs text-slate-500">
                        <p>{payment.paidAt ? `Pago em ${formatDate(payment.paidAt)}` : 'Ainda não pago'}</p>
                      </div>
                    </div>
                    <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
                      {payment.notes || 'Sem observações.'}
                    </div>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                      <button onClick={() => setReceivableDetail(payment)} className="inline-flex items-center gap-1 text-sm font-medium text-teal-700 hover:text-teal-900">
                        <Calendar className="h-4 w-4" />
                        Ver detalhes
                      </button>
                      <div className="flex gap-2">
                        {payment.status !== 'PAGO' && (
                          <button onClick={() => handleMarkReceivableAsPaid(payment.id)} className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100">Marcar pago</button>
                        )}
                        <button onClick={() => setReceivableDeleteTarget(payment)} className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100">Excluir</button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <FinancialCalendarView
              month={receivableMonth}
              items={receivableCalendarItems}
              onItemClick={(item) => setReceivableDetail(receivables.find((payment) => payment.id === Number(item.id)) || null)}
            />
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <MetricCard label="Total da Competência" value={formatCurrency(payableSummary.total)} icon={<Landmark className="h-5 w-5" />} tone="blue" />
            <MetricCard label="Previsto" value={formatCurrency(payableSummary.projected)} icon={<Clock3 className="h-5 w-5" />} tone="slate" />
            <MetricCard label="Em Aberto" value={formatCurrency(payableSummary.open)} icon={<ArrowUpCircle className="h-5 w-5" />} tone="amber" />
            <MetricCard label="Pago" value={formatCurrency(payableSummary.paid)} icon={<CheckCircle2 className="h-5 w-5" />} tone="emerald" />
            <MetricCard label="Vencido" value={formatCurrency(payableSummary.overdue)} icon={<AlertTriangle className="h-5 w-5" />} tone="red" />
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.4fr,0.6fr]">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr,1fr,1fr,1fr,auto]">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-4 xl:col-span-4">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600">Competência</span>
                    <input type="month" value={payableCompetence} onChange={(e) => setPayableCompetence(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600">Profissional</span>
                    <select value={payableProfessionalId} onChange={(e) => setPayableProfessionalId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500">
                      <option value="">Todos</option>
                      {professionals.map((professional) => <option key={professional.id} value={professional.id}>{professional.name}</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600">Status</span>
                    <select value={payableStatus} onChange={(e) => setPayableStatus(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500">
                      <option value="">Todos</option>
                      <option value="PREVISTO">Previsto</option>
                      <option value="ELEGIVEL">Elegível</option>
                      <option value="VENCIDO">Vencido</option>
                      <option value="PAGO">Pago</option>
                      <option value="AJUSTADO">Ajustado</option>
                      <option value="CONTESTADO">Contestado</option>
                      <option value="CANCELADO">Cancelado</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600">Origem</span>
                    <select value={payableSourceType} onChange={(e) => setPayableSourceType(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500">
                      <option value="">Todas</option>
                      <option value="SHIFT">Plantão</option>
                      <option value="SERVICE">Serviço</option>
                    </select>
                  </label>
                </div>

                <div className="flex flex-col items-stretch justify-end gap-2 sm:flex-row xl:flex-col">
                  <FinancialViewToggle value={payableView} onChange={setPayableView} />
                  <div className="flex gap-2">
                    <button onClick={syncPayables} disabled={payablesSyncing} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-teal-600 px-3 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50">
                      {payablesSyncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCcw className="h-4 w-4" />}
                      Sincronizar
                    </button>
                    <button onClick={() => setBatchModalOpen(true)} disabled={selectedPayables.length === 0} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-teal-300 bg-teal-50 px-3 py-2 text-sm font-medium text-teal-700 hover:bg-teal-100 disabled:opacity-50">
                      <Layers3 className="h-4 w-4" />
                      Pagar lote
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-slate-500" />
                <h3 className="text-sm font-semibold text-slate-800">Visão por profissional</h3>
              </div>
              <div className="mt-3 space-y-2">
                {payableByProfessional.length === 0 ? (
                  <p className="text-sm text-slate-400">Nenhuma pendência encontrada.</p>
                ) : payableByProfessional.map((summary) => (
                  <div key={summary.id} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    <p className="text-sm font-medium text-slate-800">{summary.name}</p>
                    <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                      <span>{summary.count} lançamento(s)</span>
                      <strong className="text-slate-700">{formatCurrency(summary.amount)}</strong>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <LegendChip label="Previsto" className={PAYABLE_STATUS_STYLES.PREVISTO} />
            <LegendChip label="Elegível" className={PAYABLE_STATUS_STYLES.ELEGIVEL} />
            <LegendChip label="Pago" className={PAYABLE_STATUS_STYLES.PAGO} />
            <LegendChip label="Vencido" className={PAYABLE_STATUS_STYLES.VENCIDO} />
            <LegendChip label="Ajustado" className={PAYABLE_STATUS_STYLES.AJUSTADO} />
            <LegendChip label="Contestado" className={PAYABLE_STATUS_STYLES.CONTESTADO} />
          </div>

          {payablesLoading ? (
            <div className="flex h-48 items-center justify-center rounded-xl border border-slate-200 bg-white shadow-sm">
              <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
            </div>
          ) : payables.length === 0 ? (
            <EmptyState icon={ArrowUpCircle} title="Nenhuma conta a pagar" description="Sincronize com a operação para gerar previsões e obrigações financeiras do profissional." />
          ) : payableView === 'cards' ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {payables.map((payable) => (
                <div key={payable.id} className={`rounded-2xl border bg-white p-5 shadow-sm ${selectedPayables.includes(payable.id) ? 'border-teal-300 ring-2 ring-teal-500/20' : 'border-slate-200'}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-800">{payable.professional.name}</p>
                      <p className="mt-1 text-xs text-slate-500">{payable.patient?.name || 'Sem paciente fechado'} · {sourceLabel(payable)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {!['PREVISTO', 'PAGO', 'CANCELADO'].includes(payable.status) && (
                        <input
                          type="checkbox"
                          checked={selectedPayables.includes(payable.id)}
                          onChange={() => togglePayableSelection(payable.id)}
                          className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                        />
                      )}
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${PAYABLE_STATUS_STYLES[payable.status]}`}>{payable.status}</span>
                    </div>
                  </div>
                  <div className="mt-4 flex items-end justify-between gap-4">
                    <div>
                      <p className="text-xs uppercase tracking-wider text-slate-400">Valor</p>
                      <p className="mt-1 text-2xl font-bold text-slate-800">{formatCurrency(payable.amount)}</p>
                    </div>
                    <div className="text-right text-xs text-slate-500">
                      <p>Vencimento {formatDate(payable.dueDate)}</p>
                      <p className="mt-1">{sourcePriorityLabel(payable)}</p>
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-1 gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-500 sm:grid-cols-2">
                    <div>
                      <p className="font-medium text-slate-700">Origem</p>
                      <p className="mt-1">{sourceLabel(payable)}</p>
                    </div>
                    <div>
                      <p className="font-medium text-slate-700">Contrato / Proposta</p>
                      <p className="mt-1">Contrato {payable.contractId ? `#${payable.contractId}` : '—'} · Proposta {payable.proposalId ? `#${payable.proposalId}` : '—'}</p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <button onClick={() => setPayableDetail(payable)} className="inline-flex items-center gap-1 text-sm font-medium text-teal-700 hover:text-teal-900">
                      <Calendar className="h-4 w-4" />
                      Ver detalhes
                    </button>
                    <div className="flex gap-2">
                      {!['PAGO', 'PREVISTO', 'CANCELADO'].includes(payable.status) && (
                        <button onClick={() => handleMarkPayableAsPaid(payable)} className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100">Pagar</button>
                      )}
                      {payable.status !== 'PAGO' && payable.status !== 'CANCELADO' && (
                        <button onClick={() => openAdjustModal(payable)} className="rounded-lg bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-100">Ajustar</button>
                      )}
                      <button onClick={() => setHistoryTarget(payable)} className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200">Histórico</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <FinancialCalendarView
              month={payableCompetence}
              items={payableCalendarItems}
              onItemClick={(item) => setPayableDetail(payables.find((payable) => payable.id === Number(item.id)) || null)}
              onToggleSelect={(item) => togglePayableSelection(Number(item.id))}
            />
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center gap-2">
              <Layers3 className="h-4 w-4 text-slate-500" />
              <h3 className="text-sm font-semibold text-slate-800">Lotes de pagamento</h3>
            </div>
            {batches.length === 0 ? (
              <p className="text-sm text-slate-400">Nenhum lote processado ainda.</p>
            ) : (
              <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                {batches.slice(0, 8).map((batch) => (
                  <div key={batch.id} className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-slate-800">{batch.reference}</p>
                        <p className="mt-1 text-xs text-slate-500">{formatDate(batch.paymentDate)} · {batch.payables.length} lançamento(s) · {batch.createdByUser.name}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs font-medium text-slate-500">{batch.status}</p>
                        <p className="mt-1 text-sm font-semibold text-slate-800">{formatCurrency(batch.payables.reduce((sum, item) => sum + item.amount, 0))}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!receivableDeleteTarget}
        title="Excluir conta a receber"
        message="Tem certeza que deseja excluir este lançamento do paciente?"
        confirmLabel="Excluir"
        onConfirm={handleDeleteReceivable}
        onCancel={() => setReceivableDeleteTarget(null)}
        variant="danger"
      />

      {receivableDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-800">Detalhe da conta a receber</h3>
                <p className="mt-1 text-sm text-slate-500">{receivableDetail.patient.name}</p>
              </div>
              <button onClick={() => setReceivableDetail(null)} className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 p-6">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-slate-500">Status</span>
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${RECEIVABLE_STATUS_STYLES[receivableDetail.status === 'PENDENTE' && receivableDetail.dueDate < todayStr() ? 'ATRASADO' : receivableDetail.status]}`}>{receivableDetail.status === 'PENDENTE' && receivableDetail.dueDate < todayStr() ? 'ATRASADO' : receivableDetail.status}</span>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-sm text-slate-500">Valor</span>
                  <strong className="text-xl text-slate-800">{formatCurrency(receivableDetail.value)}</strong>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <p className="text-slate-500">Vencimento</p>
                    <p className="mt-1 font-medium text-slate-800">{formatDate(receivableDetail.dueDate)}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Pago em</p>
                    <p className="mt-1 font-medium text-slate-800">{receivableDetail.paidAt ? formatDate(receivableDetail.paidAt) : '—'}</p>
                  </div>
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
                {receivableDetail.notes || 'Sem observações adicionais.'}
              </div>
              <div className="flex justify-end gap-3">
                <button onClick={() => setReceivableDeleteTarget(receivableDetail)} className="rounded-lg bg-red-50 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-100">Excluir</button>
                {receivableDetail.status !== 'PAGO' && (
                  <button onClick={() => handleMarkReceivableAsPaid(receivableDetail.id)} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">Marcar pago</button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {payableDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-800">Detalhe da conta a pagar</h3>
                <p className="mt-1 text-sm text-slate-500">{payableDetail.professional.name} · {sourceLabel(payableDetail)}</p>
              </div>
              <button onClick={() => setPayableDetail(null)} className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-[0.9fr,1.1fr]">
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Status</span>
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${PAYABLE_STATUS_STYLES[payableDetail.status]}`}>{payableDetail.status}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Valor</span>
                  <strong className="text-xl text-slate-800">{formatCurrency(payableDetail.amount)}</strong>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Vencimento</span>
                  <strong className="text-slate-800">{formatDate(payableDetail.dueDate)}</strong>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Base</span>
                  <strong className="text-right text-slate-800">{sourcePriorityLabel(payableDetail)}</strong>
                </div>
                <div className="pt-2 text-xs text-slate-500">
                  {payableDetail.notes || 'Sem observações adicionais.'}
                </div>
              </div>
              <div className="space-y-3">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <h4 className="text-sm font-semibold text-slate-800">Contexto operacional e comercial</h4>
                  <div className="mt-3 space-y-2 text-sm text-slate-600">
                    <p><strong className="text-slate-800">Paciente:</strong> {payableDetail.patient?.name || 'Emergencial / sem vínculo fechado'}</p>
                    <p><strong className="text-slate-800">Origem:</strong> {sourceLabel(payableDetail)}</p>
                    <p><strong className="text-slate-800">Execução:</strong> {formatDate(payableDetail.sourceDate)}</p>
                    <p><strong className="text-slate-800">Contrato:</strong> {payableDetail.contractId ? `#${payableDetail.contractId}` : '—'}</p>
                    <p><strong className="text-slate-800">Proposta:</strong> {payableDetail.proposalId ? `#${payableDetail.proposalId}` : '—'}</p>
                    {payableDetail.paidAt ? <p><strong className="text-slate-800">Pago em:</strong> {formatDate(payableDetail.paidAt)}</p> : null}
                  </div>
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  {payableDetail.status !== 'PAGO' && payableDetail.status !== 'CANCELADO' && (
                    <button onClick={() => openAdjustModal(payableDetail)} className="rounded-lg bg-amber-50 px-4 py-2 text-sm font-medium text-amber-700 hover:bg-amber-100">Ajustar</button>
                  )}
                  <button onClick={() => setHistoryTarget(payableDetail)} className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200">Histórico</button>
                  {!['PAGO', 'PREVISTO', 'CANCELADO'].includes(payableDetail.status) && (
                    <button onClick={() => handleMarkPayableAsPaid(payableDetail)} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">Marcar pago</button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white shadow-xl">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="text-lg font-semibold text-slate-800">Ajustar conta a pagar</h3>
              <p className="mt-1 text-sm text-slate-500">{adjustTarget.professional.name} · {sourceLabel(adjustTarget)}</p>
            </div>
            <div className="space-y-4 p-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600">Novo valor (R$)</span>
                  <input type="text" inputMode="numeric" value={adjustForm.amount} onChange={(e) => setAdjustForm((current) => ({ ...current, amount: numberToMoneyInput(moneyInputToNumber(e.target.value)) }))} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600">Status</span>
                  <select value={adjustForm.status} onChange={(e) => setAdjustForm((current) => ({ ...current, status: e.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500">
                    <option value="AJUSTADO">Ajustado</option>
                    <option value="CONTESTADO">Contestado</option>
                    <option value="CANCELADO">Cancelado</option>
                    <option value="ELEGIVEL">Elegível</option>
                  </select>
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">Motivo *</span>
                <textarea value={adjustForm.reason} onChange={(e) => setAdjustForm((current) => ({ ...current, reason: e.target.value }))} rows={3} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500" />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">Observações</span>
                <textarea value={adjustForm.notes} onChange={(e) => setAdjustForm((current) => ({ ...current, notes: e.target.value }))} rows={2} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500" />
              </label>
              <div className="flex justify-end gap-3">
                <button onClick={() => setAdjustTarget(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancelar</button>
                <button onClick={handleAdjustPayable} disabled={adjustSaving} className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50">
                  {adjustSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Salvar ajuste
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {batchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white shadow-xl">
            <div className="border-b border-slate-200 px-6 py-4">
              <h3 className="text-lg font-semibold text-slate-800">Processar lote de pagamento</h3>
              <p className="mt-1 text-sm text-slate-500">{selectedPayables.length} lançamento(s) selecionado(s)</p>
            </div>
            <div className="space-y-4 p-6">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">Data do pagamento</span>
                <input type="date" value={batchForm.paymentDate} onChange={(e) => setBatchForm((current) => ({ ...current, paymentDate: e.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500" />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600">Observações do lote</span>
                <textarea value={batchForm.notes} onChange={(e) => setBatchForm((current) => ({ ...current, notes: e.target.value }))} rows={3} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500" />
              </label>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">
                Valor total selecionado: <strong>{formatCurrency(payables.filter((payable) => selectedPayables.includes(payable.id)).reduce((sum, payable) => sum + payable.amount, 0))}</strong>
              </div>
              <div className="flex justify-end gap-3">
                <button onClick={() => setBatchModalOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancelar</button>
                <button onClick={handleProcessBatch} disabled={processingBatch} className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50">
                  {processingBatch && <Loader2 className="h-4 w-4 animate-spin" />}
                  Processar lote
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {historyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-3xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-800">Histórico do lançamento</h3>
                <p className="mt-1 text-sm text-slate-500">{historyTarget.professional.name} · {sourceLabel(historyTarget)}</p>
              </div>
              <button onClick={() => setHistoryTarget(null)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">Fechar</button>
            </div>
            <div className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-[0.9fr,1.1fr]">
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Status atual</span>
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${PAYABLE_STATUS_STYLES[historyTarget.status]}`}>{historyTarget.status}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Valor</span>
                  <strong className="text-slate-800">{formatCurrency(historyTarget.amount)}</strong>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Fonte</span>
                  <strong className="text-slate-800">{sourcePriorityLabel(historyTarget)}</strong>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-500">Vencimento</span>
                  <strong className="text-slate-800">{formatDate(historyTarget.dueDate)}</strong>
                </div>
              </div>
              <div className="space-y-2">
                {historyTarget.audits.length === 0 ? (
                  <p className="text-sm text-slate-400">Nenhum evento de auditoria registrado.</p>
                ) : historyTarget.audits.map((audit) => (
                  <div key={audit.id} className="rounded-lg border border-slate-200 bg-white p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-slate-800">{audit.action}</p>
                        <p className="mt-1 text-xs text-slate-500">{formatDate(audit.createdAt.slice(0, 10))} · {audit.actorUser?.name || 'Sistema'}</p>
                      </div>
                      <div className="text-right text-xs text-slate-500">
                        {audit.previousStatus || '—'} → <strong className="text-slate-700">{audit.newStatus || '—'}</strong>
                      </div>
                    </div>
                    {(audit.previousAmount != null || audit.newAmount != null) && (
                      <p className="mt-2 text-xs text-slate-500">
                        Valor: {audit.previousAmount != null ? formatCurrency(audit.previousAmount) : '—'} → <strong className="text-slate-700">{audit.newAmount != null ? formatCurrency(audit.newAmount) : '—'}</strong>
                      </p>
                    )}
                    {audit.reason ? <p className="mt-2 text-xs text-slate-600">{audit.reason}</p> : null}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
