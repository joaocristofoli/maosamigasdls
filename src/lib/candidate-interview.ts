import { z } from 'zod'

type NullableBoolean = boolean | null

const nullableBooleanSchema = z.boolean().nullable()

export const INTERVIEW_SHIFT_OPTIONS = [
  { value: 'MANHA', label: 'Manha' },
  { value: 'TARDE', label: 'Tarde' },
  { value: 'NOITE', label: 'Noite' },
  { value: 'QUALQUER', label: 'Qualquer' },
] as const

export const INTERVIEW_TRANSPORT_OPTIONS = [
  { value: 'CARRO_PROPRIO', label: 'Carro proprio' },
  { value: 'MOTO', label: 'Moto' },
  { value: 'UBER_APLICATIVO', label: 'Uber / aplicativo' },
  { value: 'TRANSPORTE_PUBLICO', label: 'Transporte publico' },
  { value: 'DEPENDE_DE_ALGUEM', label: 'Depende de alguem' },
  { value: 'SEM_CONDUCAO', label: 'Sem conducao propria' },
] as const

export const INTERVIEW_SOCIAL_SECURITY_OPTIONS = [
  { value: 'PAGA_INSS', label: 'Paga INSS normalmente' },
  { value: 'APOSENTADO', label: 'Aposentado(a)' },
  { value: 'APOSENTADO_INVALIDEZ', label: 'Aposentado(a) por invalidez' },
  { value: 'PENSIONISTA', label: 'Pensionista' },
] as const

export const INTERVIEW_COMFORT_OPTIONS = [
  { value: 'NAO_INFORMADO', label: 'Nao informado' },
  { value: 'TRANQUILO', label: 'Tranquilo' },
  { value: 'COM_RESTRICAO', label: 'Com restricao' },
] as const

export const INTERVIEW_MEI_STATUS_OPTIONS = [
  { value: '', label: 'Selecione' },
  { value: 'SIM', label: 'Sim' },
  { value: 'NAO', label: 'Nao' },
  { value: 'VAI_PROVIDENCIAR', label: 'Vai providenciar' },
] as const

export const INTERVIEW_DRIVER_LICENSE_OPTIONS = [
  { value: '', label: 'Selecione' },
  { value: 'NAO_TEM', label: 'Nao tem' },
  { value: 'A', label: 'A' },
  { value: 'B', label: 'B' },
  { value: 'AB', label: 'A e B' },
] as const

export const INTERVIEW_RATE_OPINION_OPTIONS = [
  { value: '', label: 'Nao informado' },
  { value: 'ADEQUADO', label: 'Adequado' },
  { value: 'BAIXO', label: 'Achou baixo' },
] as const

export const INTERVIEW_SITUATION_OPTIONS = [
  { value: 'alzheimer', label: 'Alzheimer' },
  { value: 'parkinson', label: 'Parkinson' },
  { value: 'demencia', label: 'Demencia' },
  { value: 'posCirurgico', label: 'Pos-cirurgico' },
  { value: 'avc', label: 'AVC' },
  { value: 'acamado', label: 'Acamado' },
  { value: 'esquizofrenia', label: 'Esquizofrenia' },
  { value: 'paliativos', label: 'Cuidados paliativos' },
  { value: 'outros', label: 'Outros' },
] as const

