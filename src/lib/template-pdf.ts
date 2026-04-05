import { extractTemplateHtmlFragment } from '@/lib/template-html'

type PdfDoc = {
  addImage?: (
    imageData: string,
    format: string,
    x: number,
    y: number,
    width: number,
    height: number,
    alias?: string,
    compression?: string
  ) => void
  html?: (source: HTMLElement, options: Record<string, unknown>) => void
  internal: {
    pageSize: {
      getWidth(): number
      getHeight(): number
    }
    pages?: Array<Array<string> | undefined>
  }
  setFontSize(size: number): void
  setFont(fontName: string, fontStyle?: string): void
  splitTextToSize(text: string, maxWidth: number): string[]
  text(text: string | string[], x: number, y: number, options?: Record<string, unknown>): void
  addPage(): void
  getNumberOfPages?(): number
  deletePage?(pageNumber: number): void
}

interface RenderTemplatePdfOptions {
  content: string
}

const A4_MARGIN_PT = 20
const A4_PRINT_MARGIN_PT = 18
const SPACER_HTML = '<div class="template-pdf-spacer"></div>'
const PX_PER_PT = 96 / 72
const A4_CSS_PAGE_WIDTH_PX = 794

function stripInlineMarkdown(value: string) {
  return value
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/`(.+?)`/g, '$1')
    .replace(/<[^>]+>/g, '')
}

function renderMarkdownWithEmbeddedHtml(markdown: string) {
  const htmlFragment = extractTemplateHtmlFragment(markdown)
  if (htmlFragment) return htmlFragment

  const normalized = markdown.replace(/\r/g, '').replace(/\u00a0/g, ' ').trim()

  const withHeadings = normalized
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

  const closeList = () => {
    if (!inList) return
    rendered.push('</ul>')
    inList = false
  }

  const pushSpacer = () => {
    if (rendered.length === 0) return
    if (rendered[rendered.length - 1] === SPACER_HTML) return
    rendered.push(SPACER_HTML)
  }

  for (const line of lines) {
    const trimmed = line.trim()

    if (trimmed.startsWith('- ')) {
      if (!inList) {
        rendered.push('<ul>')
        inList = true
      }
      rendered.push(`<li>${trimmed.slice(2)}</li>`)
      continue
    }

    closeList()

    if (!trimmed) {
      pushSpacer()
      continue
    }

    if (/^<\/?(h[1-6]|p|div|span|section|article|header|footer|table|thead|tbody|tr|td|th|ul|ol|li|blockquote|img|svg|style|hr|br|pre|code)\b/i.test(trimmed)) {
      rendered.push(line)
      continue
    }

    rendered.push(`<p>${line}</p>`)
  }

  closeList()
  while (rendered[rendered.length - 1] === SPACER_HTML) rendered.pop()
  return rendered.join('')
}

function pointsToPixels(value: number) {
  return Math.round(value * PX_PER_PT)
}

