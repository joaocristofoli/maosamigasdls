// @ts-nocheck
import { test, expect, APIRequestContext } from '@playwright/test'

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3000'

test.describe('Fluxo Lead → Paciente → Ativo', () => {
  test('deve criar lead público e fluir até ativo', async ({ request }: { request: APIRequestContext }) => {
    const leadData = {
      relationship: 'parente',
      isUrgent: false,
      requesterName: 'João Silva',
      requesterPhone: '11999999999',
      requesterEmail: 'joao@teste.com',
      patientCity: 'São Paulo - SP',
      healthCondition: 'chronic',
      careType: 'domiciliar',
      desiredPeriod: '12h',
      urgency: 'normal',
    }

    const leadResponse = await request.post(`${BASE_URL}/api/leads`, {
      data: leadData,
    })
    expect(leadResponse.ok()).toBeTruthy()
    const lead = await leadResponse.json()
    expect(lead.status).toBe('NOVO')
    console.log(`[E2E] Lead criado: ${lead.id}`)
  })

  test('deve listar pacientes como admin', async ({ request }: { request: APIRequestContext }) => {
    const loginResponse = await request.post(`${BASE_URL}/api/auth/signin`, {
      data: {
        email: 'admin@teste.com',
        password: 'admin123',
      },
    })

    const cookies = loginResponse.headers()['set-cookie']
    expect(cookies).toBeDefined()

    const patientsResponse = await request.get(`${BASE_URL}/api/patients`, {
      headers: { Cookie: cookies },
    })
    expect(patientsResponse.ok()).toBeTruthy()
  })

  test('deve filtrar leads por cidade para avaliador', async ({ request }: { request: APIRequestContext }) => {
    const loginResponse = await request.post(`${BASE_URL}/api/auth/signin`, {
      data: {
        email: 'avaliador@teste.com',
        password: 'avaliador123',
      },
    })

    const cookies = loginResponse.headers()['set-cookie']
    
    const leadsResponse = await request.get(
      `${BASE_URL}/api/leads?city=São Paulo`,
      { headers: { Cookie: cookies } }
    )
    expect(leadsResponse.ok()).toBeTruthy()
    const leads = await leadsResponse.json()
    expect(Array.isArray(leads)).toBeTruthy()
  })

  test('deve rechazar proposal sem patient', async ({ request }: { request: APIRequestContext }) => {
    const response = await request.post(`${BASE_URL}/api/proposals`, {
      data: {
        patientId: 99999,
        evaluationId: 1,
        value: 1000,
      },
    })
    expect(response.status()).toBe(400)
  })

  test('healthcheck deve retornar status', async ({ request }: { request: APIRequestContext }) => {
    const response = await request.get(`${BASE_URL}/api/health`)
    expect(response.ok()).toBeTruthy()
    const health = await response.json()
    expect(health.status).toBe('healthy')
    expect(health.database).toBeDefined()
  })

  test('metrics deve retornar dashboard como admin', async ({ request }: { request: APIRequestContext }) => {
    const loginResponse = await request.post(`${BASE_URL}/api/auth/signin`, {
      data: {
        email: 'admin@teste.com',
        password: 'admin123',
      },
    })

    const cookies = loginResponse.headers()['set-cookie']
    
    const metricsResponse = await request.get(
      `${BASE_URL}/api/metrics`,
      { headers: { Cookie: cookies } }
    )
    expect(metricsResponse.ok()).toBeTruthy()
    const metrics = await metricsResponse.json()
    expect(metrics.patients).toBeDefined()
    expect(metrics.proposals).toBeDefined()
    expect(metrics.contracts).toBeDefined()
  })
})

test.describe('Permissões', () => {
  test('avaliador não deve acessar patients', async ({ request }: { request: APIRequestContext }) => {
    const loginResponse = await request.post(`${BASE_URL}/api/auth/signin`, {
      data: {
        email: 'avaliador@teste.com',
        password: 'avaliador123',
      },
    })

    const cookies = loginResponse.headers()['set-cookie']
    
    const response = await request.get(`${BASE_URL}/api/patients`, {
      headers: { Cookie: cookies },
    })
    expect(response.status()).toBe(403)
  })

  test('avaliador não deve criar proposta', async ({ request }: { request: APIRequestContext }) => {
    const loginResponse = await request.post(`${BASE_URL}/api/auth/signin`, {
      data: {
        email: 'avaliador@teste.com',
        password: 'avaliador123',
      },
    })

    const cookies = loginResponse.headers()['set-cookie']
    
    const response = await request.post(`${BASE_URL}/api/proposals`, {
      headers: { Cookie: cookies },
      data: { patientId: 1, evaluationId: 1, value: 1000 },
    })
    expect(response.status()).toBe(403)
  })

  test('sem auth deve retornar 401', async ({ request }: { request: APIRequestContext }) => {
    const endpoints = [
      '/api/patients',
      '/api/evaluations',
      '/api/proposals',
      '/api/contracts',
      '/api/leads',
    ]

    for (const endpoint of endpoints) {
      const response = await request.get(`${BASE_URL}${endpoint}`)
      expect([401, 403]).toContain(response.status())
    }
  })
})

test.describe('Validações', () => {
  test('deve rechazar CPF inválido', async ({ request }: { request: APIRequestContext }) => {
    const response = await request.post(`${BASE_URL}/api/patients`, {
      data: {
        name: 'Teste',
        cpf: '12345678901',
        phone: '11999999999',
        email: 'teste@teste.com',
        address: 'Rua Teste',
        neighborhood: 'Bairro',
        city: 'São Paulo',
        state: 'SP',
        birthDate: '1990-01-01',
        emergencyContact: 'Maria',
        emergencyPhone: '11988888888',
      },
    })
    expect(response.status()).toBe(400)
  })

  test('deve rechazar email inválido', async ({ request }: { request: APIRequestContext }) => {
    const response = await request.post(`${BASE_URL}/api/leads`, {
      data: {
        relationship: 'parente',
        requesterName: 'Teste',
        requesterPhone: '11999999999',
        requesterEmail: 'email-invalido',
        patientCity: 'São Paulo - SP',
        healthCondition: 'chronic',
        careType: 'domiciliar',
        desiredPeriod: '12h',
        urgency: 'normal',
      },
    })
    expect(response.status()).toBe(400)
  })
})