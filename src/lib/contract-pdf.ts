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
  addPage(): void
  deletePage?(pageNumber: number): void
  getNumberOfPages?(): number
  internal: {
    pageSize: {
      getWidth(): number
      getHeight(): number
    }
    pages?: Array<Array<string> | undefined>
  }
}

interface RenderContractPdfOptions {
  content: string
}

const MM_TO_PT = 72 / 25.4
const PX_PER_PT = 96 / 72
const PAGE_RENDER_BUFFER_PX = 16
const CONTRACT_MARGINS_PT = {
  top: 16.5 * MM_TO_PT,
  right: 20 * MM_TO_PT,
  bottom: 20 * MM_TO_PT,
  left: 27 * MM_TO_PT,
}

function normalizeTemplateSource(content: string) {
  return content.replace(/\r/g, '').replace(/\u00a0/g, ' ').trim()
}

function extractHtmlParts(content: string) {
  const normalized = normalizeTemplateSource(content)
  const htmlFragment = extractTemplateHtmlFragment(normalized)
  if (!htmlFragment) {
    return {
      styles: '',
      bodyContent: normalized,
    }
  }

  const styleMatches = htmlFragment.match(/<style[\s\S]*?<\/style>/gi) || []
  const styles = styleMatches.join('\n')
  const bodyContent = htmlFragment.replace(/<style[\s\S]*?<\/style>/gi, '').trim()

  return { styles, bodyContent }
}

function splitOnPageBreak(bodyContent: string) {
  return bodyContent
    .split(/<div[^>]*class=["'][^"']*page-break[^"']*["'][^>]*>\s*<\/div>/gi)
    .map((part) => part.trim())
    .filter(Boolean)
}

function pointsToPixels(value: number) {
  return Math.round(value * PX_PER_PT)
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
      const rawSrc = image.getAttribute('src') || image.src
      if (!rawSrc) return

      const isBrandLogo =
        /logo/i.test(image.className || '') ||
        /m[aã]os amigas/i.test(image.getAttribute('alt') || '') ||
        /logomaosamigas|ma-os-amigas/i.test(rawSrc)
      const src = isBrandLogo
        ? new URL('/logo-maos-amigas.png', window.location.origin).toString()
        : rawSrc

      if (!src || src.startsWith('data:')) return

      try {
        const resolved = new URL(src, window.location.href).toString()
        const response = await globalThis.fetch(resolved)
        if (!response.ok) return
        const blob = await response.blob()
        const dataUrl = await blobToDataUrl(blob)
        image.setAttribute('src', dataUrl)
        if (typeof image.decode === 'function') {
          try {
            await image.decode()
          } catch {
            // Ignore decode failures and continue with best effort rendering.
          }
        }
      } catch {
        // Keep original URL if inlining fails.
      }
    })
  )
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

function createContractContainer(styles: string, segmentHtml: string, printableWidthPx: number) {
  const container = document.createElement('div')
  container.style.position = 'fixed'
  container.style.left = '0'
  container.style.top = '0'
  container.style.width = `${printableWidthPx}px`
  container.style.maxWidth = `${printableWidthPx}px`
  container.style.boxSizing = 'border-box'
  container.style.background = '#ffffff'
  container.style.pointerEvents = 'none'
  container.style.zIndex = '2147483647'

  container.innerHTML = `
    <style>
      .contract-pdf-root {
        width: 100%;
        box-sizing: border-box;
        color: #3f3f3f;
        font-family: Arial, Helvetica, sans-serif;
        font-size: 11px;
        line-height: 1.5;
        overflow-wrap: break-word;
        word-break: normal;
        background: #ffffff;
      }
      .contract-pdf-root * {
        box-sizing: border-box;
      }
      .contract-pdf-root p,
      .contract-pdf-root div,
      .contract-pdf-root li {
        overflow-wrap: break-word;
        word-break: normal;
      }
      .contract-pdf-root img,
      .contract-pdf-root svg {
        max-width: 100%;
        height: auto;
      }
      .contract-pdf-root .container {
        width: 100%;
        max-width: 100%;
        box-sizing: border-box;
        padding: 0;
        margin: 0 auto;
      }
      ${styles}
    </style>
    <div class="contract-pdf-root">${segmentHtml}</div>
  `

  container.querySelectorAll('img').forEach((img) => {
    if (!img.getAttribute('crossorigin')) {
      img.setAttribute('crossorigin', 'anonymous')
    }
  })

  return container
}

