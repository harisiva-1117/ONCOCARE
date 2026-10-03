"""AI layer for date summaries and single-document interpretation.

Design constraints that shape this module:

* **Server-side only.** The provider credentials live in the backend
  environment. The browser talks to FastAPI and never to the model directly.
* **No invented output.** When no provider is configured the endpoints fail with
  503 - there is no demo/canned response that could be mistaken for a real
  summary.
* **Date-scoped.** The date summary prompt receives only what was recorded on the
  selected date (plus, optionally, the immediately preceding date as context).
  The full patient history is never dumped into the prompt.
* **Grounded.** The model is instructed to use only the supplied records and to
  list what is missing instead of guessing. Every finding is asked to cite the
  record it came from.

The provider is abstracted behind a small protocol, mirroring how
``document_service`` abstracts storage and OCR, so a different vendor - or a test
double - can be dropped in without touching the routers.
"""

from __future__ import annotations

import json
import logging
import re
from abc import ABC, abstractmethod
from collections.abc import Mapping

import httpx
from fastapi import HTTPException, status

from app.core.config import settings
from app.models.document import Document
from app.schemas.date_context import (
    DateContext,
    DateSummary,
    DateSummaryFinding,
    DocumentInterpretation,
)

logger = logging.getLogger(__name__)

# Refuse to invent. Shared by both prompts so the rule set cannot drift apart.
NO_FABRICATION_RULES = """
You are a clinical documentation assistant summarising existing records for a
qualified clinician.

Hard rules:
- Use ONLY the information in the RECORDS provided below. Never use outside
  medical knowledge to add findings.
- Never invent a finding, test value, measurement, date, medication, dose,
  follow-up, or document.
- Never state or imply a diagnosis, and never recommend treatment. The records
  may already name a diagnosis; you may repeat what the record says, nothing more.
- Do not infer a value that is absent. If something is not recorded, list it
  under "missing_information" instead.
- Keep every statement traceable: name the record it came from in "source".
- If the records for the day are sparse, say so plainly rather than padding.
""".strip()


class AiUnavailableError(HTTPException):
    """503 - no AI provider is configured on this server."""

    def __init__(self, detail: str | None = None) -> None:
        super().__init__(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=detail
            or (
                "AI features are not configured on this server. Set AI_PROVIDER "
                "(and AI_API_KEY for hosted providers) in the backend environment."
            ),
        )


class AiProviderError(HTTPException):
    """502 - the provider was reachable but did not return a usable answer."""

    def __init__(self, detail: str) -> None:
        super().__init__(status_code=status.HTTP_502_BAD_GATEWAY, detail=detail)


class AiProvider(ABC):
    """Minimal text-in / JSON-out contract."""

    name = "abstract"

    @abstractmethod
    def complete_json(self, system: str, user: str) -> dict:
        """Return the model's reply parsed as a JSON object."""


