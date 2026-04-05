'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Briefcase,
  CalendarDays,
  CheckCircle,
  Loader2,
  MapPin,
  Phone,
  Plus,
  User,
  X,
} from 'lucide-react'
import { ApiError, fetchMutation } from '@/lib/api'
import CityAutocomplete from '@/components/CityAutocomplete'
import { FormField } from '@/components/FormField'
import CandidateWeeklyAvailabilityEditor from '@/components/CandidateWeeklyAvailabilityEditor'
import { createDefaultWeeklyAvailability } from '@/lib/candidate-availability'
import { CANDIDATE_PROFESSIONAL_TYPE_OPTIONS } from '@/lib/candidate-domain'
import {
  formatCPF,
  formatPhone,
  type CandidateApplicationData,
  type ValidationError,
  validateCandidateApplication,
} from '@/lib/validation'

const STEPS = [
  { key: 'professionalType', label: 'Área', icon: Briefcase },
  { key: 'fullName', label: 'Dados', icon: User },
  { key: 'contact', label: 'Contato', icon: Phone },
  { key: 'registration', label: 'Registro', icon: BadgeCheck },
  { key: 'location', label: 'Localização', icon: MapPin },
  { key: 'availability', label: 'Disponibilidade', icon: CalendarDays },
] as const

const INITIAL_FORM: CandidateApplicationData = {
  professionalType: '',
  fullName: '',
  cpf: '',
  phone: '',
  email: '',
  professionalRegistration: '',
  city: '',
  neighborhoods: [],
  weeklyAvailability: createDefaultWeeklyAvailability(),
}

const STEP_FIELDS: Record<number, string[]> = {
  0: ['professionalType'],
  1: ['fullName'],
  2: ['cpf', 'phone', 'email'],
  3: [],
  4: ['city', 'neighborhoods'],
  5: ['weeklyAvailability'],
}

const ALL_NEIGHBORHOODS_LABEL = 'Todos os bairros'

