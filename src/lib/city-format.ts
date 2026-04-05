export function normalizeCityText(value?: string | null) {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
}

function titleCaseCityName(value: string) {
  return value
    .trim()
    .split(/\s+/)
    .map((word) => {
      const lowered = word.toLowerCase()
      if (['da', 'das', 'de', 'do', 'dos', 'e'].includes(lowered)) {
        return lowered
      }
      return lowered.charAt(0).toUpperCase() + lowered.slice(1)
    })
    .join(' ')
}

export function formatCityLabel(cityName: string, stateCode: string) {
  return `${titleCaseCityName(cityName)} - ${stateCode.trim().toUpperCase()}`
}

export function parseCityLabelParts(label?: string | null) {
  if (!label) return null

  const match = label.trim().match(/^(.*)\s-\s([A-Za-z]{2})$/)
  if (!match) return null

  return {
    cityName: titleCaseCityName(match[1].trim()),
    stateCode: match[2].trim().toUpperCase(),
    label: formatCityLabel(match[1].trim(), match[2].trim().toUpperCase()),
  }
}

export function formatPatientCityLabel(city?: string | null, state?: string | null) {
  if (city && state) return formatCityLabel(city, state)
  return city || ''
}

export function compareCityLabelsLoosely(left?: string | null, right?: string | null) {
  return normalizeCityText(left) === normalizeCityText(right)
}
