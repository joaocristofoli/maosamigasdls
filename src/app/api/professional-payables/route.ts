import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth } from '@/lib/api-utils'
import { getProfessionalPayableSummary } from '@/lib/professional-financial'

export async function GET(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const { searchParams } = new URL(request.url)
  const professionalId = searchParams.get('professionalId')
  const patientId = searchParams.get('patientId')
  const status = searchParams.get('status')
  const sourceType = searchParams.get('sourceType')
  const competence = searchParams.get('competence')
  const dueFrom = searchParams.get('dueFrom')
  const dueTo = searchParams.get('dueTo')
  const summary = searchParams.get('summary') === 'true'

  try {
    if (summary) {
      const result = await getProfessionalPayableSummary()
      return NextResponse.json(result)
    }

    const where: any = {}
    if (professionalId) where.professionalId = Number(professionalId)
    if (patientId) where.patientId = Number(patientId)
    if (status) where.status = status
    if (sourceType) where.sourceType = sourceType
    if (competence) where.competence = competence

    if (dueFrom || dueTo) {
      where.dueDate = {}
      if (dueFrom) where.dueDate.gte = dueFrom
      if (dueTo) where.dueDate.lte = dueTo
    }

    const payables = await prisma.professionalPayable.findMany({
      where,
      include: {
        professional: { select: { id: true, name: true, type: true } },
        patient: { select: { id: true, name: true } },
        proposal: { select: { id: true, value: true, careType: true, contractType: true } },
        contract: { select: { id: true, status: true, startDate: true, endDate: true } },
        shift: {
          select: {
            id: true,
            date: true,
            startTime: true,
            endTime: true,
            hours: true,
            status: true,
            payOverrideAmount: true,
            payOverrideReason: true,
          },
        },
        serviceExecution: {
          select: {
            id: true,
            serviceType: true,
            executionDate: true,
            startTime: true,
            endTime: true,
            durationHours: true,
            status: true,
            payOverrideAmount: true,
            payOverrideReason: true,
          },
        },
        paymentBatch: { select: { id: true, reference: true, paymentDate: true, status: true } },
        paidByUser: { select: { id: true, name: true } },
        audits: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          include: { actorUser: { select: { id: true, name: true } } },
        },
      },
      orderBy: [{ dueDate: 'asc' }, { professionalId: 'asc' }, { sourceDate: 'asc' }],
    })

    return NextResponse.json(payables)
  } catch (error) {
    console.error('Erro ao buscar contas a pagar:', error)
    return NextResponse.json({ error: 'Erro ao buscar contas a pagar' }, { status: 500 })
  }
}
