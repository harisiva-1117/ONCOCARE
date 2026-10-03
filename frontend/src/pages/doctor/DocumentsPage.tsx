import { useCallback, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FileText, Upload } from 'lucide-react'
import * as documentsApi from '@/api/documents'
import * as patientsApi from '@/api/patients'
import { toApiError, type ApiError } from '@/api/client'
import { PageHeader } from '@/components/layout/PageHeader'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Modal } from '@/components/ui/Modal'
import { SelectField, TextField } from '@/components/ui/FormFields'
import { StatusBadge } from '@/components/ui/StatusBadges'
import { SkeletonTable } from '@/components/ui/Spinner'
import { useApi } from '@/hooks/useApi'
import { formatDateTime, humanise } from '@/utils/formatters'
import type { DocumentType } from '@/types/api'

const DOCUMENT_TYPES: { value: DocumentType; label: string }[] = [
  { value: 'lab_report', label: 'Lab report' },
  { value: 'imaging_report', label: 'Imaging report' },
  { value: 'prescription', label: 'Prescription' },
  { value: 'discharge_summary', label: 'Discharge summary' },
  { value: 'referral_letter', label: 'Referral letter' },
  { value: 'clinical_note', label: 'Clinical note' },
  { value: 'other', label: 'Other' },
]

const MAX_UPLOAD_MB = 10

