/** Documents - see /docs Documents tag. */
import { apiClient, del, get, post, put } from './client'
import type {
  DocumentCreate,
  DocumentInterpretation,
  DocumentInterpretationRequest,
  DocumentRead,
  DocumentType,
  DocumentUpdate,
} from '@/types/api'

/** `GET /api/documents/patient/{patient_id}` */
export function listPatientDocuments(patientId: string) {
  return get<DocumentRead[]>(`/api/documents/patient/${patientId}`)
}

/** `GET /api/documents/{document_id}` */
export function getDocument(documentId: string) {
  return get<DocumentRead>(`/api/documents/${documentId}`)
}

/**
 * `POST /api/documents/upload` - doctor only, multipart/form-data.
 *
 * The backend rejects unknown form fields, so exactly the documented fields are
 * sent. `documentDate` files the document against a clinical day (a doctor's
 * written copy for a visit); `consultationId` links it to that visit and makes
 * the backend infer the date when one is not given.
 */
export function uploadDocument(
  patientId: string,
  file: File,
  documentType: DocumentType,
  description?: string,
  onUploadProgress?: (percent: number) => void,
  options: { documentDate?: string; consultationId?: string } = {},
) {
  const form = new FormData()
  form.append('patient_id', patientId)
  form.append('document_type', documentType)
  if (description) form.append('description', description)
  if (options.documentDate) form.append('document_date', options.documentDate)
  if (options.consultationId) form.append('consultation_id', options.consultationId)
  form.append('file', file)

  return post<DocumentRead>('/api/documents/upload', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (event) => {
      if (!onUploadProgress) return
      const total = event.total ?? 0
      onUploadProgress(total > 0 ? Math.round((event.loaded / total) * 100) : 0)
    },
  })
}

/** `POST /api/documents/metadata` - register an externally stored file. */
export function createDocumentMetadata(payload: DocumentCreate) {
  return post<DocumentRead>('/api/documents/metadata', payload)
}

/** `PUT /api/documents/{document_id}` - metadata only. */
export function updateDocument(documentId: string, payload: DocumentUpdate) {
  return put<DocumentRead>(`/api/documents/${documentId}`, payload)
}

/** `DELETE /api/documents/{document_id}` */
export function deleteDocument(documentId: string) {
  return del<void>(`/api/documents/${documentId}`)
}

/** `POST /api/documents/{document_id}/ocr` - extract the text layer. */
export function runOcr(documentId: string) {
  return post<DocumentRead>(`/api/documents/${documentId}/ocr`)
}

/**
 * `GET /api/documents/{document_id}/content` - the original bytes.
 *
 * Fetched through the shared Axios instance rather than an `<iframe src>` so the
 * bearer token is attached; the endpoint authorises the caller and streams the
 * file, so no storage path is ever visible to the browser. Returns a Blob the
 * caller can turn into an object URL for the in-app viewer.
 */
export async function fetchDocumentBlob(documentId: string): Promise<Blob> {
  const response = await apiClient.get(`/api/documents/${documentId}/content`, {
    responseType: 'blob',
  })
  return response.data as Blob
}

/**
 * `POST /api/documents/{document_id}/interpret` - doctor only.
 *
 * Interprets ONE document (reported findings, impression, what is not stated).
 * Distinct from the date summary, which covers every record on a date.
 */
export function interpretDocument(
  documentId: string,
  payload: DocumentInterpretationRequest = {},
) {
  return post<DocumentInterpretation>(`/api/documents/${documentId}/interpret`, payload)
}

// Note: there is no file-download URL in the document metadata. The bytes are
// streamed by `GET /api/documents/{document_id}/content` after the backend has
// checked the caller's access, so the internal storage path is never exposed.