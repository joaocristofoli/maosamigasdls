import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getDashboardMetrics } from '@/lib/metrics-domain'

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const type = searchParams.get('type')

    if (type === 'metrics') {
      const metrics = await getDashboardMetrics()
      return NextResponse.json(metrics)
    }

    const dbHealth = await prisma.$queryRaw<[{ now: Date }]> `SELECT NOW() as now`

    return NextResponse.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      database: {
        connected: true,
        serverTime: dbHealth[0]?.now || new Date().toISOString(),
      },
      version: '1.0.0',
    })
  } catch (error) {
    return NextResponse.json(
      {
        status: 'unhealthy',
        timestamp: new Date().toISOString(),
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 503 }
    )
  }
}