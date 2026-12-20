"""Deterministic compliance traceability audit engine (no network calls)."""

import re
import time

from app.schemas import (
    AuditGap,
    AuditRequest,
    AuditResponse,
    ConfluencePageNode,
    Framework,
    GapSeverity,
    GraphEdge,
    GraphNode,
    Verdict,
)

_DONE_OR_REVIEW_STATUSES = {
    "done",
    "closed",
    "resolved",
    "released",
    "shipped",
    "in review",
    "in-review",
    "in_review",
    "review",
    "code review",
    "ready for release",
    "pending approval",
}

_APPROVED_STATUSES = {"approved", "verified", "signed-off", "signed off"}
_REJECTED_STATUSES = {"rejected", "denied", "blocked"}

_SPEC_PAGE_TYPES = {
    "spec",
    "specification",
    "design",
    "rfc",
    "adr",
    "requirements",
    "risk",
    "hazard",
    "fmea",
    "dhf",
}
_RISK_PAGE_TYPES = {"risk", "hazard", "fmea", "threat-model", "threat_model"}

_APPROVAL_EDGE_TYPES = {"approved_by", "verified_by", "signed_off_by", "approves"}

_APPROVER_ROLE_RE = re.compile(
    r"(?i)\b(?:security|sec|appsec|infosec|ciso|qa|quality|quality\s+assurance|"
    r"compliance|regulator|ra/qa|raqa|tester)\b"
)
_SPEC_KEYWORD_RE = re.compile(
    r"(?i)\b(?:spec|specification|design|architecture|requirements?|rfc|adr|risk|fmea|hazard)\b"
)
_RISK_KEYWORD_RE = re.compile(r"(?i)\b(?:risk|fmea|hazard|threat)\b")

_SEVERITY_PENALTY: dict[GapSeverity, int] = {
    "CRITICAL": 35,
    "HIGH": 15,
    "MEDIUM": 5,
}
_SEVERITY_RANK: dict[GapSeverity, int] = {
    "CRITICAL": 3,
    "HIGH": 2,
    "MEDIUM": 1,
}

_CONTROLS: dict[Framework, dict[str, str]] = {
    "SOC2": {
        "MISSING_CONFLUENCE_DOC": "CC8.1",
        "BROKEN_DOC_LINK": "CC8.1",
        "MISSING_SPEC_OR_RISK_DOC": "CC3.2",
        "MISSING_RISK_ASSESSMENT": "CC3.2",
        "MISSING_SECURITY_QA_APPROVER": "CC6.1",
        "ORPHAN_UNAPPROVED_ISSUE": "CC8.1",
        "REJECTED_APPROVAL": "CC6.1",
        "UNVERIFIED_GRAPH_LINK": "CC7.2",
        "DANGLING_GRAPH_EDGE": "CC7.2",
    },
    "ISO13485": {
        "MISSING_CONFLUENCE_DOC": "4.2.4",
        "BROKEN_DOC_LINK": "4.2.4",
        "MISSING_SPEC_OR_RISK_DOC": "7.3.3",
        "MISSING_RISK_ASSESSMENT": "7.3.9",
        "MISSING_SECURITY_QA_APPROVER": "7.3.6",
        "ORPHAN_UNAPPROVED_ISSUE": "7.3.7",
        "REJECTED_APPROVAL": "7.3.6",
        "UNVERIFIED_GRAPH_LINK": "4.2.5",
        "DANGLING_GRAPH_EDGE": "4.2.5",
    },
}


def _is_spec_or_risk_page(page: ConfluencePageNode) -> bool:
    if page.page_type.strip().lower() in _SPEC_PAGE_TYPES:
        return True
    haystack = " ".join([page.title, *page.labels])
    return bool(_SPEC_KEYWORD_RE.search(haystack))


def _is_risk_page(page: ConfluencePageNode) -> bool:
    if page.page_type.strip().lower() in _RISK_PAGE_TYPES:
        return True
    haystack = " ".join([page.title, *page.labels])
    return bool(_RISK_KEYWORD_RE.search(haystack))


def _has_security_or_qa_approver(candidates: list[str]) -> bool:
    return any(_APPROVER_ROLE_RE.search(entry) for entry in candidates)


def _approver_node_id(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", name.strip().lower()).strip("_") or "unknown"
    return f"approver:{slug}"


def run_audit(request: AuditRequest, redaction_count: int = 0) -> AuditResponse:
    """Evaluate compliance traceability across Jira, Confluence, and Teamwork Graph."""
    start = time.perf_counter()

    controls = _CONTROLS[request.framework]
    issues_by_key = {issue.key: issue for issue in request.issues}
    pages_by_id = {page.id: page for page in request.pages}

    # Index Teamwork Graph edges for O(1) lookups.
    explicit_pairs: set[tuple[str, str]] = set()
    neighbors: dict[str, set[str]] = {}
    approval_edge_sources: set[str] = set()
    verified_page_ids: set[str] = set()

    for edge in request.graph_links:
        explicit_pairs.add((edge.source, edge.target))
        explicit_pairs.add((edge.target, edge.source))
        neighbors.setdefault(edge.source, set()).add(edge.target)
        neighbors.setdefault(edge.target, set()).add(edge.source)
        if edge.relationship.strip().lower() in _APPROVAL_EDGE_TYPES and edge.verified:
            approval_edge_sources.add(edge.source)
            approval_edge_sources.add(edge.target)
        if edge.verified:
            if edge.source in pages_by_id:
                verified_page_ids.add(edge.source)
            if edge.target in pages_by_id:
                verified_page_ids.add(edge.target)

    gaps: list[AuditGap] = []
    worst_severity_by_issue: dict[str, GapSeverity] = {}
    graph_edges: list[GraphEdge] = []
    seen_edges: set[tuple[str, str, str]] = set()
    approver_nodes: dict[str, GraphNode] = {}

    def add_gap(
        severity: GapSeverity,
        category: str,
        title: str,
        description: str,
        remediation: str,
        issue_key: str | None = None,
        page_id: str | None = None,
    ) -> None:
        gaps.append(
            AuditGap(
                gap_id=f"GAP-{len(gaps) + 1:03d}",
                severity=severity,
                category=category,
                control=controls[category],
                title=title,
                description=description,
                remediation=remediation,
                issue_key=issue_key,
                page_id=page_id,
            )
        )
        if issue_key is not None:
            current = worst_severity_by_issue.get(issue_key)
            if current is None or _SEVERITY_RANK[severity] > _SEVERITY_RANK[current]:
                worst_severity_by_issue[issue_key] = severity

    def add_edge(edge: GraphEdge) -> None:
        key = (edge.source, edge.target, edge.relationship)
        if key not in seen_edges:
            seen_edges.add(key)
            graph_edges.append(edge)

    def ensure_approver_node(name: str) -> str:
        node_id = _approver_node_id(name)
        if node_id not in approver_nodes:
            approver_nodes[node_id] = GraphNode(
                id=node_id,
                label=name,
                node_type="approver",
                status="VERIFIED",
            )
        return node_id

    # Seed explicit Teamwork Graph edges and check for dangling or unverified links.
    known_node_ids = set(issues_by_key.keys()) | set(pages_by_id.keys())
    for edge in request.graph_links:
        add_edge(edge)
        rel_lower = edge.relationship.strip().lower()
        is_approval_edge = rel_lower in _APPROVAL_EDGE_TYPES

        if not edge.verified:
            add_gap(
                severity="MEDIUM",
                category="UNVERIFIED_GRAPH_LINK",
                title=f"Unverified Teamwork Graph link {edge.source} -> {edge.target}",
                description=(
                    f"Graph relationship '{edge.relationship}' between {edge.source} "
                    f"and {edge.target} is marked unverified."
                ),
                remediation="Re-sync and verify the link in the Atlassian Teamwork Graph.",
                issue_key=edge.source if edge.source in issues_by_key else None,
                page_id=edge.target if edge.target in pages_by_id else None,
            )

        if (
            not is_approval_edge
            and edge.source not in known_node_ids
            and edge.target not in known_node_ids
        ):
            add_gap(
                severity="MEDIUM",
                category="DANGLING_GRAPH_EDGE",
                title=f"Dangling Teamwork Graph edge {edge.source} -> {edge.target}",
                description="Neither endpoint of this graph edge matches a submitted issue or page.",
                remediation="Remove stale graph links or include the missing artifacts in the audit.",
            )

    # Evaluate each Jira issue against traceability & approval controls.
    for issue in request.issues:
        status_norm = issue.status.strip().lower()
        is_done_or_review = status_norm in _DONE_OR_REVIEW_STATUSES
        approval_norm = (issue.approval_status or "").strip().lower()

        # Resolve linked Confluence pages from both linked_page_ids and graph_links.
        linked_pages: dict[str, ConfluencePageNode] = {}
        for page_id in issue.linked_page_ids:
            page = pages_by_id.get(page_id)
            if page is None:
                add_gap(
                    severity="HIGH",
                    category="BROKEN_DOC_LINK",
                    title=f"{issue.key} references missing Confluence page {page_id}",
                    description=(
                        f"Jira issue {issue.key} lists page '{page_id}' in linked_page_ids, "
                        "but it was not found in Confluence pages."
                    ),
                    remediation=f"Restore page {page_id} or update {issue.key} to link a valid spec/risk page.",
                    issue_key=issue.key,
                    page_id=page_id,
                )
            else:
                linked_pages[page.id] = page
                if (issue.key, page.id) not in explicit_pairs:
                    add_edge(
                        GraphEdge(
                            source=issue.key,
                            target=page.id,
                            relationship="UNVERIFIED_LINK",
                            verified=False,
                        )
                    )
                    add_gap(
                        severity="MEDIUM",
                        category="UNVERIFIED_GRAPH_LINK",
                        title=f"{issue.key} link to {page.id} missing from Teamwork Graph",
                        description=(
                            f"Issue {issue.key} references Confluence page {page.id}, "
                            "but no corresponding Teamwork Graph edge was provided."
                        ),
                        remediation="Establish a verified Teamwork Graph link between the issue and page.",
                        issue_key=issue.key,
                        page_id=page.id,
                    )

        for neighbor_id in neighbors.get(issue.key, set()):
            if neighbor_id in pages_by_id:
                linked_pages[neighbor_id] = pages_by_id[neighbor_id]

        # 1. Confluence spec/risk doc linkage check.
        page_list = list(linked_pages.values())
        if not page_list:
            add_gap(
                severity="HIGH",
                category="MISSING_CONFLUENCE_DOC",
                title=f"{issue.key} lacks a linked Confluence spec or risk doc",
                description=(
                    f"No valid Confluence specification or risk page is linked to {issue.key} "
                    f"(status: {issue.status})."
                ),
                remediation=f"Link an approved Confluence spec or risk assessment page to {issue.key}.",
                issue_key=issue.key,
            )
        else:
            has_spec_or_risk = any(_is_spec_or_risk_page(page) for page in page_list)
            if not has_spec_or_risk:
                add_gap(
                    severity="MEDIUM",
                    category="MISSING_SPEC_OR_RISK_DOC",
                    title=f"{issue.key} linked pages are not classified as spec or risk docs",
                    description=(
                        f"Pages linked to {issue.key} lack spec, design, or risk classification."
                    ),
                    remediation="Attach a Confluence specification, design, or risk assessment document.",
                    issue_key=issue.key,
                )
            elif (
                request.framework == "ISO13485"
                and is_done_or_review
                and not any(_is_risk_page(page) for page in page_list)
            ):
                add_gap(
                    severity="MEDIUM",
                    category="MISSING_RISK_ASSESSMENT",
                    title=f"{issue.key} lacks an ISO 13485 risk assessment document",
                    description=(
                        f"Issue {issue.key} is '{issue.status}' under ISO13485 without a linked "
                        "risk, hazard, or FMEA document."
                    ),
                    remediation="Link a risk analysis or FMEA page before closing or releasing.",
                    issue_key=issue.key,
                )

        # Record approver nodes & edges.
        all_approvers = list(issue.approvers)
        for approver in issue.approvers:
            approver_id = ensure_approver_node(approver)
            add_edge(
                GraphEdge(
                    source=issue.key,
                    target=approver_id,
                    relationship="APPROVED_BY",
                    verified=True,
                )
            )
        for page in page_list:
            all_approvers.extend(page.approved_by)
            for approver in page.approved_by:
                approver_id = ensure_approver_node(approver)
                add_edge(
                    GraphEdge(
                        source=page.id,
                        target=approver_id,
                        relationship="APPROVED_BY",
                        verified=True,
                    )
                )

        # 2. Security / QA approver check.
        if approval_norm in _REJECTED_STATUSES:
            add_gap(
                severity="CRITICAL",
                category="REJECTED_APPROVAL",
                title=f"{issue.key} has rejected approval status",
                description=f"Approval status on {issue.key} is '{issue.approval_status}'.",
                remediation="Resolve reviewer findings and obtain fresh Security/QA approval.",
                issue_key=issue.key,
            )

        has_sec_qa = _has_security_or_qa_approver(all_approvers)
        if not has_sec_qa:
            add_gap(
                severity="HIGH" if is_done_or_review else "MEDIUM",
                category="MISSING_SECURITY_QA_APPROVER",
                title=f"{issue.key} is missing a Security or QA approver",
                description=(
                    f"No Security or QA approver was found on {issue.key} or its linked Confluence docs."
                ),
                remediation="Assign a Security or QA reviewer and record their sign-off.",
                issue_key=issue.key,
            )

        # 3. Orphan Done / In-Review ticket without approval evidence check.
        has_page_approval = any(bool(page.approved_by) for page in page_list)
        has_evidence = (
            issue.has_approval_evidence
            or approval_norm in _APPROVED_STATUSES
            or has_page_approval
            or issue.key in approval_edge_sources
        )
        if is_done_or_review and not has_evidence:
            add_gap(
                severity="CRITICAL",
                category="ORPHAN_UNAPPROVED_ISSUE",
                title=f"Orphan {issue.status} issue {issue.key} has no approval evidence",
                description=(
                    f"Issue {issue.key} is in '{issue.status}' state without recorded approval "
                    "evidence (no sign-off flag, approved status, page approval, or approval edge)."
                ),
                remediation=(
                    f"Attach Security/QA approval evidence to {issue.key} or move it back "
                    "out of review/done until sign-off is complete."
                ),
                issue_key=issue.key,
            )

    # Assemble graph nodes for issues, pages, and approvers.
    graph_nodes: list[GraphNode] = []
    for issue in request.issues:
        worst = worst_severity_by_issue.get(issue.key)
        if worst == "CRITICAL":
            node_status = "CRITICAL"
        elif worst in {"HIGH", "MEDIUM"}:
            node_status = "WARNING"
        else:
            node_status = "OK"
        graph_nodes.append(
            GraphNode(
                id=issue.key,
                label=f"{issue.key}: {issue.summary}",
                node_type="jira_issue",
                status=node_status,
                metadata={
                    "workflow_status": issue.status,
                    "issue_type": issue.issue_type,
                    "approval_status": issue.approval_status or "Unspecified",
                },
            )
        )

    for page in request.pages:
        is_verified = page.id in verified_page_ids or bool(page.approved_by)
        graph_nodes.append(
            GraphNode(
                id=page.id,
                label=page.title,
                node_type="confluence_page",
                status="VERIFIED" if is_verified else "OK",
                metadata={
                    "page_type": page.page_type,
                    "approved_by": page.approved_by,
                },
            )
        )

    graph_nodes.extend(approver_nodes.values())

    # Compute deterministic readiness score & verdict.
    penalty = sum(_SEVERITY_PENALTY[gap.severity] for gap in gaps)
    readiness_score = max(0, min(100, 100 - penalty))

    has_critical = any(gap.severity == "CRITICAL" for gap in gaps)
    has_high = any(gap.severity == "HIGH" for gap in gaps)
    if has_critical or readiness_score < 60:
        verdict: Verdict = "HOLD"
    elif has_high or readiness_score < 85:
        verdict = "CAUTION"
    else:
        verdict = "CLEAR"

    critical_count = sum(1 for gap in gaps if gap.severity == "CRITICAL")
    high_count = sum(1 for gap in gaps if gap.severity == "HIGH")
    medium_count = sum(1 for gap in gaps if gap.severity == "MEDIUM")
    summary = (
        f"{request.framework} audit for {request.project_key}: verdict={verdict}, "
        f"score={readiness_score}/100 across {len(request.issues)} issue(s) and "
        f"{len(request.pages)} page(s) ({critical_count} critical, {high_count} high, "
        f"{medium_count} medium gap(s); {redaction_count} redaction(s))."
    )

    elapsed_ms = round((time.perf_counter() - start) * 1000.0, 3)

    return AuditResponse(
        project_key=request.project_key,
        framework=request.framework,
        readiness_score=readiness_score,
        verdict=verdict,
        gaps=gaps,
        graph_nodes=graph_nodes,
        graph_edges=graph_edges,
        redaction_count=redaction_count,
        summary=summary,
        evaluated_issues=len(request.issues),
        evaluated_pages=len(request.pages),
        processing_time_ms=elapsed_ms,
    )
