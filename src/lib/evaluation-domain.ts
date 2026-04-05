import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { syncPatientOperationalStatus } from '@/lib/patient-status'

function logEvaluationStatusChange(evaluationId: number, fromStatus: string, toStatus: string) {
  console.log(`[EVALUATION_STATUS] evaluationId=${evaluationId} ${fromStatus} -> ${toStatus}`)
}

export class EvaluationDomainError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'EvaluationDomainError'
    this.status = status
  }
}

export const evaluationInclude = {
  patient: {
    select: {
      id: true,
      name: true,
      cpf: true,
      phone: true,
      status: true,
    },
  },
  evaluator: {
    select: {
      id: true,
      name: true,
      role: true,
    },
  },
  proposals: {
    orderBy: { createdAt: 'desc' },
    take: 5,
  },
} satisfies Prisma.EvaluationInclude

type EvaluationRecord = Prisma.EvaluationGetPayload<{
  include: typeof evaluationInclude
}>

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

function serializeEvaluation(evaluation: EvaluationRecord) {
  const discovery = parseJson(evaluation.discovery, {})
  const personalData = parseJson(evaluation.personalData, {})
  const diagnoses = parseJson(evaluation.diagnoses, {})
  const medications = parseJson(evaluation.medications, {})
  const abemid = parseJson(evaluation.abemid, {})
  const katzScale = parseJson(evaluation.katzScale, {})
  const contractClauses = parseJson(evaluation.contractClauses, {})
  const careNeeds = parseJson(evaluation.careNeeds, {})
  const careSchedule = parseJson(evaluation.careSchedule, {})
  const matchPreferences = parseJson(evaluation.matchPreferences, {})

  return {
    ...evaluation,
    discovery,
    personalData,
    diagnoses,
    medications,
    abemid,
    katzScale,
    contractClauses,
    careNeeds,
    careSchedule,
    matchPreferences,
  }
}

export async function listEvaluations(options?: {
  patientId?: number
  evaluatorId?: number
  status?: string
}) {
  const where: Prisma.EvaluationWhereInput = {}

  if (options?.patientId) {
    where.patientId = options.patientId
  }

  if (options?.evaluatorId) {
    where.evaluatorId = options.evaluatorId
  }

  if (options?.status) {
    where.status = options.status
  }

  const evaluations = await prisma.evaluation.findMany({
    where,
    include: evaluationInclude,
    orderBy: { createdAt: 'desc' },
  })

  return evaluations.map(serializeEvaluation)
}

export async function getEvaluationById(id: number) {
  const evaluation = await prisma.evaluation.findUnique({
    where: { id },
    include: evaluationInclude,
  })

  if (!evaluation) {
    throw new EvaluationDomainError(404, 'Avaliação não encontrada')
  }

  return serializeEvaluation(evaluation)
}

export async function createEvaluation(input: {
  patientId: number
  evaluatorId: number
  status?: string
  currentStep?: number
  discovery?: string | null
  personalData?: string | null
  diagnoses?: string | null
  fallHistory?: string | null
  assistiveDevices?: string | null
  medications?: string | null
  abemid?: string | null
  katzScale?: string | null
  contractClauses?: string | null
  careNeeds?: string | null
  careSchedule?: string | null
  matchPreferences?: string | null
  clinicalCondition?: string
  mobility?: string
  consciousness?: string
  feeding?: string
  hygiene?: string
  specialNeeds?: string
  serviceType?: string
  frequency?: string
  shift?: string
  observations?: string
  recommendedProfType?: string | null
  riskLevel?: string | null
}) {
  const patient = await prisma.patient.findUnique({
    where: { id: input.patientId },
    select: { id: true, status: true },
  })

  if (!patient) {
    throw new EvaluationDomainError(400, 'Paciente não encontrado')
  }

  const evaluation = await prisma.evaluation.create({
    data: {
      patientId: input.patientId,
      evaluatorId: input.evaluatorId,
      status: input.status || 'EM_ANDAMENTO',
      currentStep: input.currentStep || 1,
      discovery: input.discovery || null,
      personalData: input.personalData || null,
      diagnoses: input.diagnoses || null,
      fallHistory: input.fallHistory || null,
      assistiveDevices: input.assistiveDevices || null,
      medications: input.medications || null,
      abemid: input.abemid || null,
      katzScale: input.katzScale || null,
      contractClauses: input.contractClauses || null,
      careNeeds: input.careNeeds || null,
      careSchedule: input.careSchedule || null,
      matchPreferences: input.matchPreferences || null,
      clinicalCondition: input.clinicalCondition || '',
      mobility: input.mobility || '',
      consciousness: input.consciousness || '',
      feeding: input.feeding || '',
      hygiene: input.hygiene || '',
      specialNeeds: input.specialNeeds || '',
      serviceType: input.serviceType || '',
      frequency: input.frequency || '',
      shift: input.shift || '',
      observations: input.observations || '',
      recommendedProfType: input.recommendedProfType || null,
      riskLevel: input.riskLevel || null,
    },
    include: evaluationInclude,
  })

  if (patient.status === 'LEAD') {
    await prisma.patient.update({
      where: { id: input.patientId },
      data: { status: 'AVALIADO' },
    })
  }

  return serializeEvaluation(evaluation)
}

