const PLACEHOLDER_ENV_VALUES = new Set([
  '',
  'TROCAR_ANTES_DE_DEPLOY',
  'GERAR_COM_OPENSSL',
])

export function getConfiguredEnv(name: string): string | undefined {
  const value = process.env[name]
  if (typeof value !== 'string') {
    return undefined
  }

  const normalized = value.trim()
  if (PLACEHOLDER_ENV_VALUES.has(normalized)) {
    return undefined
  }

  return normalized
}

export function isEnvConfigured(name: string): boolean {
  return getConfiguredEnv(name) !== undefined
}

export function getMissingEnvNames(names: string[]): string[] {
  return names.filter((name) => !isEnvConfigured(name))
}