export const candidateInterviewDataSchema = z.object({
  personal: z.object({
    fullName: z.string().default(''),
    motherName: z.string().default(''),
    fatherName: z.string().default(''),
    birthDate: z.string().default(''),
    cpf: z.string().default(''),
    phone: z.string().default(''),
    address: z.string().default(''),
    email: z.string().default(''),
    hasGovBr: nullableBooleanSchema.default(null),
    hasGovBrSupport: nullableBooleanSchema.default(null),
  }),
  history: z.object({
    areaMotivation: z.string().default(''),
    careExperienceTime: z.string().default(''),
    workMotivation: z.string().default(''),
  }),
  education: z.object({
    hasAreaCourse: nullableBooleanSchema.default(null),
    courseInstitution: z.string().default(''),
    coursePeriod: z.string().default(''),
    courseWorkloadHours: z.string().default(''),
    hasProfessionalRegistration: nullableBooleanSchema.default(null),
    professionalRegistrationNumber: z.string().default(''),
    canSendCertificateCopy: nullableBooleanSchema.default(null),
    otherEducation: z.string().default(''),
  }),
  experience: z.object({
    hasElderlyExperience: nullableBooleanSchema.default(null),
    elderlyExperienceDuration: z.string().default(''),
    attendedSituations: z.object({
      alzheimer: z.boolean().default(false),
      parkinson: z.boolean().default(false),
      demencia: z.boolean().default(false),
      posCirurgico: z.boolean().default(false),
      avc: z.boolean().default(false),
      acamado: z.boolean().default(false),
      esquizofrenia: z.boolean().default(false),
      paliativos: z.boolean().default(false),
      outros: z.boolean().default(false),
    }),
    otherSituations: z.string().default(''),
    routineSummary: z.string().default(''),
    priorCompanies: z.string().default(''),
    hasCurrentEmployment: nullableBooleanSchema.default(null),
  }),
  clinicalSkills: z.object({
    bathingComfort: z.enum(['NAO_INFORMADO', 'TRANQUILO', 'COM_RESTRICAO']).default('NAO_INFORMADO'),
    bathingRestriction: z.string().default(''),
    diaperChangeComfort: z.enum(['NAO_INFORMADO', 'TRANQUILO', 'COM_RESTRICAO']).default('NAO_INFORMADO'),
    diaperChangeRestriction: z.string().default(''),
    feedingComfort: z.enum(['NAO_INFORMADO', 'TRANQUILO', 'COM_RESTRICAO']).default('NAO_INFORMADO'),
    feedingRestriction: z.string().default(''),
    oralHygiene: nullableBooleanSchema.default(null),
    oralMedication: nullableBooleanSchema.default(null),
    injectableMedication: nullableBooleanSchema.default(null),
    tubeMedication: nullableBooleanSchema.default(null),
    insulinApplication: nullableBooleanSchema.default(null),
    pressureMonitoring: nullableBooleanSchema.default(null),
    temperatureMonitoring: nullableBooleanSchema.default(null),
    glucoseMonitoring: nullableBooleanSchema.default(null),
    saturationMonitoring: nullableBooleanSchema.default(null),
    hasOwnDevices: nullableBooleanSchema.default(null),
    ownDevices: z.string().default(''),
    tracheostomyCare: nullableBooleanSchema.default(null),
    probeCare: nullableBooleanSchema.default(null),
    oralAspiration: nullableBooleanSchema.default(null),
    woundCare: nullableBooleanSchema.default(null),
    colostomyCare: nullableBooleanSchema.default(null),
    emergencyManeuvers: nullableBooleanSchema.default(null),
    physicalLimitations: z.string().default(''),
  }),
  behavior: z.object({
    refusalHandling: z.string().default(''),
    alertSignsHandling: z.string().default(''),
    difficultBehaviorHandling: z.string().default(''),
    understandsBehaviorAsCondition: nullableBooleanSchema.default(null),
    conflictHandling: z.string().default(''),
    privacyHandling: z.string().default(''),
  }),
  emergency: z.object({
    firstAction: z.string().default(''),
    protocolAware: nullableBooleanSchema.default(null),
  }),
  availability: z.object({
    availableDays: z.string().default(''),
    preferredShift: z.string().default(''),
    acceptsWeekends: nullableBooleanSchema.default(null),
    acceptsHolidays: nullableBooleanSchema.default(null),
    holidayRestrictions: z.string().default(''),
    acceptsNightShifts: nullableBooleanSchema.default(null),
    adaptsRoutineChanges: nullableBooleanSchema.default(null),
    acceptsCoverage: nullableBooleanSchema.default(null),
    awareNeedToCommunicateAbsence: nullableBooleanSchema.default(null),
  }),
  logistics: z.object({
    transportModes: z.array(z.string()).default([]),
    acceptedCities: z.string().default(''),
    selfCommuteAware: nullableBooleanSchema.default(null),
  }),
  formalization: z.object({
    meiStatus: z.string().default(''),
    driverLicenseCategory: z.string().default(''),
    socialSecurityStatuses: z.array(z.string()).default([]),
    socialSecurityNotes: z.string().default(''),
    criminalClearanceConsent: nullableBooleanSchema.default(null),
  }),
  compensation: z.object({
    currentDailyRate: z.string().default(''),
    nextDayPaymentRate: z.string().default(''),
    monthlyPaymentRate: z.string().default(''),
    awareNextDayPayment: nullableBooleanSchema.default(null),
    paymentPreference: z.string().default(''),
    rateOpinion: z.string().default(''),
    expectedRate: z.string().default(''),
  }),
  referral: z.object({
    knowsReferral: nullableBooleanSchema.default(null),
    referralName: z.string().default(''),
    referralContact: z.string().default(''),
  }),
}).superRefine((data, ctx) => {
  if (!['SIM', 'NAO', 'VAI_PROVIDENCIAR'].includes(data.formalization.meiStatus)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['formalization', 'meiStatus'],
      message: 'Informe a situacao do MEI',
    })
  }

  if (!['NAO_TEM', 'A', 'B', 'AB'].includes(data.formalization.driverLicenseCategory)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['formalization', 'driverLicenseCategory'],
      message: 'Informe a categoria da CNH',
    })
  }
})

