/**
 * Formatting, contract normalization, clipboard, and report export utilities.
 * Keeps all fields aligned with `forge-app/src/index.js` and `backend/app/schemas.py`.
 */

export const FRAMEWORK_OPTIONS = [
    { value: 'SOC2', label: 'SOC2', subtitle: 'Trust Services Criteria' },
    { value: 'ISO13485', label: 'ISO-13485', subtitle: 'Medical Device QMS' },
];

export const SEVERITY_ORDER = {
    CRITICAL: 0,
    HIGH: 1,
    MEDIUM: 2,
};

export const AUDIT_STEPS = [
    { key: 'fetch', label: 'Fetching Jira & Confluence...', afterMs: 0, percent: 26 },
    { key: 'twg', label: 'Querying Teamwork Graph...', afterMs: 1600, percent: 58 },
    { key: 'audit', label: 'Running Deterministic Audit...', afterMs: 3400, percent: 84 },
    { key: 'cold', label: 'Awaiting audit engine (Render cold start)...', afterMs: 9500, percent: 92 },
];

export function formatFrameworkLabel(framework) {
    return String(framework || '').toUpperCase() === 'ISO13485' ? 'ISO-13485' : 'SOC2';
}

export function formatLatency(ms) {
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) {
        return '--';
    }
    if (ms >= 1000) {
        return `${(ms / 1000).toFixed(2)}s`;
    }
    if (ms < 10 && ms % 1 !== 0) {
        return `${ms.toFixed(1)} ms`;
    }
    return `${Math.round(ms)} ms`;
}

export function formatNumber(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return '0';
    }
    return value.toLocaleString('en-US');
}

export function formatCategory(category) {
    if (!category) {
        return 'General';
    }
    return String(category)
        .toLowerCase()
        .split('_')
        .filter(Boolean)
        .map((part) => {
            if (part === 'qa') return 'QA';
            if (part === 'doc') return 'Doc';
            return part.charAt(0).toUpperCase() + part.slice(1);
        })
        .join(' ');
}

export function formatRelationship(rel) {
    if (!rel) {
        return 'RELATES TO';
    }
    return String(rel).replace(/_/g, ' ').trim().toUpperCase();
}

export function sanitizeExternalUrl(url) {
    if (!url || typeof url !== 'string') {
        return null;
    }
    const trimmed = url.trim();
    if (/^https?:\/\//i.test(trimmed)) {
        return trimmed;
    }
    return null;
}

export function getVerdictMeta(verdict) {
    const normalized = String(verdict || 'HOLD').toUpperCase();
    if (normalized === 'CLEAR') {
        return { key: 'CLEAR', label: 'CLEAR', tone: 'success', description: 'Audit ready' };
    }
    if (normalized === 'CAUTION') {
        return { key: 'CAUTION', label: 'CAUTION', tone: 'warning', description: 'Review recommended' };
    }
    return { key: 'HOLD', label: 'HOLD', tone: 'danger', description: 'Release blocked' };
}

export function getSeverityMeta(severity) {
    const normalized = String(severity || 'MEDIUM').toUpperCase();
    if (normalized === 'CRITICAL') {
        return { key: 'CRITICAL', label: 'Critical', tone: 'danger', rank: 0 };
    }
    if (normalized === 'HIGH') {
        return { key: 'HIGH', label: 'High', tone: 'warning', rank: 1 };
    }
    return { key: 'MEDIUM', label: 'Medium', tone: 'neutral', rank: 2 };
}

export function getNodeStatusMeta(status) {
    const normalized = String(status || 'OK').toUpperCase();
    if (normalized === 'CRITICAL' || normalized === 'MISSING') {
        return { label: normalized === 'MISSING' ? 'Missing' : 'Critical', tone: 'danger' };
    }
    if (normalized === 'WARNING' || normalized === 'UNVERIFIED') {
        return { label: normalized === 'UNVERIFIED' ? 'Unverified' : 'Warning', tone: 'warning' };
    }
    if (normalized === 'VERIFIED' || normalized === 'OK') {
        return { label: normalized === 'VERIFIED' ? 'Verified' : 'OK', tone: 'success' };
    }
    return { label: normalized, tone: 'neutral' };
}

export function getTwgStatusMeta(twgStatus) {
    const state = String(twgStatus?.state || 'fallback').toLowerCase();
    if (state === 'live') {
        return { label: 'TWG Live', tone: 'success', short: 'Verified' };
    }
    if (state === 'partial') {
        return { label: 'TWG Partial', tone: 'warning', short: 'Partial' };
    }
    if (state === 'unindexed') {
        return { label: 'TWG Unindexed', tone: 'neutral', short: 'Unindexed' };
    }
    return { label: 'Jira Fallback', tone: 'neutral', short: 'Fallback' };
}

/**
 * Defensively normalize a resolver `runAudit` response so components never crash
 * on optional or missing fields across empty or partially configured Jira projects.
 */
