import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import {
  buildProposalTemplateContent,
  type ProposalTemplateEvaluation,
  type ProposalTemplatePatient,
  type ProposalTemplateProposal,
} from '@/lib/proposal-template-renderer'

const PROPOSAL_TEMPLATE_TYPE = 'PROPOSTA_PACIENTE'
const PROPOSAL_TEMPLATE_STATUS = 'PUBLICADO'

const proposalTemplateSnapshotInclude = {
  patient: {
    include: {
      contacts: {
        orderBy: { sortOrder: 'asc' },
      },
    },
  },
  evaluation: true,
} satisfies Prisma.ProposalInclude

type ProposalTemplateSnapshotRecord = Prisma.ProposalGetPayload<{
  include: typeof proposalTemplateSnapshotInclude
}>

function mapProposalSnapshotPatient(proposal: ProposalTemplateSnapshotRecord): ProposalTemplatePatient {
  return {
    name: proposal.patient.name,
    cpf: proposal.patient.cpf,
    phone: proposal.patient.phone,
    email: proposal.patient.email,
    address: proposal.patient.address,
    neighborhood: proposal.patient.neighborhood,
    city: proposal.patient.city,
    state: proposal.patient.state,
    emergencyContact: proposal.patient.emergencyContact,
    emergencyPhone: proposal.patient.emergencyPhone,
    contacts: proposal.patient.contacts.map((contact) => ({
      name: contact.name,
      relationship: contact.relationship,
      phone: contact.phone,
      email: contact.email,
      sortOrder: contact.sortOrder,
      isPatient: contact.isPatient,
      isResponsible: contact.isResponsible,
      isPrimaryOperational: contact.isPrimaryOperational,
      isPrimaryResponsible: contact.isPrimaryResponsible,
      isCommercialContact: contact.isCommercialContact,
    })),
  }
}

function mapProposalSnapshotProposal(proposal: ProposalTemplateSnapshotRecord): ProposalTemplateProposal {
  return {
    value: proposal.value,
    description: proposal.description,
    serviceDetails: proposal.serviceDetails,
    status: proposal.status,
    createdAt: proposal.createdAt,
    careType: proposal.careType,
    pricingBreakdown: proposal.pricingBreakdown,
    paymentMethod: proposal.paymentMethod,
    paymentPeriod: proposal.paymentPeriod,
    contractType: proposal.contractType,
    discount: proposal.discount,
    selectedServices: proposal.selectedServices,
    startDate: proposal.startDate,
    endDate: proposal.endDate,
  }
}

function mapProposalSnapshotEvaluation(proposal: ProposalTemplateSnapshotRecord): ProposalTemplateEvaluation | null {
  if (!proposal.evaluation) return null

  return {
    serviceType: proposal.evaluation.serviceType,
    frequency: proposal.evaluation.frequency,
    shift: proposal.evaluation.shift,
    clinicalCondition: proposal.evaluation.clinicalCondition,
    medications: proposal.evaluation.medications,
    mobility: proposal.evaluation.mobility,
    specialNeeds: proposal.evaluation.specialNeeds,
    createdAt: proposal.evaluation.createdAt,
    recommendedProfType: proposal.evaluation.recommendedProfType,
    riskLevel: proposal.evaluation.riskLevel,
    discovery: proposal.evaluation.discovery,
    personalData: proposal.evaluation.personalData,
    diagnoses: proposal.evaluation.diagnoses,
    medicationsJson: proposal.evaluation.medications,
    abemid: proposal.evaluation.abemid,
    contractClauses: proposal.evaluation.contractClauses,
    careNeeds: proposal.evaluation.careNeeds,
    careSchedule: proposal.evaluation.careSchedule,
    matchPreferences: proposal.evaluation.matchPreferences,
  }
}

export async function syncProposalTemplateSnapshot(proposalId: number) {
  const template = await prisma.contractTemplate.findFirst({
    where: {
      type: PROPOSAL_TEMPLATE_TYPE,
      status: PROPOSAL_TEMPLATE_STATUS,
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
  })

  if (!template) {
    return {
      applied: false,
      reason: 'template_not_found' as const,
    }
  }

  const proposal = await prisma.proposal.findUnique({
    where: { id: proposalId },
    include: proposalTemplateSnapshotInclude,
  })

  if (!proposal) {
    return {
      applied: false,
      reason: 'proposal_not_found' as const,
    }
  }

  const renderedContent = buildProposalTemplateContent({
    templateContent: template.content,
    patient: mapProposalSnapshotPatient(proposal),
    proposal: mapProposalSnapshotProposal(proposal),
    evaluation: mapProposalSnapshotEvaluation(proposal),
  })

  await prisma.proposal.update({
    where: { id: proposalId },
    data: {
      templateId: template.id,
      renderedContent,
    },
  })

  return {
    applied: true,
    templateId: template.id,
    renderedContent,
  }
}
