import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth, parseAndValidate } from '@/lib/api-utils'
import { createEvaluationSchema } from '@/lib/schemas'
import { getAuthUserRecord } from '@/lib/evaluation-case-utils'
import { calculateRecommendedProfType } from '@/lib/escalation'
import { resolvePatientContacts } from '@/lib/patient-contact-utils'
import { getLegacyPatientScheduleDays } from '@/lib/care-plan'

export async function GET(request: NextRequest) {
  const auth = await requireAuth()
  if ('error' in auth) return auth.error

  const { searchParams } = new URL(request.url)
  const patientIdParams = searchParams.get('patientId')

  try {
    const user = await getAuthUserRecord(Number(auth.session.user.id))
    if (!user) {
      return NextResponse.json(
        { error: 'Usuário não encontrado' },
        { status: 401 }
      )
    }

    if (patientIdParams) {
       const isEvaluator = await prisma.evaluation.findFirst({
         where: { patientId: Number(patientIdParams), evaluatorId: user.id },
         select: { id: true }
       })
       const isAssigned = await prisma.evaluationCase.findFirst({
         where: { patientId: Number(patientIdParams), assignedEvaluatorId: user.id },
         select: { id: true }
       })
       if (user.role !== 'ADMIN' && !isEvaluator && !isAssigned) {
          return NextResponse.json({ error: 'Acesso negado' }, { status: 403 })
       }
    }

    const whereClause: any = { AND: [] }
    if (patientIdParams) {
       whereClause.AND.push({ patientId: Number(patientIdParams) })
    }
    
    if (user.role !== 'ADMIN') {
       whereClause.AND.push({ evaluatorId: user.id })
    }

    const evaluations = await prisma.evaluation.findMany({
      where: whereClause.AND.length > 0 ? whereClause : undefined,
      include: {
        patient: { select: { name: true, cpf: true } },
        evaluator: { select: { name: true } },
        evaluationCase: { select: { id: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
    })

    return NextResponse.json(evaluations)
  } catch (error) {
    console.error('Erro ao buscar avaliações:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar avaliações' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth()
  if ('error' in auth) return auth.error

  try {
    const validated = await parseAndValidate(request, createEvaluationSchema)
    if ('error' in validated) return validated.error

    const payload = validated.data
    const user = await getAuthUserRecord(Number(auth.session.user.id))

    if (!user) {
      return NextResponse.json(
        { error: 'Usuário não encontrado' },
        { status: 401 }
      )
    }

    const patient = await prisma.patient.findUnique({
      where: { id: payload.patientId },
      include: { contacts: { orderBy: { sortOrder: 'asc' } } }
    })

    if (!patient) {
       return NextResponse.json(
         { error: 'Paciente não encontrado' },
         { status: 404 }
       )
    }

    const actorId = user.id
    let evaluationCase = null

    if (payload.evaluationCaseId) {
       evaluationCase = await prisma.evaluationCase.findUnique({
          where: { id: payload.evaluationCaseId }
       })
    } else if (payload.leadId) {
       evaluationCase = await prisma.evaluationCase.findUnique({
          where: { leadId: payload.leadId }
       })
    }

    const isAvulsa = !payload.evaluationCaseId && !payload.leadId
    if (user.role !== 'ADMIN' && !evaluationCase && !isAvulsa) {
       return NextResponse.json(
         { error: 'Avaliador só pode iniciar avaliação a partir de um caso atribuído' },
         { status: 403 }
       )
    }

    if (evaluationCase) {
       if (user.role !== 'ADMIN' && evaluationCase.assignedEvaluatorId !== user.id) {
          return NextResponse.json(
            { error: 'Caso não atribuído ao avaliador atual' },
            { status: 403 }
          )
       }
       if (evaluationCase.evaluationId) {
          return NextResponse.json(
             { error: 'Este caso já possui uma avaliação iniciada' },
             { status: 409 }
          )
       }
       if (evaluationCase.patientId && evaluationCase.patientId !== payload.patientId) {
           return NextResponse.json(
             { error: 'Paciente da avaliação não corresponde ao caso selecionado' },
             { status: 400 }
           )
       }
       if (evaluationCase.status === 'CANCELADO' || evaluationCase.status === 'CONCLUIDO') {
           return NextResponse.json(
             { error: 'Este caso não pode mais iniciar avaliação' },
             { status: 400 }
           )
       }
    }

    let parsedDiagnoses = null
    let parsedAbemid = null

    try {
      if (payload.diagnoses) parsedDiagnoses = typeof payload.diagnoses === 'string' ? JSON.parse(payload.diagnoses) : payload.diagnoses
    } catch {}

    try {
       if (payload.abemid) parsedAbemid = typeof payload.abemid === 'string' ? JSON.parse(payload.abemid) : payload.abemid
    } catch {}

    let recommendedType: string | null = null

    if (parsedDiagnoses || parsedAbemid) {
      const match = await calculateRecommendedProfType(parsedDiagnoses, parsedAbemid)
      recommendedType = match.type
    }

    const createdEvaluation = await prisma.$transaction(async (tx) => {
       const evaluation = await tx.evaluation.create({
          data: {
             patientId: payload.patientId,
             evaluatorId: actorId,
             status: payload.status || 'EM_ANDAMENTO',
             currentStep: payload.currentStep || 1,
             discovery: payload.discovery ? (typeof payload.discovery === 'string' ? payload.discovery : JSON.stringify(payload.discovery)) : null,
             personalData: payload.personalData ? (typeof payload.personalData === 'string' ? payload.personalData : JSON.stringify(payload.personalData)) : null,
             diagnoses: payload.diagnoses ? (typeof payload.diagnoses === 'string' ? payload.diagnoses : JSON.stringify(payload.diagnoses)) : null,
             fallHistory: payload.fallHistory || null,
             assistiveDevices: payload.assistiveDevices ? (typeof payload.assistiveDevices === 'string' ? payload.assistiveDevices : JSON.stringify(payload.assistiveDevices)) : null,
             medications: payload.medications ? (typeof payload.medications === 'string' ? payload.medications : JSON.stringify(payload.medications)) : null,
             abemid: payload.abemid ? (typeof payload.abemid === 'string' ? payload.abemid : JSON.stringify(payload.abemid)) : null,
             katzScale: payload.katzScale ? (typeof payload.katzScale === 'string' ? payload.katzScale : JSON.stringify(payload.katzScale)) : null,
             contractClauses: payload.contractClauses ? (typeof payload.contractClauses === 'string' ? payload.contractClauses : JSON.stringify(payload.contractClauses)) : null,
             careNeeds: payload.careNeeds ? (typeof payload.careNeeds === 'string' ? payload.careNeeds : JSON.stringify(payload.careNeeds)) : null,
             careSchedule: payload.careSchedule ? (typeof payload.careSchedule === 'string' ? payload.careSchedule : JSON.stringify(payload.careSchedule)) : null,
             matchPreferences: payload.matchPreferences ? (typeof payload.matchPreferences === 'string' ? payload.matchPreferences : JSON.stringify(payload.matchPreferences)) : null,
             clinicalCondition: payload.clinicalCondition || '',
             mobility: payload.mobility || '',
             consciousness: payload.consciousness || '',
             feeding: payload.feeding || '',
             hygiene: payload.hygiene || '',
             specialNeeds: payload.specialNeeds || '',
             serviceType: payload.serviceType || '',
             frequency: payload.frequency || '',
             observations: payload.observations || '',
             recommendedProfType: recommendedType,
             riskLevel: payload.riskLevel || null,
          },
          include: {
            patient: { select: { name: true, cpf: true } },
            evaluator: { select: { name: true } },
          }
       })

       if (evaluationCase) {
          await tx.evaluationCase.update({
             where: { id: evaluationCase.id },
             data: {
               patientId: payload.patientId,
               evaluationId: evaluation.id,
               assignedEvaluatorId: user.role === 'ADMIN' ? actorId : (evaluationCase.assignedEvaluatorId || actorId),
               assignedAt: evaluationCase.assignedAt ?? new Date(),
               startedAt: new Date(),
               status: payload.status === 'CONCLUIDA' ? 'CONCLUIDO' : 'EM_AVALIACAO',
               completedAt: payload.status === 'CONCLUIDA' ? new Date() : null,
             }
          })
       }

       return evaluation
    })

    let rawPersonalData = null
    try {
      if (createdEvaluation.personalData) rawPersonalData = JSON.parse(createdEvaluation.personalData)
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

    if (payload.status === 'CONCLUIDA' && patient) {
      let scheduleDays: string | undefined
      let excludeDates: string | undefined
      let scheduleNotes: string | undefined

      try {
        scheduleDays = JSON.stringify(
          getLegacyPatientScheduleDays(createdEvaluation.careNeeds, createdEvaluation.careSchedule)
        )
      } catch {
        console.error('Erro ao derivar agenda legada do paciente na criacao da avaliacao')
      }

      if (createdEvaluation.careSchedule) {
        try {
          const parsedSchedule =
            typeof createdEvaluation.careSchedule === 'string'
              ? JSON.parse(createdEvaluation.careSchedule)
              : createdEvaluation.careSchedule

          if (Array.isArray(parsedSchedule?.yearlyExceptions)) {
            excludeDates = JSON.stringify(parsedSchedule.yearlyExceptions)
          }
          if (typeof parsedSchedule?.notes === 'string' && parsedSchedule.notes.trim()) {
            scheduleNotes = parsedSchedule.notes.trim()
          }
        } catch {
          console.error('Erro ao processar excecoes/observacoes da agenda do paciente na criacao da avaliacao')
        }
      }

      const patientUpdates: Record<string, any> = {}
      if (patient.status === 'LEAD') patientUpdates.status = 'AVALIADO'
      if (scheduleDays !== undefined) patientUpdates.scheduleDays = scheduleDays
      if (excludeDates !== undefined) patientUpdates.excludeDates = excludeDates
      if (scheduleNotes !== undefined) patientUpdates.scheduleNotes = scheduleNotes

      if (Object.keys(patientUpdates).length > 0) {
        await prisma.patient.update({ where: { id: patient.id }, data: patientUpdates })
      }
    }

    return NextResponse.json(createdEvaluation, { status: 201 })

  } catch (error) {
    console.error('Erro ao criar avaliação:', error)
    return NextResponse.json(
      { error: 'Erro ao criar avaliação' },
      { status: 500 }
    )
  }
}