export function normalizeAuditResult(raw) {
    if (!raw || typeof raw !== 'object') {
        return null;
    }

    const audit = raw.audit && typeof raw.audit === 'object' ? raw.audit : {};
    const gaps = Array.isArray(audit.gaps) ? audit.gaps.filter(Boolean) : [];
    const sortedGaps = [...gaps].sort((a, b) => {
        const ra = SEVERITY_ORDER[String(a?.severity || '').toUpperCase()] ?? 99;
        const rb = SEVERITY_ORDER[String(b?.severity || '').toUpperCase()] ?? 99;
        if (ra !== rb) return ra - rb;
        return String(a?.gap_id || '').localeCompare(String(b?.gap_id || ''));
    });

    const graphNodes = Array.isArray(audit.graph_nodes) ? audit.graph_nodes.filter((n) => n && n.id) : [];
    const graphEdges = Array.isArray(audit.graph_edges)
        ? audit.graph_edges.filter((e) => e && e.source && e.target)
        : [];

    let critical = 0;
    let high = 0;
    let medium = 0;
    for (const gap of sortedGaps) {
        const sev = String(gap?.severity || '').toUpperCase();
        if (sev === 'CRITICAL') critical += 1;
        else if (sev === 'HIGH') high += 1;
        else if (sev === 'MEDIUM') medium += 1;
    }

    const scoreRaw = typeof audit.readiness_score === 'number' ? audit.readiness_score : 0;
    const readinessScore = Math.max(0, Math.min(100, Math.round(scoreRaw)));

    return {
        ok: Boolean(raw.ok),
        projectKey: String(audit.project_key || raw.projectKey || '').trim(),
        framework: String(audit.framework || raw.framework || 'SOC2').toUpperCase() === 'ISO13485'
            ? 'ISO13485'
            : 'SOC2',
        siteUrl: raw.siteUrl || null,
        issuesCount: typeof audit.evaluated_issues === 'number'
            ? audit.evaluated_issues
            : (typeof raw.issuesCount === 'number' ? raw.issuesCount : 0),
        pagesCount: typeof audit.evaluated_pages === 'number'
            ? audit.evaluated_pages
            : (typeof raw.pagesCount === 'number' ? raw.pagesCount : 0),
        confluenceAvailable: raw.confluenceAvailable !== false,
        confluenceNote: raw.confluenceNote || null,
        twgStatus: raw.twgStatus && typeof raw.twgStatus === 'object'
            ? {
                state: raw.twgStatus.state || 'fallback',
                available: Boolean(raw.twgStatus.available),
                usedFallback: Boolean(raw.twgStatus.usedFallback),
                method: raw.twgStatus.method || 'none',
                queriedIssues: raw.twgStatus.queriedIssues || 0,
                twgEdgeCount: raw.twgStatus.twgEdgeCount || 0,
                fallbackEdgeCount: raw.twgStatus.fallbackEdgeCount || 0,
                totalEdgeCount: raw.twgStatus.totalEdgeCount || 0,
                message: raw.twgStatus.message || '',
                error: raw.twgStatus.error || null,
            }
            : null,
        backendLatencyMs: typeof raw.backendLatencyMs === 'number' ? raw.backendLatencyMs : null,
        processingTimeMs: typeof audit.processing_time_ms === 'number' ? audit.processing_time_ms : null,
        endpointUsed: raw.endpointUsed || '',
        issueMetaByKey: raw.issueMetaByKey && typeof raw.issueMetaByKey === 'object'
            ? raw.issueMetaByKey
            : {},
        readinessScore,
        verdict: String(audit.verdict || 'HOLD').toUpperCase(),
        redactionCount: typeof audit.redaction_count === 'number' ? audit.redaction_count : 0,
        summary: typeof audit.summary === 'string' ? audit.summary : '',
        gaps: sortedGaps,
        gapCounts: {
            total: sortedGaps.length,
            critical,
            high,
            medium,
        },
        graphNodes,
        graphEdges,
        auditedAt: new Date().toISOString(),
    };
}

export function stripIssuePrefix(node) {
    if (!node) return '';
    const label = String(node.label || node.id || '');
    if (node.node_type === 'jira_issue') {
        const prefix = `${node.id}:`;
        if (label.startsWith(prefix)) {
            return label.slice(prefix.length).trim();
        }
    }
    return label;
}

export function buildRemediationSnippet(node, relatedGaps, framework) {
    const fwLabel = formatFrameworkLabel(framework);
    const lines = [
        `### Remediation Checklist — ${node?.id || 'Finding'} (${fwLabel})`,
    ];

    if (node?.label) {
        lines.push(`Artifact: ${node.label}`);
    }

    if (!relatedGaps || relatedGaps.length === 0) {
        lines.push('- [x] No open compliance controls failing for this artifact.');
        return lines.join('\n');
    }

    lines.push('');
    for (const gap of relatedGaps) {
        const sev = String(gap.severity || 'MEDIUM').toUpperCase();
        const control = gap.control || 'UNMAPPED';
        const title = gap.title || 'Compliance gap';
        const remediation = gap.remediation || 'Review and attach compliance evidence.';
        lines.push(`- [ ] **[${sev} | ${control}]** ${title}`);
        lines.push(`  - Action: ${remediation}`);
    }

    return lines.join('\n');
}