export type CandidateInterviewData = z.infer<typeof candidateInterviewDataSchema>

export const defaultCandidateInterviewData: CandidateInterviewData = {
  personal: {
    fullName: '',
    motherName: '',
    fatherName: '',
    birthDate: '',
    cpf: '',
    phone: '',
    address: '',
    email: '',
    hasGovBr: null,
    hasGovBrSupport: null,
  },
  history: {
    areaMotivation: '',
    careExperienceTime: '',
    workMotivation: '',
  },
  education: {
    hasAreaCourse: null,
    courseInstitution: '',
    coursePeriod: '',
    courseWorkloadHours: '',
    hasProfessionalRegistration: null,
    professionalRegistrationNumber: '',
    canSendCertificateCopy: null,
    otherEducation: '',
  },
  experience: {
    hasElderlyExperience: null,
    elderlyExperienceDuration: '',
    attendedSituations: {
      alzheimer: false,
      parkinson: false,
      demencia: false,
      posCirurgico: false,
      avc: false,
      acamado: false,
      esquizofrenia: false,
      paliativos: false,
      outros: false,
    },
    otherSituations: '',
    routineSummary: '',
    priorCompanies: '',
    hasCurrentEmployment: null,
  },
  clinicalSkills: {
    bathingComfort: 'NAO_INFORMADO',
    bathingRestriction: '',
    diaperChangeComfort: 'NAO_INFORMADO',
    diaperChangeRestriction: '',
    feedingComfort: 'NAO_INFORMADO',
    feedingRestriction: '',
    oralHygiene: null,
    oralMedication: null,
    injectableMedication: null,
    tubeMedication: null,
    insulinApplication: null,
    pressureMonitoring: null,
    temperatureMonitoring: null,
    glucoseMonitoring: null,
    saturationMonitoring: null,
    hasOwnDevices: null,
    ownDevices: '',
    tracheostomyCare: null,
    probeCare: null,
    oralAspiration: null,
    woundCare: null,
    colostomyCare: null,
    emergencyManeuvers: null,
    physicalLimitations: '',
  },
  behavior: {
    refusalHandling: '',
    alertSignsHandling: '',
    difficultBehaviorHandling: '',
    understandsBehaviorAsCondition: null,
    conflictHandling: '',
    privacyHandling: '',
  },
  emergency: {
    firstAction: '',
    protocolAware: null,
  },
  availability: {
    availableDays: '',
    preferredShift: '',
    acceptsWeekends: null,
    acceptsHolidays: null,
    holidayRestrictions: '',
    acceptsNightShifts: null,
    adaptsRoutineChanges: null,
    acceptsCoverage: null,
    awareNeedToCommunicateAbsence: null,
  },
  logistics: {
    transportModes: [],
    acceptedCities: '',
    selfCommuteAware: null,
  },
  formalization: {
    meiStatus: '',
    driverLicenseCategory: '',
    socialSecurityStatuses: [],
    socialSecurityNotes: '',
    criminalClearanceConsent: null,
  },
  compensation: {
    currentDailyRate: '',
    nextDayPaymentRate: '',
    monthlyPaymentRate: '',
    awareNextDayPayment: null,
    paymentPreference: '',
    rateOpinion: '',
    expectedRate: '',
  },
  referral: {
    knowsReferral: null,
    referralName: '',
    referralContact: '',
  },
}

