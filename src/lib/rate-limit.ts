/**
 * Rate Limiting — Abstract adapter pattern.
 *
 * Current: MemoryRateLimitAdapter (single-instance, resets on restart).
 * Future:  RedisRateLimitAdapter  (multi-instance, persistent).
 */

// ─── Types ───

export interface RateLimitResult {
  allowed: boolean
  remaining: number
  resetAt: number
}

export interface RateLimitConfig {
  maxRequests: number
  windowMs: number
}

export interface RateLimitAdapter {
  increment(key: string, config: RateLimitConfig): RateLimitResult
}

// ─── Memory Adapter ───

interface MemoryEntry {
  count: number
  resetAt: number
}

export class MemoryRateLimitAdapter implements RateLimitAdapter {
  private store = new Map<string, MemoryEntry>()
  private cleanupInterval: ReturnType<typeof setInterval> | undefined

  constructor() {
    // Clean expired entries every 5 minutes
    if (typeof setInterval !== 'undefined') {
      this.cleanupInterval = setInterval(() => {
        const now = Date.now()
        this.store.forEach((entry, key) => {
          if (now > entry.resetAt) this.store.delete(key)
        })
      }, 5 * 60 * 1000)
      this.cleanupInterval.unref?.()
    }
  }

  increment(key: string, config: RateLimitConfig): RateLimitResult {
    const now = Date.now()
    const entry = this.store.get(key)

    if (!entry || now > entry.resetAt) {
      this.store.set(key, { count: 1, resetAt: now + config.windowMs })
      return { allowed: true, remaining: config.maxRequests - 1, resetAt: now + config.windowMs }
    }

    entry.count += 1

    if (entry.count > config.maxRequests) {
      return { allowed: false, remaining: 0, resetAt: entry.resetAt }
    }

    return { allowed: true, remaining: config.maxRequests - entry.count, resetAt: entry.resetAt }
  }

  /** Exposed for testing only */
  _clear(): void {
    this.store.clear()
  }
}

// ─── Redis Adapter (stub for future implementation) ───

export class RedisRateLimitAdapter implements RateLimitAdapter {
  increment(_key: string, _config: RateLimitConfig): RateLimitResult {
    throw new Error(
      'RedisRateLimitAdapter is not yet implemented. ' +
      'Install ioredis and implement the increment method using INCR + EXPIRE.'
    )
  }
}

// ─── Singleton & Presets ───

const defaultAdapter = new MemoryRateLimitAdapter()

/**
 * General-purpose rate limit check.
 * Backward-compatible with the original API.
 */
export function rateLimit(
  identifier: string,
  { maxRequests = 10, windowMs = 60_000 }: { maxRequests?: number; windowMs?: number } = {}
): RateLimitResult {
  return defaultAdapter.increment(identifier, { maxRequests, windowMs })
}

// ─── Public Route Presets ───

const PUBLIC_ROUTE_CONFIG: RateLimitConfig = {
  maxRequests: 5,
  windowMs: 15 * 60 * 1000, // 15 minutes
}

const AUTH_ROUTE_CONFIG: RateLimitConfig = {
  maxRequests: 5,
  windowMs: 15 * 60 * 1000, // 15 minutes
}

/**
 * Rate limit for public-facing POST routes (leads, candidates).
 * 5 requests per 15 minutes per IP.
 */
export function publicRouteRateLimit(ip: string): RateLimitResult {
  return defaultAdapter.increment(`public:${ip}`, PUBLIC_ROUTE_CONFIG)
}

/**
 * Rate limit for auth routes.
 * 5 attempts per 15 minutes per identifier (email or IP).
 */
export function authRateLimit(identifier: string): RateLimitResult {
  return defaultAdapter.increment(`auth:${identifier}`, AUTH_ROUTE_CONFIG)
}

/**
 * Extract client IP from request headers.
 * Supports X-Forwarded-For (reverse proxy) and falls back to
 * X-Real-IP, CF-Connecting-IP, then 'unknown'.
 */
export function getClientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')
  if (forwarded) {
    return forwarded.split(',')[0].trim()
  }
  const realIp = headers.get('x-real-ip')
  if (realIp) {
    return realIp.trim()
  }

  const cloudflareIp = headers.get('cf-connecting-ip')
  if (cloudflareIp) {
    return cloudflareIp.trim()
  }

  return 'unknown'
}
