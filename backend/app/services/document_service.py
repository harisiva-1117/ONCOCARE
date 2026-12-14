"""Document service.

Storage and OCR are intentionally abstracted behind small protocols so the MVP
can run entirely on local disk while Supabase Storage and an OCR/AI pipeline can
be enabled later without touching the routers:

    StorageBackend  -> save/delete bytes for a document
    OcrProvider     -> extract plain text from a stored document

Only document *metadata* is persisted in PostgreSQL today.
"""

from __future__ import annotations

import io
import logging
import mimetypes
import os
import re
import shutil
import uuid
import zipfile
from abc import ABC, abstractmethod
from datetime import date
from html import unescape as html_unescape
from pathlib import Path

import httpx
from fastapi import HTTPException, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.models.care_event import CareEventSource, CareEventType
from app.models.document import Document, DocumentProcessingStatus, DocumentType
from app.models.patient import Patient
from app.models.user import User
from app.schemas.document import DocumentCreate
from app.services.timeline_service import delete_care_event_by_reference, record_care_event

logger = logging.getLogger(__name__)

ALLOWED_CONTENT_TYPES = {
    "application/pdf",
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/tiff",
    "text/plain",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}

_SAFE_NAME = re.compile(r"[^A-Za-z0-9._-]+")

_DOCX_TYPES = {
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


# =============================================================== storage backends
class StorageBackend(ABC):
    """Minimal file-storage contract."""

    provider: str = "abstract"

    @abstractmethod
    def save(self, patient_id: uuid.UUID, file_name: str, content: bytes) -> str:
        """Persist the bytes and return the storage path/identifier."""

    @abstractmethod
    def read(self, storage_path: str) -> bytes:
        """Return the stored bytes.

        Raises `FileNotFoundError` when the object is gone so callers can turn
        it into a 404 without touching the filesystem layout themselves.
        """

    @abstractmethod
    def delete(self, storage_path: str) -> None:
        """Remove the stored object (no-op when missing)."""


def safe_file_name(file_name: str) -> str:
    """Return a display/storage-safe file name with no directory component."""
    return _SAFE_NAME.sub("_", Path(file_name).name) or "document"


def resolve_stored_path(storage_path: str) -> Path:
    """Map a stored relative path to an absolute path, refusing traversal.

    `LocalDiskStorage.save` writes `<patient_id>/<token>_<name>`, so a path
    arriving from the database can be trusted only after this check.
    """
    root = settings.upload_path.resolve()
    target = (root / storage_path).resolve()
    if target != root and root not in target.parents:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Stored file path is outside the upload directory",
        )
    return target


class LocalDiskStorage(StorageBackend):
    """Default local-development backend: files land under `backend/uploads/`.

    Vercel's filesystem is ephemeral and read-only outside `/tmp`, so a deployed
    backend must use :class:`SupabaseStorage` (`STORAGE_BACKEND=supabase`). The
    upload directory is created lazily in :meth:`save` rather than in
    ``__init__`` so a read-only deployment fails with a clear 503 instead of an
    unhandled ``OSError``, and so reads of already-missing files still map to a
    404.
    """

    provider = "local"

    def __init__(self, root: str | Path | None = None) -> None:
        self.root = Path(root or settings.upload_path)

    def _prepare_root(self) -> None:
        try:
            self.root.mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            logger.error(
                "Local document storage is not writable (%s)", type(exc).__name__
            )
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "This deployment cannot write to local disk. Configure "
                    "Supabase Storage (STORAGE_BACKEND=supabase)."
                ),
            ) from None

    def save(self, patient_id: uuid.UUID, file_name: str, content: bytes) -> str:
        safe_name = safe_file_name(file_name)
        self._prepare_root()
        target_dir = self.root / str(patient_id)
        target = target_dir / f"{uuid.uuid4().hex[:8]}_{safe_name}"
        try:
            target_dir.mkdir(parents=True, exist_ok=True)
            target.write_bytes(content)
        except OSError as exc:
            logger.error(
                "Local document storage write failed (%s)", type(exc).__name__
            )
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "The document could not be stored on local disk. Configure "
                    "Supabase Storage (STORAGE_BACKEND=supabase)."
                ),
            ) from None
        return str(target.relative_to(self.root)).replace("\\", "/")

    def read(self, storage_path: str) -> bytes:
        target = resolve_stored_path(storage_path)
        if not target.is_file():
            raise FileNotFoundError(storage_path)
        return target.read_bytes()

    def delete(self, storage_path: str) -> None:
        target = resolve_stored_path(storage_path)
        target.unlink(missing_ok=True)


