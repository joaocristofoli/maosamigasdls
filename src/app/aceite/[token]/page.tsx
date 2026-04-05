'use client'

/* eslint-disable no-restricted-globals -- Public page: needs raw fetch for 410 handling */
import { useEffect, useState } from 'react'
import { formatPatientCityLabel } from '@/lib/city-format'

interface InviteItem {
  id: number
  kind?: 'SHIFT' | 'SERVICE'
  date: string
  startTime: string
  endTime: string
  hours: number
  status: string
  acceptanceStatus: string
  serviceType?: string
  patient: {
    name: string
    address?: string
    neighborhood?: string
    city?: string
    state?: string
    emergencyContact?: string
    emergencyPhone?: string
    contactSnapshot?: {
      caseContactName?: string
      caseContactPhone?: string
      primaryResponsibleName?: string
      primaryResponsiblePhone?: string
    }
  }
  professional: { name: string; type: string }
}

interface InviteData {
  kind?: 'SHIFT' | 'SERVICE'
  type: 'individual' | 'group'
  groupToken?: string
  shifts?: InviteItem[]
  services?: InviteItem[]
  // Individual fields (spread from shift)
  id?: number
  date?: string
  startTime?: string
  endTime?: string
  hours?: number
  status?: string
  acceptanceStatus?: string
  serviceType?: string
  patient?: InviteItem['patient']
  professional?: InviteItem['professional']
}

function formatDateBR(dateStr: string): string {
  const [y, m, d] = dateStr.split('-')
  return `${d}/${m}/${y}`
}

function getDayName(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const days = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
  return days[new Date(y, m - 1, d).getDay()]
}

const PROF_TYPE_LABELS: Record<string, string> = {
  ENFERMEIRO: 'Enfermeiro(a)',
  TECNICO_ENFERMAGEM: 'Tec. Enfermagem',
  CUIDADOR: 'Cuidador(a)',
}

type ShiftDecision = 'ACEITO' | 'RECUSADO'

function endpointForKind(kind: 'SHIFT' | 'SERVICE') {
  return kind === 'SERVICE' ? '/api/service-executions/accept' : '/api/shifts/accept'
}

