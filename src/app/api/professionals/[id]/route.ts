import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate, parseId } from '@/lib/api-utils'
import { updateProfessionalSchema } from '@/lib/schemas'
import { canonicalizeCityLabel, parseAssignedCityValues } from '@/lib/city-utils'
import {
  parseProfessionalProfileData,
  serializeProfessionalProfileData,
  validateProfessionalFormalization,
  resolveProfessionalAcceptedCities,
  resolveProfessionalCityLabel,
} from '@/lib/professional-profile'
import { findIdentityConflict } from '@/lib/candidate-domain'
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
import { normalizeCPF, normalizePhone, normalizeEmail } from '@/lib/validation'

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsedId = parseId(params)
  if ('error' in parsedId) return parsedId.error

  const id = parsedId.id

  try {
    const professional = await prisma.professional.findUnique({
      where: { id },
      include: {
        documents: { orderBy: { createdAt: 'desc' } },
      },
    })

    if (!professional) {
      return NextResponse.json(
        { error: 'Profissional não encontrado' },
        { status: 404 }
      )
    }

    return NextResponse.json(mapProfessionalResponse(professional))
  } catch (error) {
    console.error('Erro ao buscar profissional:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar profissional' },
      { status: 500 }
    )
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsedId = parseId(params)
  if ('error' in parsedId) return parsedId.error

  const id = parsedId.id

  try {
    const validated = await parseAndValidate(request, updateProfessionalSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data
    const existingDoc = await prisma.professional.findUnique({ where: { id } })

    if (!existingDoc) {
      return NextResponse.json(
        { error: 'Profissional não encontrado' },
        { status: 404 }
      )
    }

    if (payload.cpf && payload.cpf !== existingDoc.cpf) {
      const cpfTaken = await prisma.professional.findUnique({ where: { cpf: payload.cpf } })
      if (cpfTaken) {
        return NextResponse.json(
          { error: 'Já existe um profissional com este CPF' },
          { status: 409 }
        )
      }
    }

    const checkCpf = payload.cpf ?? existingDoc.cpf
    const checkPhone = payload.phone ?? existingDoc.phone
    const checkEmail = payload.email !== undefined ? payload.email : existingDoc.email

    if (
      (payload.cpf !== undefined && normalizeCPF(payload.cpf) !== normalizeCPF(existingDoc.cpf)) ||
      (payload.phone !== undefined && normalizePhone(payload.phone) !== normalizePhone(existingDoc.phone || '')) ||
      (payload.email !== undefined && normalizeEmail(payload.email || '') !== normalizeEmail(existingDoc.email || ''))
    ) {
      const allCandidates = await prisma.candidate.findMany({
        select: { id: true, cpf: true, phone: true, email: true },
      })

      const duplicateCandidate = findIdentityConflict(allCandidates, {
        cpf: checkCpf,
        phone: checkPhone,
        email: checkEmail,
      })

      if (duplicateCandidate) {
        const fieldMap: Record<string, string> = { cpf: 'CPF', phone: 'telefone', email: 'email' }
        const fieldName = fieldMap[duplicateCandidate.field as string] || duplicateCandidate.field
        return NextResponse.json(
          { error: `Já existe um candidato com este ${fieldName} no banco de talentos` },
          { status: 409 }
        )
      }
    }

    const cityLabelOp = payload.city !== undefined
      ? resolveProfessionalCityLabel(payload.city)
      : resolveProfessionalCityLabel(existingDoc.city)

    let acceptedCitiesJson = existingDoc.acceptedCities;
    if (payload.acceptedCities !== undefined) {
      if (payload.acceptedCities === null) {
        acceptedCitiesJson = null
      } else {
        const normalized = payload.acceptedCities.map((city: string) => canonicalizeCityLabel(city)?.label || city)
        acceptedCitiesJson = JSON.stringify(normalized)
      }
    }

    const nextProfileData = parseProfessionalProfileData(
      payload.profileData !== undefined ? payload.profileData : existingDoc.profileData
    )
    const formalizationErrors = validateProfessionalFormalization(nextProfileData)

    if (formalizationErrors.length > 0) {
      return NextResponse.json(
        { error: formalizationErrors.map((item) => item.message).join(' ') },
        { status: 400 }
      )
    }

    const updated = await prisma.professional.update({
      where: { id },
      data: {
        name: payload.name ?? existingDoc.name,
        cpf: payload.cpf ?? existingDoc.cpf,
        phone: payload.phone ?? existingDoc.phone,
        email: payload.email !== undefined ? (payload.email || '') : existingDoc.email,
        city: payload.city !== undefined ? (cityLabelOp || null) : existingDoc.city,
        acceptedCities: payload.acceptedCities !== undefined ? acceptedCitiesJson : existingDoc.acceptedCities,
        type: payload.type ?? existingDoc.type,
        gender: payload.gender !== undefined ? (payload.gender || null) : existingDoc.gender,
        status: payload.status ?? existingDoc.status,
        notes: payload.notes !== undefined ? (payload.notes || null) : existingDoc.notes,
        profileData: serializeProfessionalProfileData(nextProfileData),
        availableHours: payload.availableHours !== undefined ? (payload.availableHours || null) : existingDoc.availableHours,
        preferredHours: payload.preferredHours !== undefined ? (payload.preferredHours || null) : existingDoc.preferredHours,
        avoidHours: payload.avoidHours !== undefined ? (payload.avoidHours || null) : existingDoc.avoidHours,
        unavailableDates: payload.unavailableDates !== undefined ? (payload.unavailableDates || null) : existingDoc.unavailableDates,
      },
    })
    
    return NextResponse.json(mapProfessionalResponse(updated))
  } catch (error) {
    console.error('Erro ao atualizar profissional:', error)
    return NextResponse.json(
      { error: 'Erro ao atualizar profissional' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsedId = parseId(params)
  if ('error' in parsedId) return parsedId.error

  const id = parsedId.id

  try {
    const existingDoc = await prisma.professional.findUnique({ where: { id } })
    if (!existingDoc) {
      return NextResponse.json(
        { error: 'Profissional não encontrado' },
        { status: 404 }
      )
    }

    await prisma.professional.delete({ where: { id } })

    return NextResponse.json({ message: 'Profissional excluído com sucesso' })
  } catch (error) {
    console.error('Erro ao excluir profissional:', error)
    return NextResponse.json(
      { error: 'Erro ao excluir profissional' },
      { status: 500 }
    )
  }
}
