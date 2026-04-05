'use client'

import type { ProfessionalProfileData } from '@/lib/professional-profile'

type YesNoValue = boolean | null

function Section({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: React.ReactNode
}) {
  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
        {description ? <p className="mt-1 text-xs text-slate-500">{description}</p> : null}
      </div>
      {children}
    </section>
  )
}

function Field({
  label,
  children,
  className = '',
  required = false,
  error,
}: {
  label: string
  children: React.ReactNode
  className?: string
  required?: boolean
  error?: string
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-medium text-slate-600">
        {label}
        {required ? <span className="ml-1 text-red-500">*</span> : null}
      </span>
      {children}
      {error ? <span className="mt-1 block text-xs text-red-600">{error}</span> : null}
    </label>
  )
}

function inputClass() {
  return 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500'
}

function moneyInputClass(disabled: boolean) {
  return `${inputClass()} ${disabled ? 'cursor-not-allowed bg-slate-100 text-slate-500' : 'bg-white'}`
}

function BooleanField({
  label,
  value,
  onChange,
}: {
  label: string
  value: YesNoValue
  onChange: (value: YesNoValue) => void
}) {
  return (
    <Field label={label}>
      <select
        value={value === null ? '' : value ? 'true' : 'false'}
        onChange={(e) => {
          if (e.target.value === '') onChange(null)
          else onChange(e.target.value === 'true')
        }}
        className={inputClass()}
      >
        <option value="">Não informado</option>
        <option value="true">Sim</option>
        <option value="false">Não</option>
      </select>
    </Field>
  )
}

interface ProfessionalProfileEditorProps {
  value: ProfessionalProfileData
  onChange: (value: ProfessionalProfileData) => void
  defaultBaseRate?: number | null
  professionalType?: string
  fieldErrors?: {
    hasMei?: string
    driverLicenseCategory?: string
  }
}

