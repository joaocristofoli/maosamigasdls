import { NextRequest, NextResponse } from 'next/server'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { syncPayablesSchema } from '@/lib/schemas'
import { syncProfessionalPayables } from '@/lib/professional-financial'

// Payload validated by syncPayablesSchema:
// { patientId, professionalId, sourceType }

export async function POST(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const validated = await parseAndValidate(request, syncPayablesSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data

    const result = await syncProfessionalPayables({
      patientId: payload.patientId ?? undefined,
      professionalId: payload.professionalId ?? undefined,
      sourceType: payload.sourceType ?? undefined,
      actorUserId: Number(auth.session.user.id),
    })

    return NextResponse.json(result)
  } catch (error) {
    console.error('Erro ao sincronizar contas a pagar:', error)
    return NextResponse.json(
      { error: 'Erro ao sincronizar contas a pagar' },
      { status: 500 }
    )
  }
}
