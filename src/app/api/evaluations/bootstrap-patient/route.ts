import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { parseAndValidate, requireAuth } from '@/lib/api-utils'
import { bootstrapEvaluationPatientSchema } from '@/lib/schemas'
import { canonicalizeCityLabel, formatPatientCityLabel } from '@/lib/city-utils'
import { buildPatientContacts, cleanDigits, resolvePatientContacts } from '@/lib/patient-contact-utils'
import { mapContactCreateData, serializePatient } from '@/lib/patient-utils'

function isValidCpfDigits(value?: string | null) {
  return cleanDigits(value).length === 11
}

function buildLeadContactPayload(lead?: {
  relationship?: string | null
  requesterName?: string | null
  requesterPhone?: string | null
  requesterEmail?: string | null
} | null) {
  if (!lead) return null

  return {
    relationship: lead.relationship,
    requesterName: lead.requesterName,
    requesterPhone: lead.requesterPhone,
    requesterEmail: lead.requesterEmail,
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth()
  if ('error' in auth) return auth.error

  const parsed = await parseAndValidate(request, bootstrapEvaluationPatientSchema)
  if ('error' in parsed) return parsed.error

  try {
    const payload = parsed.data

    const patient = await prisma.$transaction(async (tx) => {
      const lead = payload.leadId
        ? await tx.leadRequest.findUnique({
            where: { id: payload.leadId },
            include: {
              patient: {
                include: {
                  contacts: {
                    orderBy: { sortOrder: 'asc' },
                  },
                },
              },
            },
          })
        : null

      if (payload.leadId && !lead) {
        throw new Error('LEAD_NOT_FOUND')
      }

      const incomingCpf = cleanDigits(payload.cpf)
      const incomingPhone = cleanDigits(payload.phone)
      const incomingEmergencyPhone = cleanDigits(payload.emergencyPhone)

      const syncPatient = async (
        existingPatient: {
          id: number
          name: string
          cpf: string
          phone: string
          email: string
          emergencyContact: string
          emergencyPhone: string
          address: string
          city: string
          state: string
          contacts: Array<Record<string, unknown>>
        },
        leadContext: typeof lead
      ) => {
        const cityOption = canonicalizeCityLabel(leadContext?.patientCity)
        const contacts = buildPatientContacts({
          existingContacts: existingPatient.contacts as any[],
          patientName: payload.fullName.trim() || existingPatient.name,
          patientPhone: incomingPhone || existingPatient.phone,
          patientEmail: existingPatient.email || '',
          emergencyContact: payload.emergencyContact.trim() || existingPatient.emergencyContact,
          emergencyPhone: incomingEmergencyPhone || existingPatient.emergencyPhone,
          lead: buildLeadContactPayload(leadContext),
        })
        const snapshot = resolvePatientContacts(
          {
            name: payload.fullName.trim() || existingPatient.name,
            phone: incomingPhone || existingPatient.phone,
            email: existingPatient.email || '',
            emergencyContact: payload.emergencyContact.trim() || existingPatient.emergencyContact,
            emergencyPhone: incomingEmergencyPhone || existingPatient.emergencyPhone,
          },
          contacts
        )

        const updateData: Record<string, unknown> = {
          name: payload.fullName.trim() || existingPatient.name,
          phone: snapshot.patientPhone,
          email: snapshot.patientEmail,
          emergencyContact: snapshot.legacyEmergencyContact,
          emergencyPhone: snapshot.legacyEmergencyPhone,
          address: payload.address.trim() || existingPatient.address,
          city: cityOption?.cityName || existingPatient.city,
          state: cityOption?.stateCode || existingPatient.state,
        }

        await tx.patient.update({
          where: { id: existingPatient.id },
          data: updateData,
        })

        await tx.patientContact.deleteMany({ where: { patientId: existingPatient.id } })
        if (contacts.length > 0) {
          await tx.patientContact.createMany({
            data: mapContactCreateData(existingPatient.id, contacts),
          })
        }

        if (leadContext) {
          await tx.evaluationCase.updateMany({
            where: { leadId: leadContext.id },
            data: {
              patientId: existingPatient.id,
              city:
                leadContext.patientCity?.trim() ||
                formatPatientCityLabel(existingPatient.city, existingPatient.state) ||
                '',
            },
          })
        }

        return tx.patient.findUnique({
          where: { id: existingPatient.id },
          include: {
            contacts: {
              orderBy: { sortOrder: 'asc' },
            },
          },
        })
      }

      if (lead?.patientId && !payload.existingPatientId) {
        const linkedPatient = await tx.patient.findUnique({
          where: { id: lead.patientId },
          include: {
            contacts: {
              orderBy: { sortOrder: 'asc' },
            },
          },
        })

        if (!linkedPatient) {
          throw new Error('PATIENT_NOT_FOUND')
        }

        return syncPatient(linkedPatient as any, lead)
      }

      if (payload.existingPatientId) {
        const selectedPatient = await tx.patient.findUnique({
          where: { id: payload.existingPatientId },
          include: {
            contacts: {
              orderBy: { sortOrder: 'asc' },
            },
          },
        })

        if (!selectedPatient) {
          throw new Error('PATIENT_NOT_FOUND')
        }

        if (lead?.patientId && lead.patientId !== selectedPatient.id) {
          throw new Error('LEAD_ALREADY_LINKED')
        }

        if (lead && !lead.patientId) {
          await tx.leadRequest.update({
            where: { id: lead.id },
            data: { patientId: selectedPatient.id },
          })
        }

        return syncPatient(selectedPatient as any, lead)
      }

      if (isValidCpfDigits(incomingCpf)) {
        const patientByCpf = await tx.patient.findUnique({
          where: { cpf: incomingCpf },
          include: {
            contacts: {
              orderBy: { sortOrder: 'asc' },
            },
          },
        })

        if (patientByCpf) {
          if (lead?.patientId && lead.patientId !== patientByCpf.id) {
            throw new Error('LEAD_ALREADY_LINKED')
          }

          if (lead && !lead.patientId) {
            await tx.leadRequest.update({
              where: { id: lead.id },
              data: { patientId: patientByCpf.id },
            })
          }

          return syncPatient(patientByCpf as any, lead)
        }
      }

      const contacts = buildPatientContacts({
        patientName: payload.fullName.trim(),
        patientPhone: incomingPhone,
        patientEmail:
          lead?.relationship === 'proprio' ? lead.requesterEmail?.trim() || '' : '',
        emergencyContact: payload.emergencyContact.trim(),
        emergencyPhone: incomingEmergencyPhone,
        lead: buildLeadContactPayload(lead),
      })
      const snapshot = resolvePatientContacts(
        {
          name: payload.fullName.trim(),
          phone: incomingPhone,
          email: lead?.relationship === 'proprio' ? lead.requesterEmail?.trim() || '' : '',
          emergencyContact: payload.emergencyContact.trim(),
          emergencyPhone: incomingEmergencyPhone,
        },
        contacts
      )
      const cityOption = canonicalizeCityLabel(lead?.patientCity)

      const createdPatient = await tx.patient.create({
        data: {
          name: payload.fullName.trim(),
          cpf: isValidCpfDigits(incomingCpf)
            ? incomingCpf
            : `TEMP-EVAL-${Date.now()}${Math.floor(Math.random() * 1000)}`,
          phone: snapshot.patientPhone,
          email: snapshot.patientEmail,
          address: payload.address.trim(),
          neighborhood: '',
          city: cityOption?.cityName || '',
          state: cityOption?.stateCode || '',
          birthDate: '',
          emergencyContact: snapshot.legacyEmergencyContact,
          emergencyPhone: snapshot.legacyEmergencyPhone,
          status: 'LEAD',
        },
      })

      if (contacts.length > 0) {
        await tx.patientContact.createMany({
          data: mapContactCreateData(createdPatient.id, contacts),
        })
      }

      if (lead && !lead.patientId) {
        await tx.leadRequest.update({
          where: { id: lead.id },
          data: { patientId: createdPatient.id },
        })
      }

      if (lead) {
        await tx.evaluationCase.updateMany({
          where: { leadId: lead.id },
          data: {
            patientId: createdPatient.id,
            city: lead.patientCity?.trim() || '',
          },
        })
      }

      return tx.patient.findUnique({
        where: { id: createdPatient.id },
        include: {
          contacts: {
            orderBy: { sortOrder: 'asc' },
          },
        },
      })
    })

    return NextResponse.json(serializePatient(patient), { status: 201 })
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'LEAD_NOT_FOUND') {
        return NextResponse.json({ error: 'Lead não encontrado' }, { status: 404 })
      }
      if (error.message === 'PATIENT_NOT_FOUND') {
        return NextResponse.json({ error: 'Paciente não encontrado' }, { status: 404 })
      }
      if (error.message === 'LEAD_ALREADY_LINKED') {
        return NextResponse.json(
          { error: 'Este lead já está vinculado a outro paciente operacional' },
          { status: 409 }
        )
      }
    }

    console.error('Erro ao materializar paciente operacional:', error)
    return NextResponse.json(
      { error: 'Erro ao materializar paciente operacional' },
      { status: 500 }
    )
  }
}
