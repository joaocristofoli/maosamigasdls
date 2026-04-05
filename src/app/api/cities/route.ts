import { NextRequest, NextResponse } from 'next/server'
import { searchCityOptions } from '@/lib/city-utils'

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const query = searchParams.get('query') || ''
  
  const limitParam = Number(searchParams.get('limit') || 20)
  const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 50) : 20

  try {
    const results = searchCityOptions(query, limit)
    return NextResponse.json(results)
  } catch (error) {
    console.error('Erro ao buscar cidades:', error)
    return NextResponse.json({ error: 'Erro ao buscar cidades' }, { status: 500 })
  }
}
