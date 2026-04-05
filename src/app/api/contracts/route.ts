import { NextRequest, NextResponse } from 'next/server'
import { createContractSchema } from '@/lib/schemas'
import { requireAuth, safeJsonParse } from '@/lib/api-utils'
import { prisma } from '@/lib/prisma'
import {
  generateContractFromTemplate,
  isContractGenerationError,
} from '@/lib/contract-generation'
import { syncPatientOperationalStatus } from '@/lib/patient-status'

function logContractStatusChange(contractId: number, fromStatus: string, toStatus: string) {
  console.log(`[CONTRACT_STATUS] contractId=${contractId} ${fromStatus} -> ${toStatus}`)
}

export async function GET() {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const contracts = await prisma.contract.findMany({
      include: {
        patient: { select: { id: true, name: true } },
        proposal: true,
        template: { select: { id: true, name: true } },
      },
      orderBy: { generatedAt: 'desc' },
    })

    return NextResponse.json(contracts)
  } catch {
    return NextResponse.json(
      { error: 'Erro ao buscar contratos' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const parsed = await safeJsonParse<Record<string, unknown>>(request)
    if ('error' in parsed) return parsed.error

    const validated = createContractSchema.safeParse({
      proposalId: Number(parsed.data.proposalId),
      templateId: Number(parsed.data.templateId),
      responsibleCpf: typeof parsed.data.responsibleCpf === 'string' ? parsed.data.responsibleCpf.trim() : '',
      responsibleAddress: typeof parsed.data.responsibleAddress === 'string' ? parsed.data.responsibleAddress.trim() : '',
      signatureDate: typeof parsed.data.signatureDate === 'string' ? parsed.data.signatureDate.trim() : '',
      signatureLocation: typeof parsed.data.signatureLocation === 'string' ? parsed.data.signatureLocation.trim() : '',
    })

    if (!validated.success) {
      return NextResponse.json(
        { error: 'Dados invalidos' },
        { status: 400 }
      )
    }

    const proposal = await prisma.proposal.findUnique({
      where: { id: validated.data.proposalId },
      select: { patientId: true },
    })

    if (!proposal) {
      return NextResponse.json(
        { error: 'Proposta não encontrada' },
        { status: 404 }
      )
    }

    await prisma.patient.update({
      where: { id: proposal.patientId },
      data: {
        contractResponsibleCpf: validated.data.responsibleCpf,
        contractResponsibleAddress: validated.data.responsibleAddress,
        contractSignatureDate: validated.data.signatureDate,
        contractSignatureLocation: validated.data.signatureLocation,
      },
    })

    const contract = await generateContractFromTemplate(
      validated.data.proposalId,
      validated.data.templateId
    )

    const patientId = Number(contract.patientId)

    if (patientId > 0) {
      await syncPatientOperationalStatus(patientId, {
        noSignedContractFallback: 'ACEITO',
      })
    }

    return NextResponse.json(contract, { status: 201 })
  } catch (error) {
    if (isContractGenerationError(error)) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      )
    }

    return NextResponse.json(
      { error: 'Erro ao criar contrato' },
      { status: 500 }
    )
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const parsed = await safeJsonParse<Record<string, unknown>>(request)
    if ('error' in parsed) return parsed.error

    const { id, status } = parsed.data as { id: number; status?: string }

    if (!id) {
      return NextResponse.json(
        { error: 'ID do contrato é obrigatório' },
        { status: 400 }
      )
    }

    const existing = await prisma.contract.findUnique({
      where: { id },
      select: { id: true, status: true, patientId: true },
    })

    if (!existing) {
      return NextResponse.json(
        { error: 'Contrato não encontrado' },
        { status: 404 }
      )
    }

    const updateData: { status?: string } = {}
    if (status && ['GERADO', 'ASSINADO', 'CANCELADO'].includes(status)) {
      updateData.status = status
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json(
        { error: 'Nenhum dado para atualizar' },
        { status: 400 }
      )
    }

    const updated = await prisma.contract.update({
      where: { id },
      data: updateData,
      include: {
        patient: { select: { id: true, name: true } },
        proposal: true,
        template: { select: { id: true, name: true } },
      },
    })

    if (updateData.status === 'ASSINADO') {
      logContractStatusChange(id, existing.status, 'ASSINADO')
      await syncPatientOperationalStatus(existing.patientId, {
        noSignedContractFallback: 'ACEITO',
      })
    }

    return NextResponse.json(updated)
  } catch {
    return NextResponse.json(
      { error: 'Erro ao atualizar contrato' },
      { status: 500 }
    )
  }
}
