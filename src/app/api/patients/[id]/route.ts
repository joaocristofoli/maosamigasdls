import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate, parseId } from '@/lib/api-utils'
import { updatePatientSchema } from '@/lib/schemas'
import { mapContactCreateData, serializePatient } from '@/lib/patient-utils'
import { formatPatientCityLabel, parseCityLabel } from '@/lib/city-utils'
import { resolvePatientContacts } from '@/lib/patient-contact-utils'

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth()
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsedId = parseId(params)
  if ('error' in parsedId) return parsedId.error

  const id = parsedId.id

  try {
    const userRole = auth.session.user.role || 'USER'
    
    if (userRole !== 'ADMIN') {
      const isEvaluator = await prisma.evaluation.findFirst({
        where: { patientId: id, evaluatorId: Number(auth.session.user.id) },
        select: { id: true }
      })

      const isAssigned = await prisma.evaluationCase.findFirst({
        where: { patientId: id, assignedEvaluatorId: Number(auth.session.user.id) },
        select: { id: true }
      })

      if (!isEvaluator && !isAssigned) {
         return NextResponse.json({ error: 'Acesso negado' }, { status: 403 })
      }
    }

    const patient = await prisma.patient.findUnique({
      where: { id },
      include: {
        contacts: { orderBy: { sortOrder: 'asc' } },
        evaluations: { orderBy: { createdAt: 'desc' } },
        proposals: { orderBy: { createdAt: 'desc' } },
      },
    })

    if (!patient) {
      return NextResponse.json(
        { error: 'Paciente não encontrado' },
        { status: 404 }
      )
    }

    const serialized = serializePatient(patient)

    if (userRole !== 'ADMIN') {
      return NextResponse.json({
        id: serialized.id,
        name: serialized.name,
        cpf: serialized.cpf,
        phone: serialized.phone,
        email: serialized.email,
        address: serialized.address,
        neighborhood: serialized.neighborhood,
        city: serialized.city,
        state: serialized.state,
        cityLabel: serialized.cityLabel,
        birthDate: serialized.birthDate,
        emergencyContact: serialized.emergencyContact,
        emergencyPhone: serialized.emergencyPhone,
        status: serialized.status,
        contacts: serialized.contacts,
        contactSnapshot: serialized.contactSnapshot,
      })
    }

    return NextResponse.json(serialized)
  } catch (error) {
    console.error('Erro ao buscar paciente:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar paciente' },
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
    const validated = await parseAndValidate(request, updatePatientSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data

    const existingDoc = await prisma.patient.findUnique({
      where: { id },
      include: { contacts: { orderBy: { sortOrder: 'asc' } } },
    })

    if (!existingDoc) {
      return NextResponse.json(
        { error: 'Paciente não encontrado' },
        { status: 404 }
      )
    }

    if (payload.cpf && payload.cpf !== existingDoc.cpf) {
      const duplicateCpf = await prisma.patient.findUnique({ where: { cpf: payload.cpf } })
      if (duplicateCpf) {
        return NextResponse.json(
           { error: 'Já existe um paciente com este CPF' },
           { status: 409 }
        )
      }
    }

    const resolvedName = payload.name ?? existingDoc.name
    const resolvedPhone = payload.phone !== undefined ? payload.phone || '' : existingDoc.phone
    const resolvedEmail = payload.email !== undefined ? payload.email || '' : existingDoc.email
    const resolvedEmergencyName = payload.emergencyContact !== undefined ? payload.emergencyContact || '' : existingDoc.emergencyContact
    const resolvedEmergencyPhone = payload.emergencyPhone !== undefined ? payload.emergencyPhone || '' : existingDoc.emergencyPhone

    const resolvedSnapshot = resolvePatientContacts(
      {
        name: resolvedName,
        phone: resolvedPhone,
        email: resolvedEmail,
        emergencyContact: resolvedEmergencyName,
        emergencyPhone: resolvedEmergencyPhone,
      },
      payload.contacts ?? existingDoc.contacts
    )

    const updated = await prisma.$transaction(async (tx) => {
      let cityParts: { cityName: string; stateCode: string } | null = null

      if (payload.city !== undefined || payload.state !== undefined) {
        if (payload.city && payload.state) {
          cityParts = parseCityLabel(`${payload.city} - ${payload.state}`)
        } else if (payload.city === '') { // If city is explicitly cleared, clear state too
          cityParts = { cityName: '', stateCode: '' }
        } else if (payload.state === '') { // If state is explicitly cleared, clear city too
          cityParts = { cityName: '', stateCode: '' }
        } else if (payload.city && !payload.state && existingDoc.state) { // City provided, state not, use existing state
          cityParts = parseCityLabel(`${payload.city} - ${existingDoc.state}`)
        } else if (!payload.city && payload.state && existingDoc.city) { // State provided, city not, use existing city
          cityParts = parseCityLabel(`${existingDoc.city} - ${payload.state}`)
        }
      } else if (existingDoc.city && existingDoc.state) {
          cityParts = parseCityLabel(formatPatientCityLabel(existingDoc.city, existingDoc.state))
      }

      const patientData: any = {
        name: payload.name ?? existingDoc.name,
        cpf: payload.cpf ?? existingDoc.cpf,
        phone: resolvedSnapshot.patientPhone,
        status: payload.status ?? existingDoc.status,
      }

      if (payload.email !== undefined || payload.contacts !== undefined) {
         patientData.email = resolvedSnapshot.patientEmail
      }

      if (payload.address !== undefined) patientData.address = payload.address || ''
      if (payload.neighborhood !== undefined) patientData.neighborhood = payload.neighborhood || ''
      
      if (payload.city !== undefined || payload.state !== undefined) {
        patientData.city = cityParts?.cityName || ''
        patientData.state = cityParts?.stateCode || ''
      }

      if (payload.birthDate !== undefined) patientData.birthDate = payload.birthDate || ''
      
      if (payload.emergencyContact !== undefined || payload.contacts !== undefined) {
        patientData.emergencyContact = resolvedSnapshot.legacyEmergencyContact
      }
      
      if (payload.emergencyPhone !== undefined || payload.contacts !== undefined) {
        patientData.emergencyPhone = resolvedSnapshot.legacyEmergencyPhone
      }

      if (payload.scheduleDays !== undefined) patientData.scheduleDays = payload.scheduleDays || null
      if (payload.excludeDates !== undefined) patientData.excludeDates = payload.excludeDates || null
      if (payload.scheduleNotes !== undefined) patientData.scheduleNotes = payload.scheduleNotes || null
      if (payload.paymentDay !== undefined) patientData.paymentDay = payload.paymentDay ?? null
      if (payload.paymentType !== undefined) patientData.paymentType = payload.paymentType || null
      if (payload.monthlyValue !== undefined) patientData.monthlyValue = payload.monthlyValue ?? null

      await tx.patient.update({ where: { id }, data: patientData })
      await tx.patientContact.deleteMany({ where: { patientId: id } })

      if (resolvedSnapshot.contacts.length > 0) {
        await tx.patientContact.createMany({
           data: mapContactCreateData(id, resolvedSnapshot.contacts)
        })
      }

      return tx.patient.findUnique({
        where: { id },
        include: {
          contacts: { orderBy: { sortOrder: 'asc' } },
          evaluations: { orderBy: { createdAt: 'desc' } },
          proposals: { orderBy: { createdAt: 'desc' } },
        },
      })
    })

    return NextResponse.json(serializePatient(updated))
  } catch (error) {
    console.error('Erro ao atualizar paciente:', error)
    return NextResponse.json(
      { error: 'Erro ao atualizar paciente' },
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
    const existingDoc = await prisma.patient.findUnique({ where: { id } })
    if (!existingDoc) {
      return NextResponse.json(
        { error: 'Paciente não encontrado' },
        { status: 404 }
      )
    }

    await prisma.patient.delete({ where: { id } })

    return NextResponse.json({ message: 'Paciente excluído com sucesso' })
  } catch (error) {
    console.error('Erro ao excluir paciente:', error)
    return NextResponse.json(
      { error: 'Erro ao excluir paciente' },
      { status: 500 }
    )
  }
}