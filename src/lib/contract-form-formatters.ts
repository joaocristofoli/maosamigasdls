const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const BR_DATE_PATTERN = /^(\d{2})\/(\d{2})\/(\d{4})$/

function digitsOnly(value: string) {
  return value.replace(/\D/g, '')
}

function isValidCalendarDate(day: string, month: string, year: string) {
  const numericDay = Number(day)
  const numericMonth = Number(month)
  const numericYear = Number(year)

  if (
    !Number.isInteger(numericDay) ||
    !Number.isInteger(numericMonth) ||
    !Number.isInteger(numericYear) ||
    numericDay < 1 ||
    numericMonth < 1 ||
    numericMonth > 12 ||
    numericYear < 1000 ||
    numericYear > 9999
  ) {
    return false
  }

  const date = new Date(Date.UTC(numericYear, numericMonth - 1, numericDay))

  return (
    date.getUTCFullYear() === numericYear &&
    date.getUTCMonth() === numericMonth - 1 &&
    date.getUTCDate() === numericDay
  )
}

export function formatContractCpfInput(value: string) {
  const digits = digitsOnly(value).slice(0, 11)

  if (digits.length <= 3) return digits
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`

  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`
}

export function hasCompleteContractCpf(value: string) {
  return digitsOnly(value).length === 11
}

export function formatContractDateInput(value: string) {
  const normalized = value.trim()
  const isoMatch = normalized.match(ISO_DATE_PATTERN)

  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`
  }

  const brMatch = normalized.match(BR_DATE_PATTERN)
  if (brMatch) return normalized

  const digits = digitsOnly(normalized).slice(0, 8)

  if (digits.length <= 2) return digits
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`

  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
}

export function getCurrentContractDateInput() {
  const now = new Date()
  const day = String(now.getDate()).padStart(2, '0')
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const year = String(now.getFullYear())
  return `${day}/${month}/${year}`
}

export function toContractIsoDate(value: string) {
  const normalized = value.trim()
  const isoMatch = normalized.match(ISO_DATE_PATTERN)

  if (isoMatch && isValidCalendarDate(isoMatch[3], isoMatch[2], isoMatch[1])) {
    return normalized
  }

  const formatted = formatContractDateInput(normalized)
  const brMatch = formatted.match(BR_DATE_PATTERN)

  if (!brMatch) return ''

  const [, day, month, year] = brMatch
  if (!isValidCalendarDate(day, month, year)) return ''

  return `${year}-${month}-${day}`
}

export function formatContractLocationInput(value: string) {
  const normalized = value
    .replace(/\s+/g, ' ')
    .replace(/\s*\/\s*/g, '/')
    .trimStart()

  const separatorIndex = normalized.indexOf('/')
  if (separatorIndex === -1) return normalized

  const city = normalized.slice(0, separatorIndex)
  const uf = normalized
    .slice(separatorIndex + 1)
    .replace(/[^a-zA-Z]/g, '')
    .slice(0, 2)
    .toUpperCase()

  return `${city}/${uf}`
}
