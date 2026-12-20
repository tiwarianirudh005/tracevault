"""Pydantic v2 request and response schemas for TraceVault."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Framework = Literal["SOC2", "ISO13485"]
Verdict = Literal["CLEAR", "CAUTION", "HOLD"]
GapSeverity = Literal["CRITICAL", "HIGH", "MEDIUM"]
NodeType = Literal["jira_issue", "confluence_page", "approver", "missing"]


class JiraIssueNode(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    key: str = Field(..., min_length=1, description="Jira issue key, e.g. SEC-101")
    summary: str = Field(..., description="Issue summary/title")
    description: str = Field(default="", description="Issue description body")
    status: str = Field(..., min_length=1, description="Workflow status, e.g. Done")
    issue_type: str = Field(default="Story", description="Jira issue type")
    approvers: list[str] = Field(
        default_factory=list,
        description="Assigned or recorded approvers/roles (e.g. Security, QA)",
    )
    approval_status: str | None = Field(
        default=None,
        description="Approval state such as Approved, Pending, or Rejected",
    )
    labels: list[str] = Field(default_factory=list)
    linked_page_ids: list[str] = Field(
        default_factory=list,
        description="IDs of linked Confluence specification or risk pages",
    )
    has_approval_evidence: bool = Field(
        default=False,
        description="Whether explicit approval evidence is attached to the issue",
    )
    comments: list[str] = Field(default_factory=list)


class ConfluencePageNode(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    id: str = Field(..., min_length=1, description="Confluence page ID")
    title: str = Field(..., description="Confluence page title")
    content: str = Field(default="", description="Confluence page body text")
    page_type: str = Field(
        default="spec",
        description="Document category such as spec, risk, design, or approval",
    )
    url: str | None = None
    approved_by: list[str] = Field(default_factory=list)
    labels: list[str] = Field(default_factory=list)
    space_key: str | None = None


class GraphEdge(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    source: str = Field(..., min_length=1)
    target: str = Field(..., min_length=1)
    relationship: str = Field(default="RELATES_TO")
    verified: bool = Field(
        default=True,
        description="Whether the edge is verified in the Teamwork Graph",
    )


class GraphNode(BaseModel):
    id: str
    label: str
    node_type: NodeType
    status: str = "OK"
    metadata: dict[str, str | int | bool | list[str]] = Field(default_factory=dict)


class AuditGap(BaseModel):
    gap_id: str
    severity: GapSeverity
    category: str
    control: str
    title: str
    description: str
    remediation: str
    issue_key: str | None = None
    page_id: str | None = None


class AuditRequest(BaseModel):
    project_key: str = Field(..., min_length=1)
    issues: list[JiraIssueNode]
    pages: list[ConfluencePageNode]
    graph_links: list[GraphEdge] = Field(default_factory=list)
    framework: Framework = "SOC2"


class AuditResponse(BaseModel):
    project_key: str
    framework: Framework
    readiness_score: int = Field(..., ge=0, le=100)
    verdict: Verdict
    gaps: list[AuditGap]
    graph_nodes: list[GraphNode]
    graph_edges: list[GraphEdge]
    redaction_count: int = Field(..., ge=0)
    summary: str
    evaluated_issues: int = Field(..., ge=0)
    evaluated_pages: int = Field(..., ge=0)
    processing_time_ms: float = Field(..., ge=0.0)


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    service: str = "tracevault"
