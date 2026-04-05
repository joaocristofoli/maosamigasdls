import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { createCandidateSchema } from '@/lib/schemas'
import { canonicalizeCityLabel } from '@/lib/city-utils'
import { findIdentityConflict } from '@/lib/candidate-domain'
import { normalizeCPF, normalizePhone, normalizeEmail } from '@/lib/validation'
import { publicRouteRateLimit, getClientIp } from '@/lib/rate-limit'

// Reusing duplicate checking pattern from original bundle
const fieldMap: Record<string, string> = { cpf: 'CPF', phone: 'telefone', email: 'email' }

export async function GET(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const { searchParams } = new URL(request.url)
  const search = searchParams.get('search')
  const status = searchParams.get('status')
  const professionalType = searchParams.get('professionalType')

  try {
    const whereClause: any = {}

    if (search) {
      whereClause.OR = [
        { fullName: { contains: search } },
        { cpf: { contains: search } },
        { phone: { contains: search } },
        { email: { contains: search } },
        { professionalRegistration: { contains: search } },
        { city: { contains: search } },
        { neighborhoods: { contains: search } },
        { notes: { contains: search } },
      ]
    }

    if (status) {
      whereClause.status = status
    }

    if (professionalType) {
      whereClause.professionalType = professionalType
    }

    const candidates = await prisma.candidate.findMany({
      where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json(candidates)
  } catch (error) {
    console.error('Erro ao buscar candidatos:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar candidatos' },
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
    const validated = await parseAndValidate(request, createCandidateSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data

    const cityOption = canonicalizeCityLabel(payload.city)
    if (!cityOption) {
      return NextResponse.json(
        { error: 'Cidade inválida ou fora do padrão oficial' },
        { status: 400 }
      )
    }

    const [candidates, professionals] = await Promise.all([
      prisma.candidate.findMany({ select: { id: true, cpf: true, phone: true, email: true } }),
      prisma.professional.findMany({ select: { id: true, cpf: true, phone: true, email: true } }),
    ])

    const checkData = {
       cpf: payload.cpf,
       phone: payload.phone,
       email: payload.email,
    }

    const duplicateCandidate = findIdentityConflict(candidates, checkData)
    if (duplicateCandidate) {
       const fieldName = fieldMap[duplicateCandidate.field as string] || duplicateCandidate.field
       return NextResponse.json(
          { error: `Já existe um candidato com este ${fieldName} no banco de talentos` },
          { status: 409 }
       )
    }

    const duplicateProfessional = findIdentityConflict(professionals, checkData)
    if (duplicateProfessional) {
       const fieldName = fieldMap[duplicateProfessional.field as string] || duplicateProfessional.field
       return NextResponse.json(
          { error: `Já existe um profissional com este ${fieldName}` },
          { status: 409 }
       )
    }

    const created = await prisma.candidate.create({
      data: {
        fullName: payload.fullName.trim(),
        professionalType: payload.professionalType,
        cpf: normalizeCPF(payload.cpf),
        phone: normalizePhone(payload.phone),
        email: normalizeEmail(payload.email),
        professionalRegistration: payload.professionalRegistration?.trim() || null,
        city: cityOption.label,
        neighborhoods: JSON.stringify(payload.neighborhoods),
        weeklyAvailability: JSON.stringify(payload.weeklyAvailability),
        status: 'NOVO',
        source: 'SITE_PUBLICO',
        notes: payload.notes?.trim() || null,
      },
    })

    return NextResponse.json(created, { status: 201 })
  } catch (error) {
    console.error('Erro ao criar candidato:', error)
    return NextResponse.json(
      { error: 'Erro ao criar candidatura' },
      { status: 500 }
    )
  }
}
