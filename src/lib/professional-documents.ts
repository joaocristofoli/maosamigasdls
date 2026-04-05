import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'

export const professionalDocumentKinds = [
  { value: 'PROFILE_PHOTO', label: 'Foto de perfil' },
  { value: 'FORMATION_DOCUMENT', label: 'Documento de formação' },
  { value: 'SIGNED_CONTRACT', label: 'Contrato assinado' },
  { value: 'GENERAL_DOCUMENT', label: 'Documento livre' },
] as const

export type ProfessionalDocumentKind = (typeof professionalDocumentKinds)[number]['value']

export function getProfessionalDocumentStorageRoot() {
  return path.join(process.cwd(), 'storage', 'professionals')
}

export function buildProfessionalDocumentPath(professionalId: number, fileName: string) {
  return path.join(getProfessionalDocumentStorageRoot(), String(professionalId), fileName)
}

export async function persistProfessionalDocument(
  professionalId: number,
  file: File
) {
  const root = path.join(getProfessionalDocumentStorageRoot(), String(professionalId))
  await mkdir(root, { recursive: true })

  const ext = path.extname(file.name || '')
  const safeName = `${Date.now()}-${crypto.randomUUID()}${ext}`
  const storagePath = buildProfessionalDocumentPath(professionalId, safeName)
  const arrayBuffer = await file.arrayBuffer()
  const buffer = Buffer.from(arrayBuffer)

  await writeFile(storagePath, buffer)

  return {
    storagePath,
    originalName: file.name,
    mimeType: file.type || 'application/octet-stream',
    sizeBytes: buffer.byteLength,
  }
}

export async function persistProfessionalDocumentFromBuffer(input: {
  professionalId: number
  originalName: string
  mimeType?: string | null
  buffer: Buffer
}) {
  const root = path.join(getProfessionalDocumentStorageRoot(), String(input.professionalId))
  await mkdir(root, { recursive: true })

  const ext = path.extname(input.originalName || '')
  const safeName = `${Date.now()}-${crypto.randomUUID()}${ext}`
  const storagePath = buildProfessionalDocumentPath(input.professionalId, safeName)

  await writeFile(storagePath, input.buffer)

  return {
    storagePath,
    originalName: input.originalName,
    mimeType: input.mimeType || 'application/octet-stream',
    sizeBytes: input.buffer.byteLength,
  }
}

export async function readProfessionalDocument(storagePath: string) {
  const fileBuffer = await readFile(storagePath)
  const fileStat = await stat(storagePath)
  return {
    buffer: fileBuffer,
    size: fileStat.size,
  }
}

export async function removeProfessionalDocument(storagePath: string) {
  await rm(storagePath, { force: true })
}
