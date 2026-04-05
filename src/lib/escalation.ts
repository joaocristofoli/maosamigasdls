import { prisma } from '@/lib/prisma'

const HIERARCHY: Record<string, number> = {
  CUIDADOR: 1,
  TECNICO_ENFERMAGEM: 2,
  ENFERMEIRO: 3,
}

export async function calculateRecommendedProfType(
  diagnoses: any,
  abemid: any
): Promise<{ type: string; matched: any[] }> {
  // Collect all condition codes from diagnoses and abemid
  const conditionCodes: string[] = []

  // Parse diagnoses: { neurological: ["CODE1"], cardiovascular: ["CODE2"], ... }
  if (diagnoses && typeof diagnoses === 'object') {
    for (const category of Object.values(diagnoses)) {
      if (Array.isArray(category)) {
        conditionCodes.push(...category)
      }
    }
  }

  // Parse abemid: { consciousness: "LUCIDO", breathing: "O2_CONTINUO", ... }
  if (abemid && typeof abemid === 'object') {
    for (const value of Object.values(abemid)) {
      if (typeof value === 'string' && value) {
        conditionCodes.push(value)
      }
    }
  }

  if (conditionCodes.length === 0) {
    return { type: 'CUIDADOR', matched: [] }
  }

  // Look up all codes in the escalation table
  const escalationRules = await prisma.professionalEscalation.findMany({
    where: {
      conditionCode: { in: conditionCodes },
    },
  })

  if (escalationRules.length === 0) {
    return { type: 'CUIDADOR', matched: [] }
  }

  // Find the highest level needed
  let maxLevel = 0
  let maxType = 'CUIDADOR'

  const matched = escalationRules.map((rule) => {
    const level = HIERARCHY[rule.minProfessional] || 0
    if (level > maxLevel) {
      maxLevel = level
      maxType = rule.minProfessional
    }
    return {
      code: rule.conditionCode,
      name: rule.conditionName,
      category: rule.category,
      requires: rule.minProfessional,
    }
  })

  return { type: maxType, matched }
}
