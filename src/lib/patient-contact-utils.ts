export interface PatientContactInput {
  id?: number
  name?: string | null
  relationship?: string | null
  phone?: string | null
  email?: string | null
  sortOrder?: number | null
  isPatient?: boolean | null
  isResponsible?: boolean | null
  isPrimaryOperational?: boolean | null
  isPrimaryResponsible?: boolean | null
  isCommercialContact?: boolean | null
}

export interface LegacyPatientContactFields {
  name?: string | null
  phone?: string | null
  email?: string | null
  emergencyContact?: string | null
  emergencyPhone?: string | null
}

export interface LeadContactFields {
  relationship?: string | null
  requesterName?: string | null
  requesterPhone?: string | null
  requesterEmail?: string | null
}

export interface BuildPatientContactsOptions {
  existingContacts?: PatientContactInput[]
  patientName?: string | null
  patientPhone?: string | null
  patientEmail?: string | null
  emergencyContact?: string | null
  emergencyPhone?: string | null
  lead?: LeadContactFields | null
}

export interface ResolvedPatientContactSnapshot {
  contacts: PatientContactInput[]
  patientContact: PatientContactInput | null
  primaryOperationalContact: PatientContactInput | null
  primaryResponsibleContact: PatientContactInput | null
  commercialContact: PatientContactInput | null
  patientPhone: string
  patientEmail: string
  caseContactName: string
  caseContactPhone: string
  caseContactEmail: string
  caseContactRelationship: string
  primaryResponsibleName: string
  primaryResponsiblePhone: string
  primaryResponsibleEmail: string
  primaryResponsibleRelationship: string
  legacyEmergencyContact: string
  legacyEmergencyPhone: string
}

function trimValue(value?: string | null) {
  return (value || '').trim()
}

function lowerValue(value?: string | null) {
  return trimValue(value).toLowerCase()
}

export function cleanDigits(value?: string | null) {
  return (value || '').replace(/\D/g, '')
}

function normalizeRelationship(value?: string | null) {
  return trimValue(value)
}

function normalizeContactEntry(contact: PatientContactInput, index: number): PatientContactInput {
  return {
    id: contact.id,
    name: trimValue(contact.name),
    relationship: normalizeRelationship(contact.relationship),
    phone: trimValue(contact.phone),
    email: lowerValue(contact.email),
    sortOrder: contact.sortOrder ?? index,
    isPatient: Boolean(contact.isPatient),
    isResponsible: Boolean(contact.isResponsible),
    isPrimaryOperational: Boolean(contact.isPrimaryOperational),
    isPrimaryResponsible: Boolean(contact.isPrimaryResponsible),
    isCommercialContact: Boolean(contact.isCommercialContact),
  }
}

function isMeaningfulContact(contact: PatientContactInput) {
  return Boolean(trimValue(contact.name) || trimValue(contact.phone) || trimValue(contact.email))
}

function hasReachableChannel(contact: PatientContactInput | null | undefined) {
  if (!contact) return false
  return Boolean(trimValue(contact.phone) || trimValue(contact.email))
}

function sameContact(left: PatientContactInput, right: PatientContactInput) {
  const leftPhone = cleanDigits(left.phone)
  const rightPhone = cleanDigits(right.phone)
  const leftEmail = lowerValue(left.email)
  const rightEmail = lowerValue(right.email)
  const leftName = lowerValue(left.name)
  const rightName = lowerValue(right.name)

  if (leftPhone && rightPhone && leftPhone === rightPhone) return true
  if (leftEmail && rightEmail && leftEmail === rightEmail) return true
  if (leftName && rightName && leftName === rightName && (!leftPhone || !rightPhone || leftPhone === rightPhone)) {
    return true
  }

  return false
}

