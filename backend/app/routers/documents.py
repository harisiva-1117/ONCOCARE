"""Document endpoints - metadata, secure content streaming, uploads and AI."""

from __future__ import annotations

import uuid
from datetime import date

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
    status,
)
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import CurrentUser, DoctorUser, ensure_patient_access
from app.models.consultation import Consultation
from app.models.document import DocumentType
from app.models.user import UserRole
from app.schemas.common import Message
from app.schemas.date_context import DocumentInterpretation, DocumentInterpretationRequest
from app.schemas.document import DocumentCreate, DocumentRead, DocumentUpdate
from app.services import ai_service, document_service

router = APIRouter(prefix="/documents", tags=["Documents"])

# NOTE: static paths are declared before `/{document_id}`.


@router.post(
    "/upload",
    response_model=DocumentRead,
    status_code=status.HTTP_201_CREATED,
    summary="Upload a document for a patient",
    description=(
        "Multipart upload. The file is written to the configured storage backend "
        "(local disk by default) while PostgreSQL stores only the metadata. "
        "Pass `document_date` to file the document against a specific clinical "
        "day (a doctor's written copy for a visit) and `consultation_id` when it "
        "belongs to a consultation; both are optional."
    ),
    responses={400: {"model": Message}, 403: {"model": Message}},
)
async def upload_document(
    request: Request,
    doctor: DoctorUser,
    db: Session = Depends(get_db),
    patient_id: uuid.UUID = Form(..., description="Patient the document belongs to"),
    document_type: DocumentType = Form(DocumentType.OTHER),
    description: str | None = Form(default=None),
    document_date: date | None = Form(
        default=None,
        description="Clinical date of the document. Defaults to the upload date.",
    ),
    consultation_id: uuid.UUID | None = Form(
        default=None, description="Consultation/visit this document belongs to."
    ),
    file: UploadFile = File(..., description="PDF, PNG, JPEG, TIFF, TXT or DOCX"),
) -> DocumentRead:
    allowed = {
        "patient_id",
        "document_type",
        "description",
        "document_date",
        "consultation_id",
        "file",
    }
    form = await request.form()
    unexpected = sorted(str(key) for key in form.keys() if key not in allowed)
    if unexpected:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                "Unexpected form field(s): "
                + ", ".join(unexpected)
                + ". Allowed fields: "
                + ", ".join(sorted(allowed))
                + "."
            ),
        )
    patient = ensure_patient_access(db, doctor, patient_id)

    consultation = None
    if consultation_id is not None:
        consultation = db.get(Consultation, consultation_id)
        if consultation is None or consultation.patient_id != patient.id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="consultation_id does not belong to this patient",
            )
        # A document is dated to its visit unless the doctor says otherwise.
        if document_date is None:
            document_date = consultation.consultation_date.date()

    content = await document_service.read_upload(file)
    document = document_service.create_document_from_upload(
        db,
        patient=patient,
        uploader=doctor,
        file=file,
        content=content,
        document_type=document_type,
        description=description,
        document_date=document_date,
        consultation_id=consultation_id,
    )
    db.commit()
    db.refresh(document)
    return DocumentRead.from_model(document)


