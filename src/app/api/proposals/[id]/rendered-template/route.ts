import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { parseId, requireAuth } from '@/lib/api-utils'
import { buildProposalTemplateContent } from '@/lib/proposal-template-renderer'

const proposalTemplateInclude = {
  patient: {
    include: {
      contacts: {
        orderBy: { sortOrder: 'asc' as const },
      },
    },
  },
  evaluation: true,
} as const

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsed = parseId(params)
  if ('error' in parsed) return parsed.error

  const template = await prisma.contractTemplate.findFirst({
    where: {
      type: 'PROPOSTA_PACIENTE',
      status: 'PUBLICADO',
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
  })

  if (!template) {
    return NextResponse.json({ error: 'Template de proposta nao encontrado' }, { status: 404 })
  }

  const proposal = await prisma.proposal.findUnique({
    where: { id: parsed.id },
    include: proposalTemplateInclude,
  })

  if (!proposal) {
    return NextResponse.json({ error: 'Proposta nao encontrada' }, { status: 404 })
  }

  const renderedContent = buildProposalTemplateContent({
    templateContent: template.content,
    patient: {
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
    },
    proposal: {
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
    },
    evaluation: proposal.evaluation
      ? {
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
      : null,
  })

  await prisma.proposal.update({
    where: { id: proposal.id },
    data: {
      templateId: template.id,
      renderedContent,
    },
  })

  return NextResponse.json({
    templateId: template.id,
    renderedContent,
  })
}