function createTemplateContainer(content: string, contentWidthPx: number) {
  const container = document.createElement('div')
  container.style.position = 'fixed'
  container.style.left = '0'
  container.style.top = '0'
  container.style.width = `${contentWidthPx}px`
  container.style.maxWidth = `${contentWidthPx}px`
  container.style.boxSizing = 'border-box'
  container.style.background = '#ffffff'
  container.style.pointerEvents = 'none'
  container.style.zIndex = '2147483647'
  container.innerHTML = `
    <style>
      .template-pdf-stage {
        width: 100%;
        box-sizing: border-box;
        overflow: hidden;
        background: #ffffff;
      }
      .template-pdf-root {
        width: 100%;
        box-sizing: border-box;
        overflow-wrap: break-word;
        word-break: break-word;
        color: #3f3f3f;
        font-family: Arial, Helvetica, sans-serif;
        font-size: 12px;
        line-height: 1.5;
      }
      .template-pdf-root h1,
      .template-pdf-root h2,
      .template-pdf-root h3,
      .template-pdf-root p,
      .template-pdf-root ul,
      .template-pdf-root ol,
      .template-pdf-root table,
      .template-pdf-root blockquote,
      .template-pdf-root pre {
        margin: 0 0 12px 0;
      }
      .template-pdf-root h1,
      .template-pdf-root h2,
      .template-pdf-root h3 {
        color: #12b7b0;
      }
      .template-pdf-root h1 { font-size: 28px; }
      .template-pdf-root h2 { font-size: 22px; }
      .template-pdf-root h3 { font-size: 18px; }
      .template-pdf-root ul,
      .template-pdf-root ol { padding-left: 20px; }
      .template-pdf-root code,
      .template-pdf-root pre {
        font-family: 'Courier New', monospace;
      }
      .template-pdf-root table {
        width: 100%;
        border-collapse: collapse;
      }
      .template-pdf-root th,
      .template-pdf-root td {
        border: 1px solid #dddddd;
        padding: 6px 8px;
        text-align: left;
        overflow-wrap: break-word;
        word-break: break-word;
      }
      .template-pdf-root th {
        background: #f3f3f3;
      }
      .template-pdf-root img,
      .template-pdf-root svg {
        max-width: 100%;
        height: auto;
      }
      .template-pdf-spacer {
        height: 12px;
      }
    </style>
    <div class="template-pdf-stage">
      <div class="template-pdf-root">${renderMarkdownWithEmbeddedHtml(content)}</div>
    </div>
  `

  container.querySelectorAll('img').forEach((img) => {
    if (!img.getAttribute('crossorigin')) {
      img.setAttribute('crossorigin', 'anonymous')
    }
  })

  return container
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error)
    reader.onload = () => resolve(String(reader.result || ''))
    reader.readAsDataURL(blob)
  })
}

async function inlineTemplateImages(container: HTMLElement) {
  const images = Array.from(container.querySelectorAll('img'))
  if (images.length === 0) return

  await Promise.all(
    images.map(async (image) => {
      const src = image.getAttribute('src') || image.src
      if (!src || src.startsWith('data:')) return

      try {
        const resolved = new URL(src, window.location.href).toString()
        const response = await globalThis.fetch(resolved)
        if (!response.ok) return
        const blob = await response.blob()
        const dataUrl = await blobToDataUrl(blob)
        image.setAttribute('src', dataUrl)
      } catch {
        // Keep the original URL if inlining fails.
      }
    })
  )
}

function fitTemplateToSinglePage(
  container: HTMLElement,
  printableWidthPx: number,
  printableHeightPx: number
) {
  const stage = container.querySelector<HTMLElement>('.template-pdf-stage')
  const root = container.querySelector<HTMLElement>('.template-pdf-root')

  if (!stage || !root) return

  const rawWidth = Math.ceil(root.scrollWidth)
  const rawHeight = Math.ceil(root.scrollHeight)
  if (!rawWidth || !rawHeight) return

  const scale = Math.min(
    printableWidthPx / rawWidth,
    printableHeightPx / rawHeight,
    1
  )

  if (scale >= 0.999) {
    stage.style.height = `${rawHeight}px`
    return
  }

  root.style.transform = `scale(${scale})`
  root.style.transformOrigin = 'top left'
  stage.style.height = `${Math.ceil(rawHeight * scale)}px`
}

async function waitForTemplateImages(container: HTMLElement) {
  const images = Array.from(container.querySelectorAll('img'))
  if (images.length === 0) return

  await Promise.all(
    images.map(
      (image) =>
        new Promise<void>((resolve) => {
          const done = () => resolve()

          if (image.complete) {
            resolve()
            return
          }

          image.addEventListener('load', done, { once: true })
          image.addEventListener('error', done, { once: true })
        })
    )
  )
}

function removeTrailingBlankPages(doc: PdfDoc) {
  if (typeof doc.deletePage !== 'function') return
  const pages = doc.internal.pages
  if (!Array.isArray(pages)) return

  let totalPages = typeof doc.getNumberOfPages === 'function'
    ? doc.getNumberOfPages()
    : pages.length - 1

  while (totalPages > 1) {
    const commands = pages[totalPages]
    if (!Array.isArray(commands)) break

    const stream = commands
      .map((cmd) => (typeof cmd === 'string' ? cmd : ''))
      .join('\n')
      .trim()

    if (!stream) {
      doc.deletePage(totalPages)
      totalPages -= 1
      continue
    }

    const hasTextOrImage = /\bBT\b|\bTj\b|\bTJ\b|\/[A-Za-z0-9]+\s+Do\b/.test(stream)
    if (hasTextOrImage) break

    // Artifact page from html renderer: graphics/background without text or images.
    doc.deletePage(totalPages)
    totalPages -= 1
  }
}

