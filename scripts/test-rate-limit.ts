import { publicRouteRateLimit } from '../src/lib/rate-limit'

async function testRateLimit() {
  console.log('Testing rate limit: 5 requests allowed, 6th should block...')
  const ip = '192.168.1.100'

  for (let i = 1; i <= 6; i++) {
    const result = publicRouteRateLimit(ip)
    
    if (i <= 5) {
      if (!result.allowed) {
        console.error(`❌ Request ${i} should be allowed but was blocked!`)
        process.exit(1)
      }
      console.log(`✅ Request ${i} allowed. Remaining: ${result.remaining}`)
    } else {
      if (result.allowed) {
        console.error(`❌ Request ${i} should be blocked but was allowed!`)
        process.exit(1)
      }
      console.log(`✅ Request ${i} blocked correctly! Retry-After: ${Math.ceil((result.resetAt - Date.now()) / 1000)}s`)
    }
  }

  console.log('\n✅ Rate limit validation passed!')
}

testRateLimit()