class SupabaseStorage(StorageBackend):
    """Private Supabase Storage backend.

    Files are uploaded with the server-side secret key and the bucket is never
    made public. The browser only ever downloads through the authenticated
    FastAPI endpoint, so no storage credential or public object URL is exposed.

    The REST API is used directly via ``httpx`` instead of adding the Supabase
    Python SDK, keeping the backend dependency list unchanged.
    """

    provider = "supabase"

    def __init__(self) -> None:
        if not settings.SUPABASE_URL or not settings.SUPABASE_SECRET_KEY:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Supabase Storage is not configured on this server",
            )
        self.base_url = settings.SUPABASE_URL.rstrip("/")
        self.bucket = settings.SUPABASE_STORAGE_BUCKET
        self._headers = {
            "Authorization": f"Bearer {settings.SUPABASE_SECRET_KEY}",
            "apikey": settings.SUPABASE_SECRET_KEY,
        }
        self._bucket_checked = False

    # ------------------------------------------------------------- internals
    def _object_url(self, storage_path: str) -> str:
        # Quote each path segment so a name with spaces still yields a valid URL
        # while keeping the slash separators intact.
        from urllib.parse import quote

        safe_path = "/".join(quote(part, safe="") for part in storage_path.split("/"))
        return f"{self.base_url}/storage/v1/object/{self.bucket}/{safe_path}"

    def _ensure_bucket(self) -> None:
        """Create the private bucket once if it does not exist yet."""
        if self._bucket_checked:
            return
        check_url = f"{self.base_url}/storage/v1/bucket/{self.bucket}"
        try:
            with httpx.Client(timeout=20.0, headers=self._headers) as client:
                response = client.get(check_url)
                if response.status_code == 404:
                    created = client.post(
                        f"{self.base_url}/storage/v1/bucket",
                        json={
                            "id": self.bucket,
                            "name": self.bucket,
                            "public": False,
                            "file_size_limit": settings.max_upload_size_bytes,
                        },
                    )
                    if created.status_code not in (200, 201, 409):
                        logger.error(
                            "Supabase Storage bucket creation failed (status %s)",
                            created.status_code,
                        )
                        raise HTTPException(
                            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                            detail="Document storage is not available right now",
                        )
                elif response.status_code not in (200, 404):
                    logger.error(
                        "Supabase Storage bucket check failed (status %s)",
                        response.status_code,
                    )
                    raise HTTPException(
                        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                        detail="Document storage is not available right now",
                    )
        except httpx.HTTPError as exc:
            logger.error("Supabase Storage is unreachable (%s)", type(exc).__name__)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Document storage is not available right now",
            ) from None
        self._bucket_checked = True

    # --------------------------------------------------------------- contract
    def save(self, patient_id: uuid.UUID, file_name: str, content: bytes) -> str:
        self._ensure_bucket()
        safe_name = safe_file_name(file_name)
        storage_path = f"{patient_id}/{uuid.uuid4().hex[:8]}_{safe_name}"
        content_type = mimetypes.guess_type(safe_name)[0] or "application/octet-stream"
        headers = {**self._headers, "Content-Type": content_type, "x-upsert": "false"}
        try:
            with httpx.Client(timeout=60.0, headers=headers) as client:
                response = client.post(self._object_url(storage_path), content=content)
        except httpx.HTTPError as exc:
            logger.error("Supabase Storage upload failed (%s)", type(exc).__name__)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Document storage is not available right now",
            ) from None
        if response.status_code not in (200, 201):
            logger.error("Supabase Storage upload rejected (status %s)", response.status_code)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Document storage rejected the upload. Please try again.",
            )
        return storage_path

    def read(self, storage_path: str) -> bytes:
        try:
            with httpx.Client(timeout=60.0, headers=self._headers) as client:
                response = client.get(self._object_url(storage_path))
        except httpx.HTTPError as exc:
            logger.error("Supabase Storage download failed (%s)", type(exc).__name__)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Document storage is not available right now",
            ) from None
        if response.status_code == 404:
            raise FileNotFoundError(storage_path)
        if response.status_code != 200:
            logger.error("Supabase Storage download rejected (status %s)", response.status_code)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Document storage is not available right now",
            )
        return response.content

    def delete(self, storage_path: str) -> None:
        try:
            with httpx.Client(timeout=30.0, headers=self._headers) as client:
                response = client.delete(self._object_url(storage_path))
        except httpx.HTTPError as exc:
            logger.error("Supabase Storage delete failed (%s)", type(exc).__name__)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Document storage is not available right now",
            ) from None
        if response.status_code not in (200, 204, 404):
            logger.error("Supabase Storage delete rejected (status %s)", response.status_code)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Document storage is not available right now",
            )

    def create_signed_url(self, storage_path: str, expires_in: int = 300) -> str:
        """Create a short-lived URL for a server-side workflow.

        The app currently streams bytes through FastAPI (which re-checks
        authorization on every request); this helper is available for
        integrations that need a time-boxed URL and is never called with an
        unbounded expiry.
        """
        expires_in = max(30, min(int(expires_in), 3600))
        try:
            with httpx.Client(timeout=20.0, headers=self._headers) as client:
                response = client.post(
                    f"{self.base_url}/storage/v1/object/sign/{self.bucket}/"
                    + "/".join(storage_path.split("/")),
                    json={"expiresIn": expires_in},
                )
        except httpx.HTTPError as exc:
            logger.error("Supabase signed URL failed (%s)", type(exc).__name__)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Document storage is not available right now",
            ) from None
        if response.status_code not in (200, 201):
            logger.error("Supabase signed URL rejected (status %s)", response.status_code)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Document storage is not available right now",
            )
        body = response.json()
        signed = body.get("signedURL") or body.get("signedUrl")
        if not signed:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Document storage did not return a signed URL",
            )
        if signed.startswith("/"):
            signed = f"{self.base_url}/storage/v1{signed}"
        return signed