export default function AcceptancePage({ params }: { params: { token: string } }) {
  const { token } = params
  const [data, setData] = useState<InviteData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [responded, setResponded] = useState(false)
  const [responseAction, setResponseAction] = useState<string>('')
  const [submitting, setSubmitting] = useState(false)

  // Per-shift decisions for partial mode
  const [decisions, setDecisions] = useState<Record<string, ShiftDecision>>({})
  // Whether user is in "decidir por plantão" mode
  const [partialMode, setPartialMode] = useState(false)
  // Response summary for partial decisions
  const [partialSummary, setPartialSummary] = useState<{ accepted: number; refused: number } | null>(null)

  useEffect(() => {
    async function fetchInvite() {
      const endpoints: Array<'SHIFT' | 'SERVICE'> = ['SHIFT', 'SERVICE']
      try {
        for (const kind of endpoints) {
          const res = await fetch(`${endpointForKind(kind)}/${token}`)
          if (res.status === 404) {
            continue
          }
          if (res.status === 410) {
            const d = await res.json()
            const items = (d.shifts || d.services || []) as InviteItem[]
            const normalizedData = d.service
              ? { type: 'individual', kind, ...d.service }
              : d.shift
                ? { type: 'individual', kind, ...d.shift }
                : { ...d, kind }
            setData(normalizedData)
            setResponded(true)
            if (d.type === 'group' && items.length > 0) {
              const statuses = new Set(items.map((item) => item.acceptanceStatus))
              if (statuses.size > 1) {
                setResponseAction('PARCIAL')
                const accepted = items.filter((item) => item.acceptanceStatus === 'ACEITO').length
                const refused = items.filter((item) => item.acceptanceStatus === 'RECUSADO').length
                setPartialSummary({ accepted, refused })
              } else {
                setResponseAction(items[0].acceptanceStatus || 'RESPONDIDO')
              }
            } else if (d.shift || d.service) {
              setResponseAction((d.shift || d.service).acceptanceStatus || 'RESPONDIDO')
            } else {
              setResponseAction('RESPONDIDO')
            }
            return
          }
          if (!res.ok) {
            setError('Erro ao carregar convite.')
            return
          }
          const d = await res.json()
          setData({ ...d, kind })
          return
        }
        setError('Convite não encontrado.')
      } catch {
        setError('Erro de conexão.')
      } finally {
        setLoading(false)
      }
    }
    fetchInvite()
  }, [token])

  // Batch response (accept all / refuse all) — preserves existing flow
  async function handleBatchResponse(action: 'ACEITO' | 'RECUSADO') {
    const kind = data?.kind || 'SHIFT'
    setSubmitting(true)
    try {
      const res = await fetch(`${endpointForKind(kind)}/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      if (res.ok) {
        setResponded(true)
        setResponseAction(action)
      } else {
        const d = await res.json()
        if (res.status === 410) {
          setResponded(true)
          setResponseAction(action)
        } else {
          setError(d.error || 'Erro ao responder.')
        }
      }
    } catch {
      setError('Erro de conexão.')
    } finally {
      setSubmitting(false)
    }
  }

  // Partial response — per-shift decisions
  async function handlePartialResponse() {
    const kind = data?.kind || 'SHIFT'
    setSubmitting(true)
    try {
      const res = await fetch(`${endpointForKind(kind)}/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'PARCIAL', decisions }),
      })
      if (res.ok) {
        const d = await res.json()
        const items = d.shifts || d.services
        if (d?.type === 'group' && Array.isArray(items)) {
          setData({
            type: 'group',
            kind,
            groupToken: d.groupToken,
            shifts: d.shifts,
            services: d.services,
          })
        }
        setResponded(true)
        setResponseAction('PARCIAL')
        setPartialSummary({ accepted: d.accepted || 0, refused: d.refused || 0 })
      } else {
        const d = await res.json()
        if (res.status === 410) {
          const items = (d.shifts || d.services || []) as InviteItem[]
          if (d?.type === 'group' && Array.isArray(items)) {
            setData({
              type: 'group',
              kind,
              groupToken: d.groupToken,
              shifts: d.shifts,
              services: d.services,
            })
            const accepted = items.filter((s) => s.acceptanceStatus === 'ACEITO').length
            const refused = items.filter((s) => s.acceptanceStatus === 'RECUSADO').length
            setPartialSummary({ accepted, refused })
          }
          setResponded(true)
          setResponseAction('PARCIAL')
        } else {
          setError(d.error || 'Erro ao responder.')
        }
      }
    } catch {
      setError('Erro de conexão.')
    } finally {
      setSubmitting(false)
    }
  }

  function setShiftDecision(shiftId: number, decision: ShiftDecision) {
    setDecisions(prev => ({ ...prev, [String(shiftId)]: decision }))
  }

  function getShiftDecision(shiftId: number): ShiftDecision {
    return decisions[String(shiftId)] || 'ACEITO'
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-200 border-t-teal-600" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-8 text-center max-w-md">
          <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <p className="text-slate-600">{error}</p>
        </div>
      </div>
    )
  }

  const inviteItems: InviteItem[] = data?.type === 'group'
    ? ((data.shifts || data.services || []) as InviteItem[])
    : data ? [{
      id: data.id!,
      kind: data.kind,
      date: data.date!,
      startTime: data.startTime!,
      endTime: data.endTime!,
      hours: data.hours!,
      status: data.status!,
      acceptanceStatus: data.acceptanceStatus!,
      serviceType: data.serviceType,
      patient: data.patient!,
      professional: data.professional!,
    }] : []

  const isServiceInvite = data?.kind === 'SERVICE'
  const itemNounSingular = isServiceInvite ? 'Serviço' : 'Plantão'
  const itemNounPlural = isServiceInvite ? 'Serviços' : 'Plantões'
  const isGroup = data?.type === 'group' && inviteItems.length > 1
  const patient = inviteItems[0]?.patient
  const professional = inviteItems[0]?.professional
  const totalHours = inviteItems.reduce((sum, item) => sum + item.hours, 0)

  // Partial mode stats
  const acceptedCount = inviteItems.filter(item => getShiftDecision(item.id) === 'ACEITO').length
  const refusedCount = inviteItems.filter(item => getShiftDecision(item.id) === 'RECUSADO').length
  const hasRefusals = refusedCount > 0

  // --- RESPONDED STATE ---
  if (responded) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-8 text-center max-w-md w-full">
          {/* Icon */}
          <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4 ${
            responseAction === 'ACEITO' ? 'bg-green-100'
              : responseAction === 'PARCIAL' ? 'bg-amber-100'
              : 'bg-red-100'
          }`}>
            {responseAction === 'ACEITO' ? (
              <svg className="w-8 h-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            ) : responseAction === 'PARCIAL' ? (
              <svg className="w-8 h-8 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
              </svg>
            ) : (
              <svg className="w-8 h-8 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            )}
          </div>

          {/* Title */}
          <h2 className="text-xl font-semibold text-slate-800 mb-2">
            {responseAction === 'ACEITO'
              ? (isGroup ? `${itemNounPlural} aceitos!` : `${itemNounSingular} aceito!`)
              : responseAction === 'PARCIAL'
                ? 'Resposta Registrada!'
                : (isGroup ? `${itemNounPlural} recusados` : `${itemNounSingular} recusado`)}
          </h2>

          {/* Description */}
          <p className="text-slate-500 mb-4">
            {responseAction === 'ACEITO'
              ? 'Obrigado por aceitar. Você será contatado com mais detalhes.'
              : responseAction === 'PARCIAL'
                ? `Você aceitou ${partialSummary?.accepted || 0} e recusou ${partialSummary?.refused || 0} ${isServiceInvite ? 'serviço(s)' : 'plantão(ões)'}. Obrigado.`
                : 'Sua resposta foi registrada. Obrigado.'}
          </p>

          {/* Summary details */}
          {patient && (
            <div className="bg-slate-50 rounded-lg p-3 text-sm text-slate-600 text-left space-y-1">
              <p>Paciente: <strong>{patient.name}</strong></p>
              {inviteItems.length === 1 ? (
                <>
                  <p>Data: <strong>{formatDateBR(inviteItems[0].date)} ({getDayName(inviteItems[0].date)})</strong></p>
                  <p>Horário: <strong>{inviteItems[0].startTime} - {inviteItems[0].endTime}</strong></p>
                  {isServiceInvite && inviteItems[0].serviceType ? (
                    <p>Serviço: <strong>{inviteItems[0].serviceType}</strong></p>
                  ) : null}
                </>
              ) : responseAction === 'PARCIAL' ? (
                <div className="space-y-1.5 mt-2">
                  {inviteItems.map(s => (
                    <div key={s.id} className="flex items-center justify-between text-xs">
                      <span>{formatDateBR(s.date)} ({getDayName(s.date)}) · {s.startTime}-{s.endTime}{isServiceInvite && s.serviceType ? ` · ${s.serviceType}` : ''}</span>
                      <span className={`px-2 py-0.5 rounded-full font-medium ${
                        s.acceptanceStatus === 'ACEITO'
                          ? 'bg-green-100 text-green-700'
                          : s.acceptanceStatus === 'RECUSADO'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-slate-100 text-slate-600'
                      }`}>
                        {s.acceptanceStatus === 'ACEITO'
                          ? 'Aceito'
                          : s.acceptanceStatus === 'RECUSADO'
                            ? 'Recusado'
                            : 'Pendente'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p>{inviteItems.length} {isServiceInvite ? 'serviços' : 'turnos'} · {totalHours}h total</p>
              )}
            </div>
          )}
        </div>
      </div>
    )
  }

  // --- MAIN INVITE VIEW ---
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 w-full max-w-lg">
        {/* Header */}
        <div className="bg-teal-600 rounded-t-xl px-6 py-4 text-white">
          <h1 className="text-lg font-bold">
            {isGroup ? `Convite de ${itemNounPlural}` : `Convite de ${itemNounSingular}`}
          </h1>
          <p className="text-teal-100 text-sm">
            {isGroup
              ? `Você foi convidado(a) para ${inviteItems.length} ${isServiceInvite ? 'serviços' : 'plantões'}`
              : `Você foi convidado(a) para ${isServiceInvite ? 'um serviço' : 'um plantão'}`}
          </p>
        </div>

        <div className="p-6 space-y-5">
          {/* Professional greeting */}
          {professional && (
            <div>
              <p className="text-sm text-slate-500">Olá,</p>
              <p className="text-lg font-semibold text-slate-800">{professional.name}</p>
              <p className="text-xs text-slate-400">{PROF_TYPE_LABELS[professional.type] || professional.type}</p>
            </div>
          )}

          {/* Patient info */}
          {patient && (
            <div className="bg-teal-50 rounded-lg p-4 space-y-2 border border-teal-100">
              <h3 className="text-xs font-bold text-teal-700 uppercase tracking-wider">Paciente</h3>
              <p className="text-sm font-semibold text-slate-800">{patient.name}</p>
              {(patient.address || patient.neighborhood) && (
                <p className="text-xs text-slate-600">
                  {[patient.address, patient.neighborhood, formatPatientCityLabel(patient.city, patient.state)].filter(Boolean).join(', ')}
                </p>
              )}
              {(patient.contactSnapshot?.caseContactName || patient.emergencyContact) && (
                <p className="text-xs text-slate-500">
                  Contato principal: {patient.contactSnapshot?.caseContactName || patient.emergencyContact}
                  {(patient.contactSnapshot?.caseContactPhone || patient.emergencyPhone) ? ` · ${patient.contactSnapshot?.caseContactPhone || patient.emergencyPhone}` : ''}
                </p>
              )}
              {patient.contactSnapshot?.primaryResponsibleName && patient.contactSnapshot.primaryResponsibleName !== patient.contactSnapshot.caseContactName && (
                <p className="text-xs text-slate-500">
                  Responsavel principal: {patient.contactSnapshot.primaryResponsibleName}
                  {patient.contactSnapshot.primaryResponsiblePhone ? ` · ${patient.contactSnapshot.primaryResponsiblePhone}` : ''}
                </p>
              )}
            </div>
          )}

          {/* Shift details */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                {isGroup ? `${inviteItems.length} ${itemNounPlural}` : `Detalhes do ${itemNounSingular}`}
              </h3>
              {partialMode && isGroup && (
                <span className="text-xs text-amber-600 font-medium">
                  {acceptedCount} aceito(s) · {refusedCount} recusado(s)
                </span>
              )}
            </div>

            {inviteItems.map(shift => {
              const decision = getShiftDecision(shift.id)
              const isRefused = partialMode && decision === 'RECUSADO'
              const isAccepted = partialMode && decision === 'ACEITO'

              return (
                <div
                  key={shift.id}
                  className={`rounded-lg p-3 transition-all ${
                    partialMode
                      ? isRefused
                        ? 'bg-red-50 border border-red-200'
                        : 'bg-green-50 border border-green-200'
                      : 'bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className={isRefused ? 'opacity-60' : ''}>
                      <p className="text-sm font-medium text-slate-800">
                        {formatDateBR(shift.date)}{' '}
                        <span className="text-slate-400 font-normal">({getDayName(shift.date)})</span>
                      </p>
                      <p className="text-xs text-slate-500">
                        {shift.startTime} - {shift.endTime} · {shift.hours}h{isServiceInvite && shift.serviceType ? ` · ${shift.serviceType}` : ''}
                      </p>
                    </div>

                    {/* Status badge (non-interactive) */}
                    {partialMode && isGroup && (
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        isRefused
                          ? 'bg-red-100 text-red-600'
                          : 'bg-green-100 text-green-600'
                      }`}>
                        {isRefused ? 'RECUSADO' : 'ACEITO'}
                      </span>
                    )}
                  </div>

                  {/* Per-shift action buttons */}
                  {partialMode && isGroup && (
                    <div className="flex gap-2 mt-2">
                      <button
                        onClick={() => setShiftDecision(shift.id, 'ACEITO')}
                        className={`flex-1 text-xs font-medium py-1.5 rounded-md transition-colors ${
                          isAccepted
                            ? 'bg-green-600 text-white'
                            : 'bg-white text-green-700 border border-green-300 hover:bg-green-50'
                        }`}
                      >
                        Aceitar
                      </button>
                      <button
                        onClick={() => setShiftDecision(shift.id, 'RECUSADO')}
                        className={`flex-1 text-xs font-medium py-1.5 rounded-md transition-colors ${
                          isRefused
                            ? 'bg-red-600 text-white'
                            : 'bg-white text-red-700 border border-red-300 hover:bg-red-50'
                        }`}
                      >
                        Recusar
                      </button>
                    </div>
                  )}
                </div>
              )
            })}

            {isGroup && !partialMode && (
              <div className="text-right text-xs text-slate-500 pt-1">
                Total: <strong>{totalHours}h</strong> em <strong>{inviteItems.length}</strong> {isServiceInvite ? 'serviços' : 'plantões'}
              </div>
            )}
          </div>

          {/* Actions */}
          {!partialMode ? (
            // Default mode: batch actions + option to decide per shift
            <div className="space-y-3 pt-2">
              <div className="flex gap-3">
                <button
                  onClick={() => handleBatchResponse('RECUSADO')}
                  disabled={submitting}
                  className="flex-1 px-4 py-3 text-sm font-medium bg-red-50 text-red-700 border border-red-200 rounded-lg hover:bg-red-100 transition-colors disabled:opacity-50"
                >
                  {submitting ? '...' : (isGroup ? 'Recusar Todos' : 'Recusar')}
                </button>
                <button
                  onClick={() => handleBatchResponse('ACEITO')}
                  disabled={submitting}
                  className="flex-1 px-4 py-3 text-sm font-medium bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors disabled:opacity-50"
                >
                  {submitting ? '...' : (isGroup ? 'Aceitar Todos' : `Aceitar ${itemNounSingular}`)}
                </button>
              </div>

              {/* Option to enter partial mode — only for groups */}
              {isGroup && (
                <button
                  onClick={() => setPartialMode(true)}
                  className="w-full px-4 py-2.5 text-xs font-medium text-slate-500 border border-slate-200 rounded-lg hover:bg-slate-50 hover:text-slate-700 transition-colors"
                >
                  {`Decidir ${isServiceInvite ? 'serviço a serviço' : 'plantão a plantão'}`}
                </button>
              )}
            </div>
          ) : (
            // Partial mode: confirm decisions
            <div className="space-y-3 pt-2">
              <div className="flex gap-3">
                <button
                  onClick={() => {
                    setPartialMode(false)
                    setDecisions({})
                  }}
                  disabled={submitting}
                  className="flex-1 px-4 py-3 text-sm font-medium bg-slate-50 text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors disabled:opacity-50"
                >
                  Voltar
                </button>
                <button
                  onClick={handlePartialResponse}
                  disabled={submitting}
                  className={`flex-1 px-4 py-3 text-sm font-medium rounded-lg transition-colors disabled:opacity-50 ${
                    hasRefusals
                      ? 'bg-amber-500 text-white hover:bg-amber-600'
                      : 'bg-green-600 text-white hover:bg-green-700'
                  }`}
                >
                  {submitting ? '...' : (
                    hasRefusals
                      ? `Confirmar (${acceptedCount}✓ ${refusedCount}✗)`
                      : 'Aceitar Todos'
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