function sanitizeNullableBoolean(value: unknown): NullableBoolean {
  return value === true ? true : value === false ? false : null
}

export function mergeCandidateInterviewData(
  raw?: Partial<CandidateInterviewData> | null
): CandidateInterviewData {
  return {
    personal: {
      ...defaultCandidateInterviewData.personal,
      ...(raw?.personal || {}),
      hasGovBr: sanitizeNullableBoolean(raw?.personal?.hasGovBr),
      hasGovBrSupport: sanitizeNullableBoolean(raw?.personal?.hasGovBrSupport),
    },
    history: {
      ...defaultCandidateInterviewData.history,
      ...(raw?.history || {}),
    },
    education: {
      ...defaultCandidateInterviewData.education,
      ...(raw?.education || {}),
      hasAreaCourse: sanitizeNullableBoolean(raw?.education?.hasAreaCourse),
      hasProfessionalRegistration: sanitizeNullableBoolean(raw?.education?.hasProfessionalRegistration),
      canSendCertificateCopy: sanitizeNullableBoolean(raw?.education?.canSendCertificateCopy),
    },
    experience: {
      ...defaultCandidateInterviewData.experience,
      ...(raw?.experience || {}),
      hasElderlyExperience: sanitizeNullableBoolean(raw?.experience?.hasElderlyExperience),
      hasCurrentEmployment: sanitizeNullableBoolean(raw?.experience?.hasCurrentEmployment),
      attendedSituations: {
        ...defaultCandidateInterviewData.experience.attendedSituations,
        ...(raw?.experience?.attendedSituations || {}),
      },
    },
    clinicalSkills: {
      ...defaultCandidateInterviewData.clinicalSkills,
      ...(raw?.clinicalSkills || {}),
      oralHygiene: sanitizeNullableBoolean(raw?.clinicalSkills?.oralHygiene),
      oralMedication: sanitizeNullableBoolean(raw?.clinicalSkills?.oralMedication),
      injectableMedication: sanitizeNullableBoolean(raw?.clinicalSkills?.injectableMedication),
      tubeMedication: sanitizeNullableBoolean(raw?.clinicalSkills?.tubeMedication),
      insulinApplication: sanitizeNullableBoolean(raw?.clinicalSkills?.insulinApplication),
      pressureMonitoring: sanitizeNullableBoolean(raw?.clinicalSkills?.pressureMonitoring),
      temperatureMonitoring: sanitizeNullableBoolean(raw?.clinicalSkills?.temperatureMonitoring),
      glucoseMonitoring: sanitizeNullableBoolean(raw?.clinicalSkills?.glucoseMonitoring),
      saturationMonitoring: sanitizeNullableBoolean(raw?.clinicalSkills?.saturationMonitoring),
      hasOwnDevices: sanitizeNullableBoolean(raw?.clinicalSkills?.hasOwnDevices),
      tracheostomyCare: sanitizeNullableBoolean(raw?.clinicalSkills?.tracheostomyCare),
      probeCare: sanitizeNullableBoolean(raw?.clinicalSkills?.probeCare),
      oralAspiration: sanitizeNullableBoolean(raw?.clinicalSkills?.oralAspiration),
      woundCare: sanitizeNullableBoolean(raw?.clinicalSkills?.woundCare),
      colostomyCare: sanitizeNullableBoolean(raw?.clinicalSkills?.colostomyCare),
      emergencyManeuvers: sanitizeNullableBoolean(raw?.clinicalSkills?.emergencyManeuvers),
    },
    behavior: {
      ...defaultCandidateInterviewData.behavior,
      ...(raw?.behavior || {}),
      understandsBehaviorAsCondition: sanitizeNullableBoolean(raw?.behavior?.understandsBehaviorAsCondition),
    },
    emergency: {
      ...defaultCandidateInterviewData.emergency,
      ...(raw?.emergency || {}),
      protocolAware: sanitizeNullableBoolean(raw?.emergency?.protocolAware),
    },
    availability: {
      ...defaultCandidateInterviewData.availability,
      ...(raw?.availability || {}),
      acceptsWeekends: sanitizeNullableBoolean(raw?.availability?.acceptsWeekends),
      acceptsHolidays: sanitizeNullableBoolean(raw?.availability?.acceptsHolidays),
      acceptsNightShifts: sanitizeNullableBoolean(raw?.availability?.acceptsNightShifts),
      adaptsRoutineChanges: sanitizeNullableBoolean(raw?.availability?.adaptsRoutineChanges),
      acceptsCoverage: sanitizeNullableBoolean(raw?.availability?.acceptsCoverage),
      awareNeedToCommunicateAbsence: sanitizeNullableBoolean(raw?.availability?.awareNeedToCommunicateAbsence),
    },
    logistics: {
      ...defaultCandidateInterviewData.logistics,
      ...(raw?.logistics || {}),
      transportModes: Array.isArray(raw?.logistics?.transportModes)
        ? raw?.logistics?.transportModes.filter(Boolean)
        : [],
      selfCommuteAware: sanitizeNullableBoolean(raw?.logistics?.selfCommuteAware),
    },
    formalization: {
      ...defaultCandidateInterviewData.formalization,
      ...(raw?.formalization || {}),
      socialSecurityStatuses: Array.isArray(raw?.formalization?.socialSecurityStatuses)
        ? raw?.formalization?.socialSecurityStatuses.filter(Boolean)
        : [],
      criminalClearanceConsent: sanitizeNullableBoolean(raw?.formalization?.criminalClearanceConsent),
    },
    compensation: {
      ...defaultCandidateInterviewData.compensation,
      ...(raw?.compensation || {}),
      awareNextDayPayment: sanitizeNullableBoolean(raw?.compensation?.awareNextDayPayment),
    },
    referral: {
      ...defaultCandidateInterviewData.referral,
      ...(raw?.referral || {}),
      knowsReferral: sanitizeNullableBoolean(raw?.referral?.knowsReferral),
    },
  }
}

export function parseCandidateInterviewData(
  raw: string | Partial<CandidateInterviewData> | null | undefined
): CandidateInterviewData {
  if (!raw) {
    return mergeCandidateInterviewData({})
  }

  if (typeof raw === 'string') {
    try {
      return mergeCandidateInterviewData(JSON.parse(raw))
    } catch {
      return mergeCandidateInterviewData({})
    }
  }

  return mergeCandidateInterviewData(raw)
}

export function serializeCandidateInterviewData(value: CandidateInterviewData) {
  return JSON.stringify(mergeCandidateInterviewData(value))
}

export function getCandidateInterviewFormalizationErrors(data: CandidateInterviewData) {
  const errors: string[] = []

  if (!['SIM', 'NAO', 'VAI_PROVIDENCIAR'].includes(data.formalization.meiStatus)) {
    errors.push('Situação do MEI é obrigatória.')
  }

  if (!['NAO_TEM', 'A', 'B', 'AB'].includes(data.formalization.driverLicenseCategory)) {
    errors.push('Categoria da CNH é obrigatória.')
  }

  return errors
}

export function listSelectedInterviewSituationLabels(
  data: CandidateInterviewData
) {
  return INTERVIEW_SITUATION_OPTIONS
    .filter((option) => data.experience.attendedSituations[option.value])
    .map((option) => option.label)
}