export default function ProfessionalProfileEditor({
  value,
  onChange,
  defaultBaseRate = null,
  professionalType,
  fieldErrors,
}: ProfessionalProfileEditorProps) {
  function updateSection<K extends keyof ProfessionalProfileData>(
    section: K,
    patch: Partial<ProfessionalProfileData[K]>
  ) {
    onChange({
      ...value,
      [section]: {
        ...value[section],
        ...patch,
      },
    })
  }

  const baseRateOverride = value.operational.compensation.baseRateOverride
  const effectiveBaseRate = baseRateOverride ?? defaultBaseRate
  const hasBaseRateOverride = baseRateOverride != null
  const professionalTypeLabel =
    professionalType === 'ENFERMEIRO'
      ? 'Enfermeiro'
      : professionalType === 'TECNICO_ENFERMAGEM'
        ? 'Técnico de Enfermagem'
        : professionalType === 'CUIDADOR'
          ? 'Cuidador'
          : 'Profissional'

  function formatCurrency(value: number | null | undefined) {
    if (value == null || Number.isNaN(value)) return 'Não definido'
    return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
  }

  function formatCurrencyInput(value: number | null | undefined) {
    if (value == null || Number.isNaN(value)) return ''
    return value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }

  function parseCurrencyInput(rawValue: string) {
    const digits = rawValue.replace(/\D/g, '')
    if (!digits) return 0
    return Number(digits) / 100
  }

  return (
    <div className="space-y-4">
      <Section
        title="Perfil Curricular"
        description="Dados de formação, experiência, habilidades, comportamento e histórico profissional."
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Nome da mãe">
            <input value={value.curricular.personal.motherName} onChange={(e) => updateSection('curricular', { personal: { ...value.curricular.personal, motherName: e.target.value } })} className={inputClass()} />
          </Field>
          <Field label="Nome do pai">
            <input value={value.curricular.personal.fatherName} onChange={(e) => updateSection('curricular', { personal: { ...value.curricular.personal, fatherName: e.target.value } })} className={inputClass()} />
          </Field>
          <Field label="Data de nascimento">
            <input type="date" value={value.curricular.personal.birthDate} onChange={(e) => updateSection('curricular', { personal: { ...value.curricular.personal, birthDate: e.target.value } })} className={inputClass()} />
          </Field>
          <BooleanField label="Curso na área" value={value.curricular.education.hasAreaCourse} onChange={(next) => updateSection('curricular', { education: { ...value.curricular.education, hasAreaCourse: next } })} />
          <Field label="Instituição">
            <input value={value.curricular.education.courseInstitution} onChange={(e) => updateSection('curricular', { education: { ...value.curricular.education, courseInstitution: e.target.value } })} className={inputClass()} />
          </Field>
          <Field label="Quando foi feito">
            <input value={value.curricular.education.coursePeriod} onChange={(e) => updateSection('curricular', { education: { ...value.curricular.education, coursePeriod: e.target.value } })} className={inputClass()} placeholder="Ex: 2024, Jan/2025..." />
          </Field>
          <Field label="Carga horária">
            <input value={value.curricular.education.courseWorkloadHours} onChange={(e) => updateSection('curricular', { education: { ...value.curricular.education, courseWorkloadHours: e.target.value } })} className={inputClass()} placeholder="Ex: 160h" />
          </Field>
          <Field label="Registro profissional (COREN, etc.)">
            <input value={value.curricular.education.professionalRegistration} onChange={(e) => updateSection('curricular', { education: { ...value.curricular.education, professionalRegistration: e.target.value } })} className={inputClass()} />
          </Field>
          <Field label="Outra formação" className="sm:col-span-2">
            <textarea rows={2} value={value.curricular.education.otherEducation} onChange={(e) => updateSection('curricular', { education: { ...value.curricular.education, otherEducation: e.target.value } })} className={inputClass()} />
          </Field>
          <BooleanField label="Já cuidou de idosos antes" value={value.curricular.experience.hasElderlyExperience} onChange={(next) => updateSection('curricular', { experience: { ...value.curricular.experience, hasElderlyExperience: next } })} />
          <Field label="Tempo de experiência">
            <input value={value.curricular.experience.experienceDuration} onChange={(e) => updateSection('curricular', { experience: { ...value.curricular.experience, experienceDuration: e.target.value } })} className={inputClass()} placeholder="Ex: 2 anos, 8 meses..." />
          </Field>
          <Field label="Situações já atendidas" className="sm:col-span-2">
            <textarea rows={2} value={value.curricular.experience.attendedSituations} onChange={(e) => updateSection('curricular', { experience: { ...value.curricular.experience, attendedSituations: e.target.value } })} className={inputClass()} placeholder="Alzheimer, Parkinson, cirurgia, traqueostomia..." />
          </Field>
          <Field label="Rotina com os pacientes" className="sm:col-span-2">
            <textarea rows={2} value={value.curricular.experience.routineSummary} onChange={(e) => updateSection('curricular', { experience: { ...value.curricular.experience, routineSummary: e.target.value } })} className={inputClass()} />
          </Field>
          <Field label="Banho, fraldas, alimentação" className="sm:col-span-2">
            <textarea rows={2} value={value.curricular.experience.personalCareSummary} onChange={(e) => updateSection('curricular', { experience: { ...value.curricular.experience, personalCareSummary: e.target.value } })} className={inputClass()} />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <BooleanField label="Medicamentos orais" value={value.curricular.clinicalSkills.oralMedication} onChange={(next) => updateSection('curricular', { clinicalSkills: { ...value.curricular.clinicalSkills, oralMedication: next } })} />
          <BooleanField label="Injetáveis / via sonda" value={value.curricular.clinicalSkills.injectableOrTubeMedication} onChange={(next) => updateSection('curricular', { clinicalSkills: { ...value.curricular.clinicalSkills, injectableOrTubeMedication: next } })} />
          <BooleanField label="Pressão, temperatura, glicemia, saturação" value={value.curricular.clinicalSkills.vitalsMonitoring} onChange={(next) => updateSection('curricular', { clinicalSkills: { ...value.curricular.clinicalSkills, vitalsMonitoring: next } })} />
          <BooleanField label="Aplicação de insulina" value={value.curricular.clinicalSkills.insulinApplication} onChange={(next) => updateSection('curricular', { clinicalSkills: { ...value.curricular.clinicalSkills, insulinApplication: next } })} />
          <BooleanField label="Aspiração" value={value.curricular.clinicalSkills.aspiration} onChange={(next) => updateSection('curricular', { clinicalSkills: { ...value.curricular.clinicalSkills, aspiration: next } })} />
          <BooleanField label="Curativos / feridas" value={value.curricular.clinicalSkills.woundCare} onChange={(next) => updateSection('curricular', { clinicalSkills: { ...value.curricular.clinicalSkills, woundCare: next } })} />
          <BooleanField label="Higiene bucal" value={value.curricular.clinicalSkills.oralHygiene} onChange={(next) => updateSection('curricular', { clinicalSkills: { ...value.curricular.clinicalSkills, oralHygiene: next } })} />
          <BooleanField label="Identifica sinais de alerta" value={value.curricular.clinicalSkills.alertSignsRecognition} onChange={(next) => updateSection('curricular', { clinicalSkills: { ...value.curricular.clinicalSkills, alertSignsRecognition: next } })} />
          <BooleanField label="Manobras de emergência / reanimação" value={value.curricular.clinicalSkills.emergencyManeuvers} onChange={(next) => updateSection('curricular', { clinicalSkills: { ...value.curricular.clinicalSkills, emergencyManeuvers: next } })} />
          <Field label="Observações clínicas" className="sm:col-span-2">
            <textarea rows={2} value={value.curricular.clinicalSkills.skillsNotes} onChange={(e) => updateSection('curricular', { clinicalSkills: { ...value.curricular.clinicalSkills, skillsNotes: e.target.value } })} className={inputClass()} />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Atrasos e imprevistos">
            <textarea rows={2} value={value.curricular.behavior.delaysAndUnexpected} onChange={(e) => updateSection('curricular', { behavior: { ...value.curricular.behavior, delaysAndUnexpected: e.target.value } })} className={inputClass()} />
          </Field>
          <Field label="Se o paciente recusar banho/medicamento">
            <textarea rows={2} value={value.curricular.behavior.refusesCareHandling} onChange={(e) => updateSection('curricular', { behavior: { ...value.curricular.behavior, refusesCareHandling: e.target.value } })} className={inputClass()} />
          </Field>
          <Field label="Conflitos com paciente/família">
            <textarea rows={2} value={value.curricular.behavior.conflictHandling} onChange={(e) => updateSection('curricular', { behavior: { ...value.curricular.behavior, conflictHandling: e.target.value } })} className={inputClass()} />
          </Field>
          <Field label="Comportamentos inesperados/ofensivos">
            <textarea rows={2} value={value.curricular.behavior.offensiveBehaviorHandling} onChange={(e) => updateSection('curricular', { behavior: { ...value.curricular.behavior, offensiveBehaviorHandling: e.target.value } })} className={inputClass()} />
          </Field>
          <BooleanField label="Entende a condição de saúde do paciente" value={value.curricular.behavior.understandsHealthCondition} onChange={(next) => updateSection('curricular', { behavior: { ...value.curricular.behavior, understandsHealthCondition: next } })} />
          <BooleanField label="Concorda com privacidade do paciente/ambiente" value={value.curricular.behavior.privacyAgreement} onChange={(next) => updateSection('curricular', { behavior: { ...value.curricular.behavior, privacyAgreement: next } })} />
          <Field label="Primeira atitude em emergência" className="sm:col-span-2">
            <textarea rows={2} value={value.curricular.emergencies.firstEmergencyAction} onChange={(e) => updateSection('curricular', { emergencies: { ...value.curricular.emergencies, firstEmergencyAction: e.target.value } })} className={inputClass()} />
          </Field>
          <BooleanField label="Ciente do protocolo família → empresa" value={value.curricular.emergencies.communicationProtocolAware} onChange={(next) => updateSection('curricular', { emergencies: { ...value.curricular.emergencies, communicationProtocolAware: next } })} />
          <Field label="Motivação para trabalhar com idosos" className="sm:col-span-2">
            <textarea rows={2} value={value.curricular.motivation.motivation} onChange={(e) => updateSection('curricular', { motivation: { motivation: e.target.value } })} className={inputClass()} />
          </Field>
          <Field label="Experiência com outras empresas">
            <textarea rows={2} value={value.curricular.history.priorCompanies} onChange={(e) => updateSection('curricular', { history: { ...value.curricular.history, priorCompanies: e.target.value } })} className={inputClass()} />
          </Field>
          <Field label="Indicou outro cuidador">
            <textarea rows={2} value={value.curricular.history.referredCaregiver} onChange={(e) => updateSection('curricular', { history: { ...value.curricular.history, referredCaregiver: e.target.value } })} className={inputClass()} />
          </Field>
        </div>
      </Section>

      <Section
        title="Dados Híbridos"
        description="Informações de localização, contexto de trabalho e disponibilidade descritiva. Não alteram a disponibilidade funcional da alocação."
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Endereço complementar" className="sm:col-span-2">
            <textarea rows={2} value={value.hybrid.location.address} onChange={(e) => updateSection('hybrid', { location: { ...value.hybrid.location, address: e.target.value } })} className={inputClass()} />
          </Field>
          <Field label="Como se desloca">
            <select value={value.hybrid.location.transportMode} onChange={(e) => updateSection('hybrid', { location: { ...value.hybrid.location, transportMode: e.target.value } })} className={inputClass()}>
              <option value="">Não informado</option>
              <option value="CARRO_PROPRIO">Carro próprio</option>
              <option value="MOTO">Moto</option>
              <option value="UBER_APLICATIVO">Uber / aplicativo</option>
              <option value="TRANSPORTE_PUBLICO">Transporte público</option>
              <option value="SEM_CONDUCAO">Sem condução</option>
            </select>
          </Field>
          <BooleanField label="Entende deslocamento por conta própria" value={value.hybrid.location.selfCommuteAware} onChange={(next) => updateSection('hybrid', { location: { ...value.hybrid.location, selfCommuteAware: next } })} />
          <Field label="Vínculo atual com outro emprego/empresa">
            <textarea rows={2} value={value.hybrid.workContext.currentEmployment} onChange={(e) => updateSection('hybrid', { workContext: { ...value.hybrid.workContext, currentEmployment: e.target.value } })} className={inputClass()} />
          </Field>
          <Field label="Limitações físicas">
            <textarea rows={2} value={value.hybrid.workContext.physicalLimitations} onChange={(e) => updateSection('hybrid', { workContext: { ...value.hybrid.workContext, physicalLimitations: e.target.value } })} className={inputClass()} />
          </Field>
          <Field label="Disponibilidade descritiva" className="sm:col-span-2">
            <textarea rows={2} value={value.hybrid.availabilityNarrative.availabilitySummary} onChange={(e) => updateSection('hybrid', { availabilityNarrative: { ...value.hybrid.availabilityNarrative, availabilitySummary: e.target.value } })} className={inputClass()} />
          </Field>
          <Field label="Preferência de turno">
            <select value={value.hybrid.availabilityNarrative.preferredShift} onChange={(e) => updateSection('hybrid', { availabilityNarrative: { ...value.hybrid.availabilityNarrative, preferredShift: e.target.value } })} className={inputClass()}>
              <option value="">Não informado</option>
              <option value="MANHA">Manhã</option>
              <option value="TARDE">Tarde</option>
              <option value="NOITE">Noite</option>
              <option value="DIA">Dia</option>
            </select>
          </Field>
          <BooleanField label="Adapta-se a mudanças de rotina" value={value.hybrid.availabilityNarrative.adaptsRoutineChanges} onChange={(next) => updateSection('hybrid', { availabilityNarrative: { ...value.hybrid.availabilityNarrative, adaptsRoutineChanges: next } })} />
          <BooleanField label="Aceita cobrir substituições" value={value.hybrid.availabilityNarrative.acceptsCoverage} onChange={(next) => updateSection('hybrid', { availabilityNarrative: { ...value.hybrid.availabilityNarrative, acceptsCoverage: next } })} />
          <BooleanField label="Aceita cumprir restante de jornada" value={value.hybrid.availabilityNarrative.acceptsRemainingShift} onChange={(next) => updateSection('hybrid', { availabilityNarrative: { ...value.hybrid.availabilityNarrative, acceptsRemainingShift: next } })} />
        </div>
      </Section>

      <Section
        title="Dados Operacionais / Administrativos"
        description="Informações internas de processo, documentação, formalização e remuneração. Não alteram score temporal nem agenda funcional."
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Data da entrevista">
            <input type="date" value={value.operational.process.interviewDate} onChange={(e) => updateSection('operational', { process: { interviewDate: e.target.value } })} className={inputClass()} />
          </Field>
          <BooleanField label="Cópia do certificado enviada" value={value.operational.documentation.certificateCopyProvided} onChange={(next) => updateSection('operational', { documentation: { ...value.operational.documentation, certificateCopyProvided: next } })} />
          <BooleanField label="Aceita consulta de antecedentes" value={value.operational.documentation.criminalClearanceConsent} onChange={(next) => updateSection('operational', { documentation: { ...value.operational.documentation, criminalClearanceConsent: next } })} />
          <Field label="Pendências documentais" className="sm:col-span-2">
            <textarea rows={2} value={value.operational.documentation.documentPending} onChange={(e) => updateSection('operational', { documentation: { ...value.operational.documentation, documentPending: e.target.value } })} className={inputClass()} />
          </Field>
          <Field label="Possui MEI" required error={fieldErrors?.hasMei}>
            <select
              value={value.operational.formalization.hasMei === null ? '' : value.operational.formalization.hasMei ? 'true' : 'false'}
              onChange={(e) => updateSection('operational', {
                formalization: {
                  ...value.operational.formalization,
                  hasMei: e.target.value === '' ? null : e.target.value === 'true',
                },
              })}
              className={inputClass()}
            >
              <option value="">Selecione</option>
              <option value="true">Sim</option>
              <option value="false">Não</option>
            </select>
          </Field>
          <Field label="Categoria da CNH" required error={fieldErrors?.driverLicenseCategory}>
            <select
              value={value.operational.formalization.driverLicenseCategory}
              onChange={(e) => updateSection('operational', {
                formalization: {
                  ...value.operational.formalization,
                  driverLicenseCategory: e.target.value,
                },
              })}
              className={inputClass()}
            >
              <option value="">Selecione</option>
              <option value="NAO_TEM">Não tem</option>
              <option value="A">A</option>
              <option value="B">B</option>
              <option value="AB">A e B</option>
            </select>
          </Field>
          <Field label="Situação previdenciária">
            <input value={value.operational.formalization.socialSecurityStatus} onChange={(e) => updateSection('operational', { formalization: { ...value.operational.formalization, socialSecurityStatus: e.target.value } })} className={inputClass()} placeholder="INSS, aposentadoria, pensão..." />
          </Field>
          <BooleanField label="Ciente do valor da diária" value={value.operational.compensation.knowsDailyRate} onChange={(next) => updateSection('operational', { compensation: { ...value.operational.compensation, knowsDailyRate: next } })} />
          <Field label="Opinião sobre o valor">
            <input value={value.operational.compensation.rateFeedback} onChange={(e) => updateSection('operational', { compensation: { ...value.operational.compensation, rateFeedback: e.target.value } })} className={inputClass()} placeholder="Adequado, baixo, negociável..." />
          </Field>
          <Field label="Valor base específico 12h R$">
            <input
              type="text"
              inputMode="numeric"
              value={formatCurrencyInput(effectiveBaseRate)}
              onChange={(e) => {
                if (!hasBaseRateOverride) return
                updateSection('operational', {
                  compensation: {
                    ...value.operational.compensation,
                    baseRateOverride: parseCurrencyInput(e.target.value),
                  },
                })
              }}
              className={moneyInputClass(!hasBaseRateOverride)}
              disabled={!hasBaseRateOverride}
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Por padrão, o campo mostra o valor base de 12h configurado para {professionalTypeLabel} em /precificacao: <strong>{formatCurrency(defaultBaseRate)}</strong>.
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Valor efetivo atual para o financeiro do profissional: <strong>{formatCurrency(effectiveBaseRate)}</strong>{' '}
              {baseRateOverride != null ? '(override individual)' : '(padrão do tipo profissional)'}.
            </p>
            <label className="mt-2 inline-flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={hasBaseRateOverride}
                onChange={(e) => updateSection('operational', {
                  compensation: {
                    ...value.operational.compensation,
                    baseRateOverride: e.target.checked ? (effectiveBaseRate ?? 0) : null,
                  },
                })}
                className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              Definir valor específico para este profissional
            </label>
            <p className="mt-1 text-[11px] text-slate-500">
              Ao editar, digite apenas números. O sistema formata automaticamente em padrão monetário.
            </p>
          </Field>
          <Field label="Preferência de pagamento" className="sm:col-span-2">
            <textarea rows={2} value={value.operational.compensation.paymentPreference} onChange={(e) => updateSection('operational', { compensation: { ...value.operational.compensation, paymentPreference: e.target.value } })} className={inputClass()} />
          </Field>
        </div>
      </Section>
    </div>
  )
}
