import {
  INTERVIEW_SOCIAL_SECURITY_OPTIONS,
  INTERVIEW_TRANSPORT_OPTIONS,
  listSelectedInterviewSituationLabels,
  parseCandidateInterviewData,
  type CandidateInterviewData,
} from '@/lib/candidate-interview'
import {
  defaultProfessionalProfileData,
  serializeProfessionalProfileData,
} from '@/lib/professional-profile'
import { serializeAcceptedCities } from '@/lib/professional-domain'
import { parseAssignedCityValues } from '@/lib/city-utils'
import {
  mapCandidateAvailabilityToProfessionalSlots,
  normalizeProfessionalAvailabilitySlots,
  serializeProfessionalAvailabilitySlots,
} from '@/lib/professional-availability'

interface CandidateForConversion {
  fullName: string
  professionalType: string
  cpf: string
  phone: string
  email: string
  professionalRegistration: string | null
  city: string
  neighborhoods?: string | string[] | null
  weeklyAvailability: string
  preferredHours?: string | null
  avoidHours?: string | null
  unavailableDates?: string | null
  notes?: string | null
  interviewDate?: string | Date | null
  interviewNotes?: string | null
  interviewData?: string | CandidateInterviewData | null
}

function parseNeighborhoods(raw: string | string[] | null | undefined) {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item || '').trim()).filter(Boolean)
  }

  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        return parsed.map((item) => String(item || '').trim()).filter(Boolean)
      }
    } catch {
      return raw.split(',').map((item) => item.trim()).filter(Boolean)
    }
  }

  return []
}

function yesNoText(value: boolean | null) {
  if (value === true) return 'Sim'
  if (value === false) return 'Nao'
  return 'Nao informado'
}

function firstFilled(...values: Array<string | null | undefined>) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim()
    }
  }
  return ''
}

function buildPersonalCareSummary(interviewData: CandidateInterviewData) {
  const items: string[] = []

  const bathing = interviewData.clinicalSkills.bathingComfort
  if (bathing === 'TRANQUILO') items.push('Banho: tranquilo')
  if (bathing === 'COM_RESTRICAO') {
    items.push(
      `Banho: com restricao${interviewData.clinicalSkills.bathingRestriction ? ` (${interviewData.clinicalSkills.bathingRestriction})` : ''}`
    )
  }

  const diaper = interviewData.clinicalSkills.diaperChangeComfort
  if (diaper === 'TRANQUILO') items.push('Troca de fraldas: tranquilo')
  if (diaper === 'COM_RESTRICAO') {
    items.push(
      `Troca de fraldas: com restricao${interviewData.clinicalSkills.diaperChangeRestriction ? ` (${interviewData.clinicalSkills.diaperChangeRestriction})` : ''}`
    )
  }

  const feeding = interviewData.clinicalSkills.feedingComfort
  if (feeding === 'TRANQUILO') items.push('Alimentacao: tranquilo')
  if (feeding === 'COM_RESTRICAO') {
    items.push(
      `Alimentacao: com restricao${interviewData.clinicalSkills.feedingRestriction ? ` (${interviewData.clinicalSkills.feedingRestriction})` : ''}`
    )
  }

  if (interviewData.clinicalSkills.oralHygiene !== null) {
    items.push(`Higiene bucal: ${yesNoText(interviewData.clinicalSkills.oralHygiene)}`)
  }

  return items.join('\n')
}

function buildClinicalSkillsNotes(interviewData: CandidateInterviewData) {
  const items: string[] = []

  if (interviewData.clinicalSkills.hasOwnDevices !== null) {
    items.push(`Possui aparelhos proprios: ${yesNoText(interviewData.clinicalSkills.hasOwnDevices)}`)
  }
  if (interviewData.clinicalSkills.ownDevices.trim()) {
    items.push(`Aparelhos proprios: ${interviewData.clinicalSkills.ownDevices.trim()}`)
  }
  if (interviewData.clinicalSkills.tracheostomyCare !== null) {
    items.push(`Traqueostomia: ${yesNoText(interviewData.clinicalSkills.tracheostomyCare)}`)
  }
  if (interviewData.clinicalSkills.probeCare !== null) {
    items.push(`Sondas: ${yesNoText(interviewData.clinicalSkills.probeCare)}`)
  }
  if (interviewData.clinicalSkills.oralAspiration !== null) {
    items.push(`Aspiracao bucal: ${yesNoText(interviewData.clinicalSkills.oralAspiration)}`)
  }
  if (interviewData.clinicalSkills.colostomyCare !== null) {
    items.push(`Colostomia: ${yesNoText(interviewData.clinicalSkills.colostomyCare)}`)
  }
  if (interviewData.clinicalSkills.physicalLimitations.trim()) {
    items.push(`Limitacoes fisicas: ${interviewData.clinicalSkills.physicalLimitations.trim()}`)
  }

  return items.join('\n')
}