function applyPageBreak(doc: PdfDoc, y: number, neededHeight: number, pageHeight: number, margin: number) {
  if (y + neededHeight <= pageHeight - margin) {
    return y
  }

  doc.addPage()
  return margin
}

function renderPlainTextTemplatePdf(doc: PdfDoc, content: string) {
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const margin = A4_MARGIN_PT
  const maxWidth = pageWidth - margin * 2

  let y = margin
  const lines = content.replace(/\r/g, '').split('\n')

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()

    if (!trimmed) {
      y = applyPageBreak(doc, y, 4, pageHeight, margin)
      y += 4
      continue
    }

    let text = stripInlineMarkdown(trimmed)
    let fontSize = 10
    let fontStyle = 'normal'
    let indent = 0

    if (text.startsWith('### ')) {
      text = text.slice(4)
      fontSize = 11
      fontStyle = 'bold'
    } else if (text.startsWith('## ')) {
      text = text.slice(3)
      fontSize = 12
      fontStyle = 'bold'
    } else if (text.startsWith('# ')) {
      text = text.slice(2)
      fontSize = 14
      fontStyle = 'bold'
    } else if (text.startsWith('- ')) {
      text = `- ${text.slice(2)}`
      indent = 4
    }

    const lineHeight = fontSize >= 14 ? 7 : fontSize >= 12 ? 6 : 5
    const wrapped = doc.splitTextToSize(text, maxWidth - indent)
    y = applyPageBreak(doc, y, wrapped.length * lineHeight + 2, pageHeight, margin)

    doc.setFont('helvetica', fontStyle)
    doc.setFontSize(fontSize)
    doc.text(wrapped, margin + indent, y)
    y += wrapped.length * lineHeight + 2
  }

  doc.setFont('helvetica', 'normal')
}

async function renderHtmlTemplatePdf(doc: PdfDoc, content: string) {
  if (typeof document === 'undefined' || typeof doc.addImage !== 'function') {
    throw new Error('HTML rendering unavailable')
  }

  const { default: html2canvas } = await import('html2canvas')

  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const targetWidth = pageWidth - A4_PRINT_MARGIN_PT * 2
  const x = A4_PRINT_MARGIN_PT
  const y = A4_PRINT_MARGIN_PT
  const pageWidthPx = pointsToPixels(pageWidth)
  const pageHeightPx = pointsToPixels(pageHeight)
  const pagePaddingPx = pointsToPixels(A4_PRINT_MARGIN_PT)
  const printableWidthPx = Math.max(pageWidthPx - pagePaddingPx * 2, 1)
  const printableHeightPx = Math.max(pageHeightPx - pagePaddingPx * 2, 1)
  const container = createTemplateContainer(content, printableWidthPx)
  document.body.appendChild(container)

  try {
    await inlineTemplateImages(container)
    await waitForTemplateImages(container)
    const stage = container.querySelector<HTMLElement>('.template-pdf-stage')
    if (!stage) {
      throw new Error('Template PDF stage not found')
    }

    fitTemplateToSinglePage(container, printableWidthPx, printableHeightPx)

    const rasterized = await html2canvas(stage, {
      backgroundColor: '#ffffff',
      scale: 2,
      useCORS: true,
      logging: false,
      windowWidth: printableWidthPx,
      width: printableWidthPx,
      height: Math.max(stage.scrollHeight, stage.offsetHeight, 1),
    })

    const pdfWidth = targetWidth
    const pdfHeight = (rasterized.height / rasterized.width) * pdfWidth

    doc.addImage(
      rasterized.toDataURL('image/png'),
      'PNG',
      x,
      y,
      pdfWidth,
      pdfHeight,
      undefined,
      'FAST'
    )
  } finally {
    removeTrailingBlankPages(doc)
    container.remove()
  }
}

export async function renderTemplatePdf(doc: PdfDoc, options: RenderTemplatePdfOptions) {
  try {
    await renderHtmlTemplatePdf(doc, options.content)
  } catch (error) {
    console.error('Erro ao renderizar PDF HTML do template, usando fallback em texto:', error)
    renderPlainTextTemplatePdf(doc, options.content)
  }
}
