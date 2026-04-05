'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  Users, User, Stethoscope, Home, Calendar,
  Heart, UserCheck, Wifi, Building2,
  ChevronLeft, ChevronRight, Phone, Check,
  ArrowRight, Loader2, AlertCircle, CheckCircle,
} from 'lucide-react'
import { fetchMutation, ApiError } from '@/lib/api'
import CityAutocomplete from '@/components/CityAutocomplete'
import {
  validatePhone, validateCPF, formatPhone, formatCPF,
  type LeadRequestData, type ValidationError,
} from '@/lib/validation'

// ═══════════════════════════════════════════════════════════════
// CONFIG
// ═══════════════════════════════════════════════════════════════

const WHATSAPP_NUMBER = '5545999999999'

const STEPS = [
  { key: 'relationship', label: 'Relação', icon: Users },
  { key: 'contact', label: 'Seus\nDados', icon: User },
  { key: 'patient', label: 'Paciente', icon: Stethoscope },
  { key: 'care', label: 'Cuidado', icon: Home },
  { key: 'details', label: 'Detalhes', icon: Calendar },
] as const

const RELATIONSHIPS = [
  { value: 'parente', label: 'Sou parente', icon: Heart },
  { value: 'proprio', label: 'Eu preciso dos cuidados', icon: User },
  { value: 'amigo', label: 'Sou amigo/conhecido', icon: Wifi },
  { value: 'poder_publico', label: 'Poder público', icon: Building2 },
] as const

const CONDITIONS = [
  { value: 'locomotion', label: 'Idoso com dificuldade de locomoção' },
  { value: 'post_op', label: 'Pós-operatório' },
  { value: 'chronic', label: 'Doença crônica (diabetes, hipertensão, etc)' },
  { value: 'dementia', label: 'Demência / Alzheimer' },
  { value: 'bedridden', label: 'Acamado' },
  { value: 'other', label: 'Outro' },
] as const

const CARE_TYPES = [
  { value: 'domiciliar', label: 'Cuidado Domiciliar (Home Care)', icon: Home },
  { value: 'hospitalar', label: 'Acompanhamento Hospitalar', icon: Building2 },
] as const

const PERIODS = [
  { value: '6h', label: '6 horas (meio período)' },
  { value: '12h', label: '12 horas (período integral)' },
  { value: '24h', label: '24 horas (cuidado contínuo)' },
  { value: 'outro', label: 'Outro (especificar)' },
] as const

const URGENCIES = [
  { value: 'normal', label: 'Normal — tenho tempo para organizar', color: 'bg-emerald-400' },
  { value: 'alta', label: 'Alta — preciso em poucos dias', color: 'bg-amber-400' },
  { value: 'urgente', label: 'Urgente — preciso nas próximas 24h', color: 'bg-red-400' },
] as const

// ═══════════════════════════════════════════════════════════════
// FORM STATE
// ═══════════════════════════════════════════════════════════════

const INITIAL_FORM: LeadRequestData = {
  relationship: '',
  isUrgent: false,
  requesterName: '',
  requesterPhone: '',
  requesterEmail: '',
  requesterCpf: '',
  patientCity: '',
  patientAge: '',
  healthCondition: '',
  careType: '',
  desiredPeriod: '',
  customPeriod: '',
  urgency: '',
  notes: '',
}

// ═══════════════════════════════════════════════════════════════
// PAGE COMPONENT
// ═══════════════════════════════════════════════════════════════

