import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { resolvePatientContacts } from '@/lib/patient-contact-utils'

export class PatientDomainError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'PatientDomainError'
    this.status = status
  }
}

export const patientInclude = {
  contacts: {
    orderBy: { sortOrder: 'asc' },
  },
  evaluations: {
    orderBy: { createdAt: 'desc' },
    take: 10,
  },
  proposals: {
    orderBy: { createdAt: 'desc' },
    take: 5,
  },
  contracts: {
    orderBy: { generatedAt: 'desc' },
    take: 5,
  },
  evaluationCases: {
    orderBy: { createdAt: 'desc' },
    take: 5,
  },
} satisfies Prisma.PatientInclude

type PatientRecord = Prisma.PatientGetPayload<{
  include: typeof patientInclude
}>

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

function serializePatient(patient: PatientRecord) {
  const scheduleDays = parseJson(patient.scheduleDays, [])
  const excludeDates = parseJson(patient.excludeDates, [])

  return {
    ...patient,
    scheduleDays,
    excludeDates,
    contactSnapshot: resolvePatientContacts(patient, patient.contacts || []),
  }
}

export async function listPatients(options?: {
  status?: string
  city?: string
  search?: string
}) {
  const where: Prisma.PatientWhereInput = {}

  if (options?.status) {
    where.status = options.status
  }

  if (options?.city) {
    where.city = { contains: options.city, mode: 'insensitive' }
  }

  if (options?.search) {
    where.OR = [
      { name: { contains: options.search, mode: 'insensitive' } },
      { cpf: { contains: options.search } },
      { phone: { contains: options.search } },
    ]
  }

  const patients = await prisma.patient.findMany({
    where,
    include: patientInclude,
    orderBy: { createdAt: 'desc' },
  })

  return patients.map(serializePatient)
}

export async function getPatientById(id: number) {
  const patient = await prisma.patient.findUnique({
    where: { id },
    include: patientInclude,
  })

  if (!patient) {
    throw new PatientDomainError(404, 'Paciente não encontrado')
  }

  return serializePatient(patient)
}

export async function createPatient(input: {
  name: string
  cpf: string
  phone: string
  email: string
  address: string
  neighborhood: string
  city: string
  state: string
  birthDate: string
  emergencyContact: string
  emergencyPhone: string
  status?: string
  scheduleDays?: string | null
  excludeDates?: string | null
  scheduleNotes?: string | null
  paymentDay?: number | null
  paymentType?: string | null
  monthlyValue?: number | null
}) {
  const existing = await prisma.patient.findUnique({
    where: { cpf: input.cpf },
  })

  if (existing) {
    throw new PatientDomainError(400, 'CPF já cadastrado')
  }

  const patient = await prisma.patient.create({
    data: {
      name: input.name,
      cpf: input.cpf,
      phone: input.phone,
      email: input.email || '',
      address: input.address,
      neighborhood: input.neighborhood,
      city: input.city,
      state: input.state,
      birthDate: input.birthDate,
      emergencyContact: input.emergencyContact,
      emergencyPhone: input.emergencyPhone,
      status: input.status || 'LEAD',
      scheduleDays: input.scheduleDays || null,
      excludeDates: input.excludeDates || null,
      scheduleNotes: input.scheduleNotes || null,
      paymentDay: input.paymentDay || null,
      paymentType: input.paymentType || null,
      monthlyValue: input.monthlyValue || null,
    },
    include: patientInclude,
  })

  return serializePatient(patient)
}

export async function updatePatient(
  id: number,
  input: Partial<{
    name: string
    cpf: string
    phone: string
    email: string
    address: string
    neighborhood: string
    city: string
    state: string
    birthDate: string
    emergencyContact: string
    emergencyPhone: string
    status: string
    scheduleDays: string | null
    excludeDates: string | null
    scheduleNotes: string | null
    paymentDay: number | null
    paymentType: string | null
    monthlyValue: number | null
  }>
) {
  const existing = await prisma.patient.findUnique({
    where: { id },
  })

  if (!existing) {
    throw new PatientDomainError(404, 'Paciente não encontrado')
  }

  if (input.cpf && input.cpf !== existing.cpf) {
    const cpfExists = await prisma.patient.findUnique({
      where: { cpf: input.cpf },
    })
    if (cpfExists) {
      throw new PatientDomainError(400, 'CPF já cadastrado')
    }
  }

  const patient = await prisma.patient.update({
    where: { id },
    data: {
      ...(input.name && { name: input.name }),
      ...(input.phone !== undefined && { phone: input.phone }),
      ...(input.email !== undefined && { email: input.email }),
      ...(input.address !== undefined && { address: input.address }),
      ...(input.neighborhood !== undefined && { neighborhood: input.neighborhood }),
      ...(input.city !== undefined && { city: input.city }),
      ...(input.state !== undefined && { state: input.state }),
      ...(input.birthDate !== undefined && { birthDate: input.birthDate }),
      ...(input.emergencyContact !== undefined && { emergencyContact: input.emergencyContact }),
      ...(input.emergencyPhone !== undefined && { emergencyPhone: input.emergencyPhone }),
      ...(input.status && { status: input.status }),
      ...(input.scheduleDays !== undefined && { scheduleDays: input.scheduleDays }),
      ...(input.excludeDates !== undefined && { excludeDates: input.excludeDates }),
      ...(input.scheduleNotes !== undefined && { scheduleNotes: input.scheduleNotes }),
      ...(input.paymentDay !== undefined && { paymentDay: input.paymentDay }),
      ...(input.paymentType !== undefined && { paymentType: input.paymentType }),
      ...(input.monthlyValue !== undefined && { monthlyValue: input.monthlyValue }),
    },
    include: patientInclude,
  })

  return serializePatient(patient)
}

export async function deletePatient(id: number) {
  const existing = await prisma.patient.findUnique({
    where: { id },
    select: { id: true },
  })

  if (!existing) {
    throw new PatientDomainError(404, 'Paciente não encontrado')
  }

  await prisma.patient.delete({
    where: { id },
  })
}

export function isPatientDomainError(error: unknown): error is PatientDomainError {
  return error instanceof PatientDomainError
}