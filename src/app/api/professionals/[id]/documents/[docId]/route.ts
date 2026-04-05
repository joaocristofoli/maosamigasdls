import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth } from '@/lib/api-utils'
import {
  readProfessionalDocument,
  removeProfessionalDocument,
} from '@/lib/professional-documents'

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string; docId: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const professionalIdRaw = Number(params.id)
  const docIdRaw = Number(params.docId)

  if (
    isNaN(professionalIdRaw) ||
    !Number.isInteger(professionalIdRaw) ||
    professionalIdRaw <= 0 ||
    isNaN(docIdRaw) ||
    !Number.isInteger(docIdRaw) ||
    docIdRaw <= 0
  ) {
    return NextResponse.json({ error: 'ID invalido' }, { status: 400 })
  }

  try {
    const documentRecord = await prisma.professionalDocument.findFirst({
      where: {
        id: docIdRaw,
        professionalId: professionalIdRaw,
      },
    })

    if (!documentRecord) {
      return NextResponse.json({ error: 'Documento nao encontrado' }, { status: 404 })
    }

    const fileData = await readProfessionalDocument(documentRecord.storagePath)
    const disposition =
      documentRecord.kind === 'PROFILE_PHOTO'
        ? `inline; filename="${documentRecord.originalName}"`
        : `attachment; filename="${documentRecord.originalName}"`

    return new NextResponse(fileData.buffer, {
      status: 200,
      headers: {
        'Content-Type': documentRecord.mimeType,
        'Content-Length': String(fileData.size),
        'Content-Disposition': disposition,
      },
    })
  } catch (error) {
    console.error('Erro ao baixar documento do profissional:', error)
    return NextResponse.json(
      { error: 'Erro ao baixar documento do profissional' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string; docId: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const professionalIdRaw = Number(params.id)
  const docIdRaw = Number(params.docId)

  if (
    isNaN(professionalIdRaw) ||
    !Number.isInteger(professionalIdRaw) ||
    professionalIdRaw <= 0 ||
    isNaN(docIdRaw) ||
    !Number.isInteger(docIdRaw) ||
    docIdRaw <= 0
  ) {
    return NextResponse.json({ error: 'ID invalido' }, { status: 400 })
  }

  try {
    const documentRecord = await prisma.professionalDocument.findFirst({
      where: {
        id: docIdRaw,
        professionalId: professionalIdRaw,
      },
    })

    if (!documentRecord) {
      return NextResponse.json({ error: 'Documento nao encontrado' }, { status: 404 })
    }

    await removeProfessionalDocument(documentRecord.storagePath)
    await prisma.professionalDocument.delete({
      where: { id: documentRecord.id },
    })

    return NextResponse.json({ message: 'Documento excluido com sucesso' })
  } catch (error) {
    console.error('Erro ao excluir documento do profissional:', error)
    return NextResponse.json(
      { error: 'Erro ao excluir documento do profissional' },
      { status: 500 }
    )
  }
}
