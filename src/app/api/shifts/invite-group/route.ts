import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { syncPatientOperationalStatus } from '@/lib/patient-status'
import { syncShiftPayable } from '@/lib/professional-financial'
import { generateToken } from '@/lib/shift-rules'
import { OPERATIONAL_STATUS, normalizeOperationalStatus } from '@/lib/operational-status'
import { z } from 'zod'

// The recovered chunk used `l.gg` which parsed { shiftIds: n }
const inviteGroupSchema = z.object({
  shiftIds: z.array(z.number().positive())
})

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const validated = await parseAndValidate(request, inviteGroupSchema)
    if ('error' in validated) return validated.error

    const { shiftIds } = validated.data

    const shifts = await prisma.shift.findMany({
      where: { id: { in: shiftIds } },
      include: {
        patient: { select: { id: true, name: true } },
        professional: { select: { id: true, name: true, type: true } }
      }
    })

    if (shifts.length === 0) {
      return NextResponse.json(
        { error: 'Nenhum plantao encontrado' },
        { status: 404 }
      )
    }

    const professionalIds = new Set(shifts.map(s => s.professionalId))
    if (professionalIds.size > 1) {
      return NextResponse.json(
        { error: 'Convite agrupado so pode ser para um unico profissional' },
        { status: 400 }
      )
    }

    const patientIds = new Set(shifts.map(s => s.patientId))
    if (patientIds.size > 1) {
      return NextResponse.json(
        { error: 'Convite agrupado so pode ser para um unico paciente' },
        { status: 400 }
      )
    }

    // Allow regrouping pending invites for the same professional/patient.
    const invalidShifts = shifts.filter((shift) => {
      const normalized = normalizeOperationalStatus(shift.status, shift.acceptanceStatus)
      return normalized === OPERATIONAL_STATUS.CANCELADO ||
        normalized === OPERATIONAL_STATUS.REALIZADO ||
        normalized === OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA
    })

    if (invalidShifts.length > 0) {
      return NextResponse.json(
        { error: `${invalidShifts.length} plantao(oes) ja foram aceitos ou estao cancelados` },
        { status: 400 }
      )
    }

    const groupToken = generateToken()
    const inviteSentAt = new Date()
    let updatedCount = 0

    await prisma.$transaction(async (tx) => {
       for (const shift of shifts) {
          await tx.shift.update({
            where: { id: shift.id },
            data: {
              groupToken,
              acceptanceToken: shift.acceptanceToken || generateToken(),
              acceptanceStatus: 'PENDENTE',
              status: OPERATIONAL_STATUS.AGUARDANDO_ACEITE,
              inviteSentAt
            }
          })

          await syncShiftPayable(shift.id, Number(auth.session.user.id), { client: tx as any })
          updatedCount++
       }
    })

    // Patient update logic post-update
    await syncPatientOperationalStatus(shifts[0].patientId)

    return NextResponse.json({
      groupToken,
      updated: updatedCount,
      professionalName: shifts[0].professional.name,
      patientName: shifts[0].patient.name,
      shiftCount: shifts.length
    })
  } catch (error) {
    console.error('Erro ao criar convite agrupado:', error)
    return NextResponse.json(
      { error: 'Erro ao criar convite agrupado' },
      { status: 500 }
    )
  }
}