export async function updateEvaluation(
  id: number,
  input: Partial<{
    status: string
    currentStep: number
    discovery: string | null
    personalData: string | null
    diagnoses: string | null
    fallHistory: string | null
    assistiveDevices: string | null
    medications: string | null
    abemid: string | null
    katzScale: string | null
    contractClauses: string | null
    careNeeds: string | null
    careSchedule: string | null
    matchPreferences: string | null
    clinicalCondition: string
    mobility: string
    consciousness: string
    feeding: string
    hygiene: string
    specialNeeds: string
    serviceType: string
    frequency: string
    shift: string
    observations: string
    recommendedProfType: string | null
    riskLevel: string | null
  }>
) {
  const existing = await prisma.evaluation.findUnique({
    where: { id },
    select: { id: true, status: true, patientId: true },
  })

  if (!existing) {
    throw new EvaluationDomainError(404, 'Avaliação não encontrada')
  }

  const evaluation = await prisma.evaluation.update({
    where: { id },
    data: {
      ...(input.status && { status: input.status }),
      ...(input.currentStep !== undefined && { currentStep: input.currentStep }),
      ...(input.discovery !== undefined && { discovery: input.discovery }),
      ...(input.personalData !== undefined && { personalData: input.personalData }),
      ...(input.diagnoses !== undefined && { diagnoses: input.diagnoses }),
      ...(input.fallHistory !== undefined && { fallHistory: input.fallHistory }),
      ...(input.assistiveDevices !== undefined && { assistiveDevices: input.assistiveDevices }),
      ...(input.medications !== undefined && { medications: input.medications }),
      ...(input.abemid !== undefined && { abemid: input.abemid }),
      ...(input.katzScale !== undefined && { katzScale: input.katzScale }),
      ...(input.contractClauses !== undefined && { contractClauses: input.contractClauses }),
      ...(input.careNeeds !== undefined && { careNeeds: input.careNeeds }),
      ...(input.careSchedule !== undefined && { careSchedule: input.careSchedule }),
      ...(input.matchPreferences !== undefined && { matchPreferences: input.matchPreferences }),
      ...(input.clinicalCondition !== undefined && { clinicalCondition: input.clinicalCondition }),
      ...(input.mobility !== undefined && { mobility: input.mobility }),
      ...(input.consciousness !== undefined && { consciousness: input.consciousness }),
      ...(input.feeding !== undefined && { feeding: input.feeding }),
      ...(input.hygiene !== undefined && { hygiene: input.hygiene }),
      ...(input.specialNeeds !== undefined && { specialNeeds: input.specialNeeds }),
      ...(input.serviceType !== undefined && { serviceType: input.serviceType }),
      ...(input.frequency !== undefined && { frequency: input.frequency }),
      ...(input.shift !== undefined && { shift: input.shift }),
      ...(input.observations !== undefined && { observations: input.observations }),
      ...(input.recommendedProfType !== undefined && { recommendedProfType: input.recommendedProfType }),
      ...(input.riskLevel !== undefined && { riskLevel: input.riskLevel }),
    },
    include: evaluationInclude,
  })

  if (input.status === 'CONCLUIDA' && existing.status !== 'CONCLUIDA') {
    logEvaluationStatusChange(id, existing.status, 'CONCLUIDA')
    await syncPatientOperationalStatus(existing.patientId, {
      noSignedContractFallback: 'preserve',
    })
  }

  return serializeEvaluation(evaluation)
}

export async function deleteEvaluation(id: number) {
  const existing = await prisma.evaluation.findUnique({
    where: { id },
    select: { id: true },
  })

  if (!existing) {
    throw new EvaluationDomainError(404, 'Avaliação não encontrada')
  }

  await prisma.evaluation.delete({
    where: { id },
  })
}

export function isEvaluationDomainError(error: unknown): error is EvaluationDomainError {
  return error instanceof EvaluationDomainError
}