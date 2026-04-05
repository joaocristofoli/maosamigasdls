import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/api-utils'
import { getDashboardMetrics, getPatientTransitionLogs } from '@/lib/metrics-domain'

export async function GET(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  try {
    const { searchParams } = new URL(request.url)
    const resource = searchParams.get('resource')
    const patientId = searchParams.get('patientId')

    if (resource === 'transitions' && patientId) {
      const logs = await getPatientTransitionLogs(Number(patientId))
      return NextResponse.json(logs)
    }

    if (resource === 'transitions') {
      const logs = await getPatientTransitionLogs()
      return NextResponse.json(logs)
    }

    const metrics = await getDashboardMetrics()
    return NextResponse.json(metrics)
  } catch (error) {
    return NextResponse.json(
      { error: 'Erro ao buscar métricas' },
      { status: 500 }
    )
  }
}