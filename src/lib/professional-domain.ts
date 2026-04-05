import { parseAssignedCityValues } from '@/lib/city-utils'
import {
  resolveProfessionalCityLabel,
  resolveProfessionalAcceptedCities,
  parseProfessionalProfileData,
  type ProfessionalProfileData,
  serializeProfessionalProfileData,
} from '@/lib/professional-profile'

export interface ProfessionalRecordLike {
  id?: number | string
  name?: string
  cpf?: string
  phone?: string | null
  email?: string | null
  city?: string | null
  acceptedCities?: string | null
  type?: string
  gender?: string | null
  status?: string
  notes?: string | null
  profileData?: string | null
  availableHours?: string | null
  preferredHours?: string | null
  avoidHours?: string | null
  unavailableDates?: string | null
  documents?: any[]
  createdAt?: string | Date
  updatedAt?: string | Date
}

export interface SerializedProfessional extends ProfessionalRecordLike {
  city: string
  cityLabel: string
  acceptedCities: string
  acceptedCitiesList: string[]
  curricularProfile: ProfessionalProfileData['curricular']
  operationalProfile: ProfessionalProfileData['operational']
  hybridProfile: ProfessionalProfileData['hybrid']
}

export function serializeAcceptedCities(value: string[] | undefined) {
  return JSON.stringify(parseAssignedCityValues(value || []))
}

export function normalizeProfessionalProfileInput(raw: string | ProfessionalProfileData | null | undefined) {
  if (typeof raw === 'string' || !raw) {
    return parseProfessionalProfileData(raw || null)
  }
  return parseProfessionalProfileData(serializeProfessionalProfileData(raw))
}

export function serializeProfessional(professional: ProfessionalRecordLike): SerializedProfessional {
  const normalizedProfile = parseProfessionalProfileData(professional.profileData || null)
  const cityLabel = resolveProfessionalCityLabel(professional.city)
  const acceptedCitiesList = resolveProfessionalAcceptedCities(professional.acceptedCities, professional.profileData)

  return {
    ...professional,
    city: cityLabel,
    cityLabel,
    acceptedCities: serializeAcceptedCities(acceptedCitiesList),
    acceptedCitiesList,
    curricularProfile: normalizedProfile.curricular,
    operationalProfile: normalizedProfile.operational,
    hybridProfile: normalizedProfile.hybrid,
  }
}
