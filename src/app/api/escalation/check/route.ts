import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { checkEscalationSchema } from '@/lib/schemas'

export async function POST(request: NextRequest) {
  const auth = await requireAuth() // No specific role enforced in GET/check historically
  if ('error' in auth) return auth.error

  try {
    const validated = await parseAndValidate(request, checkEscalationSchema)
    if ('error' in validated) return validated.error

    const { conditions } = validated.data

    const rules = await prisma.professionalEscalation.findMany({
      where: { conditionCode: { in: conditions } },
    })

    const weights: Record<string, number> = {
      CUIDADOR: 1,
      TECNICO_ENFERMAGEM: 2,
      ENFERMEIRO: 3,
    }

    let maxWeight = 0
    let recommendedType = 'CUIDADOR'

    const matchedConditions = rules.map((r) => {
      const weight = weights[r.minProfessional] || 0
      if (weight > maxWeight) {
        maxWeight = weight
        recommendedType = r.minProfessional
      }
      return {
        code: r.conditionCode,
        name: r.conditionName,
        category: r.category,
        requires: r.minProfessional,
      }
    })

    const ruleSet = new Set(rules.map((r) => r.conditionCode))

    const allConditions = conditions.map((code) => ({
      code,
      found: ruleSet.has(code),
      requires: rules.find((r) => r.conditionCode === code)?.minProfessional || null,
    }))

    return NextResponse.json({
      recommendedType,
      recommendedProfType: recommendedType,
      matchedConditions,
      allConditions,
    })
  } catch (error) {
    console.error('Erro ao verificar escalonamento:', error)
    return NextResponse.json({ error: 'Erro ao verificar escalonamento' }, { status: 500 })
  }
}
