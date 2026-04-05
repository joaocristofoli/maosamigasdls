import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { createUserSchema } from '@/lib/schemas'
import { parseAssignedCityValues, canonicalizeCityLabel } from '@/lib/city-utils'
import bcrypt from 'bcryptjs'

function formatZipCode(zip: string = ''): string | null {
  const cleaned = zip.replace(/\D/g, '')
  return cleaned.length !== 8 ? null : `${cleaned.slice(0, 5)}-${cleaned.slice(5)}`
}

function mapUserResponse(user: any) {
  return {
    ...user,
    assignedCities: parseAssignedCityValues(user.assignedCities),
  }
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const { searchParams } = new URL(request.url)
    const role = searchParams.get('role')

    const users = await prisma.user.findMany({
      where: role ? { role } : undefined,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        zipCode: true,
        city: true,
        address: true,
        neighborhood: true,
        assignedCities: true,
        createdAt: true,
        updatedAt: true,
      },
    })

    return NextResponse.json(users.map(mapUserResponse))
  } catch (error) {
    console.error('Erro ao buscar usuários:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar usuários' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const validated = await parseAndValidate(request, createUserSchema)
    if ('error' in validated) return validated.error

    const {
      name,
      email,
      password,
      role,
      zipCode,
      city,
      address,
      neighborhood,
      assignedCities,
    } = validated.data

    const cityLabel = canonicalizeCityLabel(city)
    const assignedCitiesJson = JSON.stringify(parseAssignedCityValues(assignedCities))

    if (role === 'AVALIADOR' && !cityLabel) {
      return NextResponse.json(
        { error: 'Cidade é obrigatória para usuário avaliador' },
        { status: 400 }
      )
    }

    const formattedZip = formatZipCode(zipCode)
    if (role === 'AVALIADOR' && !formattedZip) {
      return NextResponse.json(
        { error: 'CEP é obrigatório para usuário avaliador' },
        { status: 400 }
      )
    }

    const existingUser = await prisma.user.findUnique({
      where: { email },
    })

    if (existingUser) {
      return NextResponse.json(
        { error: 'Já existe um usuário com este email' },
        { status: 409 }
      )
    }

    const hashedPassword = await bcrypt.hash(password, 10)

    const created = await prisma.user.create({
      data: {
        name,
        email,
        password: hashedPassword,
        role: role || 'AVALIADOR',
        zipCode: formattedZip,
        city: cityLabel?.label || null,
        address: address?.trim() || null,
        neighborhood: neighborhood?.trim() || null,
        assignedCities: assignedCitiesJson,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        zipCode: true,
        city: true,
        address: true,
        neighborhood: true,
        assignedCities: true,
        createdAt: true,
        updatedAt: true,
      },
    })

    return NextResponse.json(mapUserResponse(created), { status: 201 })
  } catch (error) {
    console.error('Erro ao criar usuário:', error)
    return NextResponse.json(
      { error: 'Erro ao criar usuário' },
      { status: 500 }
    )
  }
}
