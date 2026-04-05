export const OPERATIONAL_STATUS = {
  RASCUNHO: 'RASCUNHO',
  AGUARDANDO_ACEITE: 'AGUARDANDO_ACEITE',
  CONFIRMADO: 'CONFIRMADO',
  RECUSADO: 'RECUSADO',
  NAO_REALIZADO: 'NAO_REALIZADO',
  REALIZADO: 'REALIZADO',
  REALIZADO_COM_DIVERGENCIA: 'REALIZADO_COM_DIVERGENCIA',
  CANCELADO: 'CANCELADO',
} as const

export type OperationalStatus =
  (typeof OPERATIONAL_STATUS)[keyof typeof OPERATIONAL_STATUS]

export const ACCEPTANCE_STATUS = {
  PENDENTE: 'PENDENTE',
  ACEITO: 'ACEITO',
  RECUSADO: 'RECUSADO',
  EXPIRADO: 'EXPIRADO',
} as const

export type AcceptanceStatusValue =
  (typeof ACCEPTANCE_STATUS)[keyof typeof ACCEPTANCE_STATUS]

export const OPERATIONAL_STATUS_LABELS: Record<OperationalStatus, string> = {
  RASCUNHO: 'Rascunho',
  AGUARDANDO_ACEITE: 'Aguardando aceite',
  CONFIRMADO: 'Confirmado',
  RECUSADO: 'Recusado',
  NAO_REALIZADO: 'Não realizado',
  REALIZADO: 'Realizado',
  REALIZADO_COM_DIVERGENCIA: 'Realizado com divergência',
  CANCELADO: 'Cancelado',
}

export const TERMINAL_OPERATIONAL_STATUSES = new Set<OperationalStatus>([
  OPERATIONAL_STATUS.RECUSADO,
  OPERATIONAL_STATUS.NAO_REALIZADO,
  OPERATIONAL_STATUS.REALIZADO,
  OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA,
  OPERATIONAL_STATUS.CANCELADO,
])

export const COVERED_OPERATIONAL_STATUSES = new Set<OperationalStatus>([
  OPERATIONAL_STATUS.AGUARDANDO_ACEITE,
  OPERATIONAL_STATUS.CONFIRMADO,
  OPERATIONAL_STATUS.REALIZADO,
  OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA,
])

export const NON_BLOCKING_OPERATIONAL_STATUSES: OperationalStatus[] = [
  OPERATIONAL_STATUS.RECUSADO,
  OPERATIONAL_STATUS.NAO_REALIZADO,
  OPERATIONAL_STATUS.CANCELADO,
]

export const CONFIRMED_OPERATIONAL_STATUSES = new Set<OperationalStatus>([
  OPERATIONAL_STATUS.CONFIRMADO,
  OPERATIONAL_STATUS.REALIZADO,
  OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA,
])

export const COMPLETED_OPERATIONAL_STATUSES = new Set<OperationalStatus>([
  OPERATIONAL_STATUS.REALIZADO,
  OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA,
])

export function normalizeOperationalStatus(
  rawStatus: string | null | undefined,
  acceptanceStatus?: string | null,
): OperationalStatus | null {
  if (!rawStatus) return null

  switch (rawStatus) {
    case OPERATIONAL_STATUS.RASCUNHO:
    case OPERATIONAL_STATUS.AGUARDANDO_ACEITE:
    case OPERATIONAL_STATUS.CONFIRMADO:
    case OPERATIONAL_STATUS.RECUSADO:
    case OPERATIONAL_STATUS.NAO_REALIZADO:
    case OPERATIONAL_STATUS.REALIZADO:
    case OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA:
    case OPERATIONAL_STATUS.CANCELADO:
      return rawStatus
    case 'AGENDADO':
      if (acceptanceStatus === ACCEPTANCE_STATUS.PENDENTE) {
        return OPERATIONAL_STATUS.AGUARDANDO_ACEITE
      }
      if (acceptanceStatus === ACCEPTANCE_STATUS.RECUSADO) {
        return OPERATIONAL_STATUS.RECUSADO
      }
      return OPERATIONAL_STATUS.CONFIRMADO
    default:
      return null
  }
}

export function normalizeAcceptanceStatus(
  rawStatus: string | null | undefined,
): AcceptanceStatusValue | null {
  if (!rawStatus) return null

  switch (rawStatus) {
    case ACCEPTANCE_STATUS.PENDENTE:
    case ACCEPTANCE_STATUS.ACEITO:
    case ACCEPTANCE_STATUS.RECUSADO:
    case ACCEPTANCE_STATUS.EXPIRADO:
      return rawStatus
    default:
      return null
  }
}

