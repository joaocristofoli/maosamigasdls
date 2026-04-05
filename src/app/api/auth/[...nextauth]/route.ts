import NextAuth from 'next-auth'
import { authOptions } from '@/lib/auth'
import { NextRequest, NextResponse } from 'next/server'
import { getClientIp, authRateLimit } from '@/lib/rate-limit'

const handler = NextAuth(authOptions)

function isCredentialsCallback(req: NextRequest) {
  return req.nextUrl.pathname.endsWith('/callback/credentials')
}

async function getAuthAttemptIdentifier(req: NextRequest) {
  const ip = getClientIp(req.headers)
  const contentType = (req.headers.get('content-type') || '').toLowerCase()
  let email = ''

  try {
    if (
      contentType.includes('application/x-www-form-urlencoded') ||
      contentType.includes('multipart/form-data')
    ) {
      const formData = await req.clone().formData()
      email = String(formData.get('email') || '')
    } else if (contentType.includes('application/json')) {
      const payload = await req.clone().json()
      email = typeof payload?.email === 'string' ? payload.email : ''
    } else {
      const rawBody = await req.clone().text()
      const params = new URLSearchParams(rawBody)
      email = params.get('email') || ''
    }
  } catch {
    email = ''
  }

  const normalizedEmail = email.trim().toLowerCase()
  return normalizedEmail ? `${ip}:${normalizedEmail}` : ip
}

export async function GET(req: NextRequest, ctx: any) {
  return handler(req, ctx)
}

export async function POST(req: NextRequest, ctx: any) {
  if (!isCredentialsCallback(req)) {
    return handler(req, ctx)
  }

  const identifier = await getAuthAttemptIdentifier(req)
  const limit = authRateLimit(identifier)

  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Muitas tentativas de login. Tente novamente em alguns minutos.' },
      { 
        status: 429, 
        headers: { 
          'Retry-After': String(Math.ceil((limit.resetAt - Date.now()) / 1000)) 
        } 
      }
    )
  }

  return handler(req, ctx)
}
