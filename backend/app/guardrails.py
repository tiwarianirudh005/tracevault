"""Regex-based guardrails for masking leaked secrets and PII."""

import re

from app.schemas import AuditRequest, ConfluencePageNode, JiraIssueNode

_AWS_ACCESS_KEY_RE = re.compile(r"\b(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}\b")
_AWS_SECRET_KEY_RE = re.compile(
    r"(?i)(aws_secret_access_key\s*[:=]\s*['\"]?)([A-Za-z0-9/+=]{40})(['\"]?)"
)
_KNOWN_API_KEY_RE = re.compile(
    r"\b(?:"
    r"sk-[A-Za-z0-9_-]{16,}|"
    r"pk_(?:live|test)_[A-Za-z0-9]{16,}|"
    r"ghp_[A-Za-z0-9]{20,}|"
    r"github_pat_[A-Za-z0-9_]{20,}|"
    r"xox[baprs]-[A-Za-z0-9-]{10,}|"
    r"AIza[0-9A-Za-z_-]{30,}|"
    r"ATATT[0-9A-Za-z_-]{20,}"
    r")\b"
)
_BEARER_TOKEN_RE = re.compile(r"(?i)\b(bearer\s+)([A-Za-z0-9\-._~+/]{16,}=*)")
_GENERIC_SECRET_ASSIGN_RE = re.compile(
    r"(?i)\b((?:api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|secret[_-]?key)"
    r"\s*[:=]\s*['\"]?)([A-Za-z0-9_\-./+=]{12,})(['\"]?)"
)
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")


def redact_text(text: str) -> tuple[str, int]:
    """Mask AWS keys, API keys/tokens, and email addresses in a string.

    Returns the sanitized string and the total number of replacements made.
    """
    if not text:
        return text, 0

    total = 0

    text, count = _AWS_ACCESS_KEY_RE.subn("[REDACTED_AWS_KEY]", text)
    total += count

    text, count = _AWS_SECRET_KEY_RE.subn(r"\1[REDACTED_AWS_SECRET]\3", text)
    total += count

    text, count = _KNOWN_API_KEY_RE.subn("[REDACTED_API_KEY]", text)
    total += count

    text, count = _BEARER_TOKEN_RE.subn(r"\1[REDACTED_API_KEY]", text)
    total += count

    text, count = _GENERIC_SECRET_ASSIGN_RE.subn(r"\1[REDACTED_API_KEY]\3", text)
    total += count

    text, count = _EMAIL_RE.subn("[REDACTED_EMAIL]", text)
    total += count

    return text, total


def _redact_list(items: list[str]) -> tuple[list[str], int]:
    redacted_items: list[str] = []
    total = 0
    for item in items:
        sanitized, count = redact_text(item)
        redacted_items.append(sanitized)
        total += count
    return redacted_items, total


def sanitize_request(request: AuditRequest) -> tuple[AuditRequest, int]:
    """Return a copy of the AuditRequest with all text fields redacted."""
    total_redactions = 0

    sanitized_issues: list[JiraIssueNode] = []
    for issue in request.issues:
        summary, c1 = redact_text(issue.summary)
        description, c2 = redact_text(issue.description)
        comments, c3 = _redact_list(issue.comments)
        labels, c4 = _redact_list(issue.labels)
        approvers, c5 = _redact_list(issue.approvers)
        total_redactions += c1 + c2 + c3 + c4 + c5
        sanitized_issues.append(
            issue.model_copy(
                update={
                    "summary": summary,
                    "description": description,
                    "comments": comments,
                    "labels": labels,
                    "approvers": approvers,
                }
            )
        )

    sanitized_pages: list[ConfluencePageNode] = []
    for page in request.pages:
        title, c1 = redact_text(page.title)
        content, c2 = redact_text(page.content)
        labels, c3 = _redact_list(page.labels)
        approved_by, c4 = _redact_list(page.approved_by)
        total_redactions += c1 + c2 + c3 + c4
        sanitized_pages.append(
            page.model_copy(
                update={
                    "title": title,
                    "content": content,
                    "labels": labels,
                    "approved_by": approved_by,
                }
            )
        )

    sanitized_request = request.model_copy(
        update={
            "issues": sanitized_issues,
            "pages": sanitized_pages,
        }
    )
    return sanitized_request, total_redactions
