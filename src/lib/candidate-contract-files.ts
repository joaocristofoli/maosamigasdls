import { mkdir, readFile, rm, stat, writeFile, copyFile } from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'

export function getCandidateContractStorageRoot() {
  return path.join(process.cwd(), 'storage', 'candidate-contracts')
}

function buildCandidateContractDirectory(candidateId: number, contractId: number) {
  return path.join(getCandidateContractStorageRoot(), String(candidateId), String(contractId))
}

export async function persistCandidateContractSignedFile(
  candidateId: number,
  contractId: number,
  file: File
) {
  const root = buildCandidateContractDirectory(candidateId, contractId)
  await mkdir(root, { recursive: true })

  const ext = path.extname(file.name || '')
  const safeName = `signed-${Date.now()}-${crypto.randomUUID()}${ext}`
  const storagePath = path.join(root, safeName)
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

export async function readCandidateContractSignedFile(storagePath: string) {
  const fileBuffer = await readFile(storagePath)
  const fileStat = await stat(storagePath)
  return {
    buffer: fileBuffer,
    size: fileStat.size,
  }
}

export async function removeCandidateContractSignedFile(storagePath: string) {
  await rm(storagePath, { force: true })
}

export async function copyCandidateContractSignedFileToPath(
  sourcePath: string,
  destinationPath: string
) {
  await mkdir(path.dirname(destinationPath), { recursive: true })
  await copyFile(sourcePath, destinationPath)
}
