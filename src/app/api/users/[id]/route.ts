import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate, parseId } from '@/lib/api-utils'
import { updateUserSchema } from '@/lib/schemas'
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
    const user = await prisma.user.findUnique({
      where: { id },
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

    if (!user) {
      return NextResponse.json(
        { error: 'Usuário não encontrado' },
        { status: 404 }
      )
    }

    return NextResponse.json(mapUserResponse(user))
  } catch (error) {
    console.error('Erro ao buscar usuário:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar usuário' },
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
    const validated = await parseAndValidate(request, updateUserSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data
    const existingUser = await prisma.user.findUnique({ where: { id } })

    if (!existingUser) {
      return NextResponse.json(
        { error: 'Usuário não encontrado' },
        { status: 404 }
      )
    }

    if (payload.email && payload.email !== existingUser.email) {
      const emailTaken = await prisma.user.findUnique({ where: { email: payload.email } })
      if (emailTaken) {
        return NextResponse.json(
          { error: 'Já existe um usuário com este email' },
          { status: 409 }
        )
      }
    }

    const role = payload.role ?? existingUser.role
    const cityLabel = payload.city !== undefined 
      ? (payload.city ? canonicalizeCityLabel(payload.city) : null)
      : (existingUser.city ? canonicalizeCityLabel(existingUser.city) : null)
      
    const formattedZip = payload.zipCode !== undefined 
      ? formatZipCode(payload.zipCode)
      : existingUser.zipCode

    if (role === 'AVALIADOR' && !cityLabel) {
      return NextResponse.json(
        { error: 'Cidade é obrigatória para usuário avaliador' },
        { status: 400 }
      )
    }

    if (role === 'AVALIADOR' && !formattedZip) {
      return NextResponse.json(
        { error: 'CEP é obrigatório para usuário avaliador' },
        { status: 400 }
      )
    }

    const assignedCitiesJson = payload.assignedCities !== undefined
      ? JSON.stringify(parseAssignedCityValues(payload.assignedCities))
      : existingUser.assignedCities

    const updateData: any = {
      name: payload.name ?? existingUser.name,
      email: payload.email ?? existingUser.email,
      role: role,
      zipCode: formattedZip,
      city: payload.city !== undefined ? (cityLabel?.label || null) : existingUser.city,
      address: payload.address !== undefined ? (payload.address.trim() || null) : existingUser.address,
      neighborhood: payload.neighborhood !== undefined ? (payload.neighborhood.trim() || null) : existingUser.neighborhood,
      assignedCities: assignedCitiesJson,
    }

    if (payload.password) {
      updateData.password = await bcrypt.hash(payload.password, 10)
    }

    const updated = await prisma.user.update({
      where: { id },
      data: updateData,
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

    return NextResponse.json(mapUserResponse(updated))
  } catch (error) {
    console.error('Erro ao atualizar usuário:', error)
    return NextResponse.json(
      { error: 'Erro ao atualizar usuário' },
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
    const existingUser = await prisma.user.findUnique({ where: { id } })
    if (!existingUser) {
      return NextResponse.json(
        { error: 'Usuário não encontrado' },
        { status: 404 }
      )
    }

    if (String(auth.session.user.id) === String(id)) {
      return NextResponse.json(
        { error: 'Você não pode excluir seu próprio usuário' },
        { status: 400 }
      )
    }

    await prisma.user.delete({ where: { id } })

    return NextResponse.json({ message: 'Usuário excluído com sucesso' })
  } catch (error) {
    console.error('Erro ao excluir usuário:', error)
    return NextResponse.json(
      { error: 'Erro ao excluir usuário' },
      { status: 500 }
    )
  }
}