function buildRateFeedback(interviewData: CandidateInterviewData) {
  const items: string[] = []

  if (interviewData.compensation.rateOpinion === 'ADEQUADO') {
    items.push('Valor percebido como adequado')
  } else if (interviewData.compensation.rateOpinion === 'BAIXO') {
    items.push('Valor percebido como baixo')
  }

  if (interviewData.compensation.expectedRate.trim()) {
    items.push(`Expectativa: R$ ${interviewData.compensation.expectedRate.trim()}`)
  }

  if (interviewData.compensation.currentDailyRate.trim()) {
    items.push(`Diaria atual: R$ ${interviewData.compensation.currentDailyRate.trim()}`)
  }

  if (interviewData.compensation.nextDayPaymentRate.trim()) {
    items.push(`Pagamento no dia seguinte: R$ ${interviewData.compensation.nextDayPaymentRate.trim()}`)
  }

  if (interviewData.compensation.monthlyPaymentRate.trim()) {
    items.push(`Pagamento mensal: R$ ${interviewData.compensation.monthlyPaymentRate.trim()}`)
  }

  return items.join(' | ')
}

function buildDocumentPending(interviewData: CandidateInterviewData) {
  const items: string[] = []

  if (interviewData.education.canSendCertificateCopy === false) {
    items.push('Certificados ainda nao enviados')
  }
  if (interviewData.formalization.criminalClearanceConsent === false) {
    items.push('Nao confirmou envio dos antecedentes criminais')
  }
  if (interviewData.personal.hasGovBr === false) {
    items.push('Sem acesso proprio ao gov.br')
  }
  if (interviewData.personal.hasGovBrSupport === true) {
    items.push('Possui ajuda para acessar gov.br')
  }

  return items.join('\n')
}

function buildTransportSummary(interviewData: CandidateInterviewData) {
  const labelMap = Object.fromEntries(
    INTERVIEW_TRANSPORT_OPTIONS.map((option) => [option.value, option.label])
  )

  return interviewData.logistics.transportModes
    .map((value) => labelMap[value] || value)
    .join(', ')
}

function buildSocialSecuritySummary(interviewData: CandidateInterviewData) {
  const labelMap = Object.fromEntries(
    INTERVIEW_SOCIAL_SECURITY_OPTIONS.map((option) => [option.value, option.label])
  )

  const items: string[] = interviewData.formalization.socialSecurityStatuses
    .map((value) => labelMap[value] || value)

  if (interviewData.formalization.socialSecurityNotes.trim()) {
    items.push(interviewData.formalization.socialSecurityNotes.trim())
  }

  return items.join(' | ')
}

function buildCurrentEmploymentSummary(interviewData: CandidateInterviewData) {
  const items: string[] = []

  if (interviewData.experience.priorCompanies.trim()) {
    items.push(interviewData.experience.priorCompanies.trim())
  }

  if (interviewData.experience.hasCurrentEmployment !== null) {
    items.push(
      interviewData.experience.hasCurrentEmployment
        ? 'Possui vinculo/emprego fixo atualmente'
        : 'Nao possui vinculo/emprego fixo atualmente'
    )
  }

  return items.join('\n')
}

function buildReferralSummary(interviewData: CandidateInterviewData) {
  if (interviewData.referral.knowsReferral === false) {
    return 'Nao indicou outro profissional'
  }

  const items: string[] = []
  if (interviewData.referral.knowsReferral === true) {
    items.push('Indicou outro profissional')
  }
  if (interviewData.referral.referralName.trim()) {
    items.push(`Nome: ${interviewData.referral.referralName.trim()}`)
  }
  if (interviewData.referral.referralContact.trim()) {
    items.push(`Contato: ${interviewData.referral.referralContact.trim()}`)
  }

  return items.join(' | ')
}

function buildAcceptedCities(interviewData: CandidateInterviewData, fallbackCity: string) {
  const items = interviewData.logistics.acceptedCities
    .split(/[\n,;]+/)
    .map((item) => item.trim())
    .filter(Boolean)

  return parseAssignedCityValues([
    fallbackCity.trim(),
    ...items,
  ])
}

