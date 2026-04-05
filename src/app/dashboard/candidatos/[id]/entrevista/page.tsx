'use client'

import Link from 'next/link'
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import {
  ArrowLeft,
  Briefcase,
  Loader2,
  MapPin,
  Save,
  ShieldAlert,
  UserRound,
} from 'lucide-react'
import { ApiError, fetchJson, fetchMutation } from '@/lib/api'
import { useToast } from '@/components/Toast'
import CandidateWeeklyAvailabilityEditor from '@/components/CandidateWeeklyAvailabilityEditor'
import CityMultiSelect from '@/components/CityMultiSelect'
import WeeklyTimeSlotsEditor, { type WeeklyTimeSlot } from '@/components/WeeklyTimeSlotsEditor'
import UnavailableDatesEditor from '@/components/UnavailableDatesEditor'
import { parseAssignedCityValues } from '@/lib/city-utils'
import {
  CANDIDATE_PROFESSIONAL_TYPE_LABELS,
  CANDIDATE_STATUS_COLORS,
  CANDIDATE_STATUS_LABELS,
  type SerializedCandidate,
} from '@/lib/candidate-domain'
import {
  createDefaultWeeklyAvailability,
  type CandidateAvailabilityDay,
} from '@/lib/candidate-availability'
import {
  defaultCandidateInterviewData,
  INTERVIEW_COMFORT_OPTIONS,
  INTERVIEW_DRIVER_LICENSE_OPTIONS,
  INTERVIEW_MEI_STATUS_OPTIONS,
  INTERVIEW_RATE_OPINION_OPTIONS,
  INTERVIEW_SHIFT_OPTIONS,
  INTERVIEW_SITUATION_OPTIONS,
  INTERVIEW_SOCIAL_SECURITY_OPTIONS,
  INTERVIEW_TRANSPORT_OPTIONS,
  getCandidateInterviewFormalizationErrors,
  mergeCandidateInterviewData,
  type CandidateInterviewData,
} from '@/lib/candidate-interview'

interface Candidate extends SerializedCandidate {
  id: number
  status: string
  professionalRegistration: string | null
  interviewDate: string | null
  interviewNotes: string | null
  interviewData: CandidateInterviewData
}

function inputClass() {
  return 'w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500'
}

function textareaClass() {
  return `${inputClass()} min-h-[96px]`
}

function selectClass() {
  return inputClass()
}

function SectionCard({
  index,
  title,
  description,
  children,
}: {
  index: string
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="mb-5 flex items-start gap-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-sm font-bold text-teal-700">
          {index}
        </div>
        <div>
          <h2 className="text-xl font-semibold text-slate-800">{title}</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-500">{description}</p>
        </div>
      </div>
      <div className="space-y-5">{children}</div>
    </section>
  )
}

function Field({
  label,
  hint,
  children,
  className = '',
}: {
  label: string
  hint?: string
  children: ReactNode
  className?: string
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-slate-500">{hint}</span> : null}
    </label>
  )
}

function BooleanField({
  label,
  value,
  onChange,
  hint,
}: {
  label: string
  value: boolean | null
  onChange: (value: boolean | null) => void
  hint?: string
}) {
  return (
    <Field label={label} hint={hint}>
      <select
        value={value === null ? '' : value ? 'true' : 'false'}
        onChange={(event) => {
          if (event.target.value === '') onChange(null)
          else onChange(event.target.value === 'true')
        }}
        className={selectClass()}
      >
        <option value="">Nao informado</option>
        <option value="true">Sim</option>
        <option value="false">Nao</option>
      </select>
    </Field>
  )
}

