import { extractTemplateHtmlFragment } from '@/lib/template-html'

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

export function renderMarkdownPreview(markdown: string) {
  const htmlFragment = extractTemplateHtmlFragment(markdown)
  if (htmlFragment) return htmlFragment

  const escaped = escapeHtml(markdown)

  const withHeadings = escaped
    .replace(/^### (.*)$/gm, '<h3>$1</h3>')
    .replace(/^## (.*)$/gm, '<h2>$1</h2>')
    .replace(/^# (.*)$/gm, '<h1>$1</h1>')

  const withInline = withHeadings
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`(.+?)`/g, '<code>$1</code>')

  const lines = withInline.split('\n')
  const rendered: string[] = []
  let inList = false

  for (const line of lines) {
    if (line.startsWith('- ')) {
      if (!inList) {
        rendered.push('<ul>')
        inList = true
      }
      rendered.push(`<li>${line.slice(2)}</li>`)
      continue
    }

    if (inList) {
      rendered.push('</ul>')
      inList = false
    }

    if (!line.trim()) {
      rendered.push('<br />')
      continue
    }

    if (/^<h[1-3]>/.test(line)) {
      rendered.push(line)
      continue
    }

    rendered.push(`<p>${line}</p>`)
  }

  if (inList) {
    rendered.push('</ul>')
  }

  return rendered.join('')
}