def _running_serverless() -> bool:
    """True on Vercel / AWS Lambda, where the local filesystem is ephemeral."""
    return bool(
        os.getenv("VERCEL")
        or os.getenv("AWS_LAMBDA_FUNCTION_NAME")
        or os.getenv("AWS_EXECUTION_ENV")
    )


def get_storage_backend(provider: str | None = None) -> StorageBackend:
    """Return the backend that owns a document.

    ``provider`` comes from the stored document so an existing local file keeps
    working after the deployment switches to Supabase Storage (and vice versa).
    On a serverless filesystem a misconfigured Supabase backend fails loudly
    instead of silently writing a file that disappears with the next cold start.
    """
    selected = (provider or settings.STORAGE_BACKEND).lower()
    if selected == "supabase":
        if settings.SUPABASE_URL and settings.SUPABASE_SECRET_KEY:
            return SupabaseStorage()
        logger.error(
            "STORAGE_BACKEND=supabase but SUPABASE_URL/SUPABASE_SECRET_KEY are missing"
        )
        if _running_serverless():
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Document storage is not configured on this deployment. "
                    "Set SUPABASE_URL and SUPABASE_SECRET_KEY."
                ),
            )
        logger.warning("Falling back to local disk storage (development only)")
    return LocalDiskStorage()


# ==================================================================== OCR provider
class OcrProvider(ABC):
    """Text-extraction contract. The MVP ships a no-op implementation."""

    name = "null"

    @abstractmethod
    def extract_text(self, document: Document, raw: bytes) -> str | None:
        """Return extracted plain text, or None when nothing could be read."""


class NullOcrProvider(OcrProvider):
    """Marks the document as `ocr_pending` until a real OCR engine is configured."""

    name = "null"

    def extract_text(self, document: Document, raw: bytes) -> str | None:
        logger.info(
            "OCR provider not configured; document %s queued for extraction",
            document.id,
        )
        return None


def _pdf_text(raw: bytes) -> str | None:
    """Extract the text layer of a PDF with pypdf."""
    try:
        from pypdf import PdfReader
    except ImportError:  # pragma: no cover - depends on the environment
        logger.warning("pypdf is not installed; cannot read PDF text")
        return None

    try:
        reader = PdfReader(io.BytesIO(raw))
    except Exception:
        logger.info("PDF could not be parsed", exc_info=True)
        return None

    pages: list[str] = []
    for index, page in enumerate(reader.pages, start=1):
        try:
            text = page.extract_text() or ""
        except Exception:
            logger.info("PDF page %s could not be read", index, exc_info=True)
            text = ""
        if text.strip():
            pages.append(f"[page {index}]\n{text.strip()}")
    return "\n\n".join(pages) or None


def _docx_text(raw: bytes) -> str | None:
    """Extract text from a .docx (an OPC zip of XML parts) using the stdlib."""
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            xml = archive.read("word/document.xml").decode("utf-8", "ignore")
    except Exception:
        logger.info("DOCX could not be parsed", exc_info=True)
        return None
    # Paragraphs are separated by </w:p>; drop the remaining markup.
    xml = re.sub(r"</w:p>", "\n", xml)
    text = html_unescape(re.sub(r"<[^>]+>", "", xml))
    return text.strip() or None


def _plain_text(raw: bytes) -> str | None:
    try:
        return raw.decode("utf-8", "ignore").strip() or None
    except Exception:  # pragma: no cover - decode with 'ignore' cannot fail
        return None


class TextLayerOcrProvider(OcrProvider):
    """Reads the text layer of PDFs, DOCX and plain-text uploads.

    Scanned images (PNG/JPEG/TIFF) genuinely have no text layer, so they return
    ``None`` and the document stays `ocr_pending` rather than being reported as
    an empty - but successfully read - file.
    """

    name = "text_layer"

    def extract_text(self, document: Document, raw: bytes) -> str | None:
        if not raw:
            return None
        file_type = (document.file_type or "").lower()
        suffix = Path(document.file_name or "").suffix.lower()

        if file_type == "application/pdf" or suffix == ".pdf":
            return _pdf_text(raw)
        if file_type in _DOCX_TYPES or suffix == ".docx":
            return _docx_text(raw)
        if file_type.startswith("text/") or suffix in (".txt", ".text"):
            return _plain_text(raw)
        if file_type.startswith("image/"):
            logger.info(
                "Document %s is a scanned image; no text layer and no OCR engine configured",
                document.id,
            )
            return None
        # Unknown type: try a text read, otherwise give up honestly.
        return _plain_text(raw)


def get_ocr_provider() -> OcrProvider:
    return TextLayerOcrProvider()


# ======================================================================== helpers
def _validate_upload(file: UploadFile) -> None:
    if not file.filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file has no name"
        )
    content_type = (file.content_type or "").lower()
    if content_type and content_type not in ALLOWED_CONTENT_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Unsupported file type '{content_type}'. "
                f"Allowed: {', '.join(sorted(ALLOWED_CONTENT_TYPES))}"
            ),
        )


async def read_upload(file: UploadFile) -> bytes:
    """Validate, then read the file in one place.

    Order matters: the file type is checked before the body is buffered, and the
    size limit is enforced before the bytes are ever written to disk.
    """
    _validate_upload(file)
    content = await file.read()
    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty"
        )
    if len(content) > settings.max_upload_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds the {settings.MAX_UPLOAD_SIZE_MB} MB limit",
        )
    return content


# ========================================================================== CRUD
def list_patient_documents(
    db: Session, patient: Patient, *, skip: int = 0, limit: int = 100
) -> tuple[list[Document], int]:
    stmt = (
        select(Document)
        .where(Document.patient_id == patient.id)
        .options(joinedload(Document.patient), joinedload(Document.uploader))
    )
    total = (
        db.scalar(select(func.count(Document.id)).where(Document.patient_id == patient.id)) or 0
    )
    rows = db.scalars(
        stmt.order_by(Document.created_at.desc()).offset(skip).limit(limit)
    ).unique().all()
    return list(rows), total


def get_document(db: Session, document_id) -> Document:
    document = db.get(Document, document_id)
    if document is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Document not found"
        )
    return document


def document_clinical_date(document: Document) -> date:
    """The date a document belongs to clinically.

    Prefers the explicit `document_date` so a note written during a visit can be
    filed against that visit; falls back to the upload date.
    """
    if document.document_date:
        return document.document_date
    if document.created_at:
        return document.created_at.date()
    return date.today()


