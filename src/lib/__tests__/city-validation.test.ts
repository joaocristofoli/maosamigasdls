import { describe, expect, it } from 'vitest'
import { createLeadSchema } from '../schemas'
import { validateLeadRequest, validateUser } from '../validation'

describe('City validation', () => {
  it('rejects non-official city labels in legacy user validation', () => {
    const errors = validateUser(
      {
        name: 'Avaliador Teste',
        email: 'avaliador@example.com',
        password: 'SenhaForte123!',
        role: 'AVALIADOR',
        city: 'Cidade Inventada - SP',
        zipCode: '01310-100',
      },
      false
    )

    expect(errors.some((error) => error.field === 'city')).toBe(true)
  })

  it('rejects non-official city labels in legacy lead validation', () => {
    const errors = validateLeadRequest({
      relationship: 'parente',
      requesterName: 'Maria Teste',
      requesterPhone: '11999999999',
      requesterEmail: 'maria@example.com',
      requesterCpf: '12345678909',
      patientCity: 'Cidade Inventada - SP',
      patientAge: 75,
      healthCondition: 'locomotion',
      careType: 'domiciliar',
      desiredPeriod: '12h',
      customPeriod: '',
      urgency: 'normal',
      notes: '',
    })

    expect(errors.some((error) => error.field === 'patientCity')).toBe(true)
  })

  it('accepts official city labels and rejects unofficial ones in the zod lead schema', () => {
    const valid = createLeadSchema.safeParse({
      relationship: 'parente',
      requesterName: 'Maria Teste',
      requesterPhone: '11999999999',
      requesterEmail: 'maria@example.com',
      requesterCpf: '12345678909',
      patientCity: 'Salvador - BA',
      patientAge: 75,
      healthCondition: 'locomotion',
      careType: 'domiciliar',
      desiredPeriod: '12h',
      customPeriod: '',
      urgency: 'normal',
      notes: '',
    })

    const invalid = createLeadSchema.safeParse({
      relationship: 'parente',
      requesterName: 'Maria Teste',
      requesterPhone: '11999999999',
      requesterEmail: 'maria@example.com',
      requesterCpf: '12345678909',
      patientCity: 'Cidade Inventada - SP',
      patientAge: 75,
      healthCondition: 'locomotion',
      careType: 'domiciliar',
      desiredPeriod: '12h',
      customPeriod: '',
      urgency: 'normal',
      notes: '',
    })

    expect(valid.success).toBe(true)
    expect(invalid.success).toBe(false)
  })
})
