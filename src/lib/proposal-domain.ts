import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { resolvePatientContacts } from '@/lib/patient-contact-utils'
import { syncPatientOperationalStatus } from '@/lib/patient-status'
import { syncProposalTemplateSnapshot } from '@/lib/proposal-template-snapshot'
import {
  CARE_TYPE,
  normalizeCareType,
  normalizeServiceSelections,
  serializeServiceSelections,
  splitSelectionsByCategory,
  type ServiceSelection,
} from '@/lib/service-catalog'

function logProposalStatusChange(proposalId: number, fromStatus: string, toStatus: string) {
  console.log(`[PROPOSAL_STATUS] proposalId=${proposalId} ${fromStatus} -> ${toStatus}`)
}

async function safeSyncProposalTemplateSnapshot(proposalId: number) {
  try {
    await syncProposalTemplateSnapshot(proposalId)
  } catch (error) {
    console.error(`[PROPOSAL_TEMPLATE_SNAPSHOT] proposalId=${proposalId}`, error)
  }
}

type JsonRecord = Record<string, unknown>

export class ProposalDomainError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ProposalDomainError'
    this.status = status
  }
}

export const proposalInclude = {
  patient: {
    select: {
      id: true,
      name: true,
      cpf: true,
      phone: true,
      email: true,
      emergencyContact: true,
      emergencyPhone: true,
      contractResponsibleCpf: true,
      contractResponsibleAddress: true,
      contractSignatureDate: true,
      contractSignatureLocation: true,
      contacts: {
        orderBy: { sortOrder: 'asc' },
      },
    },
  },
  evaluation: true,
  admin: {
    select: {
      id: true,
      name: true,
    },
  },
} satisfies Prisma.ProposalInclude

type ProposalRecord = Prisma.ProposalGetPayload<{
  include: typeof proposalInclude
}>

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback

  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

function serializeProposal(proposal: ProposalRecord) {
  return {
    ...proposal,
    contactSnapshot: proposal.patient
      ? resolvePatientContacts(proposal.patient, proposal.patient.contacts || [])
      : null,
  }
}

function loadFallbackSelections(careNeedsRaw: string | null | undefined) {
  const careNeeds = parseJson<JsonRecord>(careNeedsRaw, {})
  const detectedCareType = normalizeCareType(careNeeds.careType)

  let fallbackSelections: ServiceSelection[] = []

  if (detectedCareType === CARE_TYPE.SERVICO) {
    fallbackSelections = normalizeServiceSelections(careNeeds.services)
  } else if (detectedCareType === CARE_TYPE.HIBRIDO) {
    fallbackSelections = [
      ...normalizeServiceSelections(careNeeds.services),
      ...normalizeServiceSelections(careNeeds.additionalServices),
    ]
  } else if (detectedCareType === CARE_TYPE.PLANTAO) {
    fallbackSelections = normalizeServiceSelections(careNeeds.additionalServices)
  }

  return {
    detectedCareType,
    fallbackSelections,
  }
}

function toNullableString(value: unknown) {
  return typeof value === 'string' ? value || null : null
}

function toNullableNumber(value: unknown) {
  if (value === null || value === undefined || value === '') return null
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric : null
}

export function normalizeCreateProposalInput(raw: Record<string, unknown>, adminId: number) {
  const patientId = Number(raw.patientId)
  const evaluationId = Number(raw.evaluationId)
  const value = Number(raw.value)

  return {
    patientId,
    evaluationId,
    adminId,
    value,
    description: typeof raw.description === 'string' ? raw.description : '',
    serviceDetails: typeof raw.serviceDetails === 'string' ? raw.serviceDetails : '',
    status: typeof raw.status === 'string' ? raw.status : 'RASCUNHO',
    careType: typeof raw.careType === 'string' ? raw.careType : null,
    pricingBreakdown:
      raw.pricingBreakdown == null
        ? null
        : typeof raw.pricingBreakdown === 'string'
        ? raw.pricingBreakdown
        : JSON.stringify(raw.pricingBreakdown),
    paymentMethod: toNullableString(raw.paymentMethod),
    paymentPeriod: toNullableString(raw.paymentPeriod),
    contractType: toNullableString(raw.contractType),
    discount: toNullableNumber(raw.discount),
    selectedServices:
      raw.selectedServices == null
        ? null
        : typeof raw.selectedServices === 'string'
        ? raw.selectedServices
        : JSON.stringify(raw.selectedServices),
    startDate: toNullableString(raw.startDate),
    endDate: toNullableString(raw.endDate),
  }
}

