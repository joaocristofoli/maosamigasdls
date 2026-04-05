import { describe, expect, it } from 'vitest'
import { buildProposalTemplateContent } from '@/lib/proposal-template-renderer'

describe('buildProposalTemplateContent', () => {
  const basePatient = {
    name: 'Maria da Silva',
    cpf: '123.456.789-00',
    phone: '41999999999',
    email: 'maria@example.com',
    address: 'Rua A, 123',
    neighborhood: 'Centro',
    city: 'Toledo',
    state: 'PR',
    emergencyContact: 'Joao',
    emergencyPhone: '41988888888',
    contacts: [
      {
        name: 'Maria da Silva',
        relationship: 'Paciente',
        phone: '41999999999',
        email: 'maria@example.com',
        sortOrder: 0,
        isPatient: true,
        isResponsible: false,
        isPrimaryOperational: false,
        isPrimaryResponsible: false,
        isCommercialContact: false,
      },
      {
        name: 'Ana da Silva',
        relationship: 'Filha',
        phone: '41977777777',
        email: 'ana@example.com',
        sortOrder: 1,
        isPatient: false,
        isResponsible: true,
        isPrimaryOperational: true,
        isPrimaryResponsible: true,
        isCommercialContact: true,
      },
    ],
  }

  const baseProposal = {
    value: 2500,
    description: 'Cobertura mensal',
    serviceDetails: 'Plantao diurno',
    status: 'ENVIADA',
    createdAt: new Date('2026-03-30T12:00:00.000Z'),
    careType: 'PLANTAO',
    pricingBreakdown: null,
    paymentMethod: 'PIX',
    paymentPeriod: 'MENSAL',
    contractType: 'MENSAL',
    discount: null,
    selectedServices: null,
    startDate: '2026-04-01',
    endDate: '2026-04-30',
  }

  const baseEvaluation = {
    serviceType: 'PLANTAO_12H',
    frequency: 'DIARIO',
    shift: 'DIURNO',
    clinicalCondition: 'Paciente estavel',
    medications: null,
    mobility: 'Assistida',
    specialNeeds: 'Nenhuma',
    createdAt: new Date('2026-03-25T10:00:00.000Z'),
    recommendedProfType: 'CUIDADOR',
    riskLevel: 'BAIXO',
    discovery: JSON.stringify({ triggerEvent: 'Alta hospitalar' }),
    personalData: JSON.stringify({ fullName: 'Maria da Silva', age: '82', sex: 'F' }),
    diagnoses: JSON.stringify({ primary: ['Hipertensao'] }),
    medicationsJson: JSON.stringify({ medicationList: 'Losartana' }),
    abemid: JSON.stringify({ breathing: 'Espontanea' }),
    contractClauses: JSON.stringify({ meals: 'Familia fornece' }),
    careNeeds: JSON.stringify({ careType: 'PLANTAO', hoursPerDay: 12, shiftType: 'DIURNO', shiftsPerMonth: 30 }),
    careSchedule: JSON.stringify({ days: [{ day: 1, start: '07:00', end: '19:00', hours: 12 }] }),
    matchPreferences: JSON.stringify({ preferredGender: 'F' }),
  }

  it('substitui placeholders basicos e metadados da proposta', () => {
    const content = buildProposalTemplateContent({
      templateContent: '# {{titulo_proposta}}\nPaciente: {{nome_paciente}}\nStatus: {{status_proposta}}\nData: {{data_proposta}}\nDescricao: {{descricao_proposta}}',
      patient: basePatient,
      proposal: baseProposal,
      evaluation: baseEvaluation,
    })

    expect(content).toContain('Maria da Silva')
    expect(content).toContain('Enviada')
    expect(content).toContain('Cobertura mensal')
    expect(content).not.toContain('{{nome_paciente}}')
  })

  it('resolve blocos condicionais pelo tipo de cuidado', () => {
    const content = buildProposalTemplateContent({
      templateContent: '{{#se tipo_cuidado == "PLANTAO"}}PLANTAO{{/se}}{{#se tipo_cuidado == "SERVICO"}}SERVICO{{/se}}{{#se tipo_cuidado != "SERVICO"}}-OK-{{/se}}',
      patient: basePatient,
      proposal: baseProposal,
      evaluation: baseEvaluation,
    })

    expect(content).toContain('PLANTAO')
    expect(content).toContain('-OK-')
    expect(content).not.toContain('SERVICO')
  })
})
