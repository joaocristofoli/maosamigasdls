import { canonicalizeCityLabel, parseAssignedCityValues } from '@/lib/city-utils'
import {
  defaultCandidateInterviewData,
  mergeCandidateInterviewData,
  type CandidateInterviewData,
} from '@/lib/candidate-interview'

type NullableBoolean = boolean | null

export interface ProfessionalCurricularProfile {
  personal: {
    motherName: string
    fatherName: string
    birthDate: string
  }
  education: {
    hasAreaCourse: NullableBoolean
    courseInstitution: string
    coursePeriod: string
    courseWorkloadHours: string
    professionalRegistration: string
    otherEducation: string
  }
  experience: {
    hasElderlyExperience: NullableBoolean
    experienceDuration: string
    attendedSituations: string
    routineSummary: string
    personalCareSummary: string
  }
  clinicalSkills: {
    oralMedication: NullableBoolean
    injectableOrTubeMedication: NullableBoolean
    vitalsMonitoring: NullableBoolean
    insulinApplication: NullableBoolean
    aspiration: NullableBoolean
    woundCare: NullableBoolean
    oralHygiene: NullableBoolean
    alertSignsRecognition: NullableBoolean
    emergencyManeuvers: NullableBoolean
    skillsNotes: string
  }
  behavior: {
    delaysAndUnexpected: string
    refusesCareHandling: string
    conflictHandling: string
    offensiveBehaviorHandling: string
    understandsHealthCondition: NullableBoolean
    privacyAgreement: NullableBoolean
  }
  emergencies: {
    firstEmergencyAction: string
    communicationProtocolAware: NullableBoolean
  }
  motivation: {
    motivation: string
  }
  history: {
    priorCompanies: string
    referredCaregiver: string
  }
}

export interface ProfessionalOperationalProfile {
  process: {
    interviewDate: string
  }
  documentation: {
    certificateCopyProvided: NullableBoolean
    criminalClearanceConsent: NullableBoolean
    documentPending: string
  }
  formalization: {
    hasMei: NullableBoolean
    driverLicenseCategory: string
    socialSecurityStatus: string
  }
  compensation: {
    knowsDailyRate: NullableBoolean
    rateFeedback: string
    paymentPreference: string
    baseRateOverride: number | null
  }
}

export interface ProfessionalHybridProfile {
  location: {
    address: string
    transportMode: string
    selfCommuteAware: NullableBoolean
  }
  workContext: {
    currentEmployment: string
    physicalLimitations: string
  }
  availabilityNarrative: {
    availabilitySummary: string
    preferredShift: string
    adaptsRoutineChanges: NullableBoolean
    acceptsCoverage: NullableBoolean
    acceptsRemainingShift: NullableBoolean
  }
}

export interface ProfessionalProfileData {
  curricular: ProfessionalCurricularProfile
  operational: ProfessionalOperationalProfile
  hybrid: ProfessionalHybridProfile
  interview: CandidateInterviewData
}

export const defaultProfessionalProfileData: ProfessionalProfileData = {
  curricular: {
    personal: {
      motherName: '',
      fatherName: '',
      birthDate: '',
    },
    education: {
      hasAreaCourse: null,
      courseInstitution: '',
      coursePeriod: '',
      courseWorkloadHours: '',
      professionalRegistration: '',
      otherEducation: '',
    },
    experience: {
      hasElderlyExperience: null,
      experienceDuration: '',
      attendedSituations: '',
      routineSummary: '',
      personalCareSummary: '',
    },
    clinicalSkills: {
      oralMedication: null,
      injectableOrTubeMedication: null,
      vitalsMonitoring: null,
      insulinApplication: null,
      aspiration: null,
      woundCare: null,
      oralHygiene: null,
      alertSignsRecognition: null,
      emergencyManeuvers: null,
      skillsNotes: '',
    },
    behavior: {
      delaysAndUnexpected: '',
      refusesCareHandling: '',
      conflictHandling: '',
      offensiveBehaviorHandling: '',
      understandsHealthCondition: null,
      privacyAgreement: null,
    },
    emergencies: {
      firstEmergencyAction: '',
      communicationProtocolAware: null,
    },
    motivation: {
      motivation: '',
    },
    history: {
      priorCompanies: '',
      referredCaregiver: '',
    },
  },
  operational: {
    process: {
      interviewDate: '',
    },
    documentation: {
      certificateCopyProvided: null,
      criminalClearanceConsent: null,
      documentPending: '',
    },
    formalization: {
      hasMei: null,
      driverLicenseCategory: '',
      socialSecurityStatus: '',
    },
    compensation: {
      knowsDailyRate: null,
      rateFeedback: '',
      paymentPreference: '',
      baseRateOverride: null,
    },
  },
  hybrid: {
    location: {
      address: '',
      transportMode: '',
      selfCommuteAware: null,
    },
    workContext: {
      currentEmployment: '',
      physicalLimitations: '',
    },
    availabilityNarrative: {
      availabilitySummary: '',
      preferredShift: '',
      adaptsRoutineChanges: null,
      acceptsCoverage: null,
      acceptsRemainingShift: null,
    },
  },
  interview: defaultCandidateInterviewData,
}