export function normalizeUpdateProposalInput(raw: Record<string, unknown>) {
  const next: Record<string, unknown> = {}

  if (raw.patientId !== undefined) next.patientId = Number(raw.patientId)
  if (raw.evaluationId !== undefined) next.evaluationId = Number(raw.evaluationId)
  if (raw.value !== undefined) next.value = Number(raw.value)
  if (raw.description !== undefined) next.description = typeof raw.description === 'string' ? raw.description : ''
  if (raw.serviceDetails !== undefined) next.serviceDetails = typeof raw.serviceDetails === 'string' ? raw.serviceDetails : ''
  if (raw.status !== undefined) next.status = typeof raw.status === 'string' ? raw.status : undefined
  if (raw.careType !== undefined) next.careType = typeof raw.careType === 'string' ? raw.careType : null
  if (raw.pricingBreakdown !== undefined) {
    next.pricingBreakdown =
      raw.pricingBreakdown == null
        ? null
        : typeof raw.pricingBreakdown === 'string'
        ? raw.pricingBreakdown
        : JSON.stringify(raw.pricingBreakdown)
  }
  if (raw.paymentMethod !== undefined) next.paymentMethod = toNullableString(raw.paymentMethod)
  if (raw.paymentPeriod !== undefined) next.paymentPeriod = toNullableString(raw.paymentPeriod)
  if (raw.contractType !== undefined) next.contractType = toNullableString(raw.contractType)
  if (raw.discount !== undefined) next.discount = toNullableNumber(raw.discount)
  if (raw.selectedServices !== undefined) {
    next.selectedServices =
      raw.selectedServices == null
        ? null
        : typeof raw.selectedServices === 'string'
        ? raw.selectedServices
        : JSON.stringify(raw.selectedServices)
  }
  if (raw.startDate !== undefined) next.startDate = toNullableString(raw.startDate)
  if (raw.endDate !== undefined) next.endDate = toNullableString(raw.endDate)

  return next
}

function buildProposalData(input: {
  rawStatus?: string | null
  value?: number
  description?: string | null
  serviceDetails?: string | null
  careType?: string | null
  pricingBreakdown?: string | null
  paymentMethod?: string | null
  paymentPeriod?: string | null
  contractType?: string | null
  discount?: number | null
  selectedServices?: string | null
  startDate?: string | null
  endDate?: string | null
  patientId: number
  evaluationId: number
  adminId?: number
  existingCareType?: string | null
  fallbackDetectedCareType?: string | null
  fallbackSelections: ServiceSelection[]
}) {
  const providedSelections = normalizeServiceSelections(input.selectedServices)
  const effectiveSelections =
    providedSelections.length > 0 ? providedSelections : input.fallbackSelections

  const careType =
    normalizeCareType(input.careType)
    || input.fallbackDetectedCareType
    || input.existingCareType
    || CARE_TYPE.PLANTAO

  const { services, plantaoAdditionalServices } = splitSelectionsByCategory(effectiveSelections)

  if ((careType === CARE_TYPE.SERVICO || careType === CARE_TYPE.HIBRIDO) && services.length === 0) {
    throw new ProposalDomainError(
      400,
      'Casos de servico precisam ter ao menos um servico principal selecionado'
    )
  }

  let selectedServices = effectiveSelections.length > 0
    ? serializeServiceSelections(effectiveSelections)
    : null

  if (careType === CARE_TYPE.PLANTAO && plantaoAdditionalServices.length > 0) {
    selectedServices = serializeServiceSelections(plantaoAdditionalServices)
  }

  return {
    patientId: input.patientId,
    evaluationId: input.evaluationId,
    adminId: input.adminId,
    value: input.value,
    description: input.description || null,
    serviceDetails: input.serviceDetails || null,
    status: input.rawStatus || 'RASCUNHO',
    careType,
    pricingBreakdown: input.pricingBreakdown || null,
    paymentMethod: input.paymentMethod || null,
    paymentPeriod: input.paymentPeriod || null,
    contractType: input.contractType || null,
    discount: input.discount ?? null,
    selectedServices,
    startDate: input.startDate || null,
    endDate: input.endDate || null,
  }
}

