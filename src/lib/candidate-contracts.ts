import { prisma } from '@/lib/prisma'
import { parseCandidateInterviewData, listSelectedInterviewSituationLabels } from '@/lib/candidate-interview'
import { formatContractDateInput, toContractIsoDate } from '@/lib/contract-form-formatters'

type CandidateContractTemplateType =
  | 'CONTRATO_PROFISSIONAL_CUIDADOR'
  | 'CONTRATO_PROFISSIONAL_TECNICO'
  | 'CONTRATO_PROFISSIONAL_ENFERMEIRO'

class CandidateContractGenerationError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'CandidateContractGenerationError'
    this.status = status
  }
}

function replaceToken(content: string, token: string, value: string) {
  return content.split(token).join(value)
}

function applyConditionalBlocks(content: string, context: Record<string, string>) {
  const equalsPattern = /\{\{#se\s+(\w+)\s*==\s*"([^"]+)"\s*\}\}([\s\S]*?)\{\{\/se\}\}/g
  const notEqualsPattern = /\{\{#se\s+(\w+)\s*!=\s*"([^"]+)"\s*\}\}([\s\S]*?)\{\{\/se\}\}/g

  let next = content.replace(equalsPattern, (_match, key: string, expected: string, block: string) => {
    return context[key] === expected ? block : ''
  })

  next = next.replace(notEqualsPattern, (_match, key: string, expected: string, block: string) => {
    return context[key] !== expected ? block : ''
  })

  return next
}

function getTodayIsoInSaoPaulo() {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })

  const parts = formatter.formatToParts(new Date())
  const year = parts.find((part) => part.type === 'year')?.value || '1970'
  const month = parts.find((part) => part.type === 'month')?.value || '01'
  const day = parts.find((part) => part.type === 'day')?.value || '01'
  return `${year}-${month}-${day}`
}

function summarizeProfessionalExperience(input: {
  interviewData: string | null
  professionalRegistration: string | null
}) {
  const interview = parseCandidateInterviewData(input.interviewData)
  const parts: string[] = []

  if (interview.history.careExperienceTime.trim()) {
    parts.push(`Tempo na area: ${interview.history.careExperienceTime.trim()}`)
  }

  if (interview.experience.elderlyExperienceDuration.trim()) {
    parts.push(`Experiencia com idosos: ${interview.experience.elderlyExperienceDuration.trim()}`)
  }

  const situations = listSelectedInterviewSituationLabels(interview)
  if (situations.length > 0) {
    parts.push(`Ja atuou com: ${situations.join(', ')}`)
  }

  if (interview.experience.routineSummary.trim()) {
    parts.push(`Rotina relatada: ${interview.experience.routineSummary.trim()}`)
  }

  if (interview.experience.priorCompanies.trim()) {
    parts.push(`Empresas anteriores: ${interview.experience.priorCompanies.trim()}`)
  }

  const registration = input.professionalRegistration?.trim() || interview.education.professionalRegistrationNumber.trim()
  if (registration) {
    parts.push(`Registro profissional: ${registration}`)
  }

  return parts.length > 0 ? parts.join('. ') : 'Nao informado'
}

function summarizeProfessionalMotivation(interviewData: string | null) {
  const interview = parseCandidateInterviewData(interviewData)
  const parts = [
    interview.history.areaMotivation.trim(),
    interview.history.workMotivation.trim(),
  ].filter(Boolean)

  return parts.length > 0 ? parts.join('. ') : 'Nao informado'
}

function buildCandidateContractContent(input: {
  templateContent: string
  candidate: {
    fullName: string
    cpf: string
    phone: string
    email: string
    professionalRegistration: string | null
    interviewData: string | null
    professionalType: string
  }
  signatureDate: string
  signatureLocation: string
}) {
  const interview = parseCandidateInterviewData(input.candidate.interviewData)
  const signatureDateBr = formatContractDateInput(input.signatureDate)
  const locationAndDate = input.signatureLocation
    ? `${input.signatureLocation}, ${signatureDateBr}`
    : signatureDateBr
  const professionalRegistration =
    input.candidate.professionalRegistration?.trim() ||
    interview.education.professionalRegistrationNumber.trim() ||
    'Nao informado'

  const replacements: Record<string, string> = {
    '{{nome_profissional}}': input.candidate.fullName || '',
    '{{cpf_profissional}}': input.candidate.cpf || '',
    '{{telefone_profissional}}': input.candidate.phone || '',
    '{{email_profissional}}': input.candidate.email || '',
    '{{genero_profissional}}': 'Nao informado',
    '{{registro_profissional}}': professionalRegistration,
    '{{experiencia_profissional}}': summarizeProfessionalExperience({
      interviewData: input.candidate.interviewData,
      professionalRegistration: input.candidate.professionalRegistration,
    }),
    '{{motivacao_profissional}}': summarizeProfessionalMotivation(input.candidate.interviewData),
    '{{data_assinatura}}': signatureDateBr,
    '{{local_assinatura}}': input.signatureLocation || '',
    '{{local_data_assinatura}}': locationAndDate,
  }

  let content = applyConditionalBlocks(input.templateContent, {
    tipo_profissional: input.candidate.professionalType || '',
  })

  for (const [token, value] of Object.entries(replacements)) {
    content = replaceToken(content, token, value)
  }

  return content
}

export function getProfessionalContractTemplateType(professionalType: string): CandidateContractTemplateType | null {
  if (professionalType === 'CUIDADOR') return 'CONTRATO_PROFISSIONAL_CUIDADOR'
  if (professionalType === 'TECNICO_ENFERMAGEM') return 'CONTRATO_PROFISSIONAL_TECNICO'
  if (professionalType === 'ENFERMEIRO') return 'CONTRATO_PROFISSIONAL_ENFERMEIRO'
  return null
}

export function serializeCandidateContract(contract: {
  id: number
  candidateId: number
  templateId: number
  content: string
  status: string
  signatureDate: string | null
  signatureLocation: string | null
  signedFileOriginalName?: string | null
  signedFileMimeType?: string | null
  signedFileSizeBytes?: number | null
  signedFileUploadedAt?: Date | string | null
  generatedAt: Date | string
  signedAt: Date | string | null
  canceledAt: Date | string | null
  template?: { id: number; name: string; type: string; version: number } | null
}) {
  return {
    id: contract.id,
    candidateId: contract.candidateId,
    templateId: contract.templateId,
    content: contract.content,
    status: contract.status,
    signatureDate: contract.signatureDate || null,
    signatureLocation: contract.signatureLocation || null,
    signedFileOriginalName: contract.signedFileOriginalName || null,
    signedFileMimeType: contract.signedFileMimeType || null,
    signedFileSizeBytes: contract.signedFileSizeBytes ?? null,
    signedFileUploadedAt: contract.signedFileUploadedAt || null,
    signedFileDownloadUrl: contract.signedFileOriginalName
      ? `/api/candidates/${contract.candidateId}/contracts/${contract.id}/signed-file`
      : null,
    generatedAt: contract.generatedAt,
    signedAt: contract.signedAt || null,
    canceledAt: contract.canceledAt || null,
    template: contract.template
      ? {
          id: contract.template.id,
          name: contract.template.name,
          type: contract.template.type,
          version: contract.template.version,
        }
      : null,
  }
}

export async function generateCandidateContractFromTemplate(input: {
  candidateId: number
  signatureDate?: string | null
  signatureLocation?: string | null
}) {
  const candidate = await prisma.candidate.findUnique({
    where: { id: input.candidateId },
  })

  if (!candidate) {
    throw new CandidateContractGenerationError(404, 'Candidato nao encontrado')
  }

  const templateType = getProfessionalContractTemplateType(candidate.professionalType)
  if (!templateType) {
    throw new CandidateContractGenerationError(400, 'Este tipo de candidato nao possui contrato profissional configurado')
  }

  if (candidate.status !== 'APROVADO_NA_ENTREVISTA') {
    throw new CandidateContractGenerationError(400, 'O contrato so pode ser gerado depois da aprovacao na entrevista')
  }

  const existingActiveContract = await prisma.candidateContract.findFirst({
    where: {
      candidateId: candidate.id,
      status: {
        in: ['GERADO', 'ASSINADO'],
      },
    },
    orderBy: { generatedAt: 'desc' },
  })

  if (existingActiveContract) {
    throw new CandidateContractGenerationError(409, 'Ja existe um contrato ativo para este candidato')
  }

  const template = await prisma.contractTemplate.findFirst({
    where: {
      type: templateType,
      status: 'PUBLICADO',
    },
    orderBy: [
      { version: 'desc' },
      { updatedAt: 'desc' },
      { createdAt: 'desc' },
    ],
  })

  if (!template) {
    throw new CandidateContractGenerationError(404, 'Nao existe modelo publicado para este tipo de profissional em Modelos de Contrato')
  }

  const signatureDate = toContractIsoDate(input.signatureDate || '') || getTodayIsoInSaoPaulo()
  const signatureLocation = (input.signatureLocation || candidate.city || '').trim()

  const content = buildCandidateContractContent({
    templateContent: template.content,
    candidate,
    signatureDate,
    signatureLocation,
  })

  const contract = await prisma.$transaction(async (tx) => {
    const created = await tx.candidateContract.create({
      data: {
        candidateId: candidate.id,
        templateId: template.id,
        content,
        status: 'GERADO',
        signatureDate,
        signatureLocation,
      },
      include: {
        template: {
          select: { id: true, name: true, type: true, version: true },
        },
      },
    })

    await tx.candidate.update({
      where: { id: candidate.id },
      data: { status: 'ASSINANDO_CONTRATO' },
    })

    return created
  })

  return serializeCandidateContract(contract)
}

export function isCandidateContractGenerationError(error: unknown): error is CandidateContractGenerationError {
  return error instanceof CandidateContractGenerationError
}
