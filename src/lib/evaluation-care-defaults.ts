import { buildCarePlanSnapshot } from '@/lib/care-plan'
import { CARE_TYPE, type ServiceSelection } from '@/lib/service-catalog'
import { type ScheduleDay } from '@/lib/schedule-utils'

type EvaluationCareSource = {
  serviceType?: string | null
  careNeeds?: string | null
  careSchedule?: string | null
}

const legacyServiceTypeHours: Record<string, number> = {
  PLANTAO_6H: 6,
  PLANTAO_12H: 12,
  PLANTAO_24H: 24,
  ACOMPANHAMENTO: 6,
  HOME_CARE: 12,
}

export type EvaluationCareDefaults = {
  careType: string
  hours: number
  shiftsPerMonth: number
  isNight: boolean
  selectedServices: ServiceSelection[]
  scheduleDays: ScheduleDay[]
  shiftScheduleDays: ScheduleDay[]
  serviceScheduleDays: ScheduleDay[]
  startDate: string
  endDate: string
  isIndefinite: boolean
}

export function getEvaluationCareDefaults(evaluation: EvaluationCareSource): EvaluationCareDefaults {
  const snapshot = buildCarePlanSnapshot(evaluation.careNeeds, evaluation.careSchedule)
  const scheduleDays = snapshot.careType === CARE_TYPE.SERVICO
    ? snapshot.serviceDays
    : snapshot.shiftDays
  const startDate = snapshot.startDate
  const isIndefinite = snapshot.isIndefinite
  const endDate = isIndefinite ? '' : snapshot.endDate

  let hours = legacyServiceTypeHours[evaluation.serviceType || ''] || 12
  let shiftsPerMonth = 20
  let isNight = false
  let selectedServices: ServiceSelection[] = []

  if (snapshot.hasShiftComponent && snapshot.shiftDays.length > 0) {
    hours = snapshot.shiftMetrics.hoursPerDay
    shiftsPerMonth = snapshot.shiftMetrics.shiftsPerMonth
    isNight = snapshot.shiftMetrics.isNight
  }

  if (snapshot.careType === CARE_TYPE.PLANTAO) {
    selectedServices = snapshot.additionalServices
  } else if (snapshot.careType === CARE_TYPE.HIBRIDO) {
    selectedServices = [...snapshot.services, ...snapshot.additionalServices]
  } else {
    selectedServices = snapshot.services
  }

  return {
    careType: snapshot.careType || CARE_TYPE.PLANTAO,
    hours,
    shiftsPerMonth,
    isNight,
    selectedServices,
    scheduleDays: scheduleDays as ScheduleDay[],
    shiftScheduleDays: snapshot.shiftDays,
    serviceScheduleDays: snapshot.serviceDays,
    startDate,
    endDate,
    isIndefinite,
  }
}