export function inferAcceptanceStatusFromOperational(
  status: OperationalStatus,
  currentAcceptanceStatus?: string | null,
): AcceptanceStatusValue | null {
  if (status === OPERATIONAL_STATUS.AGUARDANDO_ACEITE) {
    return ACCEPTANCE_STATUS.PENDENTE
  }
  if (status === OPERATIONAL_STATUS.RECUSADO) {
    return ACCEPTANCE_STATUS.RECUSADO
  }
  if (status === OPERATIONAL_STATUS.CONFIRMADO) {
    return currentAcceptanceStatus === ACCEPTANCE_STATUS.ACEITO
      ? ACCEPTANCE_STATUS.ACEITO
      : null
  }
  if (status === OPERATIONAL_STATUS.REALIZADO || status === OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA) {
    return currentAcceptanceStatus === ACCEPTANCE_STATUS.ACEITO
      ? ACCEPTANCE_STATUS.ACEITO
      : null
  }
  return null
}

export function isCoveredOperationalStatus(
  rawStatus: string | null | undefined,
  acceptanceStatus?: string | null,
) {
  const normalized = normalizeOperationalStatus(rawStatus, acceptanceStatus)
  return normalized ? COVERED_OPERATIONAL_STATUSES.has(normalized) : false
}

export function isConfirmedOperationalStatus(
  rawStatus: string | null | undefined,
  acceptanceStatus?: string | null,
) {
  const normalized = normalizeOperationalStatus(rawStatus, acceptanceStatus)
  return normalized ? CONFIRMED_OPERATIONAL_STATUSES.has(normalized) : false
}

export function isCancelledOperationalStatus(
  rawStatus: string | null | undefined,
  acceptanceStatus?: string | null,
) {
  const normalized = normalizeOperationalStatus(rawStatus, acceptanceStatus)
  return normalized === OPERATIONAL_STATUS.CANCELADO
}

export function resolveOperationalTransition(input: {
  existingStatus: string | null | undefined
  existingAcceptanceStatus?: string | null
  requestedStatus?: string | null
  requestedAcceptanceStatus?: string | null
}) {
  const existingStatus = normalizeOperationalStatus(
    input.existingStatus,
    input.existingAcceptanceStatus,
  ) || OPERATIONAL_STATUS.RASCUNHO

  const requestedAcceptanceStatus =
    input.requestedAcceptanceStatus === undefined
      ? undefined
      : normalizeAcceptanceStatus(input.requestedAcceptanceStatus)

  let nextStatus = input.requestedStatus
    ? normalizeOperationalStatus(input.requestedStatus, requestedAcceptanceStatus || input.existingAcceptanceStatus) || existingStatus
    : existingStatus

  if (requestedAcceptanceStatus === ACCEPTANCE_STATUS.PENDENTE) {
    nextStatus = OPERATIONAL_STATUS.AGUARDANDO_ACEITE
  } else if (requestedAcceptanceStatus === ACCEPTANCE_STATUS.ACEITO && input.requestedStatus === undefined) {
    nextStatus = OPERATIONAL_STATUS.CONFIRMADO
  } else if (requestedAcceptanceStatus === ACCEPTANCE_STATUS.RECUSADO && input.requestedStatus === undefined) {
    nextStatus = OPERATIONAL_STATUS.RECUSADO
  }

  let nextAcceptanceStatus: AcceptanceStatusValue | null
  if (requestedAcceptanceStatus !== undefined) {
    nextAcceptanceStatus = requestedAcceptanceStatus
  } else {
    nextAcceptanceStatus = inferAcceptanceStatusFromOperational(
      nextStatus,
      input.existingAcceptanceStatus,
    )
  }

  if (
    nextStatus === OPERATIONAL_STATUS.RASCUNHO ||
    nextStatus === OPERATIONAL_STATUS.CANCELADO ||
    nextStatus === OPERATIONAL_STATUS.NAO_REALIZADO
  ) {
    nextAcceptanceStatus = null
  }

  if (
    nextStatus === OPERATIONAL_STATUS.CONFIRMADO ||
    nextStatus === OPERATIONAL_STATUS.REALIZADO ||
    nextStatus === OPERATIONAL_STATUS.REALIZADO_COM_DIVERGENCIA
  ) {
    if (requestedAcceptanceStatus === ACCEPTANCE_STATUS.RECUSADO) {
      nextAcceptanceStatus = null
    }
    if (requestedAcceptanceStatus === undefined && input.existingAcceptanceStatus !== ACCEPTANCE_STATUS.ACEITO) {
      nextAcceptanceStatus = null
    }
  }

  return {
    existingStatus,
    nextStatus,
    nextAcceptanceStatus,
    opensInvite:
      nextStatus === OPERATIONAL_STATUS.AGUARDANDO_ACEITE &&
      nextAcceptanceStatus === ACCEPTANCE_STATUS.PENDENTE,
    clearsInviteState:
      nextStatus === OPERATIONAL_STATUS.RASCUNHO ||
      nextStatus === OPERATIONAL_STATUS.CANCELADO ||
      nextStatus === OPERATIONAL_STATUS.NAO_REALIZADO,
  }
}
