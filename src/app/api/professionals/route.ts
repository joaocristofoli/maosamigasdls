import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { createProfessionalSchema } from '@/lib/schemas'
import {
  parseProfessionalProfileData,
  serializeProfessionalProfileData,
  validateProfessionalFormalization,
} from '@/lib/professional-profile'
import { normalizeCPF, normalizePhone, normalizeEmail } from '@/lib/validation'
import { findIdentityConflict } from '@/lib/candidate-domain'
import { canonicalizeCityLabel } from '@/lib/city-utils'
import { serializeProfessional } from '@/lib/professional-domain'

// Helper function to map Prisma Professional to the response expected by the client
function mapProfessionalResponse(professional: any) {
  const serialized = serializeProfessional(professional)
  return {
    ...serialized,
    profileData: professional.profileData ? JSON.parse(professional.profileData) : {},
    acceptedCities: professional.acceptedCities ? JSON.parse(professional.acceptedCities) : [],
    acceptedCitiesList: serialized.acceptedCitiesList,
    cityLabel: serialized.cityLabel,
  }
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth()
  if ('error' in auth) return auth.error

  const { searchParams } = new URL(request.url)
  const search = searchParams.get('search')
  const status = searchParams.get('status')
  const type = searchParams.get('type')

  try {
    const whereClause: any = {}

    if (search) {
      whereClause.OR = [
        { name: { contains: search } },
        { cpf: { contains: search } },
        { phone: { contains: search } },
        { email: { contains: search } },
        { city: { contains: search } },
        { notes: { contains: search } },
      ]
    }

    if (status) {
      whereClause.status = status
    }

    if (type) {
      whereClause.type = type
    }
    
    if (auth.session.user.role !== 'ADMIN') {
       // Filter logic if user is not admin
    }

    const professionals = await prisma.professional.findMany({
      where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json(professionals.map(mapProfessionalResponse))
  } catch (error) {
    console.error('Erro ao buscar profissionais:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar profissionais' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const validated = await parseAndValidate(request, createProfessionalSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data

    const allCandidates = await prisma.candidate.findMany({
      select: { id: true, cpf: true, phone: true, email: true },
    })

    const duplicateCandidate = findIdentityConflict(allCandidates, {
      cpf: payload.cpf,
      phone: payload.phone,
      email: payload.email,
    })

    if (duplicateCandidate) {
      return NextResponse.json(
        { error: 'Já existe um candidato na esteira com este CPF/Telefone/Email' },
        { status: 409 }
      )
    }

    const allProfessionals = await prisma.professional.findMany({
      select: { id: true, cpf: true, phone: true, email: true },
    })

    const duplicateProfessional = findIdentityConflict(allProfessionals, {
       cpf: payload.cpf,
       phone: payload.phone,
       email: payload.email,
    })

    if (duplicateProfessional) {
      return NextResponse.json(
        { error: 'Já existe um profissional cadastrado com este CPF/Telefone/Email' },
        { status: 409 }
      )
    }

    const cityLabelOption = canonicalizeCityLabel(payload.city)
    const normalizedAcceptedCities = payload.acceptedCities ? payload.acceptedCities.map((city) => canonicalizeCityLabel(city)?.label || city) : []
    const profileData = parseProfessionalProfileData(payload.profileData)
    const formalizationErrors = validateProfessionalFormalization(profileData)

    if (formalizationErrors.length > 0) {
      return NextResponse.json(
        { error: formalizationErrors.map((item) => item.message).join(' ') },
        { status: 400 }
      )
    }

    const created = await prisma.professional.create({
      data: {
        name: payload.name,
        cpf: normalizeCPF(payload.cpf),
        phone: payload.phone,
        email: payload.email || '',
        city: cityLabelOption?.label || null,
        acceptedCities: JSON.stringify(normalizedAcceptedCities),
        type: payload.type as any,
        gender: payload.gender ?? null,
        status: payload.status || 'ATIVO',
        notes: payload.notes || null,
        profileData: serializeProfessionalProfileData(profileData),
        availableHours: payload.availableHours || null,
        preferredHours: payload.preferredHours || null,
        avoidHours: payload.avoidHours || null,
        unavailableDates: payload.unavailableDates || null,
      },
    })

    return NextResponse.json(mapProfessionalResponse(created), { status: 201 })
  } catch (error) {
    console.error('Erro ao criar profissional:', error)
    return NextResponse.json(
      { error: 'Erro ao criar profissional' },
      { status: 500 }
    )
  }
}
