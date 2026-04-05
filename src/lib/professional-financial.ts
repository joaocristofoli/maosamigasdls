import { prisma } from '@/lib/prisma'
import {
  getPricingConfig,
  round2,
  type ParsedPricingConfig,
} from '@/lib/pricing'
import { parseProfessionalProfileData } from '@/lib/professional-profile'
import {
  normalizeServiceCategory,
  SERVICE_CATEGORY,
} from '@/lib/service-catalog'
import {
  OPERATIONAL_STATUS,
  normalizeOperationalStatus,
} from '@/lib/operational-status'

const AUTO_MANAGED_STATUSES = new Set(['PREVISTO', 'PENDENTE', 'ELEGIVEL', 'VENCIDO', 'CANCELADO'])
const FROZEN_STATUSES = new Set(['PAGO', 'AJUSTADO', 'CONTESTADO'])

type ProfessionalFinancialClient = Pick<
  typeof prisma,
  | 'contract'
  | 'pricingConfig'
  | 'professionalFinancialAudit'
  | 'professionalPayable'
  | 'proposal'
  | 'serviceExecution'
  | 'serviceType'
  | 'shift'
> & {
  $transaction?: typeof prisma.$transaction
}

function parseDateOnly(dateStr: string) {
  const [year, month, day] = dateStr.split('-').map(Number)
  return new Date(year, month - 1, day, 12, 0, 0)
}

function formatDateOnly(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function addDays(dateStr: string, days: number) {
  const date = parseDateOnly(dateStr)
  date.setDate(date.getDate() + days)
  return formatDateOnly(date)
}

function competenceFromDate(dateStr: string) {
  return dateStr.slice(0, 7)
}

function todayStr() {
  return formatDateOnly(new Date())
}

function resolveHourlyFactor(hours: number, hourlyFactors: Record<string, number>) {
  const exact = hourlyFactors[String(hours)]
  if (typeof exact === 'number') {
    return { factor: exact, source: 'TABLE_EXACT' as const }
  }

  const rounded = hourlyFactors[String(Math.round(hours))]
  if (typeof rounded === 'number') {
    return { factor: rounded, source: 'TABLE_ROUNDED' as const }
  }

  // Fallback proporcional quando não houver chave compatível na tabela.
  return { factor: round2((hours / 12) * 100), source: 'PROPORTIONAL_FALLBACK' as const }
}

async function runWithWriteClient<T>(
  client: ProfessionalFinancialClient,
  action: (tx: ProfessionalFinancialClient) => Promise<T>
) {
  if (typeof client.$transaction === 'function') {
    return client.$transaction(async (tx) =>
      action(tx as ProfessionalFinancialClient)
    )
  }

  return action(client)
}

async function resolveCommercialContext(
  patientId: number,
  sourceDate: string,
  client: ProfessionalFinancialClient = prisma
) {
  const activeContract = await client.contract.findFirst({
    where: {
      patientId,
      status: 'ASSINADO',
      AND: [
        {
          OR: [
            { startDate: null },
            { startDate: { lte: sourceDate } },
          ],
        },
        {
          OR: [
            { endDate: null },
            { endDate: { gte: sourceDate } },
          ],
        },
      ],
    },
    include: {
      template: {
        select: { id: true, name: true, type: true, version: true },
      },
      proposal: true,
    },
    orderBy: { generatedAt: 'desc' },
  })

  const acceptedProposal =
    activeContract?.proposal ||
    (await client.proposal.findFirst({
    where: {
      patientId,
      status: 'ACEITA',
      AND: [
        {
          OR: [
            { startDate: null },
            { startDate: { lte: sourceDate } },
          ],
        },
        {
          OR: [
            { endDate: null },
            { endDate: { gte: sourceDate } },
          ],
        },
      ],
    },
    orderBy: [
      { respondedAt: 'desc' },
      { createdAt: 'desc' },
    ],
    }))

  return {
    contract: activeContract || null,
    proposal: acceptedProposal || null,
  }
}

function buildAutoStatus(sourceStatus: string, dueDate: string) {
  const normalized = normalizeOperationalStatus(sourceStatus)

  if (
    normalized === OPERATIONAL_STATUS.REALIZADO ||
    normalized === OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA
  ) {
    return dueDate < todayStr() ? 'VENCIDO' : 'ELEGIVEL'
  }

  if (
    normalized === OPERATIONAL_STATUS.AGUARDANDO_ACEITE ||
    normalized === OPERATIONAL_STATUS.CONFIRMADO
  ) {
    return 'PREVISTO'
  }

  return 'CANCELADO'
}

function canAutoMutate(status: string) {
  return AUTO_MANAGED_STATUSES.has(status)
}

async function createAudit(tx: any, input: {
  payableId: number
  action: string
  previousStatus?: string | null
  newStatus?: string | null
  previousAmount?: number | null
  newAmount?: number | null
  reason?: string | null
  actorUserId?: number | null
}) {
  await tx.professionalFinancialAudit.create({
    data: {
      payableId: input.payableId,
      action: input.action,
      previousStatus: input.previousStatus ?? null,
      newStatus: input.newStatus ?? null,
      previousAmount: input.previousAmount ?? null,
      newAmount: input.newAmount ?? null,
      reason: input.reason ?? null,
      actorUserId: input.actorUserId ?? null,
    },
  })
}

async function cancelPayableBySource(
  sourceField: 'shiftId' | 'serviceExecutionId',
  sourceId: number,
  reason: string,
  actorUserId?: number | null,
  client: ProfessionalFinancialClient = prisma,
) {
  const payable = await client.professionalPayable.findFirst({
    where: { [sourceField]: sourceId },
  })

  if (!payable || FROZEN_STATUSES.has(payable.status) || !canAutoMutate(payable.status)) {
    return
  }

  await runWithWriteClient(client, async (tx) => {
    const updated = await tx.professionalPayable.update({
      where: { id: payable.id },
      data: {
        status: 'CANCELADO',
        cancellationReason: reason,
      },
    })

    await createAudit(tx, {
      payableId: updated.id,
      action: 'SYNC_CANCEL',
      previousStatus: payable.status,
      newStatus: updated.status,
      previousAmount: payable.amount,
      newAmount: updated.amount,
      reason,
      actorUserId,
    })
  })
}

async function upsertResolvedPayable(input: {
  sourceField: 'shiftId' | 'serviceExecutionId'
  sourceId: number
  professionalId: number
  patientId?: number | null
  proposalId?: number | null
  contractId?: number | null
  sourceType: 'SHIFT' | 'SERVICE'
  sourceDate: string
  dueDate: string
  competence: string
  status: string
  amount: number
  calculationBase: string
  pricingSnapshot: string
  contractSnapshot: string
  notes?: string | null
  actorUserId?: number | null
}, client: ProfessionalFinancialClient = prisma) {
  const existing = await client.professionalPayable.findFirst({
    where: { [input.sourceField]: input.sourceId },
  })

  const data = {
    professionalId: input.professionalId,
    patientId: input.patientId ?? null,
    proposalId: input.proposalId ?? null,
    contractId: input.contractId ?? null,
    shiftId: input.sourceField === 'shiftId' ? input.sourceId : null,
    serviceExecutionId: input.sourceField === 'serviceExecutionId' ? input.sourceId : null,
    sourceType: input.sourceType,
    sourceDate: input.sourceDate,
    dueDate: input.dueDate,
    competence: input.competence,
    status: input.status,
    amount: input.amount,
    calculationBase: input.calculationBase,
    pricingSnapshot: input.pricingSnapshot,
    contractSnapshot: input.contractSnapshot,
    notes: input.notes ?? null,
    cancellationReason: input.status === 'CANCELADO' ? 'Origem operacional cancelada' : null,
  }

  if (!existing) {
    const created = await runWithWriteClient(client, async (tx) => {
      const payable = await tx.professionalPayable.create({ data })
      await createAudit(tx, {
        payableId: payable.id,
        action: 'SYNC_CREATE',
        newStatus: payable.status,
        newAmount: payable.amount,
        reason: `Gerado a partir de ${input.sourceType}`,
        actorUserId: input.actorUserId ?? null,
      })
      return payable
    })

    return created
  }

  if (FROZEN_STATUSES.has(existing.status)) {
    return existing
  }

  if (!canAutoMutate(existing.status)) {
    return existing
  }

  const changed =
    existing.status !== data.status ||
    existing.amount !== data.amount ||
    existing.dueDate !== data.dueDate ||
    existing.professionalId !== data.professionalId ||
    existing.patientId !== data.patientId ||
    existing.proposalId !== data.proposalId ||
    existing.contractId !== data.contractId ||
    existing.calculationBase !== data.calculationBase ||
    existing.pricingSnapshot !== data.pricingSnapshot ||
    existing.contractSnapshot !== data.contractSnapshot ||
    existing.notes !== data.notes

  if (!changed) {
    return existing
  }

  const updated = await runWithWriteClient(client, async (tx) => {
    const payable = await tx.professionalPayable.update({
      where: { id: existing.id },
      data,
    })

    await createAudit(tx, {
      payableId: payable.id,
      action: 'SYNC_UPDATE',
      previousStatus: existing.status,
      newStatus: payable.status,
      previousAmount: existing.amount,
      newAmount: payable.amount,
      reason: `Recalculado a partir de ${input.sourceType}`,
      actorUserId: input.actorUserId ?? null,
    })

    return payable
  })

  return updated
}

export async function syncShiftPayable(
  shiftId: number,
  actorUserId?: number | null,
  options?: {
    client?: ProfessionalFinancialClient
    pricingConfig?: ParsedPricingConfig
  }
) {
  const client = options?.client ?? prisma
  const shift = await client.shift.findUnique({
    where: { id: shiftId },
    include: {
      patient: {
        select: { id: true, name: true, status: true },
      },
      professional: {
        select: { id: true, name: true, type: true, profileData: true },
      },
    },
  })

  if (!shift) {
    await cancelPayableBySource(
      'shiftId',
      shiftId,
      'Plantao removido da operacao',
      actorUserId,
      client
    )
    return null
  }

  const normalizedShiftStatus = normalizeOperationalStatus(shift.status, shift.acceptanceStatus)

  if (
    normalizedShiftStatus === OPERATIONAL_STATUS.RASCUNHO ||
    normalizedShiftStatus === OPERATIONAL_STATUS.CANCELADO ||
    normalizedShiftStatus === OPERATIONAL_STATUS.RECUSADO ||
    normalizedShiftStatus === OPERATIONAL_STATUS.NAO_REALIZADO
  ) {
    await cancelPayableBySource(
      'shiftId',
      shift.id,
      normalizedShiftStatus === OPERATIONAL_STATUS.CANCELADO
        ? 'Plantao cancelado na operacao'
        : normalizedShiftStatus === OPERATIONAL_STATUS.RECUSADO
          ? 'Plantao recusado pelo profissional'
          : normalizedShiftStatus === OPERATIONAL_STATUS.NAO_REALIZADO
            ? 'Plantao nao realizado'
            : 'Plantao voltou para rascunho',
      actorUserId,
      client
    )
    return null
  }

  const pricingConfig = options?.pricingConfig ?? await getPricingConfig()
  const profile = parseProfessionalProfileData(shift.professional.profileData)
  const professionalBaseOverride = profile.operational.compensation.baseRateOverride
  const pricingBaseValue = pricingConfig.baseValues[shift.professional.type] || 0
  const dueDate = addDays(shift.date, 10)
  const status = buildAutoStatus(normalizedShiftStatus || shift.status, dueDate)
  const hourFactor = resolveHourlyFactor(shift.hours, pricingConfig.hourlyFactors)
  const { contract, proposal } = await resolveCommercialContext(
    shift.patientId,
    shift.date,
    client
  )

  const baseAmountUsed = professionalBaseOverride ?? pricingBaseValue
  const calculatedAmount = shift.payOverrideAmount != null
    ? round2(shift.payOverrideAmount)
    : round2(baseAmountUsed * hourFactor.factor / 100)

  return upsertResolvedPayable({
    sourceField: 'shiftId',
    sourceId: shift.id,
    professionalId: shift.professionalId,
    patientId: shift.patientId,
    proposalId: proposal?.id ?? null,
    contractId: contract?.id ?? null,
    sourceType: 'SHIFT',
    sourceDate: shift.date,
    dueDate,
    competence: competenceFromDate(shift.date),
    status,
    amount: calculatedAmount,
    calculationBase: JSON.stringify({
      sourceType: 'SHIFT',
      sourceStatus: normalizedShiftStatus || shift.status,
      priorityApplied: shift.payOverrideAmount != null
        ? 'SOURCE_OVERRIDE'
        : professionalBaseOverride != null
          ? 'PROFESSIONAL_OVERRIDE'
          : 'PRICING_DEFAULT',
      pricingBaseValue,
      professionalBaseOverride,
      baseAmountUsed,
      shiftHours: shift.hours,
      hourFactor: hourFactor.factor,
      hourFactorSource: hourFactor.source,
      payOverrideAmount: shift.payOverrideAmount,
      payOverrideReason: shift.payOverrideReason,
    }),
    pricingSnapshot: JSON.stringify({
      professionalType: shift.professional.type,
      sourceType: 'SHIFT',
      baseValues: pricingConfig.baseValues,
      hourlyFactors: pricingConfig.hourlyFactors,
      resolvedBaseValue: baseAmountUsed,
      resolvedAmount: calculatedAmount,
      overrideSource: shift.payOverrideAmount != null
        ? 'SHIFT'
        : professionalBaseOverride != null
          ? 'PROFESSIONAL'
          : 'PRICING',
      generatedAt: new Date().toISOString(),
    }),
    contractSnapshot: JSON.stringify({
      patient: shift.patient,
      proposal: proposal ? {
        id: proposal.id,
        status: proposal.status,
        value: proposal.value,
        careType: proposal.careType,
        contractType: proposal.contractType,
        paymentMethod: proposal.paymentMethod,
        paymentPeriod: proposal.paymentPeriod,
      } : null,
      contract: contract ? {
        id: contract.id,
        status: contract.status,
        startDate: contract.startDate,
        endDate: contract.endDate,
        template: contract.template,
      } : null,
      emergencyContext: !proposal || !contract,
    }),
    notes: shift.notes ?? null,
    actorUserId,
  }, client)
}

export async function syncServiceExecutionPayable(
  serviceExecutionId: number,
  actorUserId?: number | null,
  options?: {
    client?: ProfessionalFinancialClient
    pricingConfig?: ParsedPricingConfig
  }
) {
  const client = options?.client ?? prisma
  const execution = await client.serviceExecution.findUnique({
    where: { id: serviceExecutionId },
    include: {
      patient: {
        select: { id: true, name: true, status: true },
      },
      professional: {
        select: { id: true, name: true, type: true, profileData: true },
      },
    },
  })

  if (!execution) {
    await cancelPayableBySource(
      'serviceExecutionId',
      serviceExecutionId,
      'Servico removido da operacao',
      actorUserId,
      client
    )
    return null
  }

  const normalizedExecutionStatus = normalizeOperationalStatus(
    execution.status,
    (execution as any).acceptanceStatus,
  )

  if (
    normalizedExecutionStatus === OPERATIONAL_STATUS.RASCUNHO ||
    normalizedExecutionStatus === OPERATIONAL_STATUS.CANCELADO ||
    normalizedExecutionStatus === OPERATIONAL_STATUS.RECUSADO ||
    normalizedExecutionStatus === OPERATIONAL_STATUS.NAO_REALIZADO
  ) {
    await cancelPayableBySource(
      'serviceExecutionId',
      execution.id,
      normalizedExecutionStatus === OPERATIONAL_STATUS.CANCELADO
        ? 'Servico cancelado na operacao'
        : normalizedExecutionStatus === OPERATIONAL_STATUS.RECUSADO
          ? 'Servico recusado pelo profissional'
          : normalizedExecutionStatus === OPERATIONAL_STATUS.NAO_REALIZADO
            ? 'Servico nao realizado'
            : 'Servico voltou para rascunho',
      actorUserId,
      client
    )
    return null
  }

  const pricingConfig = options?.pricingConfig ?? await getPricingConfig()
  const profile = parseProfessionalProfileData(execution.professional.profileData)
  const professionalBaseOverride = profile.operational.compensation.baseRateOverride
  const pricingBaseValue = pricingConfig.baseValues[execution.professional.type] || 0
  const dueDate = addDays(execution.executionDate, 10)
  const status = buildAutoStatus(normalizedExecutionStatus || execution.status, dueDate)
  const { contract, proposal } = await resolveCommercialContext(
    execution.patientId,
    execution.executionDate,
    client
  )
  const serviceType = await client.serviceType.findUnique({
    where: { code: execution.serviceType },
  })

  let baseAmountUsed = professionalBaseOverride ?? pricingBaseValue
  let resolvedAmount = 0
  let calculationMode = 'SERVICE_FIXED'
  const normalizedCategory = normalizeServiceCategory(serviceType?.category)

  if (execution.payOverrideAmount != null) {
    resolvedAmount = round2(execution.payOverrideAmount)
    calculationMode = 'SOURCE_OVERRIDE'
  } else {
    resolvedAmount = round2(serviceType?.fixedValue || 0)
    calculationMode = normalizedCategory === SERVICE_CATEGORY.SERVICO_ADICIONAL_PLANTAO
      ? 'PLANTAO_ADDITIONAL_FIXED'
      : 'SERVICE_FIXED'
    // Servico principal e adicional de plantao usam preco proprio do catalogo.
    baseAmountUsed = pricingBaseValue
  }

  return upsertResolvedPayable({
    sourceField: 'serviceExecutionId',
    sourceId: execution.id,
    professionalId: execution.professionalId,
    patientId: execution.patientId,
    proposalId: proposal?.id ?? null,
    contractId: contract?.id ?? null,
    sourceType: 'SERVICE',
    sourceDate: execution.executionDate,
    dueDate,
    competence: competenceFromDate(execution.executionDate),
    status,
    amount: resolvedAmount,
    calculationBase: JSON.stringify({
      sourceType: 'SERVICE',
      sourceStatus: normalizedExecutionStatus || execution.status,
      serviceTypeCode: execution.serviceType,
      serviceName: serviceType?.name || execution.serviceType,
      serviceCategory: serviceType?.category || null,
      serviceUsePricing: serviceType?.usePricing ?? null,
      serviceFixedValue: serviceType?.fixedValue ?? null,
      serviceBaseHours: serviceType?.baseHours ?? null,
      serviceDefaultDurationHours: (serviceType as any)?.defaultDurationHours ?? null,
      pricingBaseValue,
      professionalBaseOverride,
      resolvedBaseValue: baseAmountUsed,
      hourFactor: null,
      hourFactorSource: null,
      payOverrideAmount: execution.payOverrideAmount,
      payOverrideReason: execution.payOverrideReason,
      calculationMode,
    }),
    pricingSnapshot: JSON.stringify({
      professionalType: execution.professional.type,
      sourceType: 'SERVICE',
      baseValues: pricingConfig.baseValues,
      hourlyFactors: pricingConfig.hourlyFactors,
      serviceType: serviceType ? {
        id: serviceType.id,
        code: serviceType.code,
        name: serviceType.name,
        category: serviceType.category,
        baseHours: serviceType.baseHours,
        defaultDurationHours: (serviceType as any).defaultDurationHours ?? null,
        fixedValue: serviceType.fixedValue,
        usePricing: serviceType.usePricing,
      } : null,
      operationalWindow: {
        startTime: (execution as any).startTime ?? null,
        endTime: (execution as any).endTime ?? null,
        durationHours: (execution as any).durationHours ?? null,
      },
      resolvedAmount,
      calculationMode,
      generatedAt: new Date().toISOString(),
    }),
    contractSnapshot: JSON.stringify({
      patient: execution.patient,
      proposal: proposal ? {
        id: proposal.id,
        status: proposal.status,
        value: proposal.value,
        careType: proposal.careType,
        contractType: proposal.contractType,
        paymentMethod: proposal.paymentMethod,
        paymentPeriod: proposal.paymentPeriod,
      } : null,
      contract: contract ? {
        id: contract.id,
        status: contract.status,
        startDate: contract.startDate,
        endDate: contract.endDate,
        template: contract.template,
      } : null,
      emergencyContext: !proposal || !contract,
    }),
    notes: execution.notes ?? null,
    actorUserId,
  }, client)
}

export async function syncProfessionalPayables(filters?: {
  patientId?: number
  professionalId?: number
  sourceType?: 'SHIFT' | 'SERVICE'
  actorUserId?: number | null
}) {
  let synced = 0

  if (!filters?.sourceType || filters.sourceType === 'SHIFT') {
    const shifts = await prisma.shift.findMany({
      where: {
        ...(filters?.patientId ? { patientId: filters.patientId } : {}),
        ...(filters?.professionalId ? { professionalId: filters.professionalId } : {}),
      },
      select: { id: true },
    })

    for (const shift of shifts) {
      await syncShiftPayable(shift.id, filters?.actorUserId ?? null)
      synced++
    }
  }

  if (!filters?.sourceType || filters.sourceType === 'SERVICE') {
    const serviceExecutions = await prisma.serviceExecution.findMany({
      where: {
        ...(filters?.patientId ? { patientId: filters.patientId } : {}),
        ...(filters?.professionalId ? { professionalId: filters.professionalId } : {}),
      },
      select: { id: true },
    })

    for (const execution of serviceExecutions) {
      await syncServiceExecutionPayable(execution.id, filters?.actorUserId ?? null)
      synced++
    }
  }

  return { synced }
}

export async function processProfessionalPaymentBatch(input: {
  payableIds: number[]
  paymentDate: string
  notes?: string | null
  actorUserId: number
}) {
  return prisma.$transaction(async (tx) => {
    const payables = await tx.professionalPayable.findMany({
      where: {
        id: { in: input.payableIds },
      },
    })

    const eligible = payables.filter((payable) => !['PAGO', 'CANCELADO', 'PREVISTO'].includes(payable.status))

    const reference = `PAG-${input.paymentDate.replace(/-/g, '')}-${Date.now()}`

    const batch = await tx.professionalPaymentBatch.create({
      data: {
        reference,
        paymentDate: input.paymentDate,
        status: 'PROCESSADO',
        notes: input.notes ?? null,
        createdByUserId: input.actorUserId,
      },
    })

    for (const payable of eligible) {
      const updated = await tx.professionalPayable.update({
        where: { id: payable.id },
        data: {
          status: 'PAGO',
          paidAt: input.paymentDate,
          paidByUserId: input.actorUserId,
          paymentBatchId: batch.id,
        },
      })

      await createAudit(tx, {
        payableId: updated.id,
        action: 'MARK_PAID',
        previousStatus: payable.status,
        newStatus: updated.status,
        previousAmount: payable.amount,
        newAmount: updated.amount,
        reason: input.notes ?? 'Pagamento processado em lote',
        actorUserId: input.actorUserId,
      })
    }

    return {
      batch,
      processed: eligible.length,
      skipped: payables.length - eligible.length,
    }
  })
}

export async function updateProfessionalPayableManually(input: {
  payableId: number
  actorUserId: number
  status?: string
  amount?: number
  notes?: string | null
  paidAt?: string | null
  adjustmentReason?: string | null
  cancellationReason?: string | null
  contestReason?: string | null
}) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.professionalPayable.findUnique({
      where: { id: input.payableId },
    })

    if (!existing) {
      throw new Error('Lançamento não encontrado')
    }

    const targetStatus = input.status ?? existing.status
    const targetAmount = input.amount !== undefined ? round2(input.amount) : existing.amount
    const isAmountChange = targetAmount !== existing.amount
    const isStatusChange = targetStatus !== existing.status
    const reason = input.adjustmentReason || input.cancellationReason || input.contestReason || input.notes || null

    if ((isAmountChange || isStatusChange) && existing.status === 'PAGO') {
      throw new Error('Lançamento já pago não pode ser alterado livremente')
    }

    const updated = await tx.professionalPayable.update({
      where: { id: existing.id },
      data: {
        status: targetStatus,
        amount: targetAmount,
        notes: input.notes !== undefined ? input.notes : existing.notes,
        paidAt: input.paidAt !== undefined ? input.paidAt : existing.paidAt,
        paidByUserId: targetStatus === 'PAGO' ? input.actorUserId : existing.paidByUserId,
        adjustmentReason: isAmountChange || targetStatus === 'AJUSTADO'
          ? (input.adjustmentReason || reason)
          : existing.adjustmentReason,
        cancellationReason: targetStatus === 'CANCELADO'
          ? (input.cancellationReason || reason)
          : existing.cancellationReason,
      },
    })

    await createAudit(tx, {
      payableId: updated.id,
      action: isAmountChange ? 'MANUAL_ADJUST' : 'MANUAL_STATUS_CHANGE',
      previousStatus: existing.status,
      newStatus: updated.status,
      previousAmount: existing.amount,
      newAmount: updated.amount,
      reason,
      actorUserId: input.actorUserId,
    })

    return updated
  })
}

export async function getProfessionalPayableSummary() {
  const payables = await prisma.professionalPayable.findMany({
    where: {
      status: { not: 'CANCELADO' },
    },
  })

  return {
    total: round2(payables.reduce((sum, item) => sum + item.amount, 0)),
    payable: round2(payables.filter((item) => ['ELEGIVEL', 'PENDENTE', 'VENCIDO', 'AJUSTADO', 'CONTESTADO'].includes(item.status)).reduce((sum, item) => sum + item.amount, 0)),
    projected: round2(payables.filter((item) => item.status === 'PREVISTO').reduce((sum, item) => sum + item.amount, 0)),
    paid: round2(payables.filter((item) => item.status === 'PAGO').reduce((sum, item) => sum + item.amount, 0)),
    overdue: round2(payables.filter((item) => item.status === 'VENCIDO').reduce((sum, item) => sum + item.amount, 0)),
  }
}

