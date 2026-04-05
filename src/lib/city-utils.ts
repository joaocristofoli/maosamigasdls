import BR_CITIES from '@/data/br-cities.json'
import {
  compareCityLabelsLoosely,
  formatCityLabel as formatCityLabelBase,
  formatPatientCityLabel as formatPatientCityLabelBase,
  normalizeCityText as normalizeCityTextBase,
  parseCityLabelParts,
} from '@/lib/city-format'

export interface CityOption {
  cityName: string
  stateCode: string
  stateName: string
  label: string
  normalizedLabel: string
}

const CITY_OPTIONS = BR_CITIES as CityOption[]
const BRAZIL_STATE_CODES = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
  'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
  'SP', 'SE', 'TO',
])

const cityByNormalizedLabel = new Map<string, CityOption>(
  CITY_OPTIONS.map((option) => [option.normalizedLabel, option])
)

const cityByNormalizedNameAndState = new Map<string, CityOption>(
  CITY_OPTIONS.map((option) => [
    `${normalizeCityText(option.cityName)}|${option.stateCode}`,
    option,
  ])
)

const citiesByNormalizedName = new Map<string, CityOption[]>()
for (const option of CITY_OPTIONS) {
  const key = normalizeCityText(option.cityName)
  const list = citiesByNormalizedName.get(key) || []
  list.push(option)
  citiesByNormalizedName.set(key, list)
}

export function getAllCityOptions() {
  return CITY_OPTIONS
}

export function normalizeCityText(value?: string | null) {
  return normalizeCityTextBase(value)
}

export function isValidStateCode(value?: string | null) {
  return BRAZIL_STATE_CODES.has((value || '').trim().toUpperCase())
}

export function formatCityLabel(cityName: string, stateCode: string) {
  return formatCityLabelBase(cityName, stateCode)
}

export function getCityOptionByLabel(label?: string | null) {
  if (!label) return null
  return cityByNormalizedLabel.get(normalizeCityText(label)) || null
}

export function getCityOptionByParts(cityName?: string | null, stateCode?: string | null) {
  if (!cityName || !stateCode) return null
  return cityByNormalizedNameAndState.get(
    `${normalizeCityText(cityName)}|${stateCode.trim().toUpperCase()}`
  ) || null
}

function extractCandidateParts(value: string) {
  const trimmed = value.trim()
  if (!trimmed) return null

  const dashMatch = trimmed.match(/^(.*?)[\s/-]+([A-Za-z]{2})$/)
  if (dashMatch) {
    return {
      cityName: dashMatch[1].trim(),
      stateCode: dashMatch[2].trim().toUpperCase(),
    }
  }

  return {
    cityName: trimmed,
    stateCode: null,
  }
}

export function canonicalizeCityLabel(
  rawValue?: string | null,
  stateCodeHint?: string | null
): CityOption | null {
  if (!rawValue) return null

  const exact = getCityOptionByLabel(rawValue)
  if (exact) return exact

  const directParts = parseCityLabelParts(rawValue)
  const parts = directParts || extractCandidateParts(rawValue)
  if (!parts) return null

  const stateCode = (stateCodeHint || parts.stateCode || '').trim().toUpperCase()
  if (stateCode) {
    return getCityOptionByParts(parts.cityName, stateCode)
  }

  const byName = citiesByNormalizedName.get(normalizeCityText(parts.cityName)) || []
  if (byName.length === 1) {
    return byName[0]
  }

  return null
}

export function isValidCityLabel(value?: string | null) {
  return Boolean(canonicalizeCityLabel(value))
}

export function parseCityLabel(label?: string | null) {
  const option = canonicalizeCityLabel(label)
  if (!option) return null
  return {
    cityName: option.cityName,
    stateCode: option.stateCode,
    stateName: option.stateName,
    label: option.label,
  }
}

export function formatPatientCityLabel(city?: string | null, state?: string | null) {
  const option = canonicalizeCityLabel(
    city && state ? formatCityLabel(city, state) : city,
    state
  )
  if (option) return option.label
  return formatPatientCityLabelBase(city, state)
}

export function compareCityLabels(left?: string | null, right?: string | null) {
  const leftOption = canonicalizeCityLabel(left)
  const rightOption = canonicalizeCityLabel(right)

  if (leftOption && rightOption) {
    return leftOption.label === rightOption.label
  }

  return compareCityLabelsLoosely(left, right)
}

export function searchCityOptions(query: string, limit = 20) {
  const normalizedQuery = normalizeCityText(query)
  if (!normalizedQuery) return CITY_OPTIONS.slice(0, limit)

  const startsWithLabel = CITY_OPTIONS.filter((option) =>
    option.normalizedLabel.startsWith(normalizedQuery)
  )

  const startsWithCity = CITY_OPTIONS.filter((option) =>
    normalizeCityText(option.cityName).startsWith(normalizedQuery) &&
    !startsWithLabel.includes(option)
  )

  const contains = CITY_OPTIONS.filter((option) =>
    option.normalizedLabel.includes(normalizedQuery) &&
    !startsWithLabel.includes(option) &&
    !startsWithCity.includes(option)
  )

  return [...startsWithLabel, ...startsWithCity, ...contains].slice(0, limit)
}

export function parseAssignedCityValues(raw?: string[] | string | null) {
  const values = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : []

  const seen = new Set<string>()
  const result: string[] = []

  for (const item of values) {
    const option = canonicalizeCityLabel(item)
    if (!option) continue
    if (seen.has(option.label)) continue
    seen.add(option.label)
    result.push(option.label)
  }

  return result
}