export function buildProfessionalCreateDataFromCandidate(candidate: CandidateForConversion) {
  const availableSlots = mapCandidateAvailabilityToProfessionalSlots(candidate.weeklyAvailability)
  const normalizedPreferredSlots = normalizeProfessionalAvailabilitySlots(candidate.preferredHours)
  const normalizedAvoidSlots = normalizeProfessionalAvailabilitySlots(candidate.avoidHours)
  const preferredSlots = normalizedPreferredSlots.length > 0
    ? serializeProfessionalAvailabilitySlots(normalizedPreferredSlots)
    : null
  const avoidSlots = normalizedAvoidSlots.length > 0
    ? serializeProfessionalAvailabilitySlots(normalizedAvoidSlots)
    : null
  const unavailableDates = candidate.unavailableDates || null
  const neighborhoods = parseNeighborhoods(candidate.neighborhoods)
  const interviewDate = candidate.interviewDate
    ? new Date(candidate.interviewDate).toISOString().slice(0, 10)
    : ''
  const interviewData = parseCandidateInterviewData(candidate.interviewData)
  const attendedSituations = listSelectedInterviewSituationLabels(interviewData)
  const acceptedCities = buildAcceptedCities(interviewData, candidate.city)

  const profileData = {
    ...defaultProfessionalProfileData,
    curricular: {
      ...defaultProfessionalProfileData.curricular,
      personal: {
        motherName: interviewData.personal.motherName,
        fatherName: interviewData.personal.fatherName,
        birthDate: interviewData.personal.birthDate,
      },
      education: {
        hasAreaCourse: interviewData.education.hasAreaCourse,
        courseInstitution: interviewData.education.courseInstitution,
        coursePeriod: interviewData.education.coursePeriod,
        courseWorkloadHours: interviewData.education.courseWorkloadHours,
        professionalRegistration: firstFilled(
          interviewData.education.professionalRegistrationNumber,
          candidate.professionalRegistration
        ),
        otherEducation: interviewData.education.otherEducation,
      },
      experience: {
        hasElderlyExperience: interviewData.experience.hasElderlyExperience,
        experienceDuration: firstFilled(
          interviewData.experience.elderlyExperienceDuration,
          interviewData.history.careExperienceTime
        ),
        attendedSituations: [
          attendedSituations.join(', '),
          interviewData.experience.otherSituations.trim(),
        ].filter(Boolean).join(' | '),
        routineSummary: interviewData.experience.routineSummary,
        personalCareSummary: buildPersonalCareSummary(interviewData),
      },
      clinicalSkills: {
        oralMedication: interviewData.clinicalSkills.oralMedication,
        injectableOrTubeMedication:
          interviewData.clinicalSkills.injectableMedication === null
          && interviewData.clinicalSkills.tubeMedication === null
            ? null
            : Boolean(interviewData.clinicalSkills.injectableMedication || interviewData.clinicalSkills.tubeMedication),
        vitalsMonitoring:
          interviewData.clinicalSkills.pressureMonitoring === null
          && interviewData.clinicalSkills.temperatureMonitoring === null
          && interviewData.clinicalSkills.glucoseMonitoring === null
          && interviewData.clinicalSkills.saturationMonitoring === null
            ? null
            : Boolean(
              interviewData.clinicalSkills.pressureMonitoring
              || interviewData.clinicalSkills.temperatureMonitoring
              || interviewData.clinicalSkills.glucoseMonitoring
              || interviewData.clinicalSkills.saturationMonitoring
            ),
        insulinApplication: interviewData.clinicalSkills.insulinApplication,
        aspiration:
          interviewData.clinicalSkills.oralAspiration === null
          && interviewData.clinicalSkills.tracheostomyCare === null
            ? null
            : Boolean(interviewData.clinicalSkills.oralAspiration || interviewData.clinicalSkills.tracheostomyCare),
        woundCare: interviewData.clinicalSkills.woundCare,
        oralHygiene: interviewData.clinicalSkills.oralHygiene,
        alertSignsRecognition: interviewData.behavior.alertSignsHandling.trim() ? true : null,
        emergencyManeuvers: interviewData.clinicalSkills.emergencyManeuvers,
        skillsNotes: buildClinicalSkillsNotes(interviewData),
      },
      behavior: {
        delaysAndUnexpected: interviewData.availability.awareNeedToCommunicateAbsence === null
          ? ''
          : interviewData.availability.awareNeedToCommunicateAbsence
            ? 'Ciente de que precisa comunicar imprevistos o quanto antes.'
            : 'Nao confirmou rotina de comunicacao de imprevistos.',
        refusesCareHandling: interviewData.behavior.refusalHandling,
        conflictHandling: interviewData.behavior.conflictHandling,
        offensiveBehaviorHandling: interviewData.behavior.difficultBehaviorHandling,
        understandsHealthCondition: interviewData.behavior.understandsBehaviorAsCondition,
        privacyAgreement: interviewData.behavior.privacyHandling.trim() ? true : null,
      },
      emergencies: {
        firstEmergencyAction: interviewData.emergency.firstAction,
        communicationProtocolAware: interviewData.emergency.protocolAware,
      },
      motivation: {
        motivation: [
          interviewData.history.areaMotivation.trim(),
          interviewData.history.workMotivation.trim(),
        ].filter(Boolean).join('\n\n'),
      },
      history: {
        priorCompanies: buildCurrentEmploymentSummary(interviewData),
        referredCaregiver: buildReferralSummary(interviewData),
      },
    },
    operational: {
      ...defaultProfessionalProfileData.operational,
      process: {
        interviewDate,
      },
      documentation: {
        certificateCopyProvided: interviewData.education.canSendCertificateCopy,
        criminalClearanceConsent: interviewData.formalization.criminalClearanceConsent,
        documentPending: buildDocumentPending(interviewData),
      },
      formalization: {
        hasMei: interviewData.formalization.meiStatus === 'SIM',
        driverLicenseCategory: interviewData.formalization.driverLicenseCategory,
        socialSecurityStatus: buildSocialSecuritySummary(interviewData),
      },
      compensation: {
        knowsDailyRate: interviewData.compensation.awareNextDayPayment,
        rateFeedback: buildRateFeedback(interviewData),
        paymentPreference: interviewData.compensation.paymentPreference,
        baseRateOverride: null,
      },
    },
    hybrid: {
      ...defaultProfessionalProfileData.hybrid,
      location: {
        address: interviewData.personal.address,
        transportMode: buildTransportSummary(interviewData),
        selfCommuteAware: interviewData.logistics.selfCommuteAware,
      },
      workContext: {
        currentEmployment: buildCurrentEmploymentSummary(interviewData),
        physicalLimitations: interviewData.clinicalSkills.physicalLimitations,
      },
      availabilityNarrative: {
        availabilitySummary: firstFilled(
          interviewData.availability.availableDays,
          availableSlots.length > 0
            ? 'Disponibilidade convertida automaticamente a partir do cadastro do candidato.'
            : ''
        ),
        preferredShift: interviewData.availability.preferredShift,
        adaptsRoutineChanges: interviewData.availability.adaptsRoutineChanges,
        acceptsCoverage: interviewData.availability.acceptsCoverage,
        acceptsRemainingShift: interviewData.availability.acceptsCoverage,
      },
    },
    interview: interviewData,
  }

  const notes = [
    candidate.notes?.trim(),
    candidate.interviewNotes?.trim()
      ? `Observacoes de entrevista: ${candidate.interviewNotes.trim()}`
      : '',
    neighborhoods.length > 0
      ? `Bairros de interesse do candidato: ${neighborhoods.join(', ')}`
      : '',
    acceptedCities.length > 0
      ? `Cidades aceitas: ${acceptedCities.join(', ')}`
      : '',
    interviewData.history.areaMotivation.trim()
      ? `Motivacao principal: ${interviewData.history.areaMotivation.trim()}`
      : '',
    'Origem: conversao manual a partir do modulo de candidatos.',
  ].filter(Boolean).join('\n\n')

  return {
    name: candidate.fullName.trim(),
    cpf: candidate.cpf,
    phone: candidate.phone,
    email: candidate.email,
    city: candidate.city,
    acceptedCities: serializeAcceptedCities(acceptedCities),
    type: candidate.professionalType,
    gender: null,
    status: 'ATIVO',
    notes: notes || null,
    profileData: serializeProfessionalProfileData(profileData),
    availableHours: availableSlots.length > 0
      ? serializeProfessionalAvailabilitySlots(availableSlots)
      : null,
    preferredHours: preferredSlots,
    avoidHours: avoidSlots,
    unavailableDates,
  }
}
