import { prisma } from '@/lib/prisma'
import { compareCityLabels, parseAssignedCityValues } from '@/lib/city-utils'

export const EVALUATION_CASE_STATUS = {
  DISPONIVEL: 'DISPONIVEL',
  ATRIBUIDO: 'ATRIBUIDO',
  EM_AVALIACAO: 'EM_AVALIACAO',
  CONCLUIDO: 'CONCLUIDO',
  CANCELADO: 'CANCELADO',
} as const

export type AppUserRecord = {
  id: number
  name: string
  role: string
  city: string | null
  address: string | null
  neighborhood?: string | null
  zipCode?: string | null
  assignedCities: string | null
}

export function parseAssignedCities(raw?: string | null) {
  if (!raw) return []

  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return parseAssignedCityValues(parsed)
    }
  } catch {
    // Fall back to comma-separated legacy/plain text parsing.
  }

  return parseAssignedCityValues(raw)
}

export function serializeAssignedCities(cities?: string[] | null) {
  return JSON.stringify(parseAssignedCityValues(cities || []))
}

export function getCoverageCities(user: Pick<AppUserRecord, 'city' | 'assignedCities'>) {
  return parseAssignedCityValues([user.city || '', ...parseAssignedCities(user.assignedCities)])
}

export function cityMatchesCoverage(city: string | null | undefined, coverageCities: string[]) {
  return coverageCities.some((candidate) => compareCityLabels(city, candidate))
}

export function filterCasesByCoverage<T extends { city: string }>(cases: T[], coverageCities: string[]) {
  return cases.filter((item) => cityMatchesCoverage(item.city, coverageCities))
}

export async function getAuthUserRecord(userId: number) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      role: true,
      city: true,
      address: true,
      neighborhood: true,
      zipCode: true,
      assignedCities: true,
    },
  })
}

export async function canUserAccessPatient(user: AppUserRecord, patientId: number) {
  if (user.role === 'ADMIN') return true

  const [assignedCase, ownEvaluation] = await Promise.all([
    prisma.evaluationCase.findFirst({
      where: {
        patientId,
        assignedEvaluatorId: user.id,
      },
      select: { id: true },
    }),
    prisma.evaluation.findFirst({
      where: {
        patientId,
        evaluatorId: user.id,
      },
      select: { id: true },
    }),
  ])

  return Boolean(assignedCase || ownEvaluation)
}

export async function canUserAccessEvaluation(user: AppUserRecord, evaluationId: number) {
  if (user.role === 'ADMIN') return true

  const evaluation = await prisma.evaluation.findFirst({
    where: {
      id: evaluationId,
      OR: [
        { evaluatorId: user.id },
        { evaluationCase: { assignedEvaluatorId: user.id } },
      ],
    },
    select: { id: true },
  })

  return Boolean(evaluation)
}
