import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions, isNextAuthSecretConfigured } from '@/lib/auth'
import { ZodSchema, ZodError } from 'zod'

/**
 * Parse JSON body safely — returns 400 instead of letting the route crash with 500.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function safeJsonParse<T = any>(
  request: NextRequest
): Promise<{ data: T } | { error: NextResponse }> {
  try {
    const data = await request.json()
    return { data: data as T }
  } catch {
    return {
      error: NextResponse.json(
        { error: 'JSON inválido ou corpo vazio' },
        { status: 400 }
      ),
    }
  }
}

/**
 * Parse JSON body and validate with a Zod schema.
 * Returns 400 with field-level errors on validation failure.
 */
export async function parseAndValidate<T>(
  request: NextRequest,
  schema: ZodSchema<T>
): Promise<{ data: T } | { error: NextResponse }> {
  const parsed = await safeJsonParse(request)
  if ('error' in parsed) return parsed

  try {
    const validated = schema.parse(parsed.data)
    return { data: validated }
  } catch (err) {
    if (err instanceof ZodError) {
      const fieldErrors: Record<string, string> = {}
      for (const issue of err.issues) {
        const path = issue.path.join('.')
        if (!fieldErrors[path]) {
          fieldErrors[path] = issue.message
        }
      }
      return {
        error: NextResponse.json(
          { error: 'Dados inválidos', details: fieldErrors },
          { status: 400 }
        ),
      }
    }
    return {
      error: NextResponse.json(
        { error: 'Erro de validação' },
        { status: 400 }
      ),
    }
  }
}

/**
 * Parse and validate a route param ID — returns 400 for non-numeric IDs.
 */
export function parseId(
  params: { id: string }
): { id: number } | { error: NextResponse } {
  const id = Number(params.id)
  if (isNaN(id) || !Number.isInteger(id) || id <= 0) {
    return {
      error: NextResponse.json(
        { error: 'ID inválido' },
        { status: 400 }
      ),
    }
  }
  return { id }
}

/**
 * Require authenticated session with optional role check.
 * Returns the session or a 401/403 response.
 */
export async function requireAuth(options?: { role?: string }) {
  if (!isNextAuthSecretConfigured()) {
    return {
      error: NextResponse.json(
        { error: 'Configuracao invalida: NEXTAUTH_SECRET nao configurado' },
        { status: 500 }
      ),
    }
  }

  const session = await getServerSession(authOptions)
  if (!session) {
    return {
      error: NextResponse.json({ error: 'Não autorizado' }, { status: 401 }),
    }
  }
  if (options?.role && session.user?.role !== options.role) {
    return {
      error: NextResponse.json({ error: 'Acesso negado' }, { status: 403 }),
    }
  }
  return { session }
}
