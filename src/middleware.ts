import { NextResponse } from 'next/server'
import { withAuth } from 'next-auth/middleware'

const ADMIN_ONLY_PREFIXES = [
  '/dashboard/leads',
  '/dashboard/pacientes',
  '/dashboard/comercial',
  '/dashboard/propostas',
  '/dashboard/contratos',
  '/dashboard/financeiro',
  '/dashboard/precificacao',
  '/dashboard/alocacao',
  '/dashboard/usuarios',
  '/dashboard/profissionais',
  '/dashboard/modelos-contrato',
  '/dashboard/escalonamento',
]

export default withAuth(
  function middleware(request) {
    const role = request.nextauth.token?.role as string | undefined
    const pathname = request.nextUrl.pathname

    const isAdminOnlyRoute = ADMIN_ONLY_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
    )

    // ─── Security Headers & CSP ───
    const nonce = crypto.randomUUID()
    const cspHeader = `
      default-src 'self';
      script-src 'self' 'nonce-${nonce}' 'strict-dynamic';
      style-src 'self' 'unsafe-inline';
      img-src 'self' data: https://images.unsplash.com;
      font-src 'self';
      connect-src 'self' https://viacep.com.br;
      frame-ancestors 'none';
    `.replace(/\s{2,}/g, ' ').trim()

    const requestHeaders = new Headers(request.headers)
    requestHeaders.set('x-nonce', nonce)

    let response = NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    })

    if (isAdminOnlyRoute && role !== 'ADMIN') {
      response = NextResponse.redirect(new URL('/dashboard/casos-avaliacao', request.url))
    }

    response.headers.set('Content-Security-Policy', cspHeader)
    response.headers.set('X-Frame-Options', 'DENY')
    response.headers.set('X-Content-Type-Options', 'nosniff')
    response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
    response.headers.set('X-XSS-Protection', '1; mode=block')
    response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), interest-cohort=()')
    response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')

    return response
  },
  {
    pages: {
      signIn: '/login',
    },
    callbacks: {
      authorized: ({ token }) => Boolean(token),
    },
  }
)

export const config = {
  matcher: ['/dashboard/:path*'],
}