function TogglePill({
  active,
  label,
  onClick,
}: {
  active: boolean
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-2 text-sm font-medium transition ${
        active
          ? 'bg-teal-600 text-white shadow-sm'
          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
      }`}
    >
      {label}
    </button>
  )
}

function parseInterviewAcceptedCities(raw: string) {
  return parseAssignedCityValues(
    raw
      .split(/[\n,;]+/)
      .map((item) => item.trim())
      .filter(Boolean)
  )
}

export default function CandidateInterviewPage() {
  const { data: session, status } = useSession()
  const params = useParams<{ id: string }>()
  const candidateId = Number(params.id)
  const { showToast } = useToast()

  const [candidate, setCandidate] = useState<Candidate | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const [fullName, setFullName] = useState('')
  const [cpf, setCpf] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [professionalRegistration, setProfessionalRegistration] = useState('')
  const [interviewDateValue, setInterviewDateValue] = useState('')
  const [interviewNotesValue, setInterviewNotesValue] = useState('')
  const [weeklyAvailability, setWeeklyAvailability] = useState<CandidateAvailabilityDay[]>(
    createDefaultWeeklyAvailability()
  )
  const [preferredHours, setPreferredHours] = useState<WeeklyTimeSlot[]>([])
  const [avoidHours, setAvoidHours] = useState<WeeklyTimeSlot[]>([])
  const [unavailableDates, setUnavailableDates] = useState<string[]>([])
  const [form, setForm] = useState<CandidateInterviewData>(defaultCandidateInterviewData)

  const hydrateCandidate = useCallback((data: Candidate) => {
    const mergedInterview = mergeCandidateInterviewData({
      ...data.interviewData,
      personal: {
        ...data.interviewData.personal,
        fullName: data.interviewData.personal.fullName || data.fullName || '',
        cpf: data.interviewData.personal.cpf || data.cpf || '',
        phone: data.interviewData.personal.phone || data.phone || '',
        email: data.interviewData.personal.email || data.email || '',
      },
      education: {
        ...data.interviewData.education,
        professionalRegistrationNumber:
          data.interviewData.education.professionalRegistrationNumber
          || data.professionalRegistration
          || '',
      },
    })

    setCandidate(data)
    setFullName(data.fullName || '')
    setCpf(data.cpf || '')
    setPhone(data.phone || '')
    setEmail(data.email || '')
    setProfessionalRegistration(data.professionalRegistration || '')
    setInterviewDateValue(
      data.interviewDate ? new Date(data.interviewDate).toISOString().slice(0, 16) : ''
    )
    setInterviewNotesValue(data.interviewNotes || '')
    setWeeklyAvailability(data.weeklyAvailability || createDefaultWeeklyAvailability())
    setPreferredHours(data.preferredHours || [])
    setAvoidHours(data.avoidHours || [])
    setUnavailableDates(data.unavailableDates || [])
    setForm(mergedInterview)
  }, [])

  const loadCandidate = useCallback(async () => {
    if (!Number.isInteger(candidateId) || candidateId <= 0) {
      setError('ID de candidato invalido')
      setLoading(false)
      return
    }

    setLoading(true)
    setError('')

    try {
      const data = await fetchJson<Candidate>(`/api/candidates/${candidateId}`)
      hydrateCandidate(data)
    } catch (loadError: any) {
      setError(loadError.message || 'Erro ao carregar ficha de entrevista')
    } finally {
      setLoading(false)
    }
  }, [candidateId, hydrateCandidate])

  useEffect(() => {
    loadCandidate()
  }, [loadCandidate])

  function updateSection<K extends keyof CandidateInterviewData>(
    section: K,
    patch: Partial<CandidateInterviewData[K]>
  ) {
    setForm((current) => ({
      ...current,
      [section]: {
        ...current[section],
        ...patch,
      },
    }))
  }

  function toggleSituation(key: keyof CandidateInterviewData['experience']['attendedSituations']) {
    setForm((current) => ({
      ...current,
      experience: {
        ...current.experience,
        attendedSituations: {
          ...current.experience.attendedSituations,
          [key]: !current.experience.attendedSituations[key],
        },
      },
    }))
  }

  function toggleTransport(value: string) {
    setForm((current) => ({
      ...current,
      logistics: {
        ...current.logistics,
        transportModes: current.logistics.transportModes.includes(value)
          ? current.logistics.transportModes.filter((item) => item !== value)
          : [...current.logistics.transportModes, value],
      },
    }))
  }

  function toggleSocialSecurity(value: string) {
    setForm((current) => ({
      ...current,
      formalization: {
        ...current.formalization,
        socialSecurityStatuses: current.formalization.socialSecurityStatuses.includes(value)
          ? current.formalization.socialSecurityStatuses.filter((item) => item !== value)
          : [...current.formalization.socialSecurityStatuses, value],
      },
    }))
  }

  async function handleSave() {
    if (!candidate) return

    const payloadInterview = mergeCandidateInterviewData({
      ...form,
      personal: {
        ...form.personal,
        fullName,
        cpf,
        phone,
        email,
      },
      education: {
        ...form.education,
        professionalRegistrationNumber:
          form.education.professionalRegistrationNumber || professionalRegistration,
      },
    })

    const formalizationErrors = getCandidateInterviewFormalizationErrors(payloadInterview)
    if (formalizationErrors.length > 0) {
      showToast(formalizationErrors.join(' '), 'error')
      return
    }

    setSaving(true)

    try {
      const updated = await fetchMutation<Candidate>(`/api/candidates/${candidate.id}`, 'PUT', {
        fullName,
        cpf,
        phone,
        email,
        professionalRegistration,
        interviewDate: interviewDateValue,
        interviewNotes: interviewNotesValue,
        interviewData: payloadInterview,
        weeklyAvailability,
        preferredHours,
        avoidHours,
        unavailableDates,
      })

      hydrateCandidate(updated)
      showToast('Ficha de entrevista salva com sucesso', 'success')
    } catch (saveError) {
      if (saveError instanceof ApiError) {
        showToast(saveError.message, 'error')
      } else {
        showToast('Erro ao salvar ficha de entrevista', 'error')
      }
    } finally {
      setSaving(false)
    }
  }

  const selectedSituationCount = useMemo(
    () => Object.values(form.experience.attendedSituations).filter(Boolean).length,
    [form.experience.attendedSituations]
  )

  const acceptedCities = useMemo(
    () => parseInterviewAcceptedCities(form.logistics.acceptedCities),
    [form.logistics.acceptedCities]
  )

  if (status === 'loading') {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
      </div>
    )
  }

  if (session && session.user?.role !== 'ADMIN') {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2">
        <ShieldAlert className="h-10 w-10 text-slate-400" />
        <div className="text-lg font-semibold text-slate-700">Acesso Negado</div>
        <p className="text-sm text-slate-500">Voce nao tem permissao para preencher entrevistas.</p>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-200 bg-white">
        <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
      </div>
    )
  }

  if (error || !candidate) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
        {error || 'Candidato nao encontrado'}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <Link
              href={`/dashboard/candidatos/${candidate.id}`}
              className="inline-flex items-center gap-2 text-sm font-medium text-teal-700 transition hover:text-teal-800"
            >
              <ArrowLeft className="h-4 w-4" />
              Voltar ao candidato
            </Link>
            <h1 className="mt-3 text-3xl font-bold text-slate-800">Ficha de entrevista</h1>
            <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-500">
              Esta pagina foi pensada para uso humano durante a entrevista ou depois dela. Os dados salvos aqui
              ficam vinculados ao candidato e entram na conversao para profissional, preservando a estrutura atual
              do sistema.
            </p>
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-teal-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Salvar ficha
          </button>
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl bg-slate-50 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <UserRound className="h-4 w-4" />
              Candidato
            </div>
            <div className="mt-2 text-base font-semibold text-slate-800">{candidate.fullName}</div>
          </div>
          <div className="rounded-2xl bg-slate-50 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <Briefcase className="h-4 w-4" />
              Area
            </div>
            <div className="mt-2 text-base font-semibold text-slate-800">
              {CANDIDATE_PROFESSIONAL_TYPE_LABELS[candidate.professionalType] || candidate.professionalType}
            </div>
          </div>
          <div className="rounded-2xl bg-slate-50 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <MapPin className="h-4 w-4" />
              Cidade
            </div>
            <div className="mt-2 text-base font-semibold text-slate-800">{candidate.city}</div>
          </div>
          <div className="rounded-2xl bg-slate-50 p-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Status</div>
            <div className="mt-2">
              <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${CANDIDATE_STATUS_COLORS[candidate.status] || 'bg-slate-100 text-slate-700 ring-1 ring-slate-200'}`}>
                {CANDIDATE_STATUS_LABELS[candidate.status] || candidate.status}
              </span>
            </div>
          </div>
        </div>
      </div>

      <SectionCard
        index="1"
        title="Acolhimento e dados basicos"
        description="Comece com calma. Esses dados ajudam a fechar o cadastro e evitar retrabalho depois."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Nome completo">
            <input value={fullName} onChange={(event) => setFullName(event.target.value)} className={inputClass()} />
          </Field>
          <Field label="Data da entrevista">
            <input type="datetime-local" value={interviewDateValue} onChange={(event) => setInterviewDateValue(event.target.value)} className={inputClass()} />
          </Field>
          <Field label="Nome da mae">
            <input value={form.personal.motherName} onChange={(event) => updateSection('personal', { motherName: event.target.value })} className={inputClass()} />
          </Field>
          <Field label="Nome do pai">
            <input value={form.personal.fatherName} onChange={(event) => updateSection('personal', { fatherName: event.target.value })} className={inputClass()} />
          </Field>
          <Field label="Data de nascimento">
            <input type="date" value={form.personal.birthDate} onChange={(event) => updateSection('personal', { birthDate: event.target.value })} className={inputClass()} />
          </Field>
          <Field label="CPF">
            <input value={cpf} onChange={(event) => setCpf(event.target.value)} className={inputClass()} />
          </Field>
          <Field label="Telefone">
            <input value={phone} onChange={(event) => setPhone(event.target.value)} className={inputClass()} />
          </Field>
          <Field label="E-mail">
            <input value={email} onChange={(event) => setEmail(event.target.value)} className={inputClass()} />
          </Field>
          <Field label="Endereco completo" className="md:col-span-2">
            <textarea value={form.personal.address} onChange={(event) => updateSection('personal', { address: event.target.value })} className={textareaClass()} />
          </Field>
          <BooleanField label="Tem acesso ao gov.br?" value={form.personal.hasGovBr} onChange={(value) => updateSection('personal', { hasGovBr: value })} />
          <BooleanField label="Se nao, alguem pode ajudar?" value={form.personal.hasGovBrSupport} onChange={(value) => updateSection('personal', { hasGovBrSupport: value })} />
        </div>
      </SectionCard>

      <SectionCard
        index="2"
        title="Historia pessoal"
        description="Aqui esta a motivacao real. Ouvir bem esse bloco costuma dizer muito sobre a pessoa."
      >
        <div className="grid gap-4">
          <Field label="O que te levou a atuar nessa area?">
            <textarea value={form.history.areaMotivation} onChange={(event) => updateSection('history', { areaMotivation: event.target.value })} className={textareaClass()} />
          </Field>
          <Field label="Ha quanto tempo trabalha com cuidado de pessoas?">
            <input value={form.history.careExperienceTime} onChange={(event) => updateSection('history', { careExperienceTime: event.target.value })} className={inputClass()} />
          </Field>
          <Field label="Voce gosta desse trabalho? O que mais te motiva?">
            <textarea value={form.history.workMotivation} onChange={(event) => updateSection('history', { workMotivation: event.target.value })} className={textareaClass()} />
          </Field>
        </div>
      </SectionCard>

      <SectionCard
        index="3"
        title="Formacao"
        description="Mapeie curso, carga horaria, registro e documentos que podem ser pedidos depois."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <BooleanField label="Possui curso de cuidador ou tecnico de enfermagem?" value={form.education.hasAreaCourse} onChange={(value) => updateSection('education', { hasAreaCourse: value })} />
          <Field label="Onde foi feito?">
            <input value={form.education.courseInstitution} onChange={(event) => updateSection('education', { courseInstitution: event.target.value })} className={inputClass()} />
          </Field>
          <Field label="Quando?">
            <input value={form.education.coursePeriod} onChange={(event) => updateSection('education', { coursePeriod: event.target.value })} className={inputClass()} placeholder="Ex: 2024, Jan/2025..." />
          </Field>
          <Field label="Carga horaria">
            <input value={form.education.courseWorkloadHours} onChange={(event) => updateSection('education', { courseWorkloadHours: event.target.value })} className={inputClass()} placeholder="Ex: 160h" />
          </Field>
          <BooleanField label="Possui registro profissional (COREN)?" value={form.education.hasProfessionalRegistration} onChange={(value) => updateSection('education', { hasProfessionalRegistration: value })} />
          <Field label="Numero do registro profissional">
            <input value={professionalRegistration} onChange={(event) => setProfessionalRegistration(event.target.value)} className={inputClass()} />
          </Field>
          <BooleanField label="Pode enviar copia do certificado?" value={form.education.canSendCertificateCopy} onChange={(value) => updateSection('education', { canSendCertificateCopy: value })} />
          <Field label="Outra formacao" className="md:col-span-2">
            <textarea value={form.education.otherEducation} onChange={(event) => updateSection('education', { otherEducation: event.target.value })} className={textareaClass()} />
          </Field>
        </div>
      </SectionCard>

      <SectionCard
        index="4"
        title="Experiencia pratica"
        description="Mais importante que o curriculo aqui e entender a vivencia de cuidado no dia a dia."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <BooleanField label="Ja cuidou de idosos antes?" value={form.experience.hasElderlyExperience} onChange={(value) => updateSection('experience', { hasElderlyExperience: value })} />
          <Field label="Por quanto tempo (total)?">
            <input value={form.experience.elderlyExperienceDuration} onChange={(event) => updateSection('experience', { elderlyExperienceDuration: event.target.value })} className={inputClass()} />
          </Field>
          <div className="md:col-span-2">
            <span className="mb-2 block text-sm font-medium text-slate-700">
              Que situacoes ja enfrentou? ({selectedSituationCount} marcada{selectedSituationCount === 1 ? '' : 's'})
            </span>
            <div className="flex flex-wrap gap-2">
              {INTERVIEW_SITUATION_OPTIONS.map((option) => (
                <TogglePill
                  key={option.value}
                  active={form.experience.attendedSituations[option.value]}
                  label={option.label}
                  onClick={() => toggleSituation(option.value)}
                />
              ))}
            </div>
          </div>
          <Field label="Outras situacoes observadas" className="md:col-span-2">
            <textarea value={form.experience.otherSituations} onChange={(event) => updateSection('experience', { otherSituations: event.target.value })} className={textareaClass()} />
          </Field>
          <Field label="Como era a rotina com eles?" className="md:col-span-2">
            <textarea value={form.experience.routineSummary} onChange={(event) => updateSection('experience', { routineSummary: event.target.value })} className={textareaClass()} />
          </Field>
          <Field label="Ja trabalhou em outra empresa de cuidadores? Qual?" className="md:col-span-2">
            <textarea value={form.experience.priorCompanies} onChange={(event) => updateSection('experience', { priorCompanies: event.target.value })} className={textareaClass()} />
          </Field>
          <BooleanField label="Tem vinculo de emprego fixo atualmente?" value={form.experience.hasCurrentEmployment} onChange={(value) => updateSection('experience', { hasCurrentEmployment: value })} />
        </div>
      </SectionCard>

      <SectionCard
        index="5"
        title="Habilidades clinicas"
        description="Checklist tecnico para entender o que a pessoa faz com seguranca e onde tem restricoes."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Banho">
            <select value={form.clinicalSkills.bathingComfort} onChange={(event) => updateSection('clinicalSkills', { bathingComfort: event.target.value as CandidateInterviewData['clinicalSkills']['bathingComfort'] })} className={selectClass()}>
              {INTERVIEW_COMFORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Restricao no banho">
            <input value={form.clinicalSkills.bathingRestriction} onChange={(event) => updateSection('clinicalSkills', { bathingRestriction: event.target.value })} className={inputClass()} />
          </Field>
          <Field label="Troca de fraldas">
            <select value={form.clinicalSkills.diaperChangeComfort} onChange={(event) => updateSection('clinicalSkills', { diaperChangeComfort: event.target.value as CandidateInterviewData['clinicalSkills']['diaperChangeComfort'] })} className={selectClass()}>
              {INTERVIEW_COMFORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Restricao na troca de fraldas">
            <input value={form.clinicalSkills.diaperChangeRestriction} onChange={(event) => updateSection('clinicalSkills', { diaperChangeRestriction: event.target.value })} className={inputClass()} />
          </Field>
          <Field label="Alimentacao">
            <select value={form.clinicalSkills.feedingComfort} onChange={(event) => updateSection('clinicalSkills', { feedingComfort: event.target.value as CandidateInterviewData['clinicalSkills']['feedingComfort'] })} className={selectClass()}>
              {INTERVIEW_COMFORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Restricao na alimentacao">
            <input value={form.clinicalSkills.feedingRestriction} onChange={(event) => updateSection('clinicalSkills', { feedingRestriction: event.target.value })} className={inputClass()} />
          </Field>
          <BooleanField label="Higiene bucal" value={form.clinicalSkills.oralHygiene} onChange={(value) => updateSection('clinicalSkills', { oralHygiene: value })} />
          <BooleanField label="Medicamentos orais" value={form.clinicalSkills.oralMedication} onChange={(value) => updateSection('clinicalSkills', { oralMedication: value })} />
          <BooleanField label="Medicamentos injetaveis" value={form.clinicalSkills.injectableMedication} onChange={(value) => updateSection('clinicalSkills', { injectableMedication: value })} />
          <BooleanField label="Medicacao via sonda" value={form.clinicalSkills.tubeMedication} onChange={(value) => updateSection('clinicalSkills', { tubeMedication: value })} />
          <BooleanField label="Aplicacao de insulina" value={form.clinicalSkills.insulinApplication} onChange={(value) => updateSection('clinicalSkills', { insulinApplication: value })} />
          <BooleanField label="Aferir pressao" value={form.clinicalSkills.pressureMonitoring} onChange={(value) => updateSection('clinicalSkills', { pressureMonitoring: value })} />
          <BooleanField label="Aferir temperatura" value={form.clinicalSkills.temperatureMonitoring} onChange={(value) => updateSection('clinicalSkills', { temperatureMonitoring: value })} />
          <BooleanField label="Aferir glicemia" value={form.clinicalSkills.glucoseMonitoring} onChange={(value) => updateSection('clinicalSkills', { glucoseMonitoring: value })} />
          <BooleanField label="Aferir saturacao" value={form.clinicalSkills.saturationMonitoring} onChange={(value) => updateSection('clinicalSkills', { saturationMonitoring: value })} />
          <BooleanField label="Possui aparelhos proprios?" value={form.clinicalSkills.hasOwnDevices} onChange={(value) => updateSection('clinicalSkills', { hasOwnDevices: value })} />
          <Field label="Quais aparelhos possui?" className="md:col-span-2">
            <textarea value={form.clinicalSkills.ownDevices} onChange={(event) => updateSection('clinicalSkills', { ownDevices: event.target.value })} className={textareaClass()} />
          </Field>
          <BooleanField label="Traqueostomia (limpeza / aspiracao)" value={form.clinicalSkills.tracheostomyCare} onChange={(value) => updateSection('clinicalSkills', { tracheostomyCare: value })} />
          <BooleanField label="Sondas (nasogastrica, SVD, alivio)" value={form.clinicalSkills.probeCare} onChange={(value) => updateSection('clinicalSkills', { probeCare: value })} />
          <BooleanField label="Aspiracao bucal" value={form.clinicalSkills.oralAspiration} onChange={(value) => updateSection('clinicalSkills', { oralAspiration: value })} />
          <BooleanField label="Curativos / feridas" value={form.clinicalSkills.woundCare} onChange={(value) => updateSection('clinicalSkills', { woundCare: value })} />
          <BooleanField label="Colostomia" value={form.clinicalSkills.colostomyCare} onChange={(value) => updateSection('clinicalSkills', { colostomyCare: value })} />
          <BooleanField label="Manobras de emergencia / reanimacao" value={form.clinicalSkills.emergencyManeuvers} onChange={(value) => updateSection('clinicalSkills', { emergencyManeuvers: value })} />
          <Field label="Limitacoes fisicas do cuidador" className="md:col-span-2">
            <textarea value={form.clinicalSkills.physicalLimitations} onChange={(event) => updateSection('clinicalSkills', { physicalLimitations: event.target.value })} className={textareaClass()} />
          </Field>
        </div>
      </SectionCard>

      <SectionCard
        index="6"
        title="Situacoes do dia a dia"
        description="Esse bloco ajuda a ler maturidade, inteligencia emocional e postura profissional."
      >
        <div className="grid gap-4">
          <Field label="Se o paciente recusar banho ou remedio, como voce lida?">
            <textarea value={form.behavior.refusalHandling} onChange={(event) => updateSection('behavior', { refusalHandling: event.target.value })} className={textareaClass()} />
          </Field>
          <Field label="Se perceber sinais de alerta, o que faz?">
            <textarea value={form.behavior.alertSignsHandling} onChange={(event) => updateSection('behavior', { alertSignsHandling: event.target.value })} className={textareaClass()} />
          </Field>
          <Field label="Ja lidou com comportamento dificil? Como foi?">
            <textarea value={form.behavior.difficultBehaviorHandling} onChange={(event) => updateSection('behavior', { difficultBehaviorHandling: event.target.value })} className={textareaClass()} />
          </Field>
          <BooleanField label="Entende que certas atitudes vem da condicao de saude e nao sao pessoais?" value={form.behavior.understandsBehaviorAsCondition} onChange={(value) => updateSection('behavior', { understandsBehaviorAsCondition: value })} />
          <Field label="Ja teve conflito com paciente ou familiares? Como resolveu?">
            <textarea value={form.behavior.conflictHandling} onChange={(event) => updateSection('behavior', { conflictHandling: event.target.value })} className={textareaClass()} />
          </Field>
          <Field label="Como lida com privacidade da casa e da vida do paciente?">
            <textarea value={form.behavior.privacyHandling} onChange={(event) => updateSection('behavior', { privacyHandling: event.target.value })} className={textareaClass()} />
          </Field>
        </div>
      </SectionCard>

      <SectionCard
        index="7"
        title="Emergencias"
        description="Aqui o foco e preparo, clareza de protocolo e ordem de comunicacao."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Se acontecer uma emergencia, qual seria sua primeira atitude?" className="md:col-span-2">
            <textarea value={form.emergency.firstAction} onChange={(event) => updateSection('emergency', { firstAction: event.target.value })} className={textareaClass()} />
          </Field>
          <BooleanField
            label="Ciente do protocolo familia/responsavel -> Mãos Amigas"
            value={form.emergency.protocolAware}
            onChange={(value) => updateSection('emergency', { protocolAware: value })}
          />
        </div>
      </SectionCard>

      <SectionCard
        index="8"
        title="Disponibilidade"
        description="Mapeie o que e realista hoje, sem prometer horario que o candidato nao sustenta."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Dias disponiveis" className="md:col-span-2">
            <textarea value={form.availability.availableDays} onChange={(event) => updateSection('availability', { availableDays: event.target.value })} className={textareaClass()} placeholder="Ex: Segunda a sabado, manha e tarde..." />
          </Field>
          <Field label="Turno preferido">
            <select value={form.availability.preferredShift} onChange={(event) => updateSection('availability', { preferredShift: event.target.value })} className={selectClass()}>
              <option value="">Nao informado</option>
              {INTERVIEW_SHIFT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </Field>
          <BooleanField label="Aceita fins de semana?" value={form.availability.acceptsWeekends} onChange={(value) => updateSection('availability', { acceptsWeekends: value })} />
          <BooleanField label="Aceita feriados?" value={form.availability.acceptsHolidays} onChange={(value) => updateSection('availability', { acceptsHolidays: value })} />
          <Field label="Restricoes em feriados">
            <input value={form.availability.holidayRestrictions} onChange={(event) => updateSection('availability', { holidayRestrictions: event.target.value })} className={inputClass()} />
          </Field>
          <BooleanField label="Aceita plantoes noturnos?" value={form.availability.acceptsNightShifts} onChange={(value) => updateSection('availability', { acceptsNightShifts: value })} />
          <BooleanField label="Consegue se adaptar a mudancas de rotina?" value={form.availability.adaptsRoutineChanges} onChange={(value) => updateSection('availability', { adaptsRoutineChanges: value })} />
          <BooleanField label="Aceita cobrir substituicoes?" value={form.availability.acceptsCoverage} onChange={(value) => updateSection('availability', { acceptsCoverage: value })} />
          <BooleanField label="Ciente de que precisa avisar imprevistos cedo?" value={form.availability.awareNeedToCommunicateAbsence} onChange={(value) => updateSection('availability', { awareNeedToCommunicateAbsence: value })} />
        </div>

        <div className="space-y-4 border-t border-slate-200 pt-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-800">Disponibilidade estruturada para alocacao</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Aqui voce ajusta o que realmente vai para o match depois da conversao: janelas semanais repetitivas, horarios preferidos e datas bloqueadas.
            </p>
          </div>

          <CandidateWeeklyAvailabilityEditor
            value={weeklyAvailability}
            onChange={setWeeklyAvailability}
          />

          <WeeklyTimeSlotsEditor
            label="Horarios preferidos na semana"
            description="Preferencia do candidato. Ajuda a sugerir melhores encaixes, mas nao bloqueia sozinho."
            slots={preferredHours}
            onChange={setPreferredHours}
            emptyLabel="Sem horario preferido cadastrado para este dia."
          />

          <WeeklyTimeSlotsEditor
            label="Horarios a evitar na semana"
            description="Faixas em que o candidato ate pode estar disponivel, mas que devem ficar atras no match automatico."
            slots={avoidHours}
            onChange={setAvoidHours}
            emptyLabel="Sem horarios a evitar cadastrados para este dia."
          />

          <UnavailableDatesEditor
            dates={unavailableDates}
            onChange={setUnavailableDates}
          />
        </div>
      </SectionCard>

      <SectionCard
        index="9"
        title="Deslocamento e cidades"
        description="Bloco logistico. Isso influencia encaixe operacional depois da aprovacao."
      >
        <div className="space-y-4">
          <div>
            <span className="mb-2 block text-sm font-medium text-slate-700">Como se desloca para o trabalho?</span>
            <div className="flex flex-wrap gap-2">
              {INTERVIEW_TRANSPORT_OPTIONS.map((option) => (
                <TogglePill
                  key={option.value}
                  active={form.logistics.transportModes.includes(option.value)}
                  label={option.label}
                  onClick={() => toggleTransport(option.value)}
                />
              ))}
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Cidades que aceita atender" className="md:col-span-2">
              <CityMultiSelect
                value={acceptedCities}
                onChange={(values) => updateSection('logistics', { acceptedCities: values.join(', ') })}
                placeholder="Digite para buscar cidades aceitas"
              />
            </Field>
            <BooleanField label="Entende que o deslocamento e por conta propria?" value={form.logistics.selfCommuteAware} onChange={(value) => updateSection('logistics', { selfCommuteAware: value })} />
          </div>
        </div>
      </SectionCard>

      <SectionCard
        index="10"
        title="Formalizacao e documentos"
        description="Parte burocratica da contratacao e da regularizacao do profissional."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Situacao do MEI *">
            <select value={form.formalization.meiStatus} onChange={(event) => updateSection('formalization', { meiStatus: event.target.value })} className={selectClass()}>
              {INTERVIEW_MEI_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Categoria da CNH *">
            <select value={form.formalization.driverLicenseCategory} onChange={(event) => updateSection('formalization', { driverLicenseCategory: event.target.value })} className={selectClass()}>
              {INTERVIEW_DRIVER_LICENSE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </Field>
          <BooleanField label="Aceita e vai providenciar antecedentes criminais?" value={form.formalization.criminalClearanceConsent} onChange={(value) => updateSection('formalization', { criminalClearanceConsent: value })} />
          <div className="md:col-span-2">
            <span className="mb-2 block text-sm font-medium text-slate-700">Situacao previdenciaria</span>
            <div className="flex flex-wrap gap-2">
              {INTERVIEW_SOCIAL_SECURITY_OPTIONS.map((option) => (
                <TogglePill
                  key={option.value}
                  active={form.formalization.socialSecurityStatuses.includes(option.value)}
                  label={option.label}
                  onClick={() => toggleSocialSecurity(option.value)}
                />
              ))}
            </div>
          </div>
          <Field label="Observacoes adicionais sobre INSS / aposentadoria" className="md:col-span-2">
            <textarea value={form.formalization.socialSecurityNotes} onChange={(event) => updateSection('formalization', { socialSecurityNotes: event.target.value })} className={textareaClass()} />
          </Field>
        </div>
      </SectionCard>

      <SectionCard
        index="11"
        title="Valores e pagamento"
        description="Transparencia de expectativa e ciencia sobre a politica de pagamento."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Valor atual da diaria (R$)">
            <input value={form.compensation.currentDailyRate} onChange={(event) => updateSection('compensation', { currentDailyRate: event.target.value })} className={inputClass()} />
          </Field>
          <Field label="Opcao de pagamento no dia seguinte (R$)">
            <input value={form.compensation.nextDayPaymentRate} onChange={(event) => updateSection('compensation', { nextDayPaymentRate: event.target.value })} className={inputClass()} />
          </Field>
          <Field label="Opcao de pagamento mensal (R$)">
            <input value={form.compensation.monthlyPaymentRate} onChange={(event) => updateSection('compensation', { monthlyPaymentRate: event.target.value })} className={inputClass()} />
          </Field>
          <BooleanField label="Ciente de que o pagamento e no dia seguinte ao atendimento?" value={form.compensation.awareNextDayPayment} onChange={(value) => updateSection('compensation', { awareNextDayPayment: value })} />
          <Field label="Preferencia de data / forma de pagamento">
            <textarea value={form.compensation.paymentPreference} onChange={(event) => updateSection('compensation', { paymentPreference: event.target.value })} className={textareaClass()} />
          </Field>
          <Field label="Opiniao sobre o valor">
            <select value={form.compensation.rateOpinion} onChange={(event) => updateSection('compensation', { rateOpinion: event.target.value })} className={selectClass()}>
              {INTERVIEW_RATE_OPINION_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Expectativa de valor (R$)">
            <input value={form.compensation.expectedRate} onChange={(event) => updateSection('compensation', { expectedRate: event.target.value })} className={inputClass()} />
          </Field>
        </div>
      </SectionCard>

      <SectionCard
        index="12"
        title="Encerramento"
        description="Feche a conversa registrando indicacoes, observacoes gerais e o que precisa voltar depois."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <BooleanField label="Indicou alguem da area?" value={form.referral.knowsReferral} onChange={(value) => updateSection('referral', { knowsReferral: value })} />
          <Field label="Nome da indicacao">
            <input value={form.referral.referralName} onChange={(event) => updateSection('referral', { referralName: event.target.value })} className={inputClass()} />
          </Field>
          <Field label="Contato da indicacao">
            <input value={form.referral.referralContact} onChange={(event) => updateSection('referral', { referralContact: event.target.value })} className={inputClass()} />
          </Field>
          <Field label="Observacoes gerais do entrevistador" className="md:col-span-2">
            <textarea value={interviewNotesValue} onChange={(event) => setInterviewNotesValue(event.target.value)} className={textareaClass()} />
          </Field>
        </div>
      </SectionCard>

      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-500">
            A ficha fica salva no candidato e sera reaproveitada na conversao para profissional.
          </p>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-teal-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Salvar ficha
          </button>
        </div>
      </div>
    </div>
  )
}
