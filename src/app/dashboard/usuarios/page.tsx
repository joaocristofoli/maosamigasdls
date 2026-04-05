'use client'

import { useState, useEffect, useCallback } from 'react'
import { useSession } from 'next-auth/react'
import { Plus, Pencil, Trash2, Loader2, UserCog, ShieldCheck, Shield, ShieldAlert } from 'lucide-react'
import { useToast } from '@/components/Toast'
import ConfirmDialog from '@/components/ConfirmDialog'
import EmptyState from '@/components/EmptyState'
import CityAutocomplete from '@/components/CityAutocomplete'
import CityMultiSelect from '@/components/CityMultiSelect'
import { formatZipCode, validateUser } from '@/lib/validation'
import { fetchJson, fetchMutation } from '@/lib/api'

interface User {
  id: string
  name: string | null
  email: string
  role: 'ADMIN' | 'AVALIADOR'
  zipCode: string | null
  city: string | null
  address: string | null
  neighborhood: string | null
  assignedCities: string[]
  createdAt: string
  updatedAt: string
}

const roleLabels: Record<string, string> = {
  ADMIN: 'Admin',
  AVALIADOR: 'Avaliador',
}

const emptyForm = {
  name: '',
  email: '',
  password: '',
  role: 'AVALIADOR',
  zipCode: '',
  city: '',
  address: '',
  neighborhood: '',
  assignedCities: [] as string[],
}

export default function UsuariosPage() {
  const { data: session } = useSession()
  const { showToast } = useToast()
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [cepLoading, setCepLoading] = useState(false)
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})

  const [deleteTarget, setDeleteTarget] = useState<User | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fetchUsers = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await fetchJson<User[]>('/api/users')
      setUsers(data)
    } catch (err: any) {
      setError(err.message || 'Erro ao carregar usuários')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchUsers()
  }, [fetchUsers])

  function openCreateModal() {
    setEditingId(null)
    setForm(emptyForm)
    setFormErrors({})
    setModalOpen(true)
  }

  function openEditModal(u: User) {
    setEditingId(u.id)
    setForm({
      name: u.name ?? '',
      email: u.email,
      password: '',
      role: u.role,
      zipCode: u.zipCode ?? '',
      city: u.city ?? '',
      address: u.address ?? '',
      neighborhood: u.neighborhood ?? '',
      assignedCities: u.assignedCities || [],
    })
    setFormErrors({})
    setModalOpen(true)
  }

  async function lookupCep(rawZipCode: string) {
    const formatted = formatZipCode(rawZipCode)
    if (!formatted || formatted.replace(/\D/g, '').length !== 8) return

    setCepLoading(true)
    try {
      const data = await fetchJson<{
        zipCode: string
        address: string
        neighborhood: string
        cityLabel: string
      }>(`/api/address/cep?cep=${formatted}`)

      setForm((prev) => ({
        ...prev,
        zipCode: data.zipCode,
        address: data.address || prev.address,
        neighborhood: data.neighborhood || prev.neighborhood,
        city: data.cityLabel || prev.city,
      }))
      setFormErrors((prev) => {
        const next = { ...prev }
        delete next.zipCode
        delete next.city
        return next
      })
    } catch (err: any) {
      showToast(err.message || 'Não foi possível consultar o CEP', 'error')
    } finally {
      setCepLoading(false)
    }
  }

  function handleZipCodeChange(value: string) {
    const formatted = formatZipCode(value)
    setForm((prev) => ({ ...prev, zipCode: formatted }))
    setFormErrors((prev) => {
      const next = { ...prev }
      delete next.zipCode
      return next
    })

    if (formatted.replace(/\D/g, '').length === 8) {
      lookupCep(formatted)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    const errors = validateUser(
      {
        name: form.name,
        email: form.email,
        password: form.password || undefined,
        role: form.role,
        city: form.city,
        zipCode: form.zipCode,
      },
      !!editingId
    )
    if (errors.length > 0) {
      const errorMap: Record<string, string> = {}
      errors.forEach(err => { errorMap[err.field] = err.message })
      setFormErrors(errorMap)
      return
    }

    setSaving(true)
    setFormErrors({})

    try {
      const url = editingId ? `/api/users/${editingId}` : '/api/users'
      const method = editingId ? 'PUT' : 'POST'

      const payload: any = {
        name: form.name,
        email: form.email,
        role: form.role,
        zipCode: form.zipCode,
        city: form.city,
        address: form.address,
        neighborhood: form.neighborhood,
        assignedCities: form.assignedCities,
      }

      if (!editingId) {
        payload.password = form.password
      } else if (form.password) {
        payload.password = form.password
      }

      await fetchMutation(url, method, payload)

      setModalOpen(false)
      showToast(editingId ? 'Usuário atualizado com sucesso' : 'Usuário cadastrado com sucesso')
      fetchUsers()
    } catch (err: any) {
      showToast(err.message || 'Erro ao salvar usuário', 'error')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await fetchMutation(`/api/users/${deleteTarget.id}`, 'DELETE')
      setDeleteTarget(null)
      showToast('Usuário excluído com sucesso')
      fetchUsers()
    } catch (err: any) {
      showToast(err.message || 'Erro ao excluir usuário', 'error')
    } finally {
      setDeleting(false)
    }
  }

  // ─── Auth guard ─────────────────────────────────────────────────
  if (session && session.user?.role !== 'ADMIN') {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2">
        <ShieldAlert className="h-10 w-10 text-slate-400" />
        <div className="text-lg font-semibold text-slate-700">Acesso Negado</div>
        <p className="text-sm text-slate-500">Você não tem permissão para acessar o módulo de usuários.</p>
      </div>
    )
  }

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Usuários</h1>
          <p className="mt-1 text-sm text-slate-500">
            Gerencie os usuários do sistema Mãos Amigas.
          </p>
        </div>
        <button
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-teal-700"
        >
          <Plus className="h-4 w-4" />
          Novo Usuário
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-lg bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
          </div>
        ) : users.length === 0 ? (
          <EmptyState
            icon={UserCog}
            title="Nenhum usuário encontrado"
            description="Cadastre o primeiro usuário do sistema."
            actionLabel="Novo Usuário"
            onAction={openCreateModal}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50">
                <tr>
                  <th className="px-6 py-3 font-medium text-slate-600">Nome</th>
                  <th className="px-6 py-3 font-medium text-slate-600">Email</th>
                  <th className="px-6 py-3 font-medium text-slate-600">Perfil</th>
                  <th className="hidden px-6 py-3 font-medium text-slate-600 lg:table-cell">Cidade</th>
                  <th className="hidden px-6 py-3 font-medium text-slate-600 md:table-cell">Data Cadastro</th>
                  <th className="px-6 py-3 font-medium text-slate-600">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="px-6 py-4 font-medium text-slate-800">{u.name ?? '—'}</td>
                    <td className="px-6 py-4 text-slate-600">{u.email}</td>
                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          u.role === 'ADMIN'
                            ? 'bg-purple-100 text-purple-700'
                            : 'bg-teal-100 text-teal-700'
                        }`}
                      >
                        {u.role === 'ADMIN' ? <ShieldCheck className="h-3 w-3" /> : <Shield className="h-3 w-3" />}
                        {roleLabels[u.role] || u.role}
                      </span>
                    </td>
                    <td className="hidden px-6 py-4 text-slate-600 lg:table-cell">
                      <div>{u.city || '—'}</div>
                      {u.role === 'AVALIADOR' && u.assignedCities.length > 0 && (
                        <div className="mt-1 text-xs text-slate-400">
                          Extra: {u.assignedCities.join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="hidden px-6 py-4 text-slate-600 md:table-cell">
                      {new Date(u.createdAt).toLocaleDateString('pt-BR')}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => openEditModal(u)}
                          className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-teal-50 hover:text-teal-600"
                          title="Editar"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => setDeleteTarget(u)}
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

      {/* Create/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 p-4">
          <div className="flex min-h-full items-start justify-center py-2 sm:items-center sm:py-4">
            <div className="flex max-h-[calc(100vh-1rem)] w-full max-w-lg flex-col overflow-hidden rounded-xl bg-white shadow-xl sm:max-h-[calc(100vh-2rem)]">
              <div className="border-b border-slate-200 px-6 py-4">
                <h2 className="text-lg font-semibold text-slate-800">
                  {editingId ? 'Editar Usuário' : 'Novo Usuário'}
                </h2>
              </div>
              <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Nome <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className={`w-full rounded-lg border px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-1 ${
                      formErrors.name
                        ? 'border-red-300 focus:border-red-500 focus:ring-red-500'
                        : 'border-slate-300 focus:border-teal-500 focus:ring-teal-500'
                    }`}
                  />
                  {formErrors.name && <p className="mt-1 text-xs text-red-500">{formErrors.name}</p>}
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Email <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className={`w-full rounded-lg border px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-1 ${
                      formErrors.email
                        ? 'border-red-300 focus:border-red-500 focus:ring-red-500'
                        : 'border-slate-300 focus:border-teal-500 focus:ring-teal-500'
                    }`}
                  />
                  {formErrors.email && <p className="mt-1 text-xs text-red-500">{formErrors.email}</p>}
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Senha {!editingId && <span className="text-red-500">*</span>}
                  </label>
                  <input
                    type="password"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className={`w-full rounded-lg border px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-1 ${
                      formErrors.password
                        ? 'border-red-300 focus:border-red-500 focus:ring-red-500'
                        : 'border-slate-300 focus:border-teal-500 focus:ring-teal-500'
                    }`}
                    placeholder={editingId ? 'Deixe em branco para manter a atual' : ''}
                  />
                  {formErrors.password && <p className="mt-1 text-xs text-red-500">{formErrors.password}</p>}
                  {editingId && !formErrors.password && (
                    <p className="mt-1 text-xs text-slate-400">
                      Preencha apenas se deseja alterar a senha.
                    </p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Perfil <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                    className={`w-full rounded-lg border px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-1 ${
                      formErrors.role
                        ? 'border-red-300 focus:border-red-500 focus:ring-red-500'
                        : 'border-slate-300 focus:border-teal-500 focus:ring-teal-500'
                    }`}
                  >
                    <option value="ADMIN">Admin</option>
                    <option value="AVALIADOR">Avaliador</option>
                  </select>
                  {formErrors.role && <p className="mt-1 text-xs text-red-500">{formErrors.role}</p>}
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Cidade {form.role === 'AVALIADOR' && <span className="text-red-500">*</span>}
                  </label>
                  <CityAutocomplete
                    value={form.city}
                    onChange={(value) => setForm({ ...form, city: value })}
                    placeholder="Cidade principal no padrão Cidade - UF"
                    className={
                      formErrors.city
                        ? 'border-red-300 focus:border-red-500 focus:ring-red-500'
                        : ''
                    }
                  />
                  {formErrors.city && <p className="mt-1 text-xs text-red-500">{formErrors.city}</p>}
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    CEP {form.role === 'AVALIADOR' && <span className="text-red-500">*</span>}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={form.zipCode}
                      onChange={(e) => handleZipCodeChange(e.target.value)}
                      maxLength={9}
                      className={`w-full rounded-lg border px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-1 ${
                        formErrors.zipCode
                          ? 'border-red-300 focus:border-red-500 focus:ring-red-500'
                          : 'border-slate-300 focus:border-teal-500 focus:ring-teal-500'
                      }`}
                      placeholder="00000-000"
                    />
                    {cepLoading && <Loader2 className="h-4 w-4 animate-spin text-teal-600" />}
                  </div>
                  {formErrors.zipCode && <p className="mt-1 text-xs text-red-500">{formErrors.zipCode}</p>}
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Endereço
                  </label>
                  <input
                    type="text"
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                    placeholder="Rua, número, bairro"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Bairro
                  </label>
                  <input
                    type="text"
                    value={form.neighborhood}
                    onChange={(e) => setForm({ ...form, neighborhood: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                    placeholder="Bairro"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-slate-700">
                    Cidades atribuídas
                  </label>
                  <CityMultiSelect
                    value={form.assignedCities}
                    onChange={(value) => setForm({ ...form, assignedCities: value })}
                  />
                  {formErrors.assignedCities && <p className="mt-1 text-xs text-red-500">{formErrors.assignedCities}</p>}
                  <p className="mt-1 text-xs text-slate-400">
                    Selecione cidades extras sempre no padrão oficial.
                  </p>
                </div>
                </div>
                <div className="flex shrink-0 justify-end gap-3 border-t border-slate-200 px-6 py-4">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-700 disabled:opacity-50"
                  >
                    {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                    {editingId ? 'Salvar' : 'Cadastrar'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Excluir Usuário"
        message={`Tem certeza que deseja excluir o usuário "${deleteTarget?.name ?? 'Sem nome'}"? Esta ação não pode ser desfeita.`}
        confirmLabel="Excluir"
        variant="danger"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
