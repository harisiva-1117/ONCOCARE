import { ExternalLink } from 'lucide-react'
import { useEffect, useState } from 'react'
import { fetchDocumentBlob } from '@/api/documents'
import { apiErrorFromBlob, type ApiError } from '@/api/client'
import { Modal } from '@/components/ui/Modal'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { fileSize, humanise } from '@/utils/formatters'
import type { DateContextDocument } from '@/types/api'

/**
 * In-app document viewer.
 *
 * The bytes are fetched through the shared Axios client so the bearer token is
 * attached, then shown from a local object URL. Nothing about the server's
 * storage layout reaches the browser - the client only ever asks for
 * `GET /api/documents/{id}/content`.
 */
export function DocumentViewer({
  document,
  onClose,
}: {
  document: DateContextDocument | null
  onClose: () => void
}) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)

  useEffect(() => {
    if (!document) return
    let cancelled = false
    let createdUrl: string | null = null

    setIsLoading(true)
    setError(null)
    setObjectUrl(null)

    fetchDocumentBlob(document.id)
      .then((blob) => {
        if (cancelled) return
        createdUrl = URL.createObjectURL(blob)
        setObjectUrl(createdUrl)
      })
      .catch(async (err: unknown) => {
        if (cancelled) return
        setError(await apiErrorFromBlob(err))
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })

    // Revoking on close keeps the blob from leaking for the session's lifetime.
    return () => {
      cancelled = true
      if (createdUrl) URL.revokeObjectURL(createdUrl)
    }
  }, [document])

  if (!document) return null

  const isPdf = (document.file_type ?? '').toLowerCase() === 'application/pdf'
  const isImage = (document.file_type ?? '').startsWith('image/')

  return (
    <Modal title={document.file_name} isOpen onClose={onClose} size="lg">
      <div className="stack-sm">
        <p className="xsmall subtle">
          {humanise(document.document_type)}
          {document.file_size ? ` · ${fileSize(document.file_size)}` : ''}
        </p>

        {isLoading ? (
          <div className="viewer-frame viewer-frame--loading">
            <Spinner label="Loading document" />
          </div>
        ) : error ? (
          <Alert variant="error">
            <p className="small strong">{error.message}</p>
            <p className="xsmall subtle">
              The file may have been removed, or you may not have access to it.
            </p>
          </Alert>
        ) : isPdf ? (
          /* The browser's own PDF renderer handles paging and zoom. */
          <iframe
            className="viewer-frame"
            src={objectUrl ?? undefined}
            title={`${document.file_name} (PDF)`}
          />
        ) : isImage ? (
          <img className="viewer-image" src={objectUrl ?? undefined} alt={document.file_name} />
        ) : objectUrl ? (
          <div className="stack-sm">
            <p className="small muted">
              This file type cannot be previewed in the browser.
            </p>
            <a
              className="btn btn--secondary"
              href={objectUrl}
              download={document.file_name}
            >
              <ExternalLink size={15} aria-hidden="true" />
              <span>Download {document.file_name}</span>
            </a>
          </div>
        ) : null}

        {objectUrl && (isPdf || isImage) ? (
          <Button
            variant="ghost"
            size="sm"
            icon={<ExternalLink size={14} aria-hidden="true" />}
            onClick={() => window.open(objectUrl, '_blank', 'noopener,noreferrer')}
          >
            Open in a new tab
          </Button>
        ) : null}
      </div>
    </Modal>
  )
}