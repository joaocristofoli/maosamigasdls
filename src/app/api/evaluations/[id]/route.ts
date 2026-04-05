import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate, parseId } from '@/lib/api-utils'
import { updateEvaluationSchema } from '@/lib/schemas'
import { getAuthUserRecord } from '@/lib/evaluation-case-utils'
import { calculateRecommendedProfType } from '@/lib/escalation'
import { getLegacyPatientScheduleDays } from '@/lib/care-plan'
import { resolvePatientContacts } from '@/lib/patient-contact-utils'

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth()
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsedId = parseId(params)
  if ('error' in parsedId) return parsedId.error

  const id = parsedId.id

  try {
    const user = await getAuthUserRecord(Number(auth.session.user.id))
    if (!user) {
      return NextResponse.json(
        { error: 'Usuário não encontrado' },
        { status: 401 }
      )
    }

    const isEvaluator = await prisma.evaluation.findFirst({
        where: { id, evaluatorId: user.id },
        select: { id: true }
    })
    const isAssigned = await prisma.evaluationCase.findFirst({
        where: { evaluationId: id, assignedEvaluatorId: user.id },
        select: { id: true }
    })

    if (user.role !== 'ADMIN' && !isEvaluator && !isAssigned) {
      return NextResponse.json({ error: 'Acesso negado' }, { status: 403 })
    }

    const evaluation = await prisma.evaluation.findUnique({
      where: { id },
      include: {
        patient: true,
        evaluator: { select: { id: true, name: true, email: true } },
        evaluationCase: true,
      },
    })

    if (!evaluation) {
      return NextResponse.json(
        { error: 'Avaliação não encontrada' },
        { status: 404 }
      )
    }

    return NextResponse.json(evaluation)
  } catch (error) {
    console.error('Erro ao buscar avaliação:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar avaliação' },
      { status: 500 }
    )
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth()
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsedId = parseId(params)
  if ('error' in parsedId) return parsedId.error

  const id = parsedId.id

  try {
    const user = await getAuthUserRecord(Number(auth.session.user.id))
    if (!user) {
      return NextResponse.json(
        { error: 'Usuário não encontrado' },
        { status: 401 }
      )
    }

    const isEvaluator = await prisma.evaluation.findFirst({
        where: { id, evaluatorId: user.id },
        select: { id: true }
    })
    const isAssigned = await prisma.evaluationCase.findFirst({
        where: { evaluationId: id, assignedEvaluatorId: user.id },
        select: { id: true }
    })

    if (user.role !== 'ADMIN' && !isEvaluator && !isAssigned) {
      return NextResponse.json({ error: 'Acesso negado' }, { status: 403 })
    }

    const validated = await parseAndValidate(request, updateEvaluationSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data

    const existingEval = await prisma.evaluation.findUnique({
      where: { id },
    })

    if (!existingEval) {
      return NextResponse.json(
        { error: 'Avaliação não encontrada' },
        { status: 404 }
      )
    }

    const diagnosesToSave = payload.diagnoses !== undefined
      ? (typeof payload.diagnoses === 'string' ? payload.diagnoses : JSON.stringify(payload.diagnoses))
      : existingEval.diagnoses
    
    const abemidToSave = payload.abemid !== undefined
      ? (typeof payload.abemid === 'string' ? payload.abemid : JSON.stringify(payload.abemid))
      : existingEval.abemid

    let recommendedType = existingEval.recommendedProfType

    const diagnosesChanged = payload.diagnoses !== undefined && diagnosesToSave !== existingEval.diagnoses
    const abemidChanged = payload.abemid !== undefined && abemidToSave !== existingEval.abemid
    const shouldRecalculateRecommendedType =
      diagnosesChanged
      || abemidChanged
      || (Boolean(diagnosesToSave || abemidToSave) && !existingEval.recommendedProfType)

    if (shouldRecalculateRecommendedType) {
        let parsedDiagnoses = null
        let parsedAbemid = null
        try { if (diagnosesToSave) parsedDiagnoses = typeof diagnosesToSave === 'string' ? JSON.parse(diagnosesToSave) : diagnosesToSave } catch {}
        try { if (abemidToSave) parsedAbemid = typeof abemidToSave === 'string' ? JSON.parse(abemidToSave) : abemidToSave } catch {}

        recommendedType = parsedDiagnoses || parsedAbemid
          ? (await calculateRecommendedProfType(parsedDiagnoses, parsedAbemid)).type
          : null
    }

    const updatedEvaluation = await prisma.evaluation.update({
      where: { id },
      data: {
        status: payload.status ?? existingEval.status,
        currentStep: payload.currentStep ?? existingEval.currentStep,
        discovery: payload.discovery !== undefined ? (typeof payload.discovery === 'string' ? payload.discovery : JSON.stringify(payload.discovery)) : existingEval.discovery,
        personalData: payload.personalData !== undefined ? (typeof payload.personalData === 'string' ? payload.personalData : JSON.stringify(payload.personalData)) : existingEval.personalData,
        diagnoses: diagnosesToSave,
        fallHistory: payload.fallHistory !== undefined ? payload.fallHistory : existingEval.fallHistory,
        assistiveDevices: payload.assistiveDevices !== undefined ? (typeof payload.assistiveDevices === 'string' ? payload.assistiveDevices : JSON.stringify(payload.assistiveDevices)) : existingEval.assistiveDevices,
        medications: payload.medications !== undefined ? (typeof payload.medications === 'string' ? payload.medications : JSON.stringify(payload.medications)) : existingEval.medications,
        abemid: abemidToSave,
        katzScale: payload.katzScale !== undefined ? (typeof payload.katzScale === 'string' ? payload.katzScale : JSON.stringify(payload.katzScale)) : existingEval.katzScale,
        contractClauses: payload.contractClauses !== undefined ? (typeof payload.contractClauses === 'string' ? payload.contractClauses : JSON.stringify(payload.contractClauses)) : existingEval.contractClauses,
        careNeeds: payload.careNeeds !== undefined ? (typeof payload.careNeeds === 'string' ? payload.careNeeds : JSON.stringify(payload.careNeeds)) : existingEval.careNeeds,
        careSchedule: payload.careSchedule !== undefined ? (typeof payload.careSchedule === 'string' ? payload.careSchedule : JSON.stringify(payload.careSchedule)) : existingEval.careSchedule,
        matchPreferences: payload.matchPreferences !== undefined ? (typeof payload.matchPreferences === 'string' ? payload.matchPreferences : JSON.stringify(payload.matchPreferences)) : existingEval.matchPreferences,
        clinicalCondition: payload.clinicalCondition ?? existingEval.clinicalCondition,
        mobility: payload.mobility ?? existingEval.mobility,
        consciousness: payload.consciousness ?? existingEval.consciousness,
        feeding: payload.feeding ?? existingEval.feeding,
        hygiene: payload.hygiene ?? existingEval.hygiene,
        specialNeeds: payload.specialNeeds ?? existingEval.specialNeeds,
        serviceType: payload.serviceType ?? existingEval.serviceType,
        frequency: payload.frequency ?? existingEval.frequency,
        observations: payload.observations ?? existingEval.observations,
        recommendedProfType: recommendedType,
        riskLevel: payload.riskLevel !== undefined ? payload.riskLevel : existingEval.riskLevel,
      },
      include: {
        patient: true,
        evaluator: { select: { id: true, name: true, email: true } },
        evaluationCase: true,
      },
    })

    const patient = await prisma.patient.findUnique({
      where: { id: existingEval.patientId },
      include: { contacts: { orderBy: { sortOrder: 'asc' } } }
    })

    let rawPersonalData = null
    try {
      if (updatedEvaluation.personalData) rawPersonalData = JSON.parse(updatedEvaluation.personalData)
    } catch {}

    if (patient && rawPersonalData) {
      const isLeadOrTemp = patient.cpf?.startsWith('LEAD-') || patient.cpf?.startsWith('TEMP-EVAL-')
      const patientUpdates: any = {}

      const resolvedName = rawPersonalData.fullName?.trim() || patient.name
      const resolvedPhone = rawPersonalData.phone?.trim() || patient.phone
      const resolvedEmergencyContact = rawPersonalData.emergencyContact?.trim() || patient.emergencyContact
      const resolvedEmergencyPhone = rawPersonalData.emergencyPhone?.trim() || patient.emergencyPhone

      const resolvedSnapshot = resolvePatientContacts({
         name: resolvedName,
         phone: resolvedPhone,
         email: patient.email,
         emergencyContact: resolvedEmergencyContact,
         emergencyPhone: resolvedEmergencyPhone
      }, patient.contacts || [])

      if (resolvedName && (isLeadOrTemp || !patient.name)) {
        patientUpdates.name = resolvedName
      }
      if ((rawPersonalData.phone?.trim() || isLeadOrTemp || !patient.phone)) {
        patientUpdates.phone = resolvedSnapshot.patientPhone
      }

      const address = rawPersonalData.address?.trim()
      if (address && (isLeadOrTemp || !patient.address)) {
        patientUpdates.address = address
      }

      if ((rawPersonalData.emergencyContact?.trim() || rawPersonalData.emergencyPhone?.trim() || isLeadOrTemp || !patient.emergencyContact)) {
        patientUpdates.emergencyContact = resolvedSnapshot.legacyEmergencyContact
      }
      if ((rawPersonalData.emergencyPhone?.trim() || rawPersonalData.emergencyContact?.trim() || isLeadOrTemp || !patient.emergencyPhone)) {
        patientUpdates.emergencyPhone = resolvedSnapshot.legacyEmergencyPhone
      }

      const cleanCpfFromData = (rawPersonalData.cpf || '').replace(/\D/g, '')
      if (cleanCpfFromData.length === 11 && isLeadOrTemp) {
         const existsCpf = await prisma.patient.findUnique({ where: { cpf: cleanCpfFromData } })
         if (!existsCpf || existsCpf.id === patient.id) {
            patientUpdates.cpf = cleanCpfFromData
         }
      }

      await prisma.$transaction(async (tx) => {
         if (Object.keys(patientUpdates).length > 0) {
            await tx.patient.update({ where: { id: patient.id }, data: patientUpdates })
         }
         await tx.patientContact.deleteMany({ where: { patientId: patient.id } })

         if (resolvedSnapshot.contacts.length > 0) {
            await tx.patientContact.createMany({
               data: resolvedSnapshot.contacts.map((c, i) => ({
                 patientId: patient.id,
                 name: c.name || 'Contato',
                 relationship: c.relationship || null,
                 phone: c.phone || null,
                 email: c.email || null,
                 sortOrder: c.sortOrder ?? i,
                 isPatient: !!c.isPatient,
                 isResponsible: !!c.isResponsible,
                 isPrimaryOperational: !!c.isPrimaryOperational,
                 isPrimaryResponsible: !!c.isPrimaryResponsible,
                 isCommercialContact: !!c.isCommercialContact,
               }))
            })
         }
      })
    }

    if (payload.status === 'CONCLUIDA' && existingEval.status !== 'CONCLUIDA') {
        let sd = undefined; let ed = undefined; let sn = undefined
        const patientTarget = await prisma.patient.findUnique({ where: { id: existingEval.patientId } })
        const cs = updatedEvaluation.careSchedule
        if (cs) {
          try {
            const parsedCs = typeof cs === 'string' ? JSON.parse(cs) : cs
            if (parsedCs.yearlyExceptions) ed = JSON.stringify(parsedCs.yearlyExceptions)
            if (parsedCs.notes) sn = parsedCs.notes
          } catch {
            console.error('Erro ao parsear careSchedule para herança')
          }
        }
        try {
          const legacyScheduleDays = getLegacyPatientScheduleDays(
            updatedEvaluation.careNeeds,
            updatedEvaluation.careSchedule,
          )
          sd = JSON.stringify(legacyScheduleDays)
        } catch {
          console.error('Erro ao derivar agenda legada do paciente a partir do plano de cuidado')
        }

        const patUpdates: any = {}
        if (patientTarget && patientTarget.status === 'LEAD') patUpdates.status = 'AVALIADO'
        if (sd !== undefined) patUpdates.scheduleDays = sd
        if (ed !== undefined) patUpdates.excludeDates = ed
        if (sn !== undefined) patUpdates.scheduleNotes = sn

        if (patientTarget && Object.keys(patUpdates).length > 0) {
           await prisma.patient.update({ where: { id: patientTarget.id }, data: patUpdates })
        }

        await prisma.evaluationCase.updateMany({
           where: { evaluationId: existingEval.id },
           data: { status: 'CONCLUIDO', completedAt: new Date() }
        })
    } else if (payload.status !== undefined && payload.status !== 'CONCLUIDA') {
        await prisma.evaluationCase.updateMany({
           where: { evaluationId: existingEval.id },
           data: { status: 'EM_AVALIACAO' }
        })
    }

    return NextResponse.json(updatedEvaluation)
  } catch (error) {
    console.error('Erro ao atualizar avaliação:', error)
    return NextResponse.json(
      { error: 'Erro ao atualizar avaliação' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const parsedId = parseId(params)
  if ('error' in parsedId) return parsedId.error

  const id = parsedId.id

  try {
    const evaluation = await prisma.evaluation.findUnique({
      where: { id },
      include: { evaluationCase: true },
    })

    if (!evaluation) {
      return NextResponse.json(
        { error: 'Avaliação não encontrada' },
        { status: 404 }
      )
    }

    await prisma.evaluation.delete({
      where: { id },
    })

    if (evaluation.evaluationCase) {
      await prisma.evaluationCase.update({
        where: { id: evaluation.evaluationCase.id },
        data: {
          evaluationId: null,
          startedAt: null,
          completedAt: null,
          status: evaluation.evaluationCase.assignedEvaluatorId ? 'ATRIBUIDO' : 'DISPONIVEL',
        },
      })
    }

    return NextResponse.json({ message: 'Avaliação excluída com sucesso' })
  } catch (error) {
    console.error('Erro ao excluir avaliação:', error)
    return NextResponse.json(
      { error: 'Erro ao excluir avaliação' },
      { status: 500 }
    )
  }
}