function dedupeContacts(contacts: PatientContactInput[]) {
  const deduped: PatientContactInput[] = []

  for (const contact of contacts) {
    const existing = deduped.find((candidate) => sameContact(candidate, contact))
    if (!existing) {
      deduped.push({ ...contact })
      continue
    }

    existing.name = existing.name || contact.name
    existing.relationship = existing.relationship || contact.relationship
    existing.phone = existing.phone || contact.phone
    existing.email = existing.email || contact.email
    existing.isPatient = Boolean(existing.isPatient || contact.isPatient)
    existing.isResponsible = Boolean(existing.isResponsible || contact.isResponsible)
    existing.isPrimaryOperational = Boolean(existing.isPrimaryOperational || contact.isPrimaryOperational)
    existing.isPrimaryResponsible = Boolean(existing.isPrimaryResponsible || contact.isPrimaryResponsible)
    existing.isCommercialContact = Boolean(existing.isCommercialContact || contact.isCommercialContact)
  }

  return deduped
}

function findPatientIndex(contacts: PatientContactInput[], patientName?: string | null) {
  const byFlag = contacts.findIndex((contact) => contact.isPatient)
  if (byFlag >= 0) return byFlag

  const normalizedName = lowerValue(patientName)
  if (!normalizedName) return -1

  return contacts.findIndex((contact) => lowerValue(contact.name) === normalizedName)
}

function findPrimaryExternalIndex(contacts: PatientContactInput[]) {
  const operational = contacts.findIndex((contact) => !contact.isPatient && contact.isPrimaryOperational)
  if (operational >= 0) return operational

  const responsible = contacts.findIndex((contact) => !contact.isPatient && contact.isPrimaryResponsible)
  if (responsible >= 0) return responsible

  return contacts.findIndex((contact) => !contact.isPatient)
}

function relationFromLeadRelationship(value?: string | null) {
  switch (value) {
    case 'proprio':
      return 'Paciente'
    case 'parente':
      return 'Parente'
    case 'amigo':
      return 'Amigo'
    case 'poder_publico':
      return 'Poder Publico'
    default:
      return trimValue(value)
  }
}

function upsertPatientContact(
  contacts: PatientContactInput[],
  patientName?: string | null,
  patientPhone?: string | null,
  patientEmail?: string | null
) {
  const normalizedName = trimValue(patientName)
  const normalizedPhone = trimValue(patientPhone)
  const normalizedEmail = lowerValue(patientEmail)
  const next = [...contacts]
  const patientIndex = findPatientIndex(next, normalizedName)

  if (patientIndex >= 0) {
    next[patientIndex] = {
      ...next[patientIndex],
      name: normalizedName || next[patientIndex].name || 'Paciente',
      relationship: next[patientIndex].relationship || 'Paciente',
      phone: normalizedPhone,
      email: normalizedEmail,
      isPatient: true,
    }
    return next
  }

  if (!normalizedName && !normalizedPhone && !normalizedEmail) {
    return next
  }

  next.unshift({
    name: normalizedName || 'Paciente',
    relationship: 'Paciente',
    phone: normalizedPhone,
    email: normalizedEmail,
    isPatient: true,
  })

  return next
}

function upsertPrimaryExternalContact(
  contacts: PatientContactInput[],
  contactName?: string | null,
  contactPhone?: string | null
) {
  const normalizedName = trimValue(contactName)
  const normalizedPhone = trimValue(contactPhone)
  if (!normalizedName && !normalizedPhone) return [...contacts]

  const next = [...contacts]
  const externalIndex = findPrimaryExternalIndex(next)
  if (externalIndex >= 0) {
    next[externalIndex] = {
      ...next[externalIndex],
      name: normalizedName || next[externalIndex].name,
      phone: normalizedPhone || next[externalIndex].phone,
      relationship: next[externalIndex].relationship || 'Responsavel',
      isResponsible: true,
      isPrimaryOperational: true,
      isPrimaryResponsible: true,
    }
    return next
  }

  next.push({
    name: normalizedName || 'Contato principal',
    relationship: 'Responsavel',
    phone: normalizedPhone,
    isResponsible: true,
    isPrimaryOperational: true,
    isPrimaryResponsible: true,
  })

  return next
}