def create_document_from_upload(
    db: Session,
    *,
    patient: Patient,
    uploader: User,
    file: UploadFile,
    content: bytes,
    document_type: DocumentType = DocumentType.OTHER,
    description: str | None = None,
    document_date: date | None = None,
    consultation_id: uuid.UUID | None = None,
) -> Document:
    storage = get_storage_backend()
    raw_name = file.filename or "document"
    # Strip any directory component before the name is persisted or echoed back,
    # so a hostile `../../etc/passwd.png` never reaches the database or a client.
    display_name = safe_file_name(raw_name)
    storage_path = storage.save(patient.id, display_name, content)

    document = Document(
        patient_id=patient.id,
        uploaded_by=uploader.id,
        file_name=display_name,
        file_type=file.content_type,
        storage_path=storage_path,
        storage_provider=storage.provider,
        document_type=document_type,
        file_size=len(content),
        description=description,
        document_date=document_date,
        consultation_id=consultation_id,
        processing_status=DocumentProcessingStatus.UPLOADED,
    )
    db.add(document)
    db.flush()

    record_care_event(
        db,
        patient_id=patient.id,
        event_type=CareEventType.DOCUMENT,
        event_date=document_clinical_date(document),
        title=document.file_name,
        description=f"{document_type.value.replace('_', ' ').title()} uploaded",
        source=(
            CareEventSource.DOCTOR
            if uploader.role.value == "doctor"
            else CareEventSource.PATIENT
        ),
        reference_id=document.id,
    )
    db.refresh(document)
    return document


def read_document_bytes(document: Document) -> bytes:
    """Return the stored bytes for a document, or raise a 404 if they are gone."""
    try:
        content = get_storage_backend(document.storage_provider).read(document.storage_path)
    except FileNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The stored file for this document is no longer available",
        ) from None
    except HTTPException:
        raise
    except OSError:
        logger.warning("Could not read file for document %s", document.id)
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The stored file for this document is no longer available",
        ) from None
    if not content:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The stored file for this document is empty",
        )
    return content


def create_document_metadata(db: Session, payload: DocumentCreate, uploader: User) -> Document:
    document = Document(
        patient_id=payload.patient_id,
        uploaded_by=uploader.id,
        file_name=payload.file_name,
        file_type=payload.file_type,
        storage_path=payload.storage_path,
        storage_provider=get_storage_backend().provider,
        document_type=payload.document_type,
        description=payload.description,
        extracted_text=payload.extracted_text,
        processing_status=payload.processing_status,
    )
    db.add(document)
    db.flush()
    record_care_event(
        db,
        patient_id=payload.patient_id,
        event_type=CareEventType.DOCUMENT,
        event_date=date.today(),
        title=document.file_name,
        description=f"{payload.document_type.value.replace('_', ' ').title()} registered",
        source=CareEventSource.IMPORT,
        reference_id=document.id,
    )
    db.refresh(document)
    return document


def delete_document(db: Session, document: Document) -> None:
    storage = get_storage_backend(document.storage_provider)
    if document.storage_provider in (storage.provider, "local", "supabase"):
        try:
            storage.delete(document.storage_path)
        except Exception:  # pragma: no cover - storage is best effort
            logger.warning("Could not remove file for document %s", document.id)
    delete_care_event_by_reference(db, CareEventType.DOCUMENT, document.id)
    db.delete(document)
    db.flush()


def run_ocr(db: Session, document: Document, provider: OcrProvider | None = None) -> Document:
    """Extract the text layer of a document and record the outcome."""
    provider = provider or get_ocr_provider()
    try:
        raw = read_document_bytes(document)
    except HTTPException:
        raw = b""

    text = provider.extract_text(document, raw)
    if text:
        document.extracted_text = text
        document.processing_status = DocumentProcessingStatus.OCR_COMPLETED
    else:
        # Honest outcome: a scanned image or unreadable file is *not* a file
        # with empty content, it is one whose text has not been extracted yet.
        document.processing_status = DocumentProcessingStatus.OCR_PENDING
    db.flush()
    return document


def ensure_extracted_text(db: Session, document: Document) -> Document:
    """Return the document with `extracted_text` populated, extracting once.

    Extraction is idempotent: once `extracted_text` is stored it is reused, so
    repeated AI calls never re-parse the file.
    """
    if document.extracted_text:
        return document
    return run_ocr(db, document)


def purge_upload_folder() -> None:  # pragma: no cover - maintenance helper
    shutil.rmtree(settings.upload_path, ignore_errors=True)


__all__ = [
    "LocalDiskStorage",
    "NullOcrProvider",
    "OcrProvider",
    "StorageBackend",
    "SupabaseStorage",
    "TextLayerOcrProvider",
    "create_document_from_upload",
    "create_document_metadata",
    "delete_document",
    "document_clinical_date",
    "ensure_extracted_text",
    "get_document",
    "get_ocr_provider",
    "get_storage_backend",
    "list_patient_documents",
    "read_document_bytes",
    "read_upload",
    "resolve_stored_path",
    "run_ocr",
]