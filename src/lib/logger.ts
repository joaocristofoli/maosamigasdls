import pino from 'pino'

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  transport:
    process.env.NODE_ENV === 'development'
      ? { target: 'pino-pretty', options: { colorize: true } }
      : undefined, // JSON em produção
  base: {
    service: 'homecare-api',
    env: process.env.NODE_ENV,
  },
})

/**
 * Cria um logger com contexto de request (para rastreamento).
 */
export function createRequestLogger(requestId: string, path: string) {
  return logger.child({ requestId, path })
}