function upsertLeadContact(
  contacts: PatientContactInput[],
  lead?: LeadContactFields | null,
  patientName?: string | null
) {
  if (!lead) return [...contacts]

  const requesterName = trimValue(lead.requesterName)
  const requesterPhone = trimValue(lead.requesterPhone)
  const requesterEmail = lowerValue(lead.requesterEmail)
  if (!requesterName && !requesterPhone && !requesterEmail) return [...contacts]

  const next = [...contacts]

  if (lead.relationship === 'proprio') {
    return upsertPatientContact(
      next.map((contact) => ({ ...contact, isCommercialContact: contact.isPatient ? true : contact.isCommercialContact })),
      requesterName || patientName,
      requesterPhone,
      requesterEmail
    ).map((contact) => ({
      ...contact,
      isCommercialContact: contact.isPatient ? true : contact.isCommercialContact,
    }))
  }

  const candidate: PatientContactInput = {
    name: requesterName,
    relationship: relationFromLeadRelationship(lead.relationship) || 'Contato comercial',
    phone: requesterPhone,
    email: requesterEmail,
    isCommercialContact: true,
  }

  const existingIndex = next.findIndex((contact) => sameContact(contact, candidate))
  if (existingIndex >= 0) {
    next[existingIndex] = {
      ...next[existingIndex],
      name: next[existingIndex].name || candidate.name,
      relationship: next[existingIndex].relationship || candidate.relationship,
      phone: next[existingIndex].phone || candidate.phone,
      email: next[existingIndex].email || candidate.email,
      isResponsible: Boolean(next[existingIndex].isResponsible || lead.relationship === 'parente' || lead.relationship === 'poder_publico'),
      isCommercialContact: true,
    }
    if (!next.some((contact) => !contact.isPatient && contact.isPrimaryOperational)) {
      next[existingIndex].isPrimaryOperational = true
    }
    if (!next.some((contact) => !contact.isPatient && contact.isPrimaryResponsible)) {
      next[existingIndex].isResponsible = true
      next[existingIndex].isPrimaryResponsible = true
    }
    return next
  }

  next.push({
    ...candidate,
    isResponsible: lead.relationship === 'parente' || lead.relationship === 'poder_publico',
    isPrimaryOperational: !next.some((contact) => !contact.isPatient && contact.isPrimaryOperational),
    isPrimaryResponsible: !next.some((contact) => !contact.isPatient && contact.isPrimaryResponsible),
  })

  return next
}

export function normalizePatientContacts(rawContacts: PatientContactInput[] = []) {
  const normalized = dedupeContacts(
    rawContacts
      .map((contact, index) => normalizeContactEntry(contact, index))
      .filter(isMeaningfulContact)
  )

  if (normalized.length === 0) {
    return normalized
  }

  let patientIndex = normalized.findIndex((contact) => contact.isPatient)
  if (patientIndex === -1) {
    patientIndex = normalized.findIndex((contact) => lowerValue(contact.relationship) === 'paciente')
  }

  let operationalIndex = normalized.findIndex((contact) => contact.isPrimaryOperational)
  if (operationalIndex === -1) {
    operationalIndex = normalized.findIndex((contact) => !contact.isPatient && hasReachableChannel(contact))
  }
  if (operationalIndex === -1) {
    operationalIndex = normalized.findIndex((contact) => contact.isPatient && hasReachableChannel(contact))
  }
  if (operationalIndex === -1) {
    operationalIndex = normalized.findIndex(hasReachableChannel)
  }
  if (operationalIndex === -1) {
    operationalIndex = 0
  }

  let responsibleIndex = normalized.findIndex((contact) => contact.isPrimaryResponsible)
  if (responsibleIndex === -1) {
    responsibleIndex = normalized.findIndex((contact) => !contact.isPatient)
  }
  if (responsibleIndex === -1) {
    responsibleIndex = operationalIndex
  }

  return normalized.map((contact, index) => ({
    ...contact,
    relationship: contact.relationship || (index === patientIndex ? 'Paciente' : ''),
    sortOrder: index,
    isPatient: index === patientIndex,
    isResponsible: Boolean(contact.isResponsible || index === responsibleIndex),
    isPrimaryOperational: index === operationalIndex,
    isPrimaryResponsible: index === responsibleIndex,
    isCommercialContact: Boolean(contact.isCommercialContact),
  }))
}

