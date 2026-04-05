'use client'

import { useSession } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import { Plus, Eye, CheckCircle, XCircle, FileDown, Trash2, Loader2, FileCheck, X, ArrowRight } from 'lucide-react'
import { fetchJson, fetchMutation } from '@/lib/api'
import { useToast } from '@/components/Toast'
import ConfirmDialog from '@/components/ConfirmDialog'
import EmptyState from '@/components/EmptyState'
import Breadcrumbs from '@/components/Breadcrumbs'
import CityAutocomplete from '@/components/CityAutocomplete'
import { renderContractPdf } from '@/lib/contract-pdf'
import { renderTemplatePdf } from '@/lib/template-pdf'
import {
  formatContractCpfInput,
  formatContractDateInput,
  getCurrentContractDateInput,
  formatContractLocationInput,
  hasCompleteContractCpf,
  toContractIsoDate,
} from '@/lib/contract-form-formatters'
// DECISÃO DE AUDITORIA: jsPDF importado dinamicamente para reduzir bundle size

interface Contract {
  id: string
  patientId: string
  proposalId: string
  templateId: string
  content: string
  status: string
  generatedAt: string
  startDate: string | null
  endDate: string | null
  patient: { id: string; name: string }
  proposal: any
  template: { id: string; name: string }
}

interface Proposal {
  id: string
  value: number
  status: string
  patient: {
    id: string
    name: string
    contractResponsibleCpf?: string | null
    contractResponsibleAddress?: string | null
    contractSignatureDate?: string | null
    contractSignatureLocation?: string | null
  }
}

interface Template {
  id: string
  name: string
  type?: string
  status?: string
  content: string
}

const statusLabels: Record<string, string> = {
  GERADO: 'Gerado',
  ASSINADO: 'Assinado',
  CANCELADO: 'Cancelado',
  VENCIDO: 'Vencido',
}

const statusColors: Record<string, string> = {
  GERADO: 'bg-blue-100 text-blue-700',
  ASSINADO: 'bg-emerald-100 text-emerald-700',
  CANCELADO: 'bg-red-100 text-red-700',
  VENCIDO: 'bg-amber-100 text-amber-700',
}

interface ContractFormState {
  proposalId: string
  templateId: string
  responsibleCpf: string
  responsibleAddress: string
  signatureDate: string
  signatureLocation: string
}

