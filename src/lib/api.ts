/**
 * Helpers seguros para chamadas de API.
 *
 * REGRA: Nunca use fetch() direto nas páginas.
 * O ESLint está configurado para bloquear fetch() global.
 * Use fetchJson() para GETs e fetchMutation() para POST/PUT/DELETE.
 *
 * Eles garantem:
 *  1. Verificação de response.ok antes de usar o body
 *  2. Tipagem genérica do retorno
 *  3. Tratamento uniforme de erros
 */

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

/**
 * GET seguro — retorna o body tipado ou lança ApiError.
 *
 * @example
 * const patients = await fetchJson<Patient[]>('/api/patients')
 * setPatients(patients)
 */
export async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url)

  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new ApiError(res.status, body.error || `Erro HTTP ${res.status}`)
  }

  return res.json() as Promise<T>
}

/**
 * POST/PUT/DELETE seguro — envia JSON e retorna o body tipado.
 *
 * @example
 * const created = await fetchMutation<Patient>('/api/patients', 'POST', formData)
 *
 * @example
 * await fetchMutation('/api/patients/123', 'DELETE')
 */
export async function fetchMutation<T = unknown>(
  url: string,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  body?: unknown
): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new ApiError(res.status, data.error || `Erro HTTP ${res.status}`)
  }

  // DELETE pode retornar 204 No Content
  if (res.status === 204) return undefined as T

  return res.json() as Promise<T>
}

/**
 * POST seguro com FormData — usado para uploads multipart.
 */
export async function fetchFormData<T = unknown>(
  url: string,
  formData: FormData
): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    body: formData,
  })

  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new ApiError(res.status, data.error || `Erro HTTP ${res.status}`)
  }

  return res.json() as Promise<T>
}
