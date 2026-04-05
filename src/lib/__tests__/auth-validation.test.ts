import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MemoryRateLimitAdapter } from '../rate-limit'

describe('Auth Validation & Security', () => {
  describe('MemoryRateLimitAdapter', () => {
    it('allows N requests and blocks N+1', async () => {
      const adapter = new MemoryRateLimitAdapter()
      const key = 'test-ip-127.0.0.1'
      
      // Clear memory if needed
      
      for (let i = 0; i < 5; i++) {
        const allowed = adapter.increment(key, { maxRequests: 5, windowMs: 900 }).allowed
        expect(allowed).toBe(true)
      }
      
      const blocked = adapter.increment(key, { maxRequests: 5, windowMs: 900 }).allowed
      expect(blocked).toBe(false)
    })

    it('expires limits correctly returning true after duration', async () => {
      const adapter = new MemoryRateLimitAdapter()
      const key = 'test-ip-127.0.0.2'
      
      const allowedFirst = adapter.increment(key, { maxRequests: 1, windowMs: 1000 }).allowed
      expect(allowedFirst).toBe(true)
      
      const blocked = adapter.increment(key, { maxRequests: 1, windowMs: 1000 }).allowed
      expect(blocked).toBe(false)

      await new Promise(resolve => setTimeout(resolve, 1100))

      const allowedAgain = adapter.increment(key, { maxRequests: 1, windowMs: 1000 }).allowed
      expect(allowedAgain).toBe(true)
    })
  })
})