export default function OrcamentoPage() {
  const [step, setStep] = useState(0)
  const [form, setForm] = useState<LeadRequestData>({ ...INITIAL_FORM })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  // ─── Helpers ───
  function set<K extends keyof LeadRequestData>(field: K, value: LeadRequestData[K]) {
    setForm((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => {
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  function fieldError(field: string) {
    return errors[field]
  }

  // ─── Step validation ───
  function validateStep(s: number): boolean {
    const errs: Record<string, string> = {}

    if (s === 0) {
      if (!form.relationship) errs.relationship = 'Selecione uma opção'
    }
    if (s === 1) {
      if (!form.requesterName?.trim()) errs.requesterName = 'Nome é obrigatório'
      else if (form.requesterName.trim().length < 3) errs.requesterName = 'Nome deve ter pelo menos 3 caracteres'
      if (!form.requesterPhone?.trim()) errs.requesterPhone = 'Telefone é obrigatório'
      else if (!validatePhone(form.requesterPhone)) errs.requesterPhone = 'Telefone inválido'
      if (form.requesterEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.requesterEmail)) errs.requesterEmail = 'Email inválido'
      if (form.requesterCpf && !validateCPF(form.requesterCpf)) errs.requesterCpf = 'CPF inválido'
    }
    if (s === 2) {
      if (!form.patientCity?.trim()) errs.patientCity = 'Cidade é obrigatória'
      if (form.patientAge != null && form.patientAge !== '') {
        const age = Number(form.patientAge)
        if (isNaN(age) || age < 0 || age > 150) errs.patientAge = 'Idade inválida'
      }
    }
    if (s === 3) {
      if (!form.healthCondition) errs.healthCondition = 'Selecione a condição de saúde'
      if (!form.careType) errs.careType = 'Selecione o tipo de cuidado'
    }
    if (s === 4) {
      if (!form.desiredPeriod) errs.desiredPeriod = 'Selecione o período'
      if (form.desiredPeriod === 'outro' && !form.customPeriod?.trim()) errs.customPeriod = 'Especifique o período'
      if (!form.urgency) errs.urgency = 'Selecione a urgência'
    }

    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  function goNext() {
    if (validateStep(step)) {
      setStep((s) => Math.min(s + 1, STEPS.length - 1))
    }
  }

  function goBack() {
    setStep((s) => Math.max(s - 1, 0))
  }

  // ─── Urgent shortcut ───
  function handleUrgent() {
    set('isUrgent', true)
    set('relationship', form.relationship || 'parente')
    setStep(1) // Pula para dados de contato
  }

  // ─── Submit ───
  async function handleSubmit() {
    if (!validateStep(step)) return

    setSubmitting(true)
    try {
      await fetchMutation('/api/leads', 'POST', {
        ...form,
        patientAge: form.patientAge ? Number(form.patientAge) : undefined,
      })
      setSubmitted(true)
    } catch (err) {
      if (err instanceof ApiError && (err as any).status === 400) {
        setErrors({ _form: 'Por favor, verifique os campos e tente novamente.' })
      } else {
        setErrors({ _form: 'Erro ao enviar. Tente novamente ou entre em contato pelo WhatsApp.' })
      }
    } finally {
      setSubmitting(false)
    }
  }

  // ─── Success screen ───
  if (submitted) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-teal-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-lg p-8 text-center animate-fadeInUp">
          <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle className="w-8 h-8 text-emerald-600" />
          </div>
          <h1 className="text-2xl font-bold text-slate-800 mb-3" style={{ fontFamily: 'var(--font-poppins)' }}>
            Solicitação Enviada!
          </h1>
          <p className="text-slate-600 mb-6">
            Recebemos seu pedido de orçamento. Nossa equipe entrará em contato
            pelo WhatsApp em até <strong>2 horas</strong> (horário comercial).
          </p>
          {form.isUrgent && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-6 text-sm text-red-700">
              <strong>Urgente:</strong> Priorizamos sua solicitação. Retorno em até 30 minutos.
            </div>
          )}
          <div className="space-y-3">
            <a
              href={`https://wa.me/${WHATSAPP_NUMBER}?text=Olá! Acabei de enviar uma solicitação de orçamento pelo site. Meu nome é ${encodeURIComponent(form.requesterName)}.`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 w-full bg-emerald-600 text-white rounded-lg px-6 py-3 font-semibold hover:bg-emerald-700 transition-colors"
            >
              <Phone className="w-4 h-4" />
              Falar pelo WhatsApp agora
            </a>
            <Link
              href="/"
              className="block text-sm text-slate-500 hover:text-slate-700 transition-colors"
            >
              ← Voltar ao site
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // ─── Progress ───
  const progress = ((step + 1) / STEPS.length) * 100

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-teal-50">
      {/* Header */}
      <header className="bg-white/80 backdrop-blur-sm border-b border-slate-100">
        <div className="max-w-3xl mx-auto px-4 py-4 flex items-center justify-between">
          <Link href="/" className="text-lg font-bold text-emerald-700" style={{ fontFamily: 'var(--font-poppins)' }}>
            Mãos Amigas
          </Link>
          <span className="text-sm text-slate-500">Orçamento Gratuito</span>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6">
        {/* Step indicator */}
        <nav className="flex items-center justify-center gap-1 sm:gap-2 mb-6">
          {STEPS.map((s, i) => {
            const Icon = s.icon
            const isActive = i === step
            const isDone = i < step
            return (
              <div key={s.key} className="flex items-center">
                <button
                  onClick={() => i < step && setStep(i)}
                  disabled={i > step}
                  className={`flex flex-col items-center gap-1 px-2 sm:px-4 py-2 rounded-full text-xs sm:text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-teal-600 text-white shadow-md'
                      : isDone
                        ? 'bg-teal-100 text-teal-700 hover:bg-teal-200 cursor-pointer'
                        : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="hidden sm:block whitespace-pre-line text-center leading-tight">{s.label}</span>
                </button>
                {i < STEPS.length - 1 && (
                  <div className={`w-4 sm:w-8 h-0.5 mx-1 ${i < step ? 'bg-teal-400' : 'bg-slate-200'}`} />
                )}
              </div>
            )
          })}
        </nav>

        {/* Progress bar */}
        <div className="flex items-center gap-3 mb-6">
          <div className="flex items-center gap-2 text-sm text-slate-600">
            {(() => { const Icon = STEPS[step].icon; return <Icon className="w-4 h-4 text-teal-600" /> })()}
            <span>{STEPS[step].label.replace('\n', ' ')}</span>
          </div>
          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-teal-500 to-emerald-500 rounded-full transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="text-sm text-slate-500">{step + 1} de {STEPS.length}</span>
        </div>

        {/* Form card */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-100 p-6 sm:p-8">

          {/* Global error */}
          {errors._form && (
            <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg p-3 mb-6 text-sm text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {errors._form}
            </div>
          )}

          {/* ═══ Step 0: Relação ═══ */}
          {step === 0 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-slate-800" style={{ fontFamily: 'var(--font-poppins)' }}>
                  Qual a sua relação com a pessoa que precisa de cuidados?
                </h2>
                <p className="text-slate-500 mt-1">Isso nos ajuda a direcionar melhor o atendimento.</p>
              </div>

              <div className="space-y-3">
                {RELATIONSHIPS.map((r) => {
                  const Icon = r.icon
                  const selected = form.relationship === r.value
                  return (
                    <button
                      key={r.value}
                      onClick={() => set('relationship', r.value)}
                      className={`w-full flex items-center gap-4 p-4 rounded-xl border-2 text-left transition-all ${
                        selected
                          ? 'border-teal-500 bg-teal-50 shadow-sm'
                          : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className={`w-5 h-5 ${selected ? 'text-teal-600' : 'text-slate-400'}`} />
                      <span className={`font-medium ${selected ? 'text-teal-800' : 'text-slate-700'}`}>{r.label}</span>
                    </button>
                  )
                })}
              </div>
              {fieldError('relationship') && (
                <p className="text-sm text-red-600">{fieldError('relationship')}</p>
              )}

              {/* Urgent shortcut */}
              <div className="relative">
                <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-slate-200" /></div>
                <div className="relative flex justify-center"><span className="bg-white px-4 text-sm text-slate-400">ou</span></div>
              </div>

              <button
                onClick={handleUrgent}
                className="w-full flex items-center gap-4 p-4 rounded-xl border-2 border-red-200 bg-red-50 hover:border-red-300 hover:bg-red-100 transition-all text-left"
              >
                <Phone className="w-5 h-5 text-red-500" />
                <div className="flex-1">
                  <p className="font-bold text-red-700">Preciso URGENTE!</p>
                  <p className="text-sm text-red-500">Pule as etapas — informe seu telefone e ligamos para você</p>
                </div>
                <ArrowRight className="w-4 h-4 text-red-400" />
              </button>
            </div>
          )}

          {/* ═══ Step 1: Dados do Solicitante ═══ */}
          {step === 1 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-slate-800" style={{ fontFamily: 'var(--font-poppins)' }}>
                  Seus Dados de Contato
                </h2>
                <p className="text-slate-500 mt-1">Para que possamos entrar em contato com você.</p>
              </div>

              <div className="space-y-4">
                <InputField
                  label="Nome Completo"
                  required
                  value={form.requesterName}
                  onChange={(v) => set('requesterName', v)}
                  placeholder="Seu nome completo"
                  error={fieldError('requesterName')}
                />
                <InputField
                  label="Telefone (WhatsApp)"
                  required
                  value={form.requesterPhone}
                  onChange={(v) => set('requesterPhone', formatPhone(v))}
                  placeholder="(45) 99999-9999"
                  type="tel"
                  error={fieldError('requesterPhone')}
                />
                <InputField
                  label="Email"
                  optional
                  value={form.requesterEmail || ''}
                  onChange={(v) => set('requesterEmail', v)}
                  placeholder="seu@email.com"
                  type="email"
                  error={fieldError('requesterEmail')}
                />
                <InputField
                  label="CPF"
                  optional
                  value={form.requesterCpf || ''}
                  onChange={(v) => set('requesterCpf', formatCPF(v))}
                  placeholder="000.000.000-00"
                  error={fieldError('requesterCpf')}
                />
              </div>
            </div>
          )}

          {/* ═══ Step 2: Paciente ═══ */}
          {step === 2 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-slate-800" style={{ fontFamily: 'var(--font-poppins)' }}>
                  Informações do Paciente
                </h2>
                <p className="text-slate-500 mt-1">Dados sobre a pessoa que receberá os cuidados.</p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">
                    Cidade <span className="text-red-500"> *</span>
                  </label>
                  <CityAutocomplete
                    value={form.patientCity}
                    onChange={(value) => set('patientCity', value)}
                    placeholder="Digite a cidade do paciente no padrão Cidade - UF"
                  />
                  {fieldError('patientCity') && <p className="text-sm text-red-600 mt-1">{fieldError('patientCity')}</p>}
                </div>
                <InputField
                  label="Idade do paciente"
                  optional
                  value={form.patientAge?.toString() || ''}
                  onChange={(v) => set('patientAge', v)}
                  placeholder="Ex: 75"
                  type="number"
                  error={fieldError('patientAge')}
                />
              </div>
            </div>
          )}

          {/* ═══ Step 3: Cuidado ═══ */}
          {step === 3 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-slate-800" style={{ fontFamily: 'var(--font-poppins)' }}>
                  Necessidade de Cuidado
                </h2>
                <p className="text-slate-500 mt-1">Qual a condição do paciente e o tipo de cuidado necessário.</p>
              </div>

              {/* Condição de saúde */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-3">
                  Condição de saúde <span className="text-red-500">*</span>
                </label>
                <div className="space-y-2">
                  {CONDITIONS.map((c) => {
                    const selected = form.healthCondition === c.value
                    return (
                      <button
                        key={c.value}
                        onClick={() => set('healthCondition', c.value)}
                        className={`w-full flex items-center gap-3 p-3 rounded-xl border-2 text-left transition-all text-sm ${
                          selected
                            ? 'border-teal-500 bg-teal-50'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          selected ? 'border-teal-500' : 'border-slate-300'
                        }`}>
                          {selected && <div className="w-2 h-2 rounded-full bg-teal-500" />}
                        </div>
                        <span className={selected ? 'text-teal-800 font-medium' : 'text-slate-700'}>{c.label}</span>
                      </button>
                    )
                  })}
                </div>
                {fieldError('healthCondition') && (
                  <p className="text-sm text-red-600 mt-1">{fieldError('healthCondition')}</p>
                )}
              </div>

              {/* Tipo de cuidado */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-3">
                  Tipo de cuidado <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {CARE_TYPES.map((ct) => {
                    const Icon = ct.icon
                    const selected = form.careType === ct.value
                    return (
                      <button
                        key={ct.value}
                        onClick={() => set('careType', ct.value)}
                        className={`flex items-center gap-3 p-4 rounded-xl border-2 text-left transition-all ${
                          selected
                            ? 'border-teal-500 bg-teal-50'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <Icon className={`w-5 h-5 shrink-0 ${selected ? 'text-teal-600' : 'text-slate-400'}`} />
                        <span className={`text-sm font-medium ${selected ? 'text-teal-800' : 'text-slate-700'}`}>{ct.label}</span>
                      </button>
                    )
                  })}
                </div>
                {fieldError('careType') && (
                  <p className="text-sm text-red-600 mt-1">{fieldError('careType')}</p>
                )}
              </div>
            </div>
          )}

          {/* ═══ Step 4: Detalhes ═══ */}
          {step === 4 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-xl font-bold text-slate-800" style={{ fontFamily: 'var(--font-poppins)' }}>
                  Detalhes do Atendimento
                </h2>
                <p className="text-slate-500 mt-1">Informe o período desejado e a urgência.</p>
              </div>

              {/* Período */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-3">
                  Período desejado <span className="text-red-500">*</span>
                </label>
                <div className="space-y-2">
                  {PERIODS.map((p) => {
                    const selected = form.desiredPeriod === p.value
                    return (
                      <button
                        key={p.value}
                        onClick={() => set('desiredPeriod', p.value)}
                        className={`w-full flex items-center gap-3 p-3 rounded-xl border-2 text-left transition-all text-sm ${
                          selected
                            ? 'border-teal-500 bg-teal-50'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          selected ? 'border-teal-500' : 'border-slate-300'
                        }`}>
                          {selected && <div className="w-2 h-2 rounded-full bg-teal-500" />}
                        </div>
                        <span className={selected ? 'text-teal-800 font-medium' : 'text-slate-700'}>{p.label}</span>
                      </button>
                    )
                  })}
                </div>
                {fieldError('desiredPeriod') && (
                  <p className="text-sm text-red-600 mt-1">{fieldError('desiredPeriod')}</p>
                )}
              </div>

              {/* Campo customizado (se "outro") */}
              {form.desiredPeriod === 'outro' && (
                <InputField
                  label="Especifique o período desejado"
                  required
                  value={form.customPeriod || ''}
                  onChange={(v) => set('customPeriod', v)}
                  placeholder="Ex: banho, troca de curativo, etc"
                  error={fieldError('customPeriod')}
                />
              )}

              {/* Urgência */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-3">
                  Urgência <span className="text-red-500">*</span>
                </label>
                <div className="space-y-2">
                  {URGENCIES.map((u) => {
                    const selected = form.urgency === u.value
                    return (
                      <button
                        key={u.value}
                        onClick={() => set('urgency', u.value)}
                        className={`w-full flex items-center gap-3 p-3 rounded-xl border-2 text-left transition-all text-sm ${
                          selected
                            ? 'border-teal-500 bg-teal-50'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className={`w-3 h-3 rounded-full ${u.color} shrink-0`} />
                        <span className={selected ? 'text-teal-800 font-medium' : 'text-slate-700'}>{u.label}</span>
                      </button>
                    )
                  })}
                </div>
                {fieldError('urgency') && (
                  <p className="text-sm text-red-600 mt-1">{fieldError('urgency')}</p>
                )}
              </div>

              {/* Observações */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">
                  Observações adicionais <span className="text-slate-400 font-normal">(opcional)</span>
                </label>
                <textarea
                  value={form.notes || ''}
                  onChange={(e) => set('notes', e.target.value)}
                  placeholder="Conte-nos mais detalhes sobre suas necessidades específicas..."
                  rows={4}
                  className="w-full rounded-xl border-2 border-slate-200 px-4 py-3 text-sm text-slate-700 placeholder:text-slate-400 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 outline-none transition-all resize-none"
                />
              </div>
            </div>
          )}

          {/* ═══ Navigation ═══ */}
          <div className="flex items-center justify-between mt-8 pt-6 border-t border-slate-100">
            {step > 0 ? (
              <button
                onClick={goBack}
                className="flex items-center gap-2 text-sm text-slate-600 hover:text-slate-800 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
                Voltar
              </button>
            ) : (
              <Link href="/" className="flex items-center gap-2 text-sm text-slate-600 hover:text-slate-800 transition-colors">
                <ChevronLeft className="w-4 h-4" />
                Voltar ao site
              </Link>
            )}

            {step < STEPS.length - 1 ? (
              <button
                onClick={goNext}
                className="flex items-center gap-2 bg-teal-600 text-white rounded-xl px-6 py-3 text-sm font-semibold hover:bg-teal-700 transition-colors shadow-sm"
              >
                Próximo
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                onClick={handleSubmit}
                disabled={submitting}
                className="flex items-center gap-2 bg-emerald-700 text-white rounded-xl px-6 py-3 text-sm font-semibold hover:bg-emerald-800 transition-colors shadow-sm disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Enviando...
                  </>
                ) : (
                  <>
                    Enviar Solicitação
                    <Check className="w-4 h-4" />
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* WhatsApp alternative */}
        <p className="text-center text-sm text-slate-500 mt-6">
          Prefere atendimento imediato?{' '}
          <a
            href={`https://wa.me/${WHATSAPP_NUMBER}?text=Olá! Gostaria de solicitar um orçamento.`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-emerald-600 font-medium hover:underline"
          >
            Fale pelo WhatsApp
          </a>
        </p>
      </main>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════
// INPUT FIELD COMPONENT (local — reutiliza padrão visual)
// ═══════════════════════════════════════════════════════════════

function InputField({
  label, required, optional, value, onChange, placeholder, type = 'text', error,
}: {
  label: string
  required?: boolean
  optional?: boolean
  value: string
  onChange: (v: string) => void
  placeholder?: string
  type?: string
  error?: string
}) {
  return (
    <div>
      <label className="block text-sm font-semibold text-slate-700 mb-1">
        {label}
        {required && <span className="text-red-500"> *</span>}
        {optional && <span className="text-slate-400 font-normal"> (opcional)</span>}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`w-full rounded-xl border-2 px-4 py-3 text-sm text-slate-700 placeholder:text-slate-400 outline-none transition-all ${
          error
            ? 'border-red-300 focus:border-red-500 focus:ring-2 focus:ring-red-500/20'
            : 'border-slate-200 focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20'
        }`}
      />
      {error && <p className="text-sm text-red-600 mt-1">{error}</p>}
    </div>
  )
}