export function buildPatientContacts({
  existingContacts = [],
  patientName,
  patientPhone,
  patientEmail,
  emergencyContact,
  emergencyPhone,
  lead,
}: BuildPatientContactsOptions) {
  let contacts = normalizePatientContacts(existingContacts)
  contacts = upsertPatientContact(contacts, patientName, patientPhone, patientEmail)
  contacts = upsertPrimaryExternalContact(contacts, emergencyContact, emergencyPhone)
  contacts = upsertLeadContact(contacts, lead, patientName)
  return normalizePatientContacts(contacts)
}

function pickPrimaryContact(contacts: PatientContactInput[], predicate: (contact: PatientContactInput) => boolean) {
  return contacts.find(predicate) || null
}

export function resolvePatientContacts(
  legacyFields: LegacyPatientContactFields,
  rawContacts: PatientContactInput[] = []
): ResolvedPatientContactSnapshot {
  const contacts = rawContacts.length > 0
    ? normalizePatientContacts(rawContacts)
    : buildPatientContacts({
        patientName: legacyFields.name,
        patientPhone: legacyFields.phone,
        patientEmail: legacyFields.email,
        emergencyContact: legacyFields.emergencyContact,
        emergencyPhone: legacyFields.emergencyPhone,
      })

  const patientContact = pickPrimaryContact(contacts, (contact) => Boolean(contact.isPatient))
  const primaryOperationalContact = pickPrimaryContact(contacts, (contact) => Boolean(contact.isPrimaryOperational))
  const primaryResponsibleContact = pickPrimaryContact(contacts, (contact) => Boolean(contact.isPrimaryResponsible))
    || pickPrimaryContact(contacts, (contact) => Boolean(contact.isResponsible && !contact.isPatient))
  const commercialContact = pickPrimaryContact(contacts, (contact) => Boolean(contact.isCommercialContact))

  const patientPhone = trimValue(patientContact?.phone) || trimValue(legacyFields.phone)
  const patientEmail = lowerValue(patientContact?.email) || lowerValue(legacyFields.email)

  const caseContactPhone = trimValue(primaryOperationalContact?.phone)
    || trimValue(primaryResponsibleContact?.phone)
    || patientPhone
    || trimValue(legacyFields.emergencyPhone)
    || trimValue(legacyFields.phone)

  const caseContactEmail = lowerValue(primaryOperationalContact?.email)
    || lowerValue(primaryResponsibleContact?.email)
    || patientEmail

  const caseContactName = trimValue(primaryOperationalContact?.name)
    || trimValue(primaryResponsibleContact?.name)
    || trimValue(patientContact?.name)
    || trimValue(legacyFields.emergencyContact)
    || trimValue(legacyFields.name)

  const caseContactRelationship = trimValue(primaryOperationalContact?.relationship)
    || trimValue(primaryResponsibleContact?.relationship)

  const primaryResponsibleName = trimValue(primaryResponsibleContact?.name)
  const primaryResponsiblePhone = trimValue(primaryResponsibleContact?.phone)
  const primaryResponsibleEmail = lowerValue(primaryResponsibleContact?.email)
  const primaryResponsibleRelationship = trimValue(primaryResponsibleContact?.relationship)

  const legacyExternalContact = primaryOperationalContact && !primaryOperationalContact.isPatient
    ? primaryOperationalContact
    : primaryResponsibleContact && !primaryResponsibleContact.isPatient
      ? primaryResponsibleContact
      : null

  return {
    contacts,
    patientContact,
    primaryOperationalContact,
    primaryResponsibleContact,
    commercialContact,
    patientPhone,
    patientEmail,
    caseContactName,
    caseContactPhone,
    caseContactEmail,
    caseContactRelationship,
    primaryResponsibleName,
    primaryResponsiblePhone,
    primaryResponsibleEmail,
    primaryResponsibleRelationship,
    legacyEmergencyContact: trimValue(legacyExternalContact?.name) || trimValue(legacyFields.emergencyContact),
    legacyEmergencyPhone: trimValue(legacyExternalContact?.phone) || trimValue(legacyFields.emergencyPhone),
  }
}