function NeighborhoodsInput({
  value,
  onChange,
  error,
  selectedCity,
}: {
  value: string[]
  onChange: (value: string[]) => void
  error?: string
  selectedCity?: string
}) {
  const [inputValue, setInputValue] = useState('')
  const allLabelNormalized = ALL_NEIGHBORHOODS_LABEL.toLocaleLowerCase('pt-BR')
  const hasAllNeighborhoods = value.some(
    (item) => item.toLocaleLowerCase('pt-BR') === allLabelNormalized
  )

  function addNeighborhood(rawValue: string) {
    const trimmed = rawValue.trim()
    if (!trimmed) return
    if (trimmed.toLocaleLowerCase('pt-BR') === allLabelNormalized) {
      onChange([ALL_NEIGHBORHOODS_LABEL])
      setInputValue('')
      return
    }

    if (hasAllNeighborhoods) {
      onChange([trimmed])
      setInputValue('')
      return
    }

    if (value.some((item) => item.toLocaleLowerCase('pt-BR') === trimmed.toLocaleLowerCase('pt-BR'))) {
      setInputValue('')
      return
    }
    onChange([...value, trimmed])
    setInputValue('')
  }

  function removeNeighborhood(label: string) {
    onChange(value.filter((item) => item !== label))
  }

  function selectAllNeighborhoods() {
    onChange([ALL_NEIGHBORHOODS_LABEL])
    setInputValue('')
  }

  function clearAllNeighborhoods() {
    onChange([])
    setInputValue('')
  }

  return (
    <div>
      <div className="rounded-2xl border border-slate-300 bg-white p-3 focus-within:border-teal-500 focus-within:ring-2 focus-within:ring-teal-500/20">
        <button
          type="button"
          onClick={selectAllNeighborhoods}
          className={`w-full rounded-xl border px-3 py-3 text-left transition ${
            hasAllNeighborhoods
              ? 'border-teal-300 bg-teal-50'
              : 'border-slate-200 bg-slate-50 hover:border-teal-200 hover:bg-teal-50/60'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-800">Atendo todos os bairros</p>
              <p className="mt-1 text-xs text-slate-600">
                {selectedCity?.trim()
                  ? `Abrange qualquer bairro em ${selectedCity.trim()}.`
                  : 'Abrange qualquer bairro da cidade selecionada.'}
              </p>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              hasAllNeighborhoods ? 'bg-teal-600 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'
            }`}>
              {hasAllNeighborhoods ? 'Selecionado' : 'Selecionar'}
            </span>
          </div>
        </button>

        {hasAllNeighborhoods ? (
          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3">
            <p className="text-sm font-medium text-emerald-800">
              Cobertura salva: <strong>Todos os bairros</strong>
            </p>
            <p className="mt-1 text-xs text-emerald-700">
              Se quiser definir bairros específicos, use o botão abaixo.
            </p>
            <button
              type="button"
              onClick={clearAllNeighborhoods}
              className="mt-2 inline-flex items-center rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 transition hover:bg-emerald-100"
            >
              Escolher bairros específicos
            </button>
          </div>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap gap-2">
              {value.map((item) => (
                <span
                  key={item}
                  className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-700"
                >
                  {item}
                  <button
                    type="button"
                    onClick={() => removeNeighborhood(item)}
                    className="rounded-full p-0.5 text-teal-500 transition hover:bg-teal-100 hover:text-teal-700"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={inputValue}
                onChange={(event) => setInputValue(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ',') {
                    event.preventDefault()
                    addNeighborhood(inputValue)
                  }
                }}
                placeholder="Digite um bairro e pressione Enter"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
              />
              <button
                type="button"
                onClick={() => addNeighborhood(inputValue)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800 sm:w-auto"
              >
                <Plus className="h-4 w-4" />
                Adicionar
              </button>
            </div>
          </>
        )}
      </div>

      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  )
}

export default function TrabalheConoscoPage() {
  const [step, setStep] = useState(0)
  const [form, setForm] = useState<CandidateApplicationData>(INITIAL_FORM)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [formError, setFormError] = useState('')

  const progress = ((step + 1) / STEPS.length) * 100

  function setField<K extends keyof CandidateApplicationData>(
    field: K,
    value: CandidateApplicationData[K]
  ) {
    setForm((current) => ({ ...current, [field]: value }))
    setErrors((current) => {
      const next = { ...current }
      delete next[field]
      return next
    })
    setFormError('')
  }

  function validateStep(stepIndex: number) {
    const validationErrors = validateCandidateApplication(form)
    const relevantFields = new Set(STEP_FIELDS[stepIndex] || [])
    const nextErrors = validationErrors
      .filter((error) => relevantFields.has(error.field))
      .reduce<Record<string, string>>((accumulator, error: ValidationError) => {
        if (!accumulator[error.field]) {
          accumulator[error.field] = error.message
        }
        return accumulator
      }, {})

    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  function goNext() {
    if (!validateStep(step)) return
    setStep((current) => Math.min(current + 1, STEPS.length - 1))
  }

  function goBack() {
    setStep((current) => Math.max(current - 1, 0))
  }

  async function handleSubmit() {
    if (!validateStep(step)) return

    setSubmitting(true)
    setFormError('')

    try {
      await fetchMutation('/api/candidates', 'POST', form)
      setSubmitted(true)
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.message)
      } else {
        setFormError('Não foi possível enviar sua candidatura agora. Tente novamente em instantes.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (submitted) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-teal-50 px-4 py-12">
        <div className="mx-auto max-w-2xl rounded-3xl border border-emerald-100 bg-white p-8 text-center shadow-xl sm:p-12">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100">
            <CheckCircle className="h-8 w-8 text-emerald-600" />
          </div>
          <h1 className="mt-6 font-[family-name:var(--font-poppins)] text-3xl font-bold text-slate-800">
            Candidatura enviada
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-600">
            Seu cadastro entrou no nosso banco de talentos com status inicial <strong>NOVO</strong>.
            Você ainda não virou profissional ativo, não ganhou login e não entra nos fluxos operacionais nesta fase.
          </p>
          <div className="mt-8 rounded-2xl bg-slate-50 p-5 text-left">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
              Próximos passos
            </h2>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li>Seu perfil ficará disponível para análise administrativa.</li>
              <li>Se o seu perfil avançar, você poderá receber um link individual do quiz de avaliação.</li>
              <li>Se houver avanço, o contato será feito pelos canais informados na candidatura.</li>
            </ul>
          </div>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700"
            >
              Voltar ao site
            </Link>
            <button
              type="button"
              onClick={() => {
                setForm(INITIAL_FORM)
                setStep(0)
                setSubmitted(false)
              }}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-300 px-6 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Enviar outra candidatura
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-teal-50">
      <header className="border-b border-white/70 bg-white/80 backdrop-blur-sm">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-700 transition hover:text-emerald-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar ao site
          </Link>
          <span className="text-sm font-medium text-slate-500">Banco de Talentos</span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="mb-8 rounded-3xl bg-gradient-to-r from-teal-900 via-emerald-900 to-teal-800 px-6 py-8 text-white shadow-xl sm:px-8">
          <span className="inline-flex rounded-full bg-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-emerald-100">
            Trabalhe conosco
          </span>
          <h1 className="mt-4 font-[family-name:var(--font-poppins)] text-3xl font-bold sm:text-4xl">
            Entre para o nosso banco de talentos
          </h1>
        </div>

        <nav className="mb-6 flex flex-wrap items-center justify-center gap-2">
          {STEPS.map((item, index) => {
            const Icon = item.icon
            const active = index === step
            const done = index < step

            return (
              <button
                key={item.key}
                type="button"
                disabled={index > step}
                onClick={() => done && setStep(index)}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-teal-600 text-white shadow-md'
                    : done
                      ? 'bg-teal-100 text-teal-700 hover:bg-teal-200'
                      : 'bg-white text-slate-400 ring-1 ring-slate-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            )
          })}
        </nav>

        <div className="mb-6 flex items-center gap-4">
          <div className="flex-1 overflow-hidden rounded-full bg-white shadow-inner ring-1 ring-slate-200">
            <div
              className="h-2 rounded-full bg-gradient-to-r from-teal-500 to-emerald-500 transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="text-sm font-medium text-slate-500">
            {step + 1} de {STEPS.length}
          </span>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          {formError && (
            <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {formError}
            </div>
          )}

          {step === 0 && (
            <div className="space-y-6">
              <div>
                <h2 className="font-[family-name:var(--font-poppins)] text-2xl font-bold text-slate-800">
                  Qual é a sua área de atuação?
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Escolha a opção que melhor representa o seu perfil atual.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {CANDIDATE_PROFESSIONAL_TYPE_OPTIONS.map((option) => {
                  const selected = form.professionalType === option.value

                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setField('professionalType', option.value)}
                      className={`rounded-2xl border-2 p-5 text-left transition ${
                        selected
                          ? 'border-teal-500 bg-teal-50 shadow-sm'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <Briefcase className={`h-5 w-5 ${selected ? 'text-teal-600' : 'text-slate-400'}`} />
                        {selected && <CheckCircle className="h-5 w-5 text-teal-600" />}
                      </div>
                      <p className={`mt-4 text-base font-semibold ${selected ? 'text-teal-800' : 'text-slate-800'}`}>
                        {option.label}
                      </p>
                    </button>
                  )
                })}
              </div>

              {errors.professionalType && (
                <p className="text-sm text-red-600">{errors.professionalType}</p>
              )}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-6">
              <div>
                <h2 className="font-[family-name:var(--font-poppins)] text-2xl font-bold text-slate-800">
                  Dados pessoais
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Precisamos do seu nome completo exatamente como você usa profissionalmente.
                </p>
              </div>

              <FormField label="Nome completo" required error={errors.fullName}>
                <input
                  type="text"
                  value={form.fullName}
                  onChange={(event) => setField('fullName', event.target.value)}
                  placeholder="Digite seu nome completo"
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
              </FormField>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-6">
              <div>
                <h2 className="font-[family-name:var(--font-poppins)] text-2xl font-bold text-slate-800">
                  Como podemos falar com você?
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Esses dados serão usados para contato administrativo, se o perfil seguir no processo.
                </p>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <FormField label="CPF" required error={errors.cpf}>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={form.cpf}
                    onChange={(event) => setField('cpf', formatCPF(event.target.value))}
                    placeholder="000.000.000-00"
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  />
                </FormField>

                <FormField label="Telefone" required error={errors.phone}>
                  <input
                    type="text"
                    inputMode="tel"
                    value={form.phone}
                    onChange={(event) => setField('phone', formatPhone(event.target.value))}
                    placeholder="(00) 00000-0000"
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  />
                </FormField>
              </div>

              <FormField label="Email" required error={errors.email}>
                <input
                  type="email"
                  value={form.email}
                  onChange={(event) => setField('email', event.target.value)}
                  placeholder="voce@exemplo.com"
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
              </FormField>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6">
              <div>
                <h2 className="font-[family-name:var(--font-poppins)] text-2xl font-bold text-slate-800">
                  Registro profissional
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Campo opcional nesta fase. Se você tiver COREN ou outro registro, já pode informar.
                </p>
              </div>

              <FormField label="Registro profissional">
                <input
                  type="text"
                  value={form.professionalRegistration || ''}
                  onChange={(event) => setField('professionalRegistration', event.target.value)}
                  placeholder="Ex.: COREN 123456"
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
                />
              </FormField>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-6">
              <div>
                <h2 className="font-[family-name:var(--font-poppins)] text-2xl font-bold text-slate-800">
                  Onde você atende?
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Informe sua cidade principal e os bairros em que você tem interesse de atuar.
                </p>
              </div>

              <FormField label="Cidade" required error={errors.city}>
                <CityAutocomplete
                  value={form.city}
                  onChange={(value) => setField('city', value)}
                  placeholder="Busque a cidade no formato Município - UF"
                />
              </FormField>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Bairros de interesse <span className="text-red-500">*</span>
                </label>
                <NeighborhoodsInput
                  value={form.neighborhoods}
                  onChange={(value) => setField('neighborhoods', value)}
                  error={errors.neighborhoods}
                  selectedCity={form.city}
                />
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-6">
              <div>
                <h2 className="font-[family-name:var(--font-poppins)] text-2xl font-bold text-slate-800">
                  Disponibilidade semanal
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Informe sua disponibilidade em períodos contínuos (dia/hora de início até dia/hora de fim).
                  Assim fica mais simples preencher e a agenda já é convertida para o match da alocação.
                </p>
              </div>

              <CandidateWeeklyAvailabilityEditor
                value={form.weeklyAvailability}
                onChange={(value) => setField('weeklyAvailability', value)}
              />

              {errors.weeklyAvailability && (
                <p className="text-sm text-red-600">{errors.weeklyAvailability}</p>
              )}
            </div>
          )}

          <div className="mt-8 flex flex-col-reverse gap-3 border-t border-slate-100 pt-6 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={goBack}
              disabled={step === 0}
              className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ArrowLeft className="h-4 w-4" />
              Voltar
            </button>

            {step < STEPS.length - 1 ? (
              <button
                type="button"
                onClick={goNext}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-teal-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-teal-700"
              >
                Continuar
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Enviando candidatura...
                  </>
                ) : (
                  <>
                    Enviar candidatura
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