export function buildSingleGapSnippet(gap, framework) {
    const fwLabel = formatFrameworkLabel(framework);
    const lines = [
        `### ${gap.gap_id || 'GAP'} — ${gap.title || 'Compliance Finding'}`,
        `- Framework: ${fwLabel}`,
        `- Control: ${gap.control || 'UNMAPPED'}`,
        `- Severity: ${gap.severity || 'MEDIUM'}`,
    ];
    if (gap.issue_key) lines.push(`- Jira Issue: ${gap.issue_key}`);
    if (gap.page_id) lines.push(`- Confluence Page ID: ${gap.page_id}`);
    if (gap.description) lines.push(`- Finding: ${gap.description}`);
    if (gap.remediation) lines.push(`- Remediation: ${gap.remediation}`);
    return lines.join('\n');
}

export function buildMarkdownReport(result) {
    if (!result) return '';
    const fwLabel = formatFrameworkLabel(result.framework);
    const lines = [
        `# TraceVault Compliance Audit Report`,
        ``,
        `- **Project:** \`${result.projectKey}\``,
        `- **Framework:** \`${fwLabel}\``,
        `- **Verdict:** \`${result.verdict}\``,
        `- **Readiness Score:** \`${result.readinessScore}/100\``,
        `- **Evaluated Artifacts:** ${result.issuesCount} Jira issue(s), ${result.pagesCount} Confluence page(s)`,
        `- **Teamwork Graph Status:** ${result.twgStatus?.state || 'fallback'} (${result.twgStatus?.twgEdgeCount || 0} TWG / ${result.twgStatus?.fallbackEdgeCount || 0} fallback edges)`,
        `- **Secrets/PII Redacted:** ${result.redactionCount}`,
        `- **Backend Latency:** ${formatLatency(result.backendLatencyMs)} (Engine: ${formatLatency(result.processingTimeMs)})`,
        `- **Generated At:** ${result.auditedAt}`,
        ``,
        `## Summary`,
        ``,
        result.summary || 'No summary returned.',
        ``,
        `## Open Findings (${result.gapCounts.total})`,
        ``,
        `| ID | Severity | Control | Artifact | Finding | Remediation |`,
        `| --- | --- | --- | --- | --- | --- |`,
    ];

    if (result.gaps.length === 0) {
        lines.push(`| — | — | — | — | No compliance gaps detected. | — |`);
    } else {
        for (const gap of result.gaps) {
            const artifact = [gap.issue_key, gap.page_id ? `page:${gap.page_id}` : null].filter(Boolean).join(', ') || '—';
            const clean = (val) => String(val || '—').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
            lines.push(
                `| ${clean(gap.gap_id)} | ${clean(gap.severity)} | ${clean(gap.control)} | ${clean(artifact)} | ${clean(gap.title)} | ${clean(gap.remediation)} |`
            );
        }
    }

    lines.push('');
    lines.push(`## Graph Summary`);
    lines.push(`- Nodes: ${result.graphNodes.length}`);
    lines.push(`- Edges: ${result.graphEdges.length}`);
    return lines.join('\n');
}

export function buildJsonReport(result) {
    if (!result) return '{}';
    const payload = {
        generated_at: result.auditedAt,
        project_key: result.projectKey,
        framework: result.framework,
        readiness_score: result.readinessScore,
        verdict: result.verdict,
        summary: result.summary,
        evaluated_issues: result.issuesCount,
        evaluated_pages: result.pagesCount,
        redaction_count: result.redactionCount,
        backend_latency_ms: result.backendLatencyMs,
        processing_time_ms: result.processingTimeMs,
        twg_status: result.twgStatus,
        gap_counts: result.gapCounts,
        gaps: result.gaps,
        graph_nodes: result.graphNodes,
        graph_edges: result.graphEdges,
    };
    return JSON.stringify(payload, null, 2);
}

export function triggerFileDownload(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Copy text safely inside sandboxed Jira Custom UI iframes where navigator.clipboard
 * may be restricted by permissions policy.
 */
export async function safeCopyText(text) {
    const value = String(text || '');
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
            await navigator.clipboard.writeText(value);
            return true;
        } catch {
            // Fall through to execCommand fallback.
        }
    }

    try {
        const textarea = document.createElement('textarea');
        textarea.value = value;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        textarea.style.pointerEvents = 'none';
        document.body.appendChild(textarea);
        textarea.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(textarea);
        return ok;
    } catch {
        return false;
    }
}

