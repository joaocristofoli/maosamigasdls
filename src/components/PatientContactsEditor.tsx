'use client'

import { Mail, Phone, Plus, Trash2, User, Users } from 'lucide-react'
import { formatPhone } from '@/lib/validation'
import type { PatientContactInput } from '@/lib/patient-contact-utils'

function emptyContact(name = ''): PatientContactInput {
  return {
    name,
    relationship: '',
    phone: '',
    email: '',
    isPatient: false,
    isResponsible: false,
    isPrimaryOperational: false,
    isPrimaryResponsible: false,
    isCommercialContact: false,
  }
}

function updateExclusiveFlag(
  contacts: PatientContactInput[],
  index: number,
  key: 'isPatient' | 'isPrimaryOperational' | 'isPrimaryResponsible'
) {
  return contacts.map((contact, contactIndex) => ({
    ...contact,
    [key]: contactIndex === index,
  }))
}

interface PatientContactsEditorProps {
  contacts: PatientContactInput[]
  onChange: (contacts: PatientContactInput[]) => void
  patientName?: string
}

export default function PatientContactsEditor({
  contacts,
  onChange,
  patientName = '',
}: PatientContactsEditorProps) {
  function handleFieldChange(index: number, field: keyof PatientContactInput, value: string | boolean) {
    let nextContacts = contacts.map((contact, contactIndex) =>
      contactIndex === index ? { ...contact, [field]: value } : contact
    )

    if (field === 'isPatient' && value) {
      nextContacts = updateExclusiveFlag(nextContacts, index, 'isPatient')
      if (!nextContacts[index].name && patientName) {
        nextContacts[index].name = patientName
      }
      if (!nextContacts[index].relationship) {
        nextContacts[index].relationship = 'Paciente'
      }
    }

    if (field === 'isPrimaryOperational' && value) {
      nextContacts = updateExclusiveFlag(nextContacts, index, 'isPrimaryOperational')
    }

    if (field === 'isPrimaryResponsible' && value) {
      nextContacts = updateExclusiveFlag(nextContacts, index, 'isPrimaryResponsible')
      nextContacts[index] = {
        ...nextContacts[index],
        isResponsible: true,
      }
    }

    if (field === 'isResponsible' && !value && nextContacts[index].isPrimaryResponsible) {
      nextContacts[index] = {
        ...nextContacts[index],
        isPrimaryResponsible: false,
      }
    }

    onChange(nextContacts)
  }

  function addContact() {
    onChange([...contacts, emptyContact(patientName)])
  }

  function removeContact(index: number) {
    onChange(contacts.filter((_, contactIndex) => contactIndex !== index))
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-800">Contatos do Caso</h3>
          <p className="mt-1 text-xs text-slate-500">
            Registre o telefone do paciente separadamente e use esta lista para responsaveis, contato principal
            e numeros adicionais.
          </p>
        </div>
        <button
          type="button"
          onClick={addContact}
          className="inline-flex items-center gap-2 rounded-lg border border-teal-200 bg-white px-3 py-2 text-xs font-medium text-teal-700 transition hover:bg-teal-50"
        >
          <Plus className="h-3.5 w-3.5" />
          Adicionar contato
        </button>
      </div>

      <div className="space-y-4">
        {contacts.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white px-4 py-5 text-sm text-slate-500">
            Nenhum contato estruturado cadastrado. Adicione pelo menos o contato principal do caso.
          </div>
        ) : (
          contacts.map((contact, index) => (
            <div key={index} className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="mb-3 flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-800">
                      {contact.name || `Contato ${index + 1}`}
                    </span>
                    {contact.isPatient && (
                      <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                        Paciente
                      </span>
                    )}
                    {contact.isPrimaryOperational && (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        Contato principal
                      </span>
                    )}
                    {contact.isPrimaryResponsible && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                        Responsavel principal
                      </span>
                    )}
                    {contact.isResponsible && !contact.isPrimaryResponsible && (
                      <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-medium text-orange-700">
                        Responsavel
                      </span>
                    )}
                    {contact.isCommercialContact && (
                      <span className="rounded-full bg-purple-50 px-2 py-0.5 text-[11px] font-medium text-purple-700">
                        Comercial
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeContact(index)}
                  className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                  title="Remover contato"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600">Nome</span>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={contact.name || ''}
                      onChange={(e) => handleFieldChange(index, 'name', e.target.value)}
                      className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-3 text-sm text-slate-700 transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                      placeholder="Nome do contato"
                    />
                  </div>
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600">Relacao</span>
                  <div className="relative">
                    <Users className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={contact.relationship || ''}
                      onChange={(e) => handleFieldChange(index, 'relationship', e.target.value)}
                      className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-3 text-sm text-slate-700 transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                      placeholder="Parente, filha, paciente, amigo..."
                    />
                  </div>
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600">Telefone</span>
                  <div className="relative">
                    <Phone className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={contact.phone || ''}
                      onChange={(e) => handleFieldChange(index, 'phone', formatPhone(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-3 text-sm text-slate-700 transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                      placeholder="(00) 00000-0000"
                    />
                  </div>
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600">Email</span>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="email"
                      value={contact.email || ''}
                      onChange={(e) => handleFieldChange(index, 'email', e.target.value)}
                      className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-3 text-sm text-slate-700 transition focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                      placeholder="contato@email.com"
                    />
                  </div>
                </label>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleFieldChange(index, 'isPatient', !contact.isPatient)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    contact.isPatient
                      ? 'bg-blue-100 text-blue-700'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Contato do paciente
                </button>
                <button
                  type="button"
                  onClick={() => handleFieldChange(index, 'isPrimaryOperational', !contact.isPrimaryOperational)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    contact.isPrimaryOperational
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Contato operacional principal
                </button>
                <button
                  type="button"
                  onClick={() => handleFieldChange(index, 'isResponsible', !contact.isResponsible)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    contact.isResponsible
                      ? 'bg-orange-100 text-orange-700'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Responsavel
                </button>
                <button
                  type="button"
                  onClick={() => handleFieldChange(index, 'isPrimaryResponsible', !contact.isPrimaryResponsible)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    contact.isPrimaryResponsible
                      ? 'bg-amber-100 text-amber-700'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Responsavel principal
                </button>
                <button
                  type="button"
                  onClick={() => handleFieldChange(index, 'isCommercialContact', !contact.isCommercialContact)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    contact.isCommercialContact
                      ? 'bg-purple-100 text-purple-700'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Contato comercial
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
