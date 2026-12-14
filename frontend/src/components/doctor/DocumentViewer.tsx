import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Maximize2,
  Minimize2,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { fetchDocumentBlob, interpretDocument } from '@/api/documents'
import { apiErrorFromBlob, toApiError, type ApiError } from '@/api/client'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Spinner } from '@/components/ui/Spinner'
import { fileSize, formatDate, humanise } from '@/utils/formatters'
import type { DocumentInterpretation, DocumentRead } from '@/types/api'

/**
 * The fields the viewer actually reads. Both `DocumentRead` (patient document
 * list) and `DateContextDocument` (doctor timeline) satisfy this shape, so the
 * viewer works for either source without inventing fields it never uses.
 */
type ViewerDocument = Pick<
  DocumentRead,
  | 'id'
  | 'file_name'
  | 'file_type'
  | 'document_type'
  | 'created_at'
  | 'file_size'
  | 'document_date'
>

/**
 * Reference Screen 6 — Dark Document Viewer.
 *
 * Streams the authorized document bytes via `GET /api/documents/{id}/content`,
 * provides page thumbnails/navigation, zoom & fit-to-screen controls, download,
 * and separate single-document AI interpretation (`POST /api/documents/{id}/interpret`).
 */
export function DocumentViewer({
  document: doc,
  canInterpret = false,
  onClose,
}: {
  document: ViewerDocument | null
  canInterpret?: boolean
  onClose: () => void
}) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [textPreview, setTextPreview] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)

  const [zoom, setZoom] = useState(100)
  const [fitScreen, setFitScreen] = useState(true)
  const [page, setPage] = useState(1)

  const [isInterpreting, setIsInterpreting] = useState(false)
  const [interpretation, setInterpretation] = useState<DocumentInterpretation | null>(null)
  const [interpretError, setInterpretError] = useState<ApiError | null>(null)

  useEffect(() => {
    if (!doc) return
    let cancelled = false
    let createdUrl: string | null = null

    setIsLoading(true)
    setError(null)
    setObjectUrl(null)
    setTextPreview(null)
    setInterpretation(null)
    setInterpretError(null)
    setPage(1)
    setZoom(100)
    setFitScreen(true)

    fetchDocumentBlob(doc.id)
      .then(async (blob) => {
        if (cancelled) return
        createdUrl = URL.createObjectURL(blob)
        setObjectUrl(createdUrl)
        if (
          (doc.file_type ?? '').startsWith('text/') ||
          doc.file_name.toLowerCase().endsWith('.txt')
        ) {
          setTextPreview(await blob.text())
        }
      })
      .catch(async (err: unknown) => {
        if (cancelled) return
        setError(await apiErrorFromBlob(err))
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })

    return () => {
      cancelled = true
      if (createdUrl) URL.revokeObjectURL(createdUrl)
    }
  }, [doc])

  useEffect(() => {
    if (!doc) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [doc, onClose])

  if (!doc) return null

  const mime = (doc.file_type ?? '').toLowerCase()
  const fname = doc.file_name.toLowerCase()
  const isPdf = mime === 'application/pdf' || fname.endsWith('.pdf')
  const isImage = mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|tiff?)$/.test(fname)
  const isText = mime.startsWith('text/') || fname.endsWith('.txt')

  function handleDownload() {
    if (!objectUrl || !doc) return
    const link = window.document.createElement('a')
    link.href = objectUrl
    link.download = doc.file_name
    window.document.body.appendChild(link)
    link.click()
    link.remove()
  }

  async function handleInterpret() {
    if (!doc) return
    setIsInterpreting(true)
    setInterpretError(null)
    try {
      const result = await interpretDocument(doc.id)
      setInterpretation(result)
    } catch (err) {
      setInterpretError(toApiError(err))
    } finally {
      setIsInterpreting(false)
    }
  }

  const pageSlots = isPdf ? [1, 2, 3] : [1]

  return (
    <div className="dv-overlay" role="dialog" aria-modal="true" aria-label={doc.file_name}>
      <div className="dv-shell">
        {/* HEADER */}
        <header className="dv-header">
          <div className="dv-header__meta">
            <span className="dv-header__icon" aria-hidden="true">
              <FileText size={18} />
            </span>
            <div style={{ minWidth: 0 }}>
              <h2 className="dv-header__title truncate">{doc.file_name}</h2>
              <p className="dv-header__sub">
                Uploaded {formatDate(doc.document_date ?? doc.created_at)}
                {doc.file_size ? ` · ${fileSize(doc.file_size)}` : ''}
                {` · ${humanise(doc.document_type)}`}
              </p>
            </div>
          </div>

          <div className="dv-header__actions">
            <Button
              size="sm"
              variant="secondary"
              icon={<Download size={14} aria-hidden="true" />}
              disabled={!objectUrl}
              onClick={handleDownload}
            >
              Download
            </Button>

            {canInterpret ? (
              <Button
                size="sm"
                variant="primary"
                icon={<Sparkles size={14} aria-hidden="true" />}
                loading={isInterpreting}
                loadingLabel="Interpreting…"
                onClick={() => void handleInterpret()}
              >
                Interpret with AI
              </Button>
            ) : null}

            <button
              type="button"
              className="icon-button"
              onClick={onClose}
              aria-label="Close document viewer"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* WORKSPACE BODY */}
        <div className={`dv-body${interpretation || interpretError ? ' dv-body--with-ai' : ''}`}>
          {/* LEFT: Page Thumbnails */}
          <aside className="dv-thumbs" aria-label="Document pages">
            {pageSlots.map((p) => (
              <button
                key={p}
                type="button"
                className={`dv-thumb${page === p ? ' is-active' : ''}`}
                onClick={() => setPage(p)}
              >
                <span className="dv-thumb__preview">
                  {isImage && objectUrl && p === 1 ? (
                    <img src={objectUrl} alt="" />
                  ) : (
                    <FileText size={20} aria-hidden="true" />
                  )}
                </span>
                <span className="dv-thumb__num">{p}</span>
              </button>
            ))}
          </aside>

          {/* CENTER: Preview Stage */}
          <div className="dv-stage">
            <div className="dv-canvas">
              {isLoading ? (
                <div className="dv-empty">
                  <Spinner label="Loading document" />
                  <span className="small muted">Streaming document…</span>
                </div>
              ) : error ? (
                <div style={{ maxWidth: 460 }}>
                  <Alert variant="error">
                    <p className="small strong">{error.message}</p>
                    <p className="xsmall subtle">
                      The stored file could not be loaded or is unavailable.
                    </p>
                  </Alert>
                </div>
              ) : isPdf && objectUrl ? (
                <iframe
                  key={`${doc.id}-${page}-${zoom}`}
                  className="dv-pdf"
                  src={`${objectUrl}#page=${page}&zoom=${fitScreen ? 'page-fit' : zoom}`}
                  title={`${doc.file_name} (PDF)`}
                />
              ) : isImage && objectUrl ? (
                <div className="dv-img-wrap">
                  <img
                    className="dv-img"
                    src={objectUrl}
                    alt={doc.file_name}
                    style={{
                      transform: fitScreen ? 'scale(1)' : `scale(${zoom / 100})`,
                      maxHeight: fitScreen ? '100%' : 'none',
                      maxWidth: fitScreen ? '100%' : 'none',
                    }}
                  />
                </div>
              ) : isText && textPreview !== null ? (
                <pre className="dv-text">{textPreview}</pre>
              ) : objectUrl ? (
                <div className="dv-empty">
                  <FileText size={32} className="muted" />
                  <p className="small muted">
                    In-browser preview is not available for this format.
                  </p>
                  <Button variant="primary" size="sm" onClick={handleDownload}>
                    Download {doc.file_name}
                  </Button>
                </div>
              ) : null}
            </div>

            {/* Bottom Controls */}
            <div className="dv-controls">
              <div className="row-sm">
                <button
                  type="button"
                  className="dv-ctrl-btn"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  aria-label="Previous page"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="xsmall muted mono">Page {page}</span>
                <button
                  type="button"
                  className="dv-ctrl-btn"
                  onClick={() => setPage((p) => p + 1)}
                  disabled={!isPdf}
                  aria-label="Next page"
                >
                  <ChevronRight size={14} />
                </button>
              </div>

              <div className="row-sm">
                <button
                  type="button"
                  className="dv-ctrl-btn"
                  onClick={() => {
                    setFitScreen(false)
                    setZoom((z) => Math.max(50, z - 25))
                  }}
                  aria-label="Zoom out"
                >
                  <ZoomOut size={14} />
                </button>
                <span className="xsmall muted mono">{fitScreen ? 'Fit' : `${zoom}%`}</span>
                <button
                  type="button"
                  className="dv-ctrl-btn"
                  onClick={() => {
                    setFitScreen(false)
                    setZoom((z) => Math.min(200, z + 25))
                  }}
                  aria-label="Zoom in"
                >
                  <ZoomIn size={14} />
                </button>
                <button
                  type="button"
                  className="dv-ctrl-btn"
                  onClick={() => {
                    setFitScreen((v) => !v)
                    setZoom(100)
                  }}
                  aria-label="Fit to screen"
                  title="Fit to screen"
                >
                  {fitScreen ? <Maximize2 size={14} /> : <Minimize2 size={14} />}
                </button>
              </div>
            </div>
          </div>

          {/* RIGHT: Single-Document AI Interpretation Panel */}
          {interpretation || interpretError ? (
            <aside className="dv-ai" aria-label="AI Document Interpretation">
              <div className="spread" style={{ marginBottom: 12 }}>
                <div className="row-sm">
                  <Sparkles size={15} color="var(--c-primary)" />
                  <h3 className="small strong">Document Interpretation</h3>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => {
                    setInterpretation(null)
                    setInterpretError(null)
                  }}
                  aria-label="Close interpretation panel"
                >
                  <X size={15} />
                </button>
              </div>

              {interpretError ? (
                <Alert variant="error">
                  <p className="small strong">Unable to interpret document</p>
                  <p className="xsmall subtle">{interpretError.message}</p>
                </Alert>
              ) : interpretation ? (
                <div className="stack">
                  {interpretation.reported_findings ? (
                    <div className="record__field">
                      <span className="record__label">Reported findings</span>
                      <p className="small">{interpretation.reported_findings}</p>
                    </div>
                  ) : null}
                  {interpretation.reported_impression ? (
                    <div className="record__field">
                      <span className="record__label">Reported impression</span>
                      <p className="small">{interpretation.reported_impression}</p>
                    </div>
                  ) : null}
                  {interpretation.key_information.length > 0 ? (
                    <div className="record__field">
                      <span className="record__label">Key information</span>
                      <ul className="summary-list">
                        {interpretation.key_information.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {interpretation.not_stated.length > 0 ? (
                    <div className="record__field">
                      <span className="record__label">Not stated</span>
                      <ul className="summary-list">
                        {interpretation.not_stated.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {interpretation.source_pages.length > 0 ? (
                    <p className="xsmall subtle">
                      Source pages: {interpretation.source_pages.join(', ')}
                    </p>
                  ) : null}
                  <p className="summary__disclaimer">{interpretation.disclaimer}</p>
                </div>
              ) : null}
            </aside>
          ) : null}
        </div>
      </div>
    </div>
  )
}
