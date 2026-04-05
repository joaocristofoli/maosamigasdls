import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth } from '@/lib/api-utils'
import { resolvePatientContacts as getContactSnapshot } from '@/lib/patient-contact-utils'
import { formatCityLabel } from '@/lib/city-utils'

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const idRaw = Number(params.id)

  if (isNaN(idRaw) || !Number.isInteger(idRaw) || idRaw <= 0) {
    return NextResponse.json({ error: 'ID invalido' }, { status: 400 })
  }

  try {
    const patientRecord = await prisma.patient.findUnique({
      where: { id: idRaw },
      include: {
        evaluations: {
          orderBy: { createdAt: 'desc' },
          include: { evaluator: { select: { id: true, name: true } } },
        },
        proposals: {
          orderBy: { createdAt: 'desc' },
          include: { admin: { select: { id: true, name: true } } },
        },
        contracts: {
          orderBy: { generatedAt: 'desc' },
          include: {
            proposal: {
              select: {
                id: true,
                value: true,
                serviceDetails: true,
                paymentMethod: true,
                paymentPeriod: true,
                contractType: true,
                selectedServices: true,
                pricingBreakdown: true,
              },
            },
            template: { select: { id: true, name: true } },
          },
        },
        shifts: {
          orderBy: { date: 'desc' },
          include: { professional: { select: { id: true, name: true, type: true, phone: true } } },
        },
        payments: {
          orderBy: { dueDate: 'desc' },
        },
        financialRecords: {
          orderBy: { date: 'desc' },
          take: 20,
        },
        leadRequests: {
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
        contacts: {
          orderBy: { sortOrder: 'asc' },
        },
      },
    })

    if (!patientRecord) {
      return NextResponse.json({ error: 'Paciente nao encontrado' }, { status: 404 })
    }

    // Resolving exact mapped payload utilizing expected helper utils
    return NextResponse.json({
      ...patientRecord,
      cityLabel: formatCityLabel(patientRecord.city, patientRecord.state),
      contactSnapshot: getContactSnapshot(patientRecord as any, patientRecord.contacts || []),
    })
  } catch (error) {
    console.error('Erro ao buscar perfil do paciente:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar perfil do paciente' },
      { status: 500 }
    )
  }
}
