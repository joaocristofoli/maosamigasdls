import { beforeAll } from 'vitest'

// Setup global para testes
beforeAll(() => {
  process.env.NEXTAUTH_SECRET = 'test-secret-do-not-use-in-production-32chars!'
  process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/homecare_test'
  process.env.ADMIN_INITIAL_PASSWORD = 'TestPassword123!'
})
