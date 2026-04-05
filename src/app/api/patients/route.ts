import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { createPatientSchema } from '@/lib/schemas'
import { mapContactCreateData, serializePatient } from '@/lib/patient-utils'
import { formatPatientCityLabel, parseCityLabel } from '@/lib/city-utils'
import { resolvePatientContacts, cleanDigits } from '@/lib/patient-contact-utils'

export async function GET(request: NextRequest) {
  const auth = await requireAuth()
  if ('error' in auth) return auth.error

  const { searchParams } = new URL(request.url)
  const search = searchParams.get('search')
  const status = searchParams.get('status')
  const leadId = searchParams.get('leadId')

  try {
    const whereClause: any = {}

    if (search) {
      whereClause.OR = [
        { name: { contains: search } },
        { cpf: { contains: search } },
        { email: { contains: search } },
        { phone: { contains: search } },
      ]
    }

    if (status) {
      whereClause.status = status
    }

    const patients = await prisma.patient.findMany({
      where: Object.keys(whereClause).length > 0 ? whereClause : undefined,
      include: {
        contacts: {
          orderBy: { sortOrder: 'asc' },
        },
        evaluationCases: {
          select: { id: true, status: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json(patients.map(serializePatient))
  } catch (error) {
    console.error('Erro ao buscar pacientes:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar pacientes' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth()
  if ('error' in auth) return auth.error

  try {
    const validated = await parseAndValidate(request, createPatientSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data

    if (payload.cpf) {
      const cleanTargetCpf = cleanDigits(payload.cpf)
      if (cleanTargetCpf.length === 11) {
        const existingDocs = await prisma.patient.findMany({ select: { cpf: true } })
        for (const doc of existingDocs) {
           if (doc.cpf && cleanDigits(doc.cpf) === cleanTargetCpf) {
             return NextResponse.json(
                { error: 'Já existe um paciente cadastrado com este CPF' },
                { status: 409 }
             )
           }
        }
      }
    }
    
    // Resolving contacts directly 
    const contactSnapshot = resolvePatientContacts(
      {
        name: payload.name,
        phone: payload.phone,
        email: payload.email,
        emergencyContact: payload.emergencyContact,
        emergencyPhone: payload.emergencyPhone,
      },
      payload.contacts || []
    )

    const created = await prisma.$transaction(async (tx) => {
      const parsedCity = parseCityLabel(payload.city)
      const city = parsedCity?.cityName || ''
      const uf = parsedCity?.stateCode || ''

      const patient = await tx.patient.create({
        data: {
          name: payload.name,
          cpf: payload.cpf,
          phone: contactSnapshot.patientPhone,
          email: contactSnapshot.patientEmail,
          address: payload.address,
          neighborhood: payload.neighborhood,
          city,
          state: uf,
          birthDate: payload.birthDate ? new Date(payload.birthDate).toISOString() : '',
          emergencyContact: contactSnapshot.legacyEmergencyContact,
          emergencyPhone: contactSnapshot.legacyEmergencyPhone,
          status: payload.status || 'ATIVO',
          scheduleDays: payload.scheduleDays ? JSON.stringify(payload.scheduleDays) : null,
          excludeDates: payload.excludeDates ? JSON.stringify(payload.excludeDates) : null,
          scheduleNotes: payload.scheduleNotes,
          paymentDay: payload.paymentDay,
          paymentType: payload.paymentType,
          monthlyValue: payload.monthlyValue !== undefined ? payload.monthlyValue : null,
        },
      })

      if (contactSnapshot.contacts.length > 0) {
        await tx.patientContact.createMany({
          data: mapContactCreateData(patient.id, contactSnapshot.contacts),
        })
      }

      return await tx.patient.findUnique({
        where: { id: patient.id },
        include: { contacts: { orderBy: { sortOrder: 'asc' } } }
      })
    })

    return NextResponse.json(serializePatient(created as any), { status: 201 })
  } catch (error) {
    console.error('Erro ao criar paciente:', error)
    return NextResponse.json(
      { error: 'Erro ao criar paciente' },
      { status: 500 }
    )
  }
}