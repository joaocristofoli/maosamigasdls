/**
 * Funções compartilhadas de paciente — extraídas da auditoria para eliminar duplicação.
 *
 * Antes: mapContactCreateData e serializePatient estavam duplicadas em 5 arquivos.
 * Agora: fonte única de verdade.
 */

import { resolvePatientContacts } from '@/lib/patient-contact-utils'
import { formatPatientCityLabel } from '@/lib/city-utils'

/**
 * Mapeia array de contatos do frontend para formato de criação do Prisma.
 */
export function mapContactCreateData(patientId: number, contacts: any[]) {
  return contacts.map((contact, index) => ({
    patientId,
    name: contact.name || 'Contato',
    relationship: contact.relationship || null,
    phone: contact.phone || null,
    email: contact.email || null,
    sortOrder: contact.sortOrder ?? index,
    isPatient: Boolean(contact.isPatient),
    isResponsible: Boolean(contact.isResponsible),
    isPrimaryOperational: Boolean(contact.isPrimaryOperational),
    isPrimaryResponsible: Boolean(contact.isPrimaryResponsible),
    isCommercialContact: Boolean(contact.isCommercialContact),
  }))
}

/**
 * Serializa um paciente do Prisma para resposta da API,
 * adicionando cityLabel e contactSnapshot.
 */
export function serializePatient(patient: any) {
  const contactSnapshot = resolvePatientContacts(patient, patient.contacts || [])
  return {
    ...patient,
    cityLabel: formatPatientCityLabel(patient.city, patient.state),
    contacts: patient.contacts || contactSnapshot.contacts,
    contactSnapshot,
  }
}