export default function ContratosPage() {
  const { data: session, status: sessionStatus } = useSession()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { showToast } = useToast()

  const [contracts, setContracts] = useState<Contract[]>([])
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [templates, setTemplates] = useState<Template[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [showContentModal, setShowContentModal] = useState(false)
  const [selectedContent, setSelectedContent] = useState('')
  const [saving, setSaving] = useState(false)

  const [form, setForm] = useState<ContractFormState>({
    proposalId: '',
    templateId: '',
    responsibleCpf: '',
    responsibleAddress: '',
    signatureDate: getCurrentContractDateInput(),
    signatureLocation: '',
  })

  const [deleteTarget, setDeleteTarget] = useState<Contract | null>(null)
  const [deleting, setDeleting] = useState(false)

  const userRole = (session?.user as any)?.role

  const getContractMetadataDefaults = useCallback((proposalId: string) => {
    const proposal = proposals.find((item) => String(item.id) === proposalId)
    return {
      responsibleCpf: formatContractCpfInput(proposal?.patient.contractResponsibleCpf || ''),
      responsibleAddress: proposal?.patient.contractResponsibleAddress || '',
      signatureDate: getCurrentContractDateInput(),
      signatureLocation: formatContractLocationInput(proposal?.patient.contractSignatureLocation || ''),
    }
  }, [proposals])

  const fetchContracts = useCallback(async () => {
    try {
      const data = await fetchJson<Contract[]>('/api/contracts')
      setContracts(data)
    } catch (error) {
      console.error('Erro ao buscar contratos:', error)
    } finally {
      setLoading(false)
    }
  }, [])

  const fetchProposals = useCallback(async () => {
    try {
      const data = await fetchJson<Proposal[]>('/api/proposals?status=ACEITA')
      setProposals(data)
    } catch (error) {
      console.error('Erro ao buscar propostas:', error)
    }
  }, [])

  const fetchTemplates = useCallback(async () => {
    try {
      const data = await fetchJson<Template[]>('/api/contract-templates')
      setTemplates(data.filter((template) => template.type === 'CONTRATO_PACIENTE'))
    } catch (error) {
      console.error('Erro ao buscar modelos:', error)
    }
  }, [])

  useEffect(() => {
    if (sessionStatus === 'loading') return
    if (!session || userRole !== 'ADMIN') {
      router.push('/dashboard')
      return
    }
    fetchContracts()
    fetchProposals()
    fetchTemplates()
  }, [session, sessionStatus, userRole, router, fetchContracts, fetchProposals, fetchTemplates])

  useEffect(() => {
    const proposalId = searchParams.get('proposalId')
    if (proposalId && proposals.length > 0) {
      setForm((prev) => ({ ...prev, proposalId, ...getContractMetadataDefaults(proposalId) }))
      setShowModal(true)
    }
  }, [searchParams, proposals, getContractMetadataDefaults])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    const normalizedCpf = formatContractCpfInput(form.responsibleCpf)
    const normalizedAddress = form.responsibleAddress.trim()
    const normalizedSignatureDate = toContractIsoDate(form.signatureDate)
    const normalizedSignatureLocation = formatContractLocationInput(form.signatureLocation).trim()

    if (
      !form.proposalId ||
      !form.templateId ||
      !normalizedAddress ||
      !normalizedSignatureLocation
    ) {
      showToast('Preencha todos os campos obrigatórios', 'error')
      return
    }

    if (!hasCompleteContractCpf(normalizedCpf) || !normalizedSignatureDate) {
      showToast('Informe CPF no formato 000.000.000-00 e data em dd/mm/aaaa', 'error')
      return
    }
    setSaving(true)

    try {
      await fetchMutation('/api/contracts', 'POST', {
        ...form,
        responsibleCpf: normalizedCpf,
        responsibleAddress: normalizedAddress,
        signatureDate: normalizedSignatureDate,
        signatureLocation: normalizedSignatureLocation,
      })
      setShowModal(false)
      setForm({
        proposalId: '',
        templateId: '',
        responsibleCpf: '',
        responsibleAddress: '',
        signatureDate: getCurrentContractDateInput(),
        signatureLocation: '',
      })
      showToast('Contrato gerado com sucesso')
      fetchContracts()
      fetchProposals()
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Erro ao gerar contrato', 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await fetchMutation(`/api/contracts/${deleteTarget.id}`, 'DELETE')
      setDeleteTarget(null)
      showToast('Contrato excluído com sucesso')
      fetchContracts()
    } catch (error) {
      showToast('Erro ao excluir contrato', 'error')
    } finally {
      setDeleting(false)
    }
  }

  const handleStatusChange = async (id: string, newStatus: string) => {
    try {
      await fetchMutation(`/api/contracts/${id}`, 'PUT', { status: newStatus })
      showToast(`Status atualizado para ${statusLabels[newStatus]}`)
      fetchContracts()
    } catch (error) {
      showToast('Erro ao atualizar status', 'error')
    }
  }

  const viewContent = (content: string) => {
    setSelectedContent(content)
    setShowContentModal(true)
  }

  const generatePDF = async (contract: Contract) => {
    const { default: jsPDF } = await import('jspdf')
    const fileName = `contrato-${contract.patient.name.replace(/\s+/g, '-').toLowerCase()}.pdf`
    const doc = new jsPDF({ unit: 'pt', format: 'a4' })

    try {
      await renderContractPdf(doc as any, { content: contract.content })
      doc.save(fileName)
    } catch (error) {
      console.error('Erro ao gerar PDF de contrato com renderizador dedicado:', error)
      try {
        await renderTemplatePdf(doc as any, { content: contract.content })
        doc.save(fileName)
      } catch (fallbackError) {
        console.error('Erro ao gerar PDF de contrato por fallback:', fallbackError)
        showToast('Erro ao gerar PDF do contrato', 'error')
      }
    }
  }

  if (sessionStatus === 'loading' || loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
      </div>
    )
  }

  if (userRole !== 'ADMIN') return null

  return (
    <div>
      <Breadcrumbs items={[{ label: 'Contratos' }]} />
      <div className="mb-8 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Contratos</h1>
          <p className="mt-1 text-sm text-slate-500">Gerencie os contratos de serviço</p>
        </div>
        <button
          onClick={() => {
            setForm({
              proposalId: '',
              templateId: '',
              responsibleCpf: '',
              responsibleAddress: '',
              signatureDate: getCurrentContractDateInput(),
              signatureLocation: '',
            })
            setShowModal(true)
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-teal-700 transition-colors"
        >
          <Plus className="h-4 w-4" />
          Gerar Contrato
        </button>
      </div>

      <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        {contracts.length === 0 ? (
          <EmptyState
            icon={FileCheck}
            title="Nenhum contrato gerado"
            description="Gere um contrato a partir de uma proposta aceita."
            actionLabel="Gerar Contrato"
            onAction={() => setShowModal(true)}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Paciente</th>
                  <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Modelo</th>
                  <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Status</th>
                  <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Data Geração</th>
                  <th className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500">Vigência</th>
                  <th className="px-6 py-3 text-right text-xs font-medium uppercase tracking-wider text-slate-500">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {contracts.map((contract) => (
                  <tr key={contract.id} className="hover:bg-slate-50 transition-colors">
                    <td className="whitespace-nowrap px-6 py-4 text-sm font-medium text-slate-800">
                      {contract.patient.name}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-sm text-slate-600">
                      {contract.template.name}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${statusColors[contract.status] || ''}`}>
                        {statusLabels[contract.status] || contract.status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-sm text-slate-500">
                      {new Date(contract.generatedAt).toLocaleDateString('pt-BR')}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-sm text-slate-500">
                      {contract.startDate
                        ? <>
                            <span>{new Date(contract.startDate + 'T12:00:00').toLocaleDateString('pt-BR')}</span>
                            <span className="text-slate-400"> → </span>
                            <span>{contract.endDate ? new Date(contract.endDate + 'T12:00:00').toLocaleDateString('pt-BR') : 'Indet.'}</span>
                            {contract.endDate && new Date(contract.endDate) < new Date() && contract.status === 'ASSINADO' && (
                              <span className="ml-1 inline-flex rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">Vencido</span>
                            )}
                          </>
                        : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="whitespace-nowrap px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => viewContent(contract.content)}
                          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-teal-50 hover:text-teal-600"
                          title="Visualizar"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {contract.status === 'GERADO' && (
                          <button
                            onClick={() => handleStatusChange(contract.id, 'ASSINADO')}
                            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-emerald-50 hover:text-emerald-600"
                            title="Marcar Assinado"
                          >
                            <CheckCircle className="h-4 w-4" />
                          </button>
                        )}
                        {contract.status !== 'CANCELADO' && (
                          <button
                            onClick={() => handleStatusChange(contract.id, 'CANCELADO')}
                            className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-amber-50 hover:text-amber-600"
                            title="Cancelar"
                          >
                            <XCircle className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          onClick={() => generatePDF(contract)}
                          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-blue-50 hover:text-blue-600"
                          title="Gerar PDF"
                        >
                          <FileDown className="h-4 w-4" />
                        </button>
                        {contract.status === 'ASSINADO' && (
                          <Link
                            href="/dashboard/alocacao"
                            className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-[11px] font-semibold text-teal-700 transition hover:bg-teal-100"
                            title="Ir para alocação de profissionais"
                          >
                            Alocar
                            <ArrowRight className="h-3 w-3" />
                          </Link>
                        )}
                        <button
                          onClick={() => setDeleteTarget(contract)}
                          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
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
        )}
      </div>

      {/* Generate Contract Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h2 className="text-lg font-semibold text-slate-800">Gerar Contrato</h2>
              <button
                onClick={() => setShowModal(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Proposta Aceita *</label>
                <select
                  value={form.proposalId}
                  onChange={(e) => setForm({ ...form, proposalId: e.target.value, ...getContractMetadataDefaults(e.target.value) })}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                >
                  <option value="">Selecione uma proposta</option>
                  {proposals.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.patient.name} - {p.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Modelo de Contrato *</label>
                <select
                  value={form.templateId}
                  onChange={(e) => setForm({ ...form, templateId: e.target.value })}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                >
                  <option value="">Selecione um modelo</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">CPF do contratante *</label>
                  <input
                    type="text"
                    value={form.responsibleCpf}
                    onChange={(e) => setForm({ ...form, responsibleCpf: formatContractCpfInput(e.target.value) })}
                    required
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="000.000.000-00"
                    maxLength={14}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Data de assinatura *</label>
                  <input
                    type="text"
                    value={form.signatureDate}
                    onChange={(e) => setForm({ ...form, signatureDate: formatContractDateInput(e.target.value) })}
                    required
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="dd/mm/aaaa"
                    maxLength={10}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Endereço do contratante *</label>
                <input
                  type="text"
                  value={form.responsibleAddress}
                  onChange={(e) => setForm({ ...form, responsibleAddress: e.target.value })}
                  required
                  autoCapitalize="words"
                  placeholder="Rua, numero, bairro, cidade/UF"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:ring-1 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Local da assinatura *</label>
                <CityAutocomplete
                  value={form.signatureLocation}
                  onChange={(value) => setForm({ ...form, signatureLocation: formatContractLocationInput(value) })}
                  placeholder="Digite a cidade para buscar"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50 transition-colors"
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Gerar Contrato
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Content Modal */}
      {showContentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-3xl rounded-xl bg-white shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="border-b border-slate-200 px-6 py-4 flex items-center justify-between sticky top-0 bg-white">
              <h2 className="text-lg font-semibold text-slate-800">Conteúdo do Contrato</h2>
              <button
                onClick={() => setShowContentModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6">
              <div className="whitespace-pre-wrap rounded-lg bg-slate-50 p-6 text-sm text-slate-700 font-mono leading-relaxed">
                {selectedContent}
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Excluir Contrato"
        message={`Tem certeza que deseja excluir o contrato de "${deleteTarget?.patient.name}"? Esta ação não pode ser desfeita.`}
        confirmLabel="Excluir"
        variant="danger"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