function expandPageUnits(container: HTMLElement) {
  const units: HTMLElement[] = []
  const children = Array.from(container.children) as HTMLElement[]

  children.forEach((child) => {
    if (child.classList.contains('clause-container')) {
      const clauseChildren = Array.from(child.children) as HTMLElement[]
      if (clauseChildren.length <= 2) {
        units.push(child.cloneNode(true) as HTMLElement)
        return
      }

      const firstUnit = child.cloneNode(false) as HTMLElement
      firstUnit.innerHTML = ''
      firstUnit.appendChild(clauseChildren[0].cloneNode(true))
      firstUnit.appendChild(clauseChildren[1].cloneNode(true))
      units.push(firstUnit)

      for (let index = 2; index < clauseChildren.length; index += 1) {
        const unit = child.cloneNode(false) as HTMLElement
        unit.innerHTML = ''
        unit.appendChild(clauseChildren[index].cloneNode(true))
        units.push(unit)
      }
      return
    }

    units.push(child.cloneNode(true) as HTMLElement)
  })

  return units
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

    doc.deletePage(totalPages)
    totalPages -= 1
  }
}

function isSliceBoundaryBlankRow(
  context: CanvasRenderingContext2D,
  width: number,
  y: number,
  threshold = 0.992
) {
  const { data } = context.getImageData(0, y, width, 1)
  let blankPixels = 0
  const totalPixels = width
  for (let index = 0; index < data.length; index += 4) {
    const r = data[index]
    const g = data[index + 1]
    const b = data[index + 2]
    const a = data[index + 3]
    if (a < 10 || (r > 245 && g > 245 && b > 245)) {
      blankPixels += 1
    }
  }
  return blankPixels / totalPixels >= threshold
}

function findBestSliceHeight(
  context: CanvasRenderingContext2D,
  width: number,
  startY: number,
  maxSliceHeight: number,
  imageHeight: number
) {
  const minimumSliceHeight = Math.max(Math.floor(maxSliceHeight * 0.78), 1)
  const preferredEnd = Math.min(startY + maxSliceHeight, imageHeight)
  const preferredStart = startY + minimumSliceHeight
  const minimumBlankBand = 6

  for (let y = preferredEnd; y >= preferredStart + minimumBlankBand; y -= 1) {
    let foundBlankBand = true
    for (let offset = 0; offset < minimumBlankBand; offset += 1) {
      if (!isSliceBoundaryBlankRow(context, width, y - offset)) {
        foundBlankBand = false
        break
      }
    }

    if (foundBlankBand) {
      const boundary = y - Math.floor(minimumBlankBand / 2)
      return boundary - startY
    }
  }

  return Math.min(maxSliceHeight, imageHeight - startY)
}

async function renderContractSegment(
  doc: PdfDoc,
  styles: string,
  segmentHtml: string,
  pageIndex: number
) {
  if (typeof document === 'undefined' || typeof doc.addImage !== 'function') {
    throw new Error('HTML contract rendering unavailable')
  }

  const { default: html2canvas } = await import('html2canvas')
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const printableWidthPt = pageWidth - CONTRACT_MARGINS_PT.left - CONTRACT_MARGINS_PT.right
  const printableHeightPt = pageHeight - CONTRACT_MARGINS_PT.top - CONTRACT_MARGINS_PT.bottom
  const printableWidthPx = Math.max(pointsToPixels(printableWidthPt), 1)
  const printableHeightPx = Math.max(pointsToPixels(printableHeightPt), 1)
  const container = createContractContainer(styles, segmentHtml, printableWidthPx)
  document.body.appendChild(container)

  try {
    await inlineTemplateImages(container)
    await waitForTemplateImages(container)
    const root = container.querySelector<HTMLElement>('.contract-pdf-root')
    if (!root) throw new Error('Contract PDF root not found')

    const sourceContainer =
      root.children.length === 1 && root.firstElementChild instanceof HTMLElement
        ? root.firstElementChild
        : root

    const measurementHost = document.createElement('div')
    measurementHost.style.position = 'fixed'
    measurementHost.style.left = '0'
    measurementHost.style.top = '0'
    measurementHost.style.width = `${printableWidthPx}px`
    measurementHost.style.maxWidth = `${printableWidthPx}px`
    measurementHost.style.background = '#ffffff'
    measurementHost.style.pointerEvents = 'none'
    measurementHost.style.opacity = '0'
    measurementHost.style.zIndex = '2147483647'
    measurementHost.innerHTML = `
      <style>
        .contract-pdf-root {
          width: 100%;
          box-sizing: border-box;
          color: #3f3f3f;
          font-family: Arial, Helvetica, sans-serif;
          font-size: 11px;
          line-height: 1.5;
          overflow-wrap: break-word;
          word-break: normal;
          background: #ffffff;
          padding-bottom: ${PAGE_RENDER_BUFFER_PX}px;
        }
        .contract-pdf-root * { box-sizing: border-box; }
        .contract-pdf-root img, .contract-pdf-root svg { max-width: 100%; height: auto; }
        .contract-pdf-root .container { width: 100%; max-width: 100%; box-sizing: border-box; padding: 0; margin: 0 auto; }
        ${styles}
      </style>
      <div class="contract-pdf-root"></div>
    `
    document.body.appendChild(measurementHost)

    const measurementRoot = measurementHost.querySelector<HTMLElement>('.contract-pdf-root')
    if (!measurementRoot) {
      throw new Error('Contract PDF measurement root not found')
    }

    const makeShell = () => {
      const shell = sourceContainer.cloneNode(false) as HTMLElement
      shell.innerHTML = ''
      return shell
    }

    const pageShells: HTMLElement[] = []
    const units = expandPageUnits(sourceContainer)

    if (units.length > 0) {
      const measureGroupHeight = (group: HTMLElement[]) => {
        const shell = makeShell()
        group.forEach((unit) => shell.appendChild(unit.cloneNode(true)))
        measurementRoot.replaceChildren(shell)
        return Math.max(
          measurementRoot.scrollHeight,
          measurementRoot.offsetHeight,
          shell.scrollHeight,
          shell.offsetHeight
        )
      }

      const pageGroups: HTMLElement[][] = []
      let currentGroup: HTMLElement[] = []

      for (const unit of units) {
        currentGroup.push(unit.cloneNode(true) as HTMLElement)
        const currentHeight = measureGroupHeight(currentGroup)

        if (currentHeight > printableHeightPx - PAGE_RENDER_BUFFER_PX && currentGroup.length > 1) {
          currentGroup.pop()
          pageGroups.push(currentGroup)
          currentGroup = [unit.cloneNode(true) as HTMLElement]
        }
      }

      if (currentGroup.length > 0) {
        pageGroups.push(currentGroup)
      }

      for (let pageGroupIndex = 0; pageGroupIndex < pageGroups.length - 1; pageGroupIndex += 1) {
        const currentPage = pageGroups[pageGroupIndex]
        const nextPage = pageGroups[pageGroupIndex + 1]

        while (nextPage.length > 0) {
          const candidate = nextPage[0]
          const currentHeight = measureGroupHeight([...currentPage, candidate])
          if (currentHeight <= printableHeightPx - PAGE_RENDER_BUFFER_PX) {
            currentPage.push(nextPage.shift() as HTMLElement)
          } else {
            break
          }
        }
      }

      const compactedGroups = pageGroups.filter((group) => group.length > 0)

      for (const group of compactedGroups) {
        const shell = makeShell()
        group.forEach((unit) => shell.appendChild(unit.cloneNode(true)))
        pageShells.push(shell)
      }
    } else {
      pageShells.push(sourceContainer.cloneNode(true) as HTMLElement)
    }

    for (let shellIndex = 0; shellIndex < pageShells.length; shellIndex += 1) {
      const shell = pageShells[shellIndex]
      measurementRoot.replaceChildren(shell)

      const renderHeight = Math.max(
        measurementRoot.scrollHeight,
        measurementRoot.offsetHeight,
        shell.scrollHeight,
        shell.offsetHeight,
        1
      )

      const rasterized = await html2canvas(measurementRoot, {
        backgroundColor: '#ffffff',
        scale: 2,
        useCORS: true,
        logging: false,
        windowWidth: printableWidthPx,
        width: printableWidthPx,
        height: renderHeight,
      })

      if (pageIndex > 0 || shellIndex > 0) {
        doc.addPage()
      }

      const pdfHeight = (rasterized.height / rasterized.width) * printableWidthPt
      doc.addImage?.(
        rasterized.toDataURL('image/png'),
        'PNG',
        CONTRACT_MARGINS_PT.left,
        CONTRACT_MARGINS_PT.top,
        printableWidthPt,
        pdfHeight,
        undefined,
        'FAST'
      )
    }

    measurementHost.remove()
  } finally {
    container.remove()
  }
}

export async function renderContractPdf(doc: PdfDoc, options: RenderContractPdfOptions) {
  const { styles, bodyContent } = extractHtmlParts(options.content)
  const segments = splitOnPageBreak(bodyContent)

  for (let index = 0; index < segments.length; index += 1) {
    await renderContractSegment(doc, styles, segments[index], index)
  }

  removeTrailingBlankPages(doc)
}