class OpenAiCompatibleProvider(AiProvider):
    """Talks to any ``POST {base_url}/chat/completions`` endpoint.

    Works with OpenAI, Groq, Together, Ollama, LM Studio and vLLM. Only the
    standard library and httpx are used, so no vendor SDK is pinned into the
    project.
    """

    def __init__(
        self,
        *,
        base_url: str,
        api_key: str | None,
        model: str,
        timeout: float,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.model = model
        self.timeout = timeout
        self.name = f"openai_compatible:{model}"

    def complete_json(self, system: str, user: str) -> dict:
        payload: dict = {
            "model": self.model,
            "temperature": 0,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            "response_format": {"type": "json_object"},
        }
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"

        try:
            with httpx.Client(timeout=self.timeout) as client:
                response = client.post(
                    f"{self.base_url}/chat/completions",
                    json=payload,
                    headers=headers,
                )
        except httpx.HTTPError as exc:
            # The URL/key are never echoed back to the client.
            logger.warning("AI provider unreachable: %s", type(exc).__name__)
            raise AiProviderError(
                "The AI provider could not be reached. Please try again."
            ) from None

        if response.status_code >= 400:
            logger.warning(
                "AI provider returned HTTP %s", response.status_code
            )
            raise AiProviderError(
                f"The AI provider returned an error (HTTP {response.status_code})."
            )

        try:
            content = response.json()["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError, ValueError):
            raise AiProviderError(
                "The AI provider returned an unexpected response."
            ) from None

        return _parse_json_object(content)


def get_ai_provider() -> AiProvider:
    """Return the configured provider or raise 503.

    Nothing here invents a result: an unconfigured server simply cannot
    summarise.
    """
    provider = settings.AI_PROVIDER.strip().lower()
    if not provider or not settings.ai_enabled:
        raise AiUnavailableError()
    if provider in ("openai_compatible", "openai", "groq", "together", "ollama", "local"):
        return OpenAiCompatibleProvider(
            base_url=settings.AI_BASE_URL,
            api_key=settings.AI_API_KEY,
            model=settings.AI_MODEL,
            timeout=settings.AI_TIMEOUT_SECONDS,
        )
    raise AiUnavailableError(
        f"AI_PROVIDER '{settings.AI_PROVIDER}' is not supported. "
        "Use 'openai_compatible'."
    )


# --------------------------------------------------------------------------- utils
_JSON_FENCE = re.compile(r"```(?:json)?\s*(.*?)\s*```", re.DOTALL)


def _parse_json_object(content: str) -> dict:
    """Extract a JSON object from a model reply.

    Models sometimes wrap JSON in a ```json fence or add a sentence around it,
    so the object is located by brace matching before falling back to a hard
    failure.
    """
    if not isinstance(content, str) or not content.strip():
        raise AiProviderError("The AI provider returned an empty response.")

    candidates = [content]
    fenced = _JSON_FENCE.search(content)
    if fenced:
        candidates.insert(0, fenced.group(1))

    for candidate in candidates:
        try:
            parsed = json.loads(candidate)
        except json.JSONDecodeError:
            start = candidate.find("{")
            end = candidate.rfind("}")
            if start == -1 or end <= start:
                continue
            try:
                parsed = json.loads(candidate[start : end + 1])
            except json.JSONDecodeError:
                continue
        if isinstance(parsed, dict):
            return parsed

    raise AiProviderError(
        "The AI provider did not return a structured result. Please try again."
    )


def _clean_text(value, limit: int | None = None) -> str | None:
    """Normalise a model-supplied string, dropping empty values."""
    if not isinstance(value, str):
        return None
    text = value.strip()
    if not text:
        return None
    if limit and len(text) > limit:
        text = text[:limit].rstrip() + "..."
    return text


def _clean_list(value) -> list[str]:
    if not isinstance(value, list):
        return []
    out: list[str] = []
    for item in value:
        text = _clean_text(item if isinstance(item, str) else None, limit=400)
        if text:
            out.append(text)
    return out


def _clean_findings(value) -> list[DateSummaryFinding]:
    """Accept both `["a", "b"]` and `[{"statement": ..., "source": ...}]`."""
    if not isinstance(value, list):
        return []
    out: list[DateSummaryFinding] = []
    for item in value:
        if isinstance(item, str):
            text = _clean_text(item, limit=400)
            if text:
                out.append(DateSummaryFinding(statement=text))
        elif isinstance(item, dict):
            text = _clean_text(item.get("statement") or item.get("finding"), limit=400)
            if text:
                out.append(
                    DateSummaryFinding(
                        statement=text,
                        source=_clean_text(item.get("source"), limit=120),
                    )
                )
    return out


# ------------------------------------------------------------------- date summary
def _build_date_records(context: DateContext) -> dict:
    """Assemble the exact, date-scoped record set handed to the model."""
    return {
        "date": context.date.isoformat(),
        "patient": {
            "code": context.patient_code,
            "name": context.patient_name,
        },
        "consultations": [
            {
                "time": row.consultation_date.isoformat() if row.consultation_date else None,
                "doctor": row.doctor_name,
                "chief_complaint": row.chief_complaint,
                "summary": row.summary,
                "key_changes": row.key_changes,
                "pending_actions": row.pending_actions,
                "missing_information": row.missing_information,
                "follow_up_date": (
                    row.follow_up_date.isoformat() if row.follow_up_date else None
                ),
            }
            for row in context.consultations
        ],
        "appointments": [
            {
                "time": row.appointment_date.isoformat() if row.appointment_date else None,
                "type": row.appointment_type.value,
                "status": row.status.value,
                "reason": row.reason,
                "notes": row.notes,
                "doctor": row.doctor_name,
            }
            for row in context.appointments
        ],
        "investigations": [
            {
                "name": row.name,
                "category": row.category,
                "investigation_date": (
                    row.investigation_date.isoformat()
                    if row.investigation_date
                    else None
                ),
                "status": row.status.value if row.status else None,
                "result_summary": row.result_summary,
                "notes": row.notes,
            }
            for row in context.investigations
        ],
        "medications": [
            {
                "name": row.name,
                "dosage": row.dosage,
                "frequency": row.frequency,
                "route": row.route,
                "status": row.status.value if row.status else None,
                "start_date": row.start_date.isoformat() if row.start_date else None,
                "end_date": row.end_date.isoformat() if row.end_date else None,
                "notes": row.notes,
            }
            for row in context.medications
        ],
        "followups": [
            {
                "title": row.title,
                "description": row.description,
                "due_date": row.due_date.isoformat() if row.due_date else None,
                "status": row.status.value if row.status else None,
                "priority": row.priority.value if row.priority else None,
                "instructions": row.instructions,
            }
            for row in context.followups
        ],
        "documents": [],
    }


def _previous_context_lines(db_lineage: str | None) -> list[str]:
    if not db_lineage:
        return []
    return [
        "The lines below are from the most recent PRECEDING date and are provided",
        "for context only. Prefer the selected date; only compare when a genuine",
        "comparison is supported by these records.",
        db_lineage,
    ]


def summarize_date(
    *,
    context: DateContext,
    document_text: Mapping[str, str] | None = None,
    include_documents: bool = True,
    include_previous_context: bool = True,
    note: str | None = None,
    previous_context: DateContext | None = None,
    provider: AiProvider | None = None,
) -> DateSummary:
    """Summarise every record on the selected date in one pass.

    All consultations, appointments, investigations, medications, follow-ups and
    (optionally) the documents dated to that day go into a single prompt, so the
    result is a consolidated view of the date rather than one record's echo.

    `document_text` maps document id -> extracted text. It is supplied by the
    caller (the router extracts it from storage) so this function never reads
    files, and the text never travels to the browser.
    """
    provider = provider or get_ai_provider()
    texts = document_text or {}

    records = _build_date_records(context)

    if include_documents:
        blocks = []
        for doc in context.documents:
            text = texts.get(str(doc.id))
            if text and len(text) > settings.AI_MAX_DOCUMENT_CHARS:
                text = text[: settings.AI_MAX_DOCUMENT_CHARS] + "\n[...truncated]"
            blocks.append(
                {
                    "file_name": doc.file_name,
                    "document_type": doc.document_type.value,
                    "uploaded_by_role": doc.uploaded_by_role,
                    "description": doc.description,
                    "text_extraction": "available" if text else "not extracted",
                    "extracted_text": text,
                }
            )
        records["documents"] = blocks

    user_parts = [
        "RECORDS",
        json.dumps(records, indent=2, default=str)[: settings.AI_MAX_CONTEXT_CHARS],
    ]

    if include_previous_context and previous_context is not None:
        previous_records = _build_date_records(previous_context)
        previous_records["documents"] = []
        lineage = json.dumps(previous_records, indent=2, default=str)[
            : settings.AI_MAX_CONTEXT_CHARS // 4
        ]
        user_parts.extend(_previous_context_lines(lineage))

    if note:
        user_parts.extend(
            [
                "",
                "CLINICIAN FOCUS (answer this, still using only the records above)",
                _clean_text(note, limit=500),
            ]
        )

    user_parts.extend(
        [
            "",
            f"Produce the JSON object for {context.date.isoformat()}. If a section "
            "has nothing recorded for this date, return an empty list or null - "
            "do not fill it from another date.",
        ]
    )

    system = f"""{NO_FABRICATION_RULES}

Return ONLY a JSON object with exactly these keys:
{{
  "visit_summary": string | null,
  "key_findings": [{{"statement": string, "source": string}}],
  "investigations": [{{"statement": string, "source": string}}],
  "medications": [{{"statement": string, "source": string}}],
  "follow_up": [{{"statement": string, "source": string}}],
  "documents_reviewed": [string],
  "missing_information": [string],
  "comparison_with_previous": string | null
}}

"documents_reviewed" lists the file names you actually read, and only those
whose extracted_text was available.
"""

    raw = provider.complete_json(system=system, user="\n".join(user_parts))

    visit_summary = _clean_text(raw.get("visit_summary"), limit=1200)
    key_findings = _clean_findings(raw.get("key_findings"))
    investigations = _clean_findings(raw.get("investigations"))
    medications = _clean_findings(raw.get("medications"))
    follow_up = _clean_findings(raw.get("follow_up"))
    documents_reviewed = _clean_list(raw.get("documents_reviewed"))
    missing_information = _clean_list(raw.get("missing_information"))

    # Same reasoning as the interpretation guard: an entirely empty result
    # means the model did not summarise this date. Returning it as 200 would
    # render as "nothing happened that day", which is a claim about the patient
    # we cannot support.
    if not (visit_summary or key_findings or investigations or medications or follow_up):
        raise AiProviderError(
            f"The AI provider did not return a summary for {context.date.isoformat()}. "
            "Please try again."
        )

    return DateSummary(
        date=context.date,
        patient_name=context.patient_name,
        visit_summary=visit_summary,
        key_findings=key_findings,
        investigations=investigations,
        medications=medications,
        follow_up=follow_up,
        documents_reviewed=documents_reviewed,
        missing_information=missing_information,
        comparison_with_previous=_clean_text(
            raw.get("comparison_with_previous"), limit=600
        )
        if include_previous_context and previous_context is not None
        else None,
        generated_by=provider.name,
    )


# ------------------------------------------------------- document interpretation
def interpret_document(
    *,
    document: Document,
    extracted_text: str | None,
    question: str | None = None,
    provider: AiProvider | None = None,
) -> DocumentInterpretation:
    """Interpret ONE document.

    Separate from :func:`summarize_date`: this reads a single file and reports
    what that file says, not what happened on a date.
    """
    provider = provider or get_ai_provider()

    if not extracted_text:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=(
                "No text could be extracted from this document, so it cannot be "
                "interpreted. Scanned images need an OCR engine; open the file to "
                "read it directly."
            ),
        )

    text = extracted_text[: settings.AI_MAX_DOCUMENT_CHARS]
    if len(extracted_text) > settings.AI_MAX_DOCUMENT_CHARS:
        text += "\n[...truncated]"

    user_parts = [
        "DOCUMENT",
        json.dumps(
            {
                "file_name": document.file_name,
                "document_type": document.document_type.value,
                "file_type": document.file_type,
            },
            indent=2,
        ),
        "",
        "EXTRACTED TEXT",
        text,
    ]
    if question:
        user_parts.extend(
            ["", "CLINICIAN QUESTION", _clean_text(question, limit=500)]
        )

    system = f"""{NO_FABRICATION_RULES}

You are interpreting ONE document. Report only what that document states.

Return ONLY a JSON object with exactly these keys:
{{
  "reported_findings": string | null,
  "reported_impression": string | null,
  "key_information": [string],
  "not_stated": [string],
  "source_pages": [int]
}}

"not_stated" lists clinically relevant items the document does not mention.
"source_pages" lists the page numbers you used, taken from the [page N] markers
in the extracted text; use [] when the text has no page markers.
"""

    raw = provider.complete_json(system=system, user="\n".join(user_parts))

    pages = raw.get("source_pages")
    clean_pages = (
        [p for p in pages if isinstance(p, int) and p > 0][:20]
        if isinstance(pages, list)
        else []
    )

    reported_findings = _clean_text(raw.get("reported_findings"), limit=2000)
    reported_impression = _clean_text(raw.get("reported_impression"), limit=1000)
    key_information = _clean_list(raw.get("key_information"))
    not_stated = _clean_list(raw.get("not_stated"))

    # A reply with nothing usable in it means the model did not answer the
    # question we asked (a wrong schema, or a refusal). Returning 200 with every
    # field null would look in the UI exactly like "this document states
    # nothing", which is a clinical claim we have no basis for. Fail loudly
    # instead so the doctor sees an error rather than a false negative.
    if not (reported_findings or reported_impression or key_information or not_stated):
        raise AiProviderError(
            "The AI provider did not return an interpretation of this document. "
            "Please try again."
        )

    return DocumentInterpretation(
        document_id=document.id,
        file_name=document.file_name,
        document_type=document.document_type.value,
        reported_findings=reported_findings,
        reported_impression=reported_impression,
        key_information=key_information,
        not_stated=not_stated,
        source_pages=clean_pages,
        generated_by=provider.name,
    )


__all__ = [
    "AiProvider",
    "AiProviderError",
    "AiUnavailableError",
    "OpenAiCompatibleProvider",
    "get_ai_provider",
    "interpret_document",
    "summarize_date",
]