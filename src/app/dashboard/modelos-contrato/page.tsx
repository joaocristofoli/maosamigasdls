'use client'

import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState, useCallback } from 'react'
import { Plus, Pencil, Trash2, Loader2, ScrollText, Code, X } from 'lucide-react'
import { fetchJson, fetchMutation } from '@/lib/api'
import { useToast } from '@/components/Toast'
import ConfirmDialog from '@/components/ConfirmDialog'
import EmptyState from '@/components/EmptyState'
import {
  availableTemplatePlaceholders,
  getPlaceholderCompatibleTypeLabels,
  getPlaceholderOrigin,
  getPlaceholderScopeLabel,
  getPlaceholderSectionKey,
  documentTemplateStatuses,
  documentTemplateTypes,
  placeholderSectionDefinitions,
  type DocumentTemplateType,
} from '@/lib/document-templates'
import { renderMarkdownPreview } from '@/lib/markdown-preview'

interface Template {
  id: string
  name: string
  type: DocumentTemplateType
  status: string
  version: number
  description: string | null
  content: string
  createdAt: string
  updatedAt: string
}

type TemplateFormatInfo = {
  label: string
  detail: string
}

function detectTemplateFormat(content: string): TemplateFormatInfo {
  const normalized = content.replace(/\r/g, '').trim()
  const looksLikeHtml = /^\s*</.test(normalized) && /<\/?[a-z][\s\S]*>/i.test(normalized)
  const hasInlineCss = /<style[\s\S]*?>[\s\S]*?<\/style>/i.test(normalized)

  if (looksLikeHtml && hasInlineCss) {
    return {
      label: 'HTML + CSS',
      detail: 'Template em HTML com estilos embutidos.',
    }
  }

  if (looksLikeHtml) {
    return {
      label: 'HTML',
      detail: 'Template em HTML sem bloco de estilo embutido.',
    }
  }

  return {
    label: 'Texto livre / Markdown',
    detail: 'Template textual simples, sem estrutura HTML.',
  }
}

export default function ModelosContratoPage() {
  const { data: session, status: sessionStatus } = useSession()
  const router = useRouter()
  const { showToast } = useToast()

  const [templates, setTemplates] = useState<Template[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [showPlaceholders, setShowPlaceholders] = useState(false)
  const [editingTemplate, setEditingTemplate] = useState<Template | null>(null)
  const [saving, setSaving] = useState(false)
  const [typeFilter, setTypeFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

  const [form, setForm] = useState({
    name: '',
    type: 'CONTRATO_PACIENTE' as DocumentTemplateType,
    status: 'PUBLICADO',
    version: 1,
    description: '',
    content: '',
  })

  const [deleteTarget, setDeleteTarget] = useState<Template | null>(null)
  const [deleting, setDeleting] = useState(false)

  const userRole = (session?.user as any)?.role

  const filteredPlaceholders = useMemo(
    () => availableTemplatePlaceholders.filter((placeholder) => !placeholder.templateTypes || placeholder.templateTypes.includes(form.type)),
    [form.type]
  )

  const fetchTemplates = useCallback(async () => {
    try {
      const params = new URLSearchParams()
      if (typeFilter) params.set('type', typeFilter)
      if (statusFilter) params.set('status', statusFilter)
      const query = params.toString()
      const data = await fetchJson<Template[]>(`/api/contract-templates${query ? `?${query}` : ''}`)
      setTemplates(data)
    } catch (error) {
      console.error('Erro ao buscar templates:', error)
    } finally {
      setLoading(false)
    }
  }, [statusFilter, typeFilter])

  useEffect(() => {
    if (sessionStatus === 'loading') return
    if (!session || userRole !== 'ADMIN') {
      router.push('/dashboard')
      return
    }
    fetchTemplates()
  }, [session, sessionStatus, userRole, router, fetchTemplates])

  function openNewModal() {
    setEditingTemplate(null)
    setForm({
      name: '',
      type: 'CONTRATO_PACIENTE',
      status: 'PUBLICADO',
      version: 1,
      description: '',
      content: '',
    })
    setShowModal(true)
  }

  function openEditModal(template: Template) {
    setEditingTemplate(template)
    setForm({
      name: template.name,
      type: template.type,
      status: template.status,
      version: template.version,
      description: template.description || '',
      content: template.content,
    })
    setShowModal(true)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name.trim() || !form.content.trim()) {
      showToast('Nome e conteúdo são obrigatórios', 'error')
      return
    }

    setSaving(true)
    try {
      const url = editingTemplate
        ? `/api/contract-templates/${editingTemplate.id}`
        : '/api/contract-templates'
      const method = editingTemplate ? 'PUT' : 'POST'

      await fetchMutation(url, method as 'POST' | 'PUT', form)
      setShowModal(false)
      showToast(editingTemplate ? 'Template atualizado com sucesso' : 'Template criado com sucesso')
      fetchTemplates()
    } catch (error) {
      showToast('Erro ao salvar template', 'error')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await fetchMutation(`/api/contract-templates/${deleteTarget.id}`, 'DELETE')
      setDeleteTarget(null)
      showToast('Template excluído com sucesso')
      fetchTemplates()
    } catch (error) {
      showToast('Erro ao excluir template', 'error')
    } finally {
      setDeleting(false)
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
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Templates de Documentos</h1>
          <p className="mt-1 text-sm text-slate-500">Markdown com placeholders para propostas, contratos e expansões futuras.</p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={() => setShowPlaceholders(!showPlaceholders)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <Code className="h-4 w-4" />
            {showPlaceholders ? 'Ocultar Placeholders' : 'Ver Placeholders'}
          </button>
          <button
            onClick={openNewModal}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-teal-700"
          >
            <Plus className="h-4 w-4" />
            Novo Template
          </button>
        </div>
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row">
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700"
        >
          <option value="">Todos os tipos</option>
          {documentTemplateTypes.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700"
        >
          <option value="">Todos os status</option>
          {documentTemplateStatuses.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </div>

      {showPlaceholders && (
        <div className="mb-6 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 className="text-sm font-semibold text-slate-800">Registry de Placeholders</h2>
            <p className="mt-1 text-xs text-slate-500">Você pode usar só os placeholders que precisar. Os demais continuam disponíveis para crescimento futuro.</p>
          </div>
          <div className="space-y-5 p-4">
            {placeholderSectionDefinitions.map((section) => {
              const items = filteredPlaceholders.filter(
                (placeholder) => getPlaceholderSectionKey(placeholder) === section.key
              )
              if (items.length === 0) return null

              return (
                <div key={section.key} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="mb-4">
                    <h3 className="text-sm font-semibold text-slate-800">{section.title}</h3>
                    <p className="mt-1 text-xs text-slate-500">{section.description}</p>
                  </div>

                  <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                    {items.map((placeholder) => {
                      const compatibleTypes = getPlaceholderCompatibleTypeLabels(placeholder)
                      const scopeLabel = getPlaceholderScopeLabel(placeholder)
                      const originLabel = getPlaceholderOrigin(placeholder)

                      return (
                        <div key={placeholder.placeholder} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <code className="text-xs font-semibold text-teal-700">{placeholder.placeholder}</code>
                            <span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700">
                              {scopeLabel}
                            </span>
                          </div>

                          <p className="mt-2 text-sm text-slate-600">{placeholder.description}</p>

                          <div className="mt-3 grid gap-3 sm:grid-cols-[120px_minmax(0,1fr)] sm:items-start">
                            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                              Origem
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <span className="rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-medium text-teal-700">
                                {originLabel}
                              </span>
                            </div>
                          </div>

                          <div className="mt-3 grid gap-3 sm:grid-cols-[120px_minmax(0,1fr)] sm:items-start">
                            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                              Tipos compatíveis
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {compatibleTypes.map((type) => (
                                <span
                                  key={`${placeholder.placeholder}-${type.value}`}
                                  className="rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-700"
                                >
                                  {type.label}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="space-y-4">
        {templates.length === 0 ? (
          <EmptyState
            icon={ScrollText}
            title="Nenhum template cadastrado"
            description="Crie o primeiro template documental em markdown."
            actionLabel="Novo Template"
            onAction={openNewModal}
          />
        ) : (
          templates.map((template) => (
            <div key={template.id} className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
              {(() => {
                const format = detectTemplateFormat(template.content)

                return (
                  <>
                    <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-800">{template.name}</h3>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">{template.type}</span>
                          <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700">v{template.version}</span>
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">{template.status}</span>
                          <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">{format.label}</span>
                        </div>
                        {template.description ? <p className="text-xs text-slate-500">{template.description}</p> : null}
                        <p className="text-[11px] text-slate-500">
                          Formato do conteúdo: <span className="font-medium text-slate-700">{format.label}</span> · {format.detail}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          Criado em {new Date(template.createdAt).toLocaleDateString('pt-BR')}
                          {template.updatedAt !== template.createdAt ? ` · Atualizado em ${new Date(template.updatedAt).toLocaleDateString('pt-BR')}` : ''}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => openEditModal(template)} className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-teal-50 hover:text-teal-600" title="Editar">
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button onClick={() => setDeleteTarget(template)} className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600" title="Excluir">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <div className="px-6 py-4">
                      <div className="max-h-48 overflow-y-auto rounded-lg bg-slate-50 p-4">
                        <pre className="whitespace-pre-wrap text-xs font-mono leading-relaxed text-slate-600">
                          {template.content.length > 700 ? `${template.content.slice(0, 700)}...` : template.content}
                        </pre>
                      </div>
                    </div>
                  </>
                )
              })()}
            </div>
          ))
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-6xl overflow-y-auto rounded-xl bg-white shadow-xl">
            <div className="sticky top-0 flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
              <h2 className="text-lg font-semibold text-slate-800">
                {editingTemplate ? 'Editar Template' : 'Novo Template'}
              </h2>
              <button onClick={() => setShowModal(false)} className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-6">
              {(() => {
                const format = detectTemplateFormat(form.content)

                return (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                    <p className="text-sm font-medium text-slate-800">
                      Formato detectado: <span className="text-teal-700">{format.label}</span>
                    </p>
                    <p className="mt-1 text-xs text-slate-500">{format.detail}</p>
                  </div>
                )
              })()}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
                <div className="xl:col-span-2">
                  <label className="mb-1 block text-sm font-medium text-slate-700">Nome *</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700"
                    placeholder="Ex: Contrato do Enfermeiro"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Tipo *</label>
                  <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as DocumentTemplateType })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700">
                    {documentTemplateTypes.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Status</label>
                  <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700">
                    {documentTemplateStatuses.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Versão</label>
                  <input type="number" min={1} value={form.version} onChange={(e) => setForm({ ...form, version: Math.max(1, Number(e.target.value) || 1) })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700" />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Descrição</label>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700"
                  placeholder="Uso do template, público-alvo, observações..."
                />
              </div>

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">Conteúdo do template *</label>
                  <textarea
                    value={form.content}
                    onChange={(e) => setForm({ ...form, content: e.target.value })}
                    rows={24}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-700"
                    placeholder="Escreva aqui o conteúdo do documento com placeholders..."
                  />
                </div>
                <div className="space-y-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-800">Preview rápido</h3>
                    <p className="mt-1 text-xs text-slate-500">Preview do conteúdo detectado. Templates em texto livre, markdown ou HTML com CSS podem ser visualizados aqui.</p>
                  </div>
                  <div
                    className="min-h-[520px] rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 prose prose-sm max-w-none"
                    dangerouslySetInnerHTML={{ __html: renderMarkdownPreview(form.content || '_Template vazio_') }}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50">
                  Cancelar
                </button>
                <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-700 disabled:opacity-50">
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {editingTemplate ? 'Atualizar Template' : 'Criar Template'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Excluir Template"
        message={`Tem certeza que deseja excluir o template "${deleteTarget?.name}"? Esta ação não pode ser desfeita.`}
        confirmLabel="Excluir"
        variant="danger"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
