function normalizeTemplateSource(content: string) {
  return content.replace(/\r/g, '').replace(/\u00a0/g, ' ').trim()
}

function looksLikeHtmlTemplate(content: string) {
  return /^\s*</.test(content) && /<\/?[a-z][\s\S]*>/i.test(content)
}

export function extractTemplateHtmlFragment(content: string) {
  const normalized = normalizeTemplateSource(content)
  if (!normalized || !looksLikeHtmlTemplate(normalized)) return null

  const withoutDoctype = normalized.replace(/<!DOCTYPE[^>]*>/gi, '').trim()
  const headMatch = withoutDoctype.match(/<head[^>]*>([\s\S]*?)<\/head>/i)
  const bodyMatch = withoutDoctype.match(/<body[^>]*>([\s\S]*?)<\/body>/i)

  const styles = headMatch
    ? (headMatch[1].match(/<style[\s\S]*?<\/style>/gi) || []).join('\n')
    : ''

  const bodyContent = (bodyMatch ? bodyMatch[1] : withoutDoctype)
    .replace(/<\/?(html|head|body)[^>]*>/gi, '')
    .replace(/<meta[^>]*>/gi, '')
    .replace(/<title[^>]*>[\s\S]*?<\/title>/gi, '')
    .trim()

  return `${styles}${styles && bodyContent ? '\n' : ''}${bodyContent}`.trim()
}
