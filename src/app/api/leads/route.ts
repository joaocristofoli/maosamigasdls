import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { createLeadSchema } from '@/lib/schemas'
import { canonicalizeCityLabel } from '@/lib/city-utils'
import { publicRouteRateLimit, getClientIp } from '@/lib/rate-limit'
import { cleanDigits } from '@/lib/patient-contact-utils'

export async function GET(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const leads = await prisma.leadRequest.findMany({
      include: { patient: true },
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json(leads)
  } catch (error) {
    console.error('[API] GET /api/leads error:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar solicitações' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request.headers)
  const rateLimitResult = publicRouteRateLimit(ip)

  if (!rateLimitResult.allowed) {
    return NextResponse.json(
      { error: 'Muitas requisições. Tente novamente mais tarde.' },
      { status: 429 }
    )
  }

  try {
    const validated = await parseAndValidate(request, createLeadSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data

    const requesterPhoneDigits = cleanDigits(payload.requesterPhone)
    const requesterCpfDigits = payload.requesterCpf ? cleanDigits(payload.requesterCpf) : null

    const cityOption = canonicalizeCityLabel(payload.patientCity)
    if (!cityOption) {
      return NextResponse.json(
         { error: 'Cidade inválida ou fora do padrão oficial' },
         { status: 400 }
      )
    }

    const leadId = await prisma.$transaction(async (tx) => {
      const lead = await tx.leadRequest.create({
        data: {
          relationship: payload.relationship,
          isUrgent: payload.isUrgent || false,
          requesterName: payload.requesterName.trim(),
          requesterPhone: requesterPhoneDigits,
          requesterEmail: payload.requesterEmail?.trim() || null,
          requesterCpf: requesterCpfDigits,
          patientCity: cityOption.label,
          patientAge: payload.patientAge ?? null,
          healthCondition: payload.healthCondition,
          careType: payload.careType,
          desiredPeriod: payload.desiredPeriod,
          customPeriod: payload.desiredPeriod === 'outro' ? payload.customPeriod?.trim() : null,
          urgency: payload.urgency,
          notes: payload.notes?.trim() || null,
          status: 'NOVO',
        },
      })

      await tx.evaluationCase.create({
        data: {
          leadId: lead.id,
          city: cityOption.label,
          status: 'DISPONIVEL',
        },
      })

      return lead.id
    })

    return NextResponse.json({ success: true, id: leadId }, { status: 201 })
  } catch (error) {
    console.error('[API] POST /api/leads error:', error)
    return NextResponse.json(
      { error: 'Erro ao processar solicitação. Tente novamente.' },
      { status: 500 }
    )
  }
}