export async function listProposals(status?: string | null) {
  const proposals = await prisma.proposal.findMany({
    where: status ? { status } : undefined,
    include: proposalInclude,
    orderBy: { createdAt: 'desc' },
  })

  return proposals.map(serializeProposal)
}

export async function getProposalById(id: number) {
  const proposal = await prisma.proposal.findUnique({
    where: { id },
    include: {
      patient: {
        include: {
          contacts: {
            orderBy: { sortOrder: 'asc' },
          },
        },
      },
      evaluation: true,
      admin: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  })

  if (!proposal) {
    throw new ProposalDomainError(404, 'Proposta nao encontrada')
  }

  return serializeProposal(proposal)
}

export async function createProposal(input: {
  patientId: number
  evaluationId: number
  adminId: number
  value: number
  description?: string | null
  serviceDetails?: string | null
  status?: string | null
  careType?: string | null
  pricingBreakdown?: string | null
  paymentMethod?: string | null
  paymentPeriod?: string | null
  contractType?: string | null
  discount?: number | null
  selectedServices?: string | null
  startDate?: string | null
  endDate?: string | null
}) {
  const evaluation = await prisma.evaluation.findUnique({
    where: { id: input.evaluationId },
    select: { id: true, careNeeds: true },
  })

  const { detectedCareType, fallbackSelections } = loadFallbackSelections(evaluation?.careNeeds)
  const data = buildProposalData({
    patientId: input.patientId,
    evaluationId: input.evaluationId,
    adminId: input.adminId,
    value: input.value,
    description: input.description,
    serviceDetails: input.serviceDetails,
    rawStatus: input.status,
    careType: input.careType,
    pricingBreakdown: input.pricingBreakdown,
    paymentMethod: input.paymentMethod,
    paymentPeriod: input.paymentPeriod,
    contractType: input.contractType,
    discount: input.discount,
    selectedServices: input.selectedServices,
    startDate: input.startDate,
    endDate: input.endDate,
    fallbackDetectedCareType: detectedCareType,
    fallbackSelections,
  })

  const createData: Prisma.ProposalCreateInput = {
    patient: { connect: { id: data.patientId } },
    evaluation: { connect: { id: data.evaluationId } },
    admin: { connect: { id: data.adminId || input.adminId } },
    value: data.value || input.value,
    description: data.description || '',
    serviceDetails: data.serviceDetails || '',
    status: data.status || 'RASCUNHO',
    careType: data.careType,
    pricingBreakdown: data.pricingBreakdown,
    paymentMethod: data.paymentMethod,
    paymentPeriod: data.paymentPeriod,
    contractType: data.contractType,
    discount: data.discount,
    selectedServices: data.selectedServices,
    startDate: data.startDate,
    endDate: data.endDate,
  }

  if (data.status === 'ENVIADA') {
    createData.sentAt = new Date()
  }

  const created = await prisma.proposal.create({
    data: createData,
    include: proposalInclude,
  })

  if (data.status === 'ENVIADA') {
    logProposalStatusChange(created.id, 'RASCUNHO', 'ENVIADA')
    await syncPatientOperationalStatus(input.patientId, {
      noSignedContractFallback: 'preserve',
    })
  }

  await safeSyncProposalTemplateSnapshot(created.id)
  return getProposalById(created.id)
}

export async function updateProposal(
  id: number,
  input: Partial<{
    patientId: number
    evaluationId: number
    value: number
    description: string | null
    serviceDetails: string | null
    status: string | null
    careType: string | null
    pricingBreakdown: string | null
    paymentMethod: string | null
    paymentPeriod: string | null
    contractType: string | null
    discount: number | null
    selectedServices: string | null
    startDate: string | null
    endDate: string | null
  }>
) {
  const existing = await prisma.proposal.findUnique({
    where: { id },
  })

  if (!existing) {
    throw new ProposalDomainError(404, 'Proposta nao encontrada')
  }

  const evaluation = await prisma.evaluation.findUnique({
    where: { id: input.evaluationId ?? existing.evaluationId },
    select: { careNeeds: true },
  })

  const { detectedCareType, fallbackSelections } = loadFallbackSelections(evaluation?.careNeeds)
  const data = buildProposalData({
    patientId: input.patientId ?? existing.patientId,
    evaluationId: input.evaluationId ?? existing.evaluationId,
    value: input.value ?? existing.value,
    description: input.description ?? existing.description,
    serviceDetails: input.serviceDetails ?? existing.serviceDetails,
    rawStatus: input.status ?? existing.status,
    careType: input.careType ?? existing.careType,
    pricingBreakdown: input.pricingBreakdown ?? existing.pricingBreakdown,
    paymentMethod: input.paymentMethod ?? existing.paymentMethod,
    paymentPeriod: input.paymentPeriod ?? existing.paymentPeriod,
    contractType: input.contractType ?? existing.contractType,
    discount: input.discount ?? existing.discount,
    selectedServices:
      input.selectedServices !== undefined
        ? input.selectedServices
        : existing.selectedServices,
    startDate: input.startDate !== undefined ? input.startDate : existing.startDate,
    endDate: input.endDate !== undefined ? input.endDate : existing.endDate,
    existingCareType: existing.careType,
    fallbackDetectedCareType: detectedCareType,
    fallbackSelections,
  })

  const updateData: Prisma.ProposalUpdateInput = {
    value: data.value,
    description: data.description || '',
    serviceDetails: data.serviceDetails || '',
    status: data.status || existing.status,
    careType: data.careType || existing.careType,
    pricingBreakdown: data.pricingBreakdown,
    paymentMethod: data.paymentMethod,
    paymentPeriod: data.paymentPeriod,
    contractType: data.contractType,
    discount: data.discount,
    selectedServices: data.selectedServices,
    startDate: data.startDate,
    endDate: data.endDate,
  }

  if (input.patientId !== undefined && input.patientId !== existing.patientId) {
    updateData.patient = { connect: { id: input.patientId } }
  }
  if (input.evaluationId !== undefined && input.evaluationId !== existing.evaluationId) {
    updateData.evaluation = { connect: { id: input.evaluationId } }
  }

  if (data.status === 'ENVIADA' && existing.status !== 'ENVIADA') {
    updateData.sentAt = new Date()
  }

  if (data.status === 'ACEITA' && existing.status !== 'ACEITA') {
    updateData.respondedAt = new Date()
  }

  const updated = await prisma.proposal.update({
    where: { id },
    data: updateData,
    include: proposalInclude,
  })

  if (data.status === 'ENVIADA' && existing.status !== 'ENVIADA') {
    const patient = await prisma.patient.findUnique({
      where: { id: updated.patientId },
      select: { id: true, status: true },
    })

    if (patient && patient.status === 'AVALIADO') {
      await prisma.patient.update({
        where: { id: patient.id },
        data: { status: 'PROPOSTA_ENVIADA' },
      })
    }
  }

  if (data.status === 'ACEITA' && existing.status !== 'ACEITA') {
    logProposalStatusChange(id, existing.status, 'ACEITA')
    await syncPatientOperationalStatus(updated.patientId, {
      noSignedContractFallback: 'ACEITO',
    })

    if (updated.value) {
      await prisma.patient.update({
        where: { id: updated.patientId },
        data: {
          monthlyValue: updated.value,
          paymentType: updated.contractType || undefined,
        },
      })
    }
  }

  await safeSyncProposalTemplateSnapshot(updated.id)
  return getProposalById(updated.id)
}

export async function deleteProposal(id: number) {
  const existing = await prisma.proposal.findUnique({
    where: { id },
    select: { id: true },
  })

  if (!existing) {
    throw new ProposalDomainError(404, 'Proposta nao encontrada')
  }

  await prisma.proposal.delete({
    where: { id },
  })
}

export function isProposalDomainError(error: unknown): error is ProposalDomainError {
  return error instanceof ProposalDomainError
}
