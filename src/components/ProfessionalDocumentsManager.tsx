'use client'

import Image from 'next/image'
import { Download, Loader2, Trash2, Upload } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { fetchFormData, fetchJson, fetchMutation } from '@/lib/api'

interface ProfessionalDocument {
  id: number
  kind: 'PROFILE_PHOTO' | 'FORMATION_DOCUMENT' | 'SIGNED_CONTRACT' | 'GENERAL_DOCUMENT'
  originalName: string
  mimeType: string
  sizeBytes: number
  description: string | null
  createdAt: string
  downloadUrl: string
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

interface UploadState {
  file: File | null
  description: string
}

interface ProfessionalDocumentsManagerProps {
  professionalId: string
}

export default function ProfessionalDocumentsManager({
  professionalId,
}: ProfessionalDocumentsManagerProps) {
  const [documents, setDocuments] = useState<ProfessionalDocument[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [uploadingKind, setUploadingKind] = useState<string | null>(null)
  const [uploadState, setUploadState] = useState<Record<string, UploadState>>({
    PROFILE_PHOTO: { file: null, description: '' },
    FORMATION_DOCUMENT: { file: null, description: '' },
    GENERAL_DOCUMENT: { file: null, description: '' },
  })

  const fetchDocuments = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await fetchJson<ProfessionalDocument[]>(`/api/professionals/${professionalId}/documents`)
      setDocuments(data)
    } catch (err: any) {
      setError(err.message || 'Erro ao carregar documentos')
    } finally {
      setLoading(false)
    }
  }, [professionalId])

  useEffect(() => {
    fetchDocuments()
  }, [fetchDocuments])

  const profilePhoto = useMemo(
    () => documents.find((document) => document.kind === 'PROFILE_PHOTO') || null,
    [documents]
  )

  const groupedDocuments = useMemo(() => ({
    FORMATION_DOCUMENT: documents.filter((document) => document.kind === 'FORMATION_DOCUMENT'),
    SIGNED_CONTRACT: documents.filter((document) => document.kind === 'SIGNED_CONTRACT'),
    GENERAL_DOCUMENT: documents.filter((document) => document.kind === 'GENERAL_DOCUMENT'),
  }), [documents])

  async function handleUpload(kind: keyof typeof uploadState) {
    const current = uploadState[kind]
    if (!current.file) return

    setUploadingKind(kind)
    try {
      const formData = new FormData()
      formData.append('kind', kind)
      formData.append('description', current.description)
      formData.append('file', current.file)

      await fetchFormData(`/api/professionals/${professionalId}/documents`, formData)

      setUploadState((prev) => ({
        ...prev,
        [kind]: { file: null, description: '' },
      }))
      await fetchDocuments()
    } catch (err: any) {
      setError(err.message || 'Erro ao enviar documento')
    } finally {
      setUploadingKind(null)
    }
  }

  async function handleDelete(documentId: number) {
    try {
      await fetchMutation(`/api/professionals/${professionalId}/documents/${documentId}`, 'DELETE')
      await fetchDocuments()
    } catch (err: any) {
      setError(err.message || 'Erro ao excluir documento')
    }
  }

  function renderUploadBlock(kind: keyof typeof uploadState, title: string, description: string) {
    const state = uploadState[kind]
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
        <div>
          <h4 className="text-sm font-semibold text-slate-800">{title}</h4>
          <p className="mt-1 text-xs text-slate-500">{description}</p>
        </div>
        <input
          type="file"
          onChange={(e) => setUploadState((prev) => ({
            ...prev,
            [kind]: {
              ...prev[kind],
              file: e.target.files?.[0] || null,
            },
          }))}
          className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-white file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700"
        />
        <textarea
          rows={2}
          value={state.description}
          onChange={(e) => setUploadState((prev) => ({
            ...prev,
            [kind]: {
              ...prev[kind],
              description: e.target.value,
            },
          }))}
          placeholder="Descrição opcional"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none focus:ring-1 focus:ring-teal-500"
        />
        <button
          type="button"
          onClick={() => handleUpload(kind)}
          disabled={!state.file || uploadingKind === kind}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-700 disabled:opacity-50"
        >
          {uploadingKind === kind ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          Enviar
        </button>
      </div>
    )
  }

  function renderDocumentList(items: ProfessionalDocument[]) {
    if (items.length === 0) {
      return <p className="text-xs text-slate-400">Nenhum documento enviado.</p>
    }

    return (
      <div className="space-y-2">
        {items.map((document) => (
          <div key={document.id} className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div>
              <p className="text-sm font-medium text-slate-800">{document.originalName}</p>
              <p className="text-xs text-slate-500">
                {formatBytes(document.sizeBytes)}
                {document.description ? ` · ${document.description}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={document.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-teal-600"
                title="Baixar"
              >
                <Download className="h-4 w-4" />
              </a>
              <button
                type="button"
                onClick={() => handleDelete(document.id)}
                className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                title="Excluir"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-800">Documentos do Profissional</h3>
        <p className="mt-1 text-xs text-slate-500">
          Upload opcional de foto, documentos de formação e documentos livres. Tudo continua operado pelo admin.
        </p>
      </div>

      {error ? <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div> : null}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Carregando documentos...
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div>
              <h4 className="text-sm font-semibold text-slate-800">Foto de perfil</h4>
              <p className="mt-1 text-xs text-slate-500">Opcional. Mantém apenas a foto mais recente.</p>
            </div>
            {profilePhoto ? (
              <div className="flex items-center gap-4">
                <Image
                  src={profilePhoto.downloadUrl}
                  alt="Foto de perfil"
                  width={80}
                  height={80}
                  unoptimized
                  className="h-20 w-20 rounded-xl object-cover ring-1 ring-slate-200"
                />
                <div className="flex items-center gap-2">
                  <a href={profilePhoto.downloadUrl} target="_blank" rel="noopener noreferrer" className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-teal-600" title="Abrir">
                    <Download className="h-4 w-4" />
                  </a>
                  <button type="button" onClick={() => handleDelete(profilePhoto.id)} className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600" title="Excluir">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">Nenhuma foto enviada.</p>
            )}
            {renderUploadBlock('PROFILE_PHOTO', 'Nova foto', 'PNG, JPG ou arquivo equivalente.')}
          </div>

          {renderUploadBlock('FORMATION_DOCUMENT', 'Documentos de formação', 'Certificados, diplomas, COREN, cursos e comprovantes.')}
          {renderDocumentList(groupedDocuments.FORMATION_DOCUMENT)}

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div>
              <h4 className="text-sm font-semibold text-slate-800">Contratos assinados</h4>
              <p className="mt-1 text-xs text-slate-500">Contratos trazidos do fluxo de candidatos e mantidos no histórico do profissional.</p>
            </div>
            {renderDocumentList(groupedDocuments.SIGNED_CONTRACT)}
          </div>

          {renderUploadBlock('GENERAL_DOCUMENT', 'Documentos livres/diversos', 'Arquivos administrativos ou complementares que o admin queira manter.')}
          {renderDocumentList(groupedDocuments.GENERAL_DOCUMENT)}
        </div>
      )}
    </div>
  )
}
