import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

export class LeadDomainError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'LeadDomainError'
    this.status = status
  }
}

export const leadInclude = {
  patient: {
    select: {
      id: true,
      name: true,
      status: true,
    },
  },
  evaluationCase: {
    select: {
      id: true,
      status: true,
      city: true,
    },
  },
} satisfies Prisma.LeadRequestInclude

type LeadRecord = Prisma.LeadRequestGetPayload<{
  include: typeof leadInclude
}>

function serializeLead(lead: LeadRecord) {
  return {
    ...lead,
    isUrgent: lead.isUrgent ?? false,
  }
}

export async function listLeads(options?: {
  status?: string
  city?: string
  isUrgent?: boolean
}) {
  const where: Prisma.LeadRequestWhereInput = {}

  if (options?.status) {
    where.status = options.status
  }

  if (options?.city) {
    where.patientCity = { contains: options.city, mode: 'insensitive' }
  }

  if (options?.isUrgent !== undefined) {
    where.isUrgent = options.isUrgent
  }

  const leads = await prisma.leadRequest.findMany({
    where,
    include: leadInclude,
    orderBy: { createdAt: 'desc' },
  })

  return leads.map(serializeLead)
}

export async function getLeadById(id: number) {
  const lead = await prisma.leadRequest.findUnique({
    where: { id },
    include: leadInclude,
  })

  if (!lead) {
    throw new LeadDomainError(404, 'Lead não encontrado')
  }

  return serializeLead(lead)
}

export async function createLead(input: {
  relationship: string
  isUrgent?: boolean
  requesterName: string
  requesterPhone: string
  requesterEmail?: string
  requesterCpf?: string
  patientCity: string
  patientAge?: number
  healthCondition: string
  careType: string
  desiredPeriod: string
  customPeriod?: string
  urgency: string
  notes?: string
}) {
  const lead = await prisma.leadRequest.create({
    data: {
      relationship: input.relationship,
      isUrgent: input.isUrgent ?? false,
      requesterName: input.requesterName,
      requesterPhone: input.requesterPhone,
      requesterEmail: input.requesterEmail || null,
      requesterCpf: input.requesterCpf || null,
      patientCity: input.patientCity,
      patientAge: input.patientAge || null,
      healthCondition: input.healthCondition,
      careType: input.careType,
      desiredPeriod: input.desiredPeriod,
      customPeriod: input.customPeriod || null,
      urgency: input.urgency,
      notes: input.notes || null,
      status: 'NOVO',
    },
    include: leadInclude,
  })

  return serializeLead(lead)
}

export async function updateLead(
  id: number,
  input: Partial<{
    status: string
    isUrgent: boolean
    requesterName: string
    requesterPhone: string
    requesterEmail: string | null
    requesterCpf: string | null
    patientCity: string
    patientAge: number | null
    healthCondition: string
    careType: string
    desiredPeriod: string
    customPeriod: string | null
    urgency: string
    notes: string | null
    patientId: number | null
  }>
) {
  const existing = await prisma.leadRequest.findUnique({
    where: { id },
  })

  if (!existing) {
    throw new LeadDomainError(404, 'Lead não encontrado')
  }

  const lead = await prisma.leadRequest.update({
    where: { id },
    data: {
      ...(input.status && { status: input.status }),
      ...(input.isUrgent !== undefined && { isUrgent: input.isUrgent }),
      ...(input.requesterName && { requesterName: input.requesterName }),
      ...(input.requesterPhone !== undefined && { requesterPhone: input.requesterPhone }),
      ...(input.requesterEmail !== undefined && { requesterEmail: input.requesterEmail }),
      ...(input.requesterCpf !== undefined && { requesterCpf: input.requesterCpf }),
      ...(input.patientCity && { patientCity: input.patientCity }),
      ...(input.patientAge !== undefined && { patientAge: input.patientAge }),
      ...(input.healthCondition && { healthCondition: input.healthCondition }),
      ...(input.careType && { careType: input.careType }),
      ...(input.desiredPeriod && { desiredPeriod: input.desiredPeriod }),
      ...(input.customPeriod !== undefined && { customPeriod: input.customPeriod }),
      ...(input.urgency && { urgency: input.urgency }),
      ...(input.notes !== undefined && { notes: input.notes }),
      ...(input.patientId !== undefined && { patientId: input.patientId }),
    },
    include: leadInclude,
  })

  return serializeLead(lead)
}

export function isLeadDomainError(error: unknown): error is LeadDomainError {
  return error instanceof LeadDomainError
}