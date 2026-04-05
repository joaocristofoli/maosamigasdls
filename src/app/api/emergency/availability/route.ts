import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/api-utils'
import { getEmergencyAvailability } from '@/lib/emergency-availability'

export async function GET(request: NextRequest) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const { searchParams } = new URL(request.url)

  const mode = searchParams.get('mode') === 'PATIENT' ? 'PATIENT' : 'GENERAL'

  const dateFallback = () => {
    const defaultDate = new Date()
    return `${defaultDate.getFullYear()}-${String(defaultDate.getMonth() + 1).padStart(2, '0')}-${String(defaultDate.getDate()).padStart(2, '0')}`
  }

  const timeFallback = () => {
    const defaultDate = new Date()
    return `${String(defaultDate.getHours()).padStart(2, '0')}:${String(defaultDate.getMinutes()).padStart(2, '0')}`
  }

  const date = searchParams.get('date') || dateFallback()
  const time = searchParams.get('time') || timeFallback()

  const professionalType = searchParams.get('professionalType') || ''
  const city = searchParams.get('city') || ''
  const gender = searchParams.get('gender') || ''

  const patientIdParam = searchParams.get('patientId')
  const patientId = patientIdParam ? Number(patientIdParam) : null

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: 'Data invalida' }, { status: 400 })
  }
  if (!/^\d{2}:\d{2}$/.test(time)) {
    return NextResponse.json({ error: 'Hora invalida' }, { status: 400 })
  }

  if (patientIdParam && (!Number.isInteger(patientId) || Number(patientId) <= 0)) {
    return NextResponse.json({ error: 'Paciente invalido' }, { status: 400 })
  }

  try {
    const availabilityPayload = await getEmergencyAvailability({
      mode,
      date,
      time,
      patientId,
      professionalType,
      city,
      gender,
    })

    return NextResponse.json(availabilityPayload)
  } catch (error) {
    console.error('Erro ao buscar disponibilidade de emergencia:', error)
    return NextResponse.json({ error: 'Erro ao buscar disponibilidade de emergencia' }, { status: 500 })
  }
}
