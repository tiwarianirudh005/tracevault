"""Pytest suite for TraceVault FastAPI backend."""

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
AUTH_HEADERS = {"X-API-Key": "dev-key"}


def test_health_is_public() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "tracevault"


def test_audit_returns_401_without_api_key() -> None:
    payload = {
        "project_key": "SEC",
        "issues": [],
        "pages": [],
        "framework": "SOC2",
    }
    missing = client.post("/api/v1/audit", json=payload)
    assert missing.status_code == 401

    invalid = client.post("/api/v1/audit", json=payload, headers={"X-API-Key": "wrong-key"})
    assert invalid.status_code == 401


def test_compliant_chain_returns_clear() -> None:
    payload = {
        "project_key": "MED",
        "framework": "ISO13485",
        "issues": [
            {
                "key": "MED-101",
                "summary": "Implement TLS 1.3 telemetry encryption",
                "description": "Encrypt device telemetry in transit per spec.",
                "status": "Done",
                "issue_type": "Story",
                "approvers": ["Security Lead", "QA Engineer"],
                "approval_status": "Approved",
                "linked_page_ids": ["PAGE-1", "PAGE-2"],
                "has_approval_evidence": True,
            }
        ],
        "pages": [
            {
                "id": "PAGE-1",
                "title": "Telemetry Encryption Specification",
                "content": "Design spec for TLS 1.3 channel encryption.",
                "page_type": "spec",
                "approved_by": ["Security Lead"],
            },
            {
                "id": "PAGE-2",
                "title": "Telemetry Risk Assessment",
                "content": "FMEA risk evaluation and mitigations.",
                "page_type": "risk",
                "approved_by": ["QA Engineer"],
            },
        ],
        "graph_links": [
            {
                "source": "MED-101",
                "target": "PAGE-1",
                "relationship": "DOCUMENTS",
                "verified": True,
            },
            {
                "source": "MED-101",
                "target": "PAGE-2",
                "relationship": "MITIGATES",
                "verified": True,
            },
        ],
    }

    response = client.post("/api/v1/audit", json=payload, headers=AUTH_HEADERS)
    assert response.status_code == 200
    body = response.json()
    assert body["verdict"] == "CLEAR"
    assert body["readiness_score"] == 100
    assert body["gaps"] == []
    assert body["redaction_count"] == 0
    assert body["processing_time_ms"] < 50.0
    assert len(body["graph_nodes"]) >= 3
    assert len(body["graph_edges"]) >= 2


def test_orphan_done_issue_returns_hold_with_critical_gap() -> None:
    payload = {
        "project_key": "PAY",
        "framework": "SOC2",
        "issues": [
            {
                "key": "PAY-404",
                "summary": "Bypass payment webhook verification",
                "description": "Shipped directly without spec or sign-off.",
                "status": "Done",
                "approvers": [],
                "linked_page_ids": [],
                "has_approval_evidence": False,
            }
        ],
        "pages": [],
        "graph_links": [],
    }

    response = client.post("/api/v1/audit", json=payload, headers=AUTH_HEADERS)
    assert response.status_code == 200
    body = response.json()
    assert body["verdict"] == "HOLD"
    assert body["readiness_score"] < 60
    critical_gaps = [gap for gap in body["gaps"] if gap["severity"] == "CRITICAL"]
    assert len(critical_gaps) >= 1
    assert any(gap["category"] == "ORPHAN_UNAPPROVED_ISSUE" for gap in critical_gaps)


def test_secret_and_pii_redaction() -> None:
    aws_key = "AKIAIOSFODNN7EXAMPLE"
    api_key = "sk-test1234567890abcdef1234"
    email = "alice.security@example.com"

    payload = {
        "project_key": "OPS",
        "framework": "SOC2",
        "issues": [
            {
                "key": "OPS-7",
                "summary": f"Rotate key {aws_key}",
                "description": f"Leaked token {api_key}; contact {email} immediately.",
                "status": "In Review",
                "approvers": [f"Security ({email})"],
                "approval_status": "Approved",
                "linked_page_ids": ["DOC-9"],
                "has_approval_evidence": True,
            }
        ],
        "pages": [
            {
                "id": "DOC-9",
                "title": "Rotation Spec",
                "content": f"Owner: {email}, fallback api_key=supersecretkey987654",
                "page_type": "spec",
                "approved_by": ["QA Lead"],
            }
        ],
        "graph_links": [
            {
                "source": "OPS-7",
                "target": "DOC-9",
                "relationship": "DOCUMENTS",
                "verified": True,
            }
        ],
    }

    response = client.post("/api/v1/audit", json=payload, headers=AUTH_HEADERS)
    assert response.status_code == 200
    body = response.json()
    assert body["redaction_count"] >= 5

    raw_text = response.text
    assert aws_key not in raw_text
    assert api_key not in raw_text
    assert email not in raw_text
    assert "supersecretkey987654" not in raw_text
