"""FastAPI entrypoint for TraceVault."""

import hmac
import os

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Security, status
from fastapi.security import APIKeyHeader

from app.engine import run_audit
from app.guardrails import sanitize_request
from app.schemas import AuditRequest, AuditResponse, HealthResponse

_api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)


def verify_api_key(api_key: str | None = Security(_api_key_header)) -> str:
    """Validate X-API-Key against TRACEVAULT_API_KEY (default 'dev-key')."""
    expected = os.getenv("TRACEVAULT_API_KEY") or "dev-key"
    if not api_key or not hmac.compare_digest(api_key, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing API key",
            headers={"WWW-Authenticate": "ApiKey"},
        )
    return api_key


app = FastAPI(
    title="TraceVault API",
    description="Compliance traceability auditor for Jira and Confluence (SOC2 / ISO-13485).",
    version="1.0.0",
)

api_v1 = APIRouter(prefix="/api/v1", dependencies=[Depends(verify_api_key)])


@app.get("/health", response_model=HealthResponse, tags=["health"])
def health() -> HealthResponse:
    """Public liveness check."""
    return HealthResponse(status="ok", service="tracevault")


@api_v1.post("/audit", response_model=AuditResponse, tags=["audit"])
def audit(payload: AuditRequest) -> AuditResponse:
    """Redact secrets/PII and run deterministic compliance traceability auditing."""
    sanitized_payload, redaction_count = sanitize_request(payload)
    return run_audit(sanitized_payload, redaction_count=redaction_count)


app.include_router(api_v1)