function mergeProfileData(raw: Partial<ProfessionalProfileData>): ProfessionalProfileData {
  return {
    curricular: {
      personal: {
        ...defaultProfessionalProfileData.curricular.personal,
        ...(raw.curricular?.personal || {}),
      },
      education: {
        ...defaultProfessionalProfileData.curricular.education,
        ...(raw.curricular?.education || {}),
      },
      experience: {
        ...defaultProfessionalProfileData.curricular.experience,
        ...(raw.curricular?.experience || {}),
      },
      clinicalSkills: {
        ...defaultProfessionalProfileData.curricular.clinicalSkills,
        ...(raw.curricular?.clinicalSkills || {}),
      },
      behavior: {
        ...defaultProfessionalProfileData.curricular.behavior,
        ...(raw.curricular?.behavior || {}),
      },
      emergencies: {
        ...defaultProfessionalProfileData.curricular.emergencies,
        ...(raw.curricular?.emergencies || {}),
      },
      motivation: {
        ...defaultProfessionalProfileData.curricular.motivation,
        ...(raw.curricular?.motivation || {}),
      },
      history: {
        ...defaultProfessionalProfileData.curricular.history,
        ...(raw.curricular?.history || {}),
      },
    },
    operational: {
      process: {
        ...defaultProfessionalProfileData.operational.process,
        ...(raw.operational?.process || {}),
      },
      documentation: {
        ...defaultProfessionalProfileData.operational.documentation,
        ...(raw.operational?.documentation || {}),
      },
      formalization: {
        ...defaultProfessionalProfileData.operational.formalization,
        ...(raw.operational?.formalization || {}),
      },
      compensation: {
        ...defaultProfessionalProfileData.operational.compensation,
        ...(raw.operational?.compensation || {}),
      },
    },
    hybrid: {
      location: {
        ...defaultProfessionalProfileData.hybrid.location,
        ...(raw.hybrid?.location || {}),
      },
      workContext: {
        ...defaultProfessionalProfileData.hybrid.workContext,
        ...(raw.hybrid?.workContext || {}),
      },
      availabilityNarrative: {
        ...defaultProfessionalProfileData.hybrid.availabilityNarrative,
        ...(raw.hybrid?.availabilityNarrative || {}),
      },
    },
    interview: mergeCandidateInterviewData(raw.interview),
  }
}

function isNewProfileFormat(value: any): value is ProfessionalProfileData {
  return Boolean(value && typeof value === 'object' && (value.curricular || value.operational || value.hybrid))
}

function mapLegacyProfileData(raw: any): ProfessionalProfileData {
  return mergeProfileData({
    curricular: {
      personal: {
        motherName: raw.personal?.motherName || '',
        fatherName: raw.personal?.fatherName || '',
        birthDate: raw.personal?.birthDate || '',
      },
      education: {
        hasAreaCourse: raw.education?.hasAreaCourse ?? null,
        courseInstitution: raw.education?.courseInstitution || '',
        coursePeriod: raw.education?.coursePeriod || '',
        courseWorkloadHours: raw.education?.courseWorkloadHours || '',
        professionalRegistration: raw.education?.professionalRegistration || '',
        otherEducation: raw.education?.otherEducation || '',
      },
      experience: {
        hasElderlyExperience: raw.experience?.hasElderlyExperience ?? null,
        experienceDuration: raw.experience?.experienceDuration || '',
        attendedSituations: raw.experience?.attendedSituations || '',
        routineSummary: raw.experience?.routineSummary || '',
        personalCareSummary: raw.experience?.personalCareSummary || '',
      },
      clinicalSkills: {
        oralMedication: raw.clinicalSkills?.oralMedication ?? null,
        injectableOrTubeMedication: raw.clinicalSkills?.injectableOrTubeMedication ?? null,
        vitalsMonitoring: raw.clinicalSkills?.vitalsMonitoring ?? null,
        insulinApplication: raw.clinicalSkills?.insulinApplication ?? null,
        aspiration: raw.clinicalSkills?.aspiration ?? null,
        woundCare: raw.clinicalSkills?.woundCare ?? null,
        oralHygiene: raw.clinicalSkills?.oralHygiene ?? null,
        alertSignsRecognition: raw.clinicalSkills?.alertSignsRecognition ?? null,
        emergencyManeuvers: raw.clinicalSkills?.emergencyManeuvers ?? null,
        skillsNotes: raw.clinicalSkills?.skillsNotes || '',
      },
      behavior: {
        delaysAndUnexpected: raw.behavior?.delaysAndUnexpected || '',
        refusesCareHandling: raw.behavior?.refusesCareHandling || '',
        conflictHandling: raw.behavior?.conflictHandling || '',
        offensiveBehaviorHandling: raw.behavior?.offensiveBehaviorHandling || '',
        understandsHealthCondition: raw.behavior?.understandsHealthCondition ?? null,
        privacyAgreement: raw.behavior?.privacyAgreement ?? null,
      },
      emergencies: {
        firstEmergencyAction: raw.emergencies?.firstEmergencyAction || '',
        communicationProtocolAware: raw.emergencies?.communicationProtocolAware ?? null,
      },
      motivation: {
        motivation: raw.motivation?.motivation || '',
      },
      history: {
        priorCompanies: raw.general?.priorCompanies || '',
        referredCaregiver: raw.general?.referredCaregiver || '',
      },
    },
    operational: {
      process: {
        interviewDate: raw.personal?.interviewDate || '',
      },
      documentation: {
        certificateCopyProvided: raw.education?.certificateCopyProvided ?? null,
        criminalClearanceConsent: raw.compliance?.criminalClearanceConsent ?? null,
        documentPending: raw.general?.documentPending || '',
      },
      formalization: {
        hasMei: raw.formalization?.hasMei ?? null,
        driverLicenseCategory: raw.formalization?.driverLicenseCategory || raw.formalization?.cnhCategory || '',
        socialSecurityStatus: raw.formalization?.socialSecurityStatus || '',
      },
      compensation: {
        knowsDailyRate: raw.compensation?.knowsDailyRate ?? null,
        rateFeedback: raw.compensation?.rateFeedback || '',
        paymentPreference: raw.compensation?.paymentPreference || '',
        baseRateOverride: typeof raw.compensation?.baseRateOverride === 'number'
          ? raw.compensation.baseRateOverride
          : null,
      },
    },
    hybrid: {
      location: {
        address: raw.personal?.address || '',
        transportMode: raw.logistics?.transportMode || '',
        selfCommuteAware: raw.logistics?.selfCommuteAware ?? null,
      },
      workContext: {
        currentEmployment: raw.general?.currentEmployment || '',
        physicalLimitations: raw.general?.physicalLimitations || '',
      },
      availabilityNarrative: {
        availabilitySummary: raw.availabilityInfo?.availabilitySummary || '',
        preferredShift: raw.availabilityInfo?.preferredShift || '',
        adaptsRoutineChanges: raw.availabilityInfo?.adaptsRoutineChanges ?? null,
        acceptsCoverage: raw.availabilityInfo?.acceptsCoverage ?? null,
        acceptsRemainingShift: raw.availabilityInfo?.acceptsRemainingShift ?? null,
      },
    },
    interview: defaultCandidateInterviewData,
  })
}

export function parseProfessionalProfileData(raw: string | Record<string, any> | null | undefined) {
  if (!raw) return mergeProfileData({})

  if (typeof raw === 'object') {
    if (isNewProfileFormat(raw)) {
      return mergeProfileData(raw)
    }
    return mapLegacyProfileData(raw)
  }

  try {
    const parsed = JSON.parse(raw)
    if (isNewProfileFormat(parsed)) {
      return mergeProfileData(parsed)
    }
    return mapLegacyProfileData(parsed)
  } catch {
    return mergeProfileData({})
  }
}

export function serializeProfessionalProfileData(value: ProfessionalProfileData) {
  return JSON.stringify(mergeProfileData(value))
}

export function validateProfessionalFormalization(profileData: ProfessionalProfileData) {
  const errors: Array<{ field: 'hasMei' | 'driverLicenseCategory'; message: string }> = []

  if (profileData.operational.formalization.hasMei === null) {
    errors.push({
      field: 'hasMei',
      message: 'Informe se o profissional possui MEI.',
    })
  }

  if (!['NAO_TEM', 'A', 'B', 'AB'].includes(profileData.operational.formalization.driverLicenseCategory)) {
    errors.push({
      field: 'driverLicenseCategory',
      message: 'Informe a categoria da CNH do profissional.',
    })
  }

  return errors
}

export function resolveProfessionalCityLabel(city?: string | null) {
  return canonicalizeCityLabel(city)?.label || ''
}

function parseAcceptedCitiesJson(raw?: string | null) {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return parseAssignedCityValues(parsed)
    }
  } catch {
    return parseAssignedCityValues(raw)
  }
  return []
}

export function extractLegacyAcceptedCities(rawProfileData?: string | null) {
  if (!rawProfileData) return []
  try {
    const parsed = JSON.parse(rawProfileData)
    const legacy = parsed?.logistics?.acceptedCities || ''
    return parseAssignedCityValues(
      typeof legacy === 'string'
        ? legacy.split(/[\n,;]+/).map((item) => item.trim()).filter(Boolean)
        : legacy
    )
  } catch {
    return []
  }
}

export function resolveProfessionalAcceptedCities(
  rawAcceptedCities?: string | null,
  rawProfileData?: string | null
) {
  const canonical = parseAcceptedCitiesJson(rawAcceptedCities)
  if (canonical.length > 0) return canonical
  return extractLegacyAcceptedCities(rawProfileData)
}