export default function DocumentsPage() {
  const [params] = useSearchParams()
  const patientId = params.get('patient_id') ?? ''

  const [isUploadOpen, setIsUploadOpen] = useState(false)
  const documents = useApi(
    useCallback(() => {
      if (!patientId) return Promise.resolve([])
      return documentsApi.listPatientDocuments(patientId)
    }, [patientId]),
    [patientId],
  )

  const items = documents.data ?? []

  return (
    <>
      <PageHeader
        title="Documents"
        subtitle={
          patientId
            ? 'Upload and review documents for the selected patient.'
            : 'Select a patient to view their documents.'
        }
        breadcrumbs={[{ label: 'Dashboard', to: '/doctor/dashboard' }, { label: 'Documents' }]}
        actions={
          <Button
            icon={<Upload size={16} aria-hidden="true" />}
            disabled={!patientId}
            onClick={() => setIsUploadOpen(true)}
          >
            Upload document
          </Button>
        }
      />

      <Card flush>
        <div className="card__body">
          {!patientId ? (
            <EmptyState
              icon={<FileText size={22} aria-hidden="true" />}
              title="Choose a patient"
              body="Open a patient's record and choose Documents to upload or review their files."
            />
          ) : documents.error ? (
            <Alert variant="error">
              {documents.error.message}
              <div style={{ marginTop: 8 }}>
                <Button variant="secondary" size="sm" onClick={documents.reload}>
                  Retry
                </Button>
              </div>
            </Alert>
          ) : documents.isLoading ? (
            <SkeletonTable rows={5} columns={4} />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<FileText size={22} aria-hidden="true" />}
              title="No documents yet"
              body="Upload the first X-ray, lab report or prescription for this patient."
              actionLabel="Upload document"
              onAction={() => setIsUploadOpen(true)}
            />
          ) : (
            <ul className="list-reset stack-sm">
              {items.map((document) => (
                <li className="doc-row" key={document.id}>
                  <span className="doc-row__icon">
                    <FileText size={18} aria-hidden="true" />
                  </span>
                  <div className="grow stack-sm" style={{ gap: 2 }}>
                    <span className="table__primary truncate">{document.file_name}</span>
                    <span className="xsmall subtle">
                      {humanise(document.document_type)} · {formatDateTime(document.created_at)}
                    </span>
                    {document.description ? (
                      <span className="xsmall muted">{document.description}</span>
                    ) : null}
                  </div>
                  <StatusBadge status={document.processing_status} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      <UploadDialog
        isOpen={isUploadOpen}
        patientId={patientId}
        onClose={() => setIsUploadOpen(false)}
        onUploaded={() => {
          setIsUploadOpen(false)
          documents.reload()
        }}
      />
    </>
  )
}

function UploadDialog({
  isOpen,
  patientId,
  onClose,
  onUploaded,
}: {
  isOpen: boolean
  patientId: string
  onClose: () => void
  onUploaded: () => void
}) {
  const [file, setFile] = useState<File | null>(null)
  const [documentType, setDocumentType] = useState<DocumentType>('imaging_report')
  const [description, setDescription] = useState('')
  const [progress, setProgress] = useState(0)
  const [isUploading, setIsUploading] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const patients = useApi(
    useCallback(() => patientsApi.listPatients({ limit: 100 }), []),
    [],
  )

  function pickFile(candidate: File | null) {
    setError(null)
    if (!candidate) return
    // Mirror the backend limit client-side so the user gets instant feedback.
    if (candidate.size > MAX_UPLOAD_MB * 1024 * 1024) {
      setError({
        message: `Maximum upload size is ${MAX_UPLOAD_MB} MB.`,
        status: 0,
        fieldErrors: {},
        isNetworkError: false,
      })
      return
    }
    setFile(candidate)
  }

  async function upload() {
    setError(null)
    if (!file) {
      setError({
        message: 'Choose a file to upload.',
        status: 0,
        fieldErrors: {},
        isNetworkError: false,
      })
      return
    }

    setIsUploading(true)
    setProgress(0)
    try {
      await documentsApi.uploadDocument(
        patientId,
        file,
        documentType,
        description.trim() || undefined,
        setProgress,
      )
      setFile(null)
      setDescription('')
      onUploaded()
    } catch (err) {
      setError(toApiError(err))
    } finally {
      setIsUploading(false)
    }
  }

  return (
    <Modal
      title="Upload document"
      isOpen={isOpen}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isUploading}>
            Cancel
          </Button>
          <Button loading={isUploading} loadingLabel={`Uploading ${progress}%`} onClick={upload}>
            Upload
          </Button>
        </>
      }
    >
      <div className="stack">
        {error ? <Alert variant="error">{error.message}</Alert> : null}

        <div
          className={`dropzone${isDragging ? ' is-dragging' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') inputRef.current?.click()
          }}
          onDragOver={(event) => {
            event.preventDefault()
            setIsDragging(true)
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(event) => {
            event.preventDefault()
            setIsDragging(false)
            pickFile(event.dataTransfer.files[0] ?? null)
          }}
        >
          <Upload size={22} aria-hidden="true" />
          {file ? (
            <>
              <span className="strong small">{file.name}</span>
              <span className="xsmall subtle">{(file.size / 1024).toFixed(0)} KB · click to replace</span>
            </>
          ) : (
            <>
              <span className="strong small">Drop a file here or click to browse</span>
              <span className="xsmall subtle">PDF, JPG or PNG up to {MAX_UPLOAD_MB} MB</span>
            </>
          )}
          <input
            ref={inputRef}
            type="file"
            className="sr-only"
            accept=".pdf,.jpg,.jpeg,.png,.dicom,.webp"
            onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
          />
        </div>

        <div className="form-grid">
          <SelectField
            label="Document type"
            options={DOCUMENT_TYPES}
            value={documentType}
            onChange={(event) => setDocumentType(event.target.value as DocumentType)}
          />
          <TextField
            label="Patient"
            value={
              (patients.data ?? []).find((p) => p.id === patientId)?.name ?? patientId
            }
            disabled
            hint="Fixed to the current patient"
          />
        </div>

        <TextField
          label="Description"
          placeholder="Optional note about this document"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />

        {isUploading ? (
          <div className="stack-sm">
            <div className="progress">
              <div className="progress__bar" style={{ width: `${progress}%` }} />
            </div>
            <p className="xsmall subtle">{progress}% uploaded</p>
          </div>
        ) : null}
      </div>
    </Modal>
  )
}