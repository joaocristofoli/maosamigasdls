import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAuth } from '@/lib/api-utils'
import {
  professionalDocumentKinds,
  persistProfessionalDocument,
  removeProfessionalDocument,
} from '@/lib/professional-documents'

function mapDocumentResponse(doc: any, professionalId: number) {
  return {
    ...doc,
    downloadUrl: `/api/professionals/${professionalId}/documents/${doc.id}`,
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const idRaw = Number(params.id)

  if (isNaN(idRaw) || !Number.isInteger(idRaw) || idRaw <= 0) {
    return NextResponse.json({ error: 'ID invalido' }, { status: 400 })
  }

  try {
    const documents = await prisma.professionalDocument.findMany({
      where: { professionalId: idRaw },
      orderBy: [{ kind: 'asc' }, { createdAt: 'desc' }],
    })

    return NextResponse.json(documents.map((e) => mapDocumentResponse(e, idRaw)))
  } catch (error) {
    console.error('Erro ao buscar documentos do profissional:', error)
    return NextResponse.json(
      { error: 'Erro ao buscar documentos do profissional' },
      { status: 500 }
    )
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth({ role: 'ADMIN' })
  if ('error' in auth) return auth.error

  const params = await context.params
  const idRaw = Number(params.id)

  if (isNaN(idRaw) || !Number.isInteger(idRaw) || idRaw <= 0) {
    return NextResponse.json({ error: 'ID invalido' }, { status: 400 })
  }

  try {
    const professional = await prisma.professional.findUnique({
      where: { id: idRaw },
    })

    if (!professional) {
      return NextResponse.json({ error: 'Profissional nao encontrado' }, { status: 404 })
    }

    const formData = await request.formData()
    const kind = String(formData.get('kind') || '')
    const description = String(formData.get('description') || '')
    const file = formData.get('file')

    const isValidKind = professionalDocumentKinds.some((k) => k.value === kind)
    if (!isValidKind) {
      return NextResponse.json({ error: 'Tipo de documento invalido' }, { status: 400 })
    }

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: 'Arquivo e obrigatorio' }, { status: 400 })
    }

    const savedDoc = await persistProfessionalDocument(idRaw, file)

    if (kind === 'PROFILE_PHOTO') {
      const existingPhotos = await prisma.professionalDocument.findMany({
        where: { professionalId: idRaw, kind: 'PROFILE_PHOTO' },
      })
      for (const photo of existingPhotos) {
        await removeProfessionalDocument(photo.storagePath)
      }
      await prisma.professionalDocument.deleteMany({
        where: { professionalId: idRaw, kind: 'PROFILE_PHOTO' },
      })
    }

    const documentRecord = await prisma.professionalDocument.create({
      data: {
        professionalId: idRaw,
        kind,
        originalName: savedDoc.originalName,
        storagePath: savedDoc.storagePath,
        mimeType: savedDoc.mimeType,
        sizeBytes: savedDoc.sizeBytes,
        description: description || null,
      },
    })

    return NextResponse.json(mapDocumentResponse(documentRecord, idRaw), { status: 201 })
  } catch (error) {
    console.error('Erro ao enviar documento do profissional:', error)
    return NextResponse.json(
      { error: 'Erro ao enviar documento do profissional' },
      { status: 500 }
    )
  }
}