@router.post(
    "/metadata",
    response_model=DocumentRead,
    status_code=status.HTTP_201_CREATED,
    summary="Register document metadata for a file already in storage",
    responses={400: {"model": Message}},
)
def register_document_metadata(
    payload: DocumentCreate,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> DocumentRead:
    ensure_patient_access(db, current_user, payload.patient_id)
    document = document_service.create_document_metadata(db, payload, current_user)
    db.commit()
    db.refresh(document)
    return DocumentRead.from_model(document)


@router.get(
    "/patient/{patient_id}",
    response_model=list[DocumentRead],
    summary="List documents for a patient",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def list_documents(
    patient_id: uuid.UUID,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=200),
) -> list[DocumentRead]:
    patient = ensure_patient_access(db, current_user, patient_id)
    documents, _total = document_service.list_patient_documents(
        db, patient, skip=skip, limit=limit
    )
    return [DocumentRead.from_model(doc) for doc in documents]


@router.get(
    "/{document_id}",
    response_model=DocumentRead,
    summary="Fetch document metadata (with extracted text when available)",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def get_document(
    document_id: uuid.UUID,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> DocumentRead:
    document = document_service.get_document(db, document_id)
    ensure_patient_access(db, current_user, document.patient_id)
    return DocumentRead.from_model(document)


@router.put(
    "/{document_id}",
    response_model=DocumentRead,
    summary="Update document metadata / OCR text (doctor only)",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def update_document(
    document_id: uuid.UUID,
    payload: DocumentUpdate,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> DocumentRead:
    document = document_service.get_document(db, document_id)
    if current_user.role != UserRole.DOCTOR:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only doctors can edit document metadata",
        )
    ensure_patient_access(db, current_user, document.patient_id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(document, field, value)
    db.commit()
    db.refresh(document)
    return DocumentRead.from_model(document)


@router.get(
    "/{document_id}/content",
    summary="Stream the stored file (for the in-app viewer)",
    response_class=Response,
    description=(
        "Returns the original bytes so a document can be opened without "
        "downloading it. Access is authorised the same way as every other "
        "document endpoint, and the internal storage path is never exposed - the "
        "client only ever sees this URL."
    ),
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def get_document_content(
    document_id: uuid.UUID,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
    download: bool = Query(default=False, description="Send as an attachment instead of inline"),
) -> Response:
    document = document_service.get_document(db, document_id)
    ensure_patient_access(db, current_user, document.patient_id)
    content = document_service.read_document_bytes(document)
    media_type = document.file_type or "application/octet-stream"
    disposition = "attachment" if download else "inline"
    filename = document.file_name.replace('"', "")
    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": f'{disposition}; filename="{filename}"',
            "Content-Length": str(len(content)),
            # Clinical documents must not be cached by shared proxies.
            "Cache-Control": "private, no-store",
        },
    )


@router.post(
    "/{document_id}/interpret",
    response_model=DocumentInterpretation,
    summary="AI interpretation of one document (doctor only)",
    description=(
        "Interprets a single file: verifies access, reads the stored bytes, "
        "extracts the text layer, and asks the AI to report what that document "
        "states. This is separate from the date summary. Requires an AI provider "
        "on the server (503 otherwise) and text that could actually be extracted "
        "(422 for a scanned image with no OCR engine)."
    ),
    responses={
        403: {"model": Message},
        404: {"model": Message},
        422: {"model": Message},
        502: {"model": Message},
        503: {"model": Message},
    },
)
def interpret_document(
    document_id: uuid.UUID,
    doctor: DoctorUser,
    db: Session = Depends(get_db),
    payload: DocumentInterpretationRequest = DocumentInterpretationRequest(),
) -> DocumentInterpretation:
    document = document_service.get_document(db, document_id)
    ensure_patient_access(db, doctor, document.patient_id)
    document = document_service.ensure_extracted_text(db, document)
    result = ai_service.interpret_document(
        document=document,
        extracted_text=document.extracted_text,
        question=payload.question,
    )
    db.commit()
    return result


@router.post(
    "/{document_id}/ocr",
    response_model=DocumentRead,
    summary="Extract the text layer of a document",
    description=(
        "Runs the configured text-extraction provider over the stored bytes and "
        "records the outcome. PDFs, DOCX and plain text are read directly; a "
        "scanned image has no text layer and stays `ocr_pending`."
    ),
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def trigger_ocr(
    document_id: uuid.UUID,
    doctor: DoctorUser,
    db: Session = Depends(get_db),
) -> DocumentRead:
    document = document_service.get_document(db, document_id)
    ensure_patient_access(db, doctor, document.patient_id)
    document_service.run_ocr(db, document)
    db.commit()
    db.refresh(document)
    return DocumentRead.from_model(document)


@router.delete(
    "/{document_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a document and its metadata",
    responses={403: {"model": Message}, 404: {"model": Message}},
)
def delete_document(
    document_id: uuid.UUID,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> None:
    document = document_service.get_document(db, document_id)
    ensure_patient_access(db, current_user, document.patient_id)
    if current_user.role == UserRole.PATIENT and document.uploaded_by != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Patients can only delete documents they uploaded themselves",
        )
    document_service.delete_document(db, document)
    db.commit()