import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { generatePaymentsSchema } from '@/lib/schemas'
import { CARE_TYPE, normalizeCareType } from '@/lib/service-catalog'

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const validated = await parseAndValidate(request, generatePaymentsSchema)
    if ('error' in validated) return validated.error

    const { month, source = 'fixed', patientId } = validated.data as any

    const wherePatient: any = { paymentDay: { not: null } }
    if (source === 'fixed') {
      wherePatient.monthlyValue = { not: null }
    }
    if (patientId) {
      wherePatient.id = parseInt(String(patientId), 10)
    }

    const patients = await prisma.patient.findMany({ where: wherePatient })

    let generated = 0
    let skipped = 0

    for (const patient of patients) {
      if (!patient.paymentDay) {
        skipped++
        continue
      }

      const [yearStr, monthStr] = month.split('-')
      const lastDayOfMonth = new Date(Number(yearStr), Number(monthStr), 0).getDate()
      const actualPaymentDay = Math.min(patient.paymentDay, lastDayOfMonth)
      const dayString = String(actualPaymentDay).padStart(2, '0')
      const dueDate = `${month}-${dayString}`

      const existingPayment = await prisma.payment.findFirst({
        where: {
          patientId: patient.id,
          dueDate: { gte: `${month}-01`, lte: `${month}-31` },
        },
      })

      if (existingPayment) {
        skipped++
        continue
      }

      const contract = await prisma.contract.findFirst({
        where: { patientId: patient.id, status: 'ASSINADO' },
        orderBy: { generatedAt: 'desc' },
      })

      if (contract) {
        if (contract.startDate) {
          const contractStartMonth = contract.startDate.substring(0, 7)
          if (month < contractStartMonth) {
            skipped++
            continue
          }
        }
        if (contract.endDate) {
          const contractEndMonth = contract.endDate.substring(0, 7)
          if (month > contractEndMonth) {
            skipped++
            continue
          }
        }
      }

      if (source === 'fixed') {
        if (!patient.monthlyValue) {
          skipped++
          continue
        }
        await prisma.payment.create({
          data: {
            patientId: patient.id,
            dueDate,
            value: patient.monthlyValue,
            status: 'PENDENTE',
            notes: 'Valor mensal acordado (proposta aceita)',
          },
        })
        generated++
      } else {
        const shifts = await prisma.shift.findMany({
          where: {
            patientId: patient.id,
            date: { gte: `${month}-01`, lte: `${month}-31` },
            status: { notIn: ['CANCELADO', 'RASCUNHO'] },
          },
        })

        if (shifts.length === 0) {
          skipped++
          continue
        }

        const proposal = await prisma.proposal.findFirst({
          where: { patientId: patient.id, status: 'ACEITA' },
          include: { evaluation: { select: { careNeeds: true } } },
          orderBy: { createdAt: 'desc' },
        })

        let careType = normalizeCareType(proposal?.careType as string)
        if (!careType && proposal?.evaluation?.careNeeds) {
          try {
            const parsed = JSON.parse(proposal.evaluation.careNeeds || '{}')
            careType = normalizeCareType(parsed?.careType)
          } catch {
            careType = null
          }
        }

        if (careType === CARE_TYPE.SERVICO) {
          skipped++
          continue
        }

        let perShiftValue = 0
        let note = ''

        if (proposal?.pricingBreakdown) {
          try {
            const breakdown = JSON.parse(proposal.pricingBreakdown)
            perShiftValue = breakdown.perShift?.total || 0
            note = `Calculado: ${shifts.length} plantoes x ${perShiftValue.toFixed(2)}/plantao (proposta #${proposal.id})`
          } catch {
            if (proposal.value) {
              let shiftsPerMonth = null
              try {
                shiftsPerMonth = JSON.parse(proposal.pricingBreakdown || '{}').shiftsPerMonth
              } catch {}
              shiftsPerMonth = shiftsPerMonth || shifts.length
              perShiftValue = proposal.value / shiftsPerMonth
              note = `Estimado: proposta #${proposal.id} / ${shiftsPerMonth} plantoes`
            }
          }
        } else if (proposal?.value) {
          perShiftValue = proposal.value / shifts.length
          note = `Estimado: proposta #${proposal.id} / ${shifts.length} plantoes`
        }

        if (perShiftValue === 0 && patient.monthlyValue) {
          perShiftValue = patient.monthlyValue / shifts.length
          note = `Fallback: valor mensal / ${shifts.length} plantoes (sem proposta aceita)`
        }

        if (perShiftValue === 0) {
          skipped++
          continue
        }

        const totalValue = Math.round(perShiftValue * shifts.length * 100) / 100

        await prisma.payment.create({
          data: {
            patientId: patient.id,
            dueDate,
            value: totalValue,
            status: 'PENDENTE',
            notes: note,
          },
        })
        generated++
      }
    }

    return NextResponse.json({ generated, skipped })
  } catch (error) {
    console.error('Erro ao gerar pagamentos:', error)
    return NextResponse.json(
      { error: 'Erro ao gerar pagamentos' },
      { status: 500 }
    )
  }
}
