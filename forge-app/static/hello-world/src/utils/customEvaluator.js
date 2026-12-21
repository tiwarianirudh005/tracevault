/**
 * Client-side deterministic custom scenario evaluator & guardrail scanner.
 * Mirrors backend/app/engine.py control mappings and backend/app/guardrails.py
 * regex redaction rules so custom items evaluate seamlessly alongside live
 * Jira/Confluence audit snapshots in both Local Preview and Jira.
 */

export const GUARDRAIL_RULES = [
    {
        id: 'DB_URI',
        tag: '[REDACTED:DB_URI]',
        label: 'Database URI',
        category: 'Credential',
        tone: 'warning',
        regex: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|mssql|amqp):\/\/[^\s'"`<>]+/gi,
        replace: () => '[REDACTED:DB_URI]',
    },
    {
        id: 'AWS_KEY',
        tag: '[REDACTED:AWS_KEY]',
        label: 'AWS Access Key',
        category: 'Secret',
        tone: 'danger',
        regex: /\b(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}\b/g,
        replace: () => '[REDACTED:AWS_KEY]',
    },
    {
        id: 'AWS_SECRET',
        tag: '[REDACTED:AWS_SECRET]',
        label: 'AWS Secret Key',
        category: 'Secret',
        tone: 'danger',
        regex: /(aws_secret_access_key\s*[:=]\s*['"]?)([A-Za-z0-9/+=]{40})(['"]?)/gi,
        replace: (_m, prefix, _secret, suffix) => `${prefix}[REDACTED:AWS_SECRET]${suffix}`,
    },
    {
        id: 'BEARER_TOKEN',
        tag: '[REDACTED:BEARER_TOKEN]',
        label: 'Bearer Token',
        category: 'Secret',
        tone: 'danger',
        regex: /\b(bearer\s+)([A-Za-z0-9\-._~+/]{16,}=*)/gi,
        replace: (_m, prefix) => `${prefix}[REDACTED:BEARER_TOKEN]`,
    },
    {
        id: 'API_KEY',
        tag: '[REDACTED:API_KEY]',
        label: 'API / Platform Token',
        category: 'Secret',
        tone: 'danger',
        regex: /\b(?:sk-[A-Za-z0-9_-]{16,}|pk_(?:live|test)_[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{30,}|ATATT[0-9A-Za-z_-]{20,})\b/g,
        replace: () => '[REDACTED:API_KEY]',
    },
    {
        id: 'SECRET_ASSIGN',
        tag: '[REDACTED:SECRET_ASSIGN]',
        label: 'Assigned Secret',
        category: 'Credential',
        tone: 'warning',
        regex: /\b((?:api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|secret[_-]?key)\s*[:=]\s*['"]?)([A-Za-z0-9_\-./+=]{12,})(['"]?)/gi,
        replace: (_m, prefix, _secret, suffix) => `${prefix}[REDACTED:SECRET_ASSIGN]${suffix}`,
    },
    {
        id: 'SSN',
        tag: '[REDACTED:SSN]',
        label: 'Social Security No.',
        category: 'PII',
        tone: 'neutral',
        regex: /\b\d{3}-\d{2}-\d{4}\b/g,
        replace: () => '[REDACTED:SSN]',
    },
    {
        id: 'EMAIL',
        tag: '[REDACTED:EMAIL]',
        label: 'Email Address',
        category: 'PII',
        tone: 'neutral',
        regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
        replace: () => '[REDACTED:EMAIL]',
    },
    {
        id: 'PHONE',
        tag: '[REDACTED:PHONE]',
        label: 'Phone Number',
        category: 'PII',
        tone: 'neutral',
        regex: /(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g,
        replace: () => '[REDACTED:PHONE]',
    },
];

export function runGuardrailScan(text) {
    const counts = {};
    GUARDRAIL_RULES.forEach((rule) => {
        counts[rule.id] = 0;
    });

    let sanitized = String(text || '');
    let totalRedactions = 0;

    GUARDRAIL_RULES.forEach((rule) => {
        const pattern = new RegExp(rule.regex.source, rule.regex.flags);
        sanitized = sanitized.replace(pattern, (...args) => {
            counts[rule.id] += 1;
            totalRedactions += 1;
            return rule.replace(...args);
        });
    });

    return { sanitized, counts, totalRedactions };
}

const CONTROLS = {
    SOC2: {
        MISSING_CONFLUENCE_DOC: 'CC8.1',
        BROKEN_DOC_LINK: 'CC8.1',
        MISSING_SECURITY_QA_APPROVER: 'CC6.1',
        ORPHAN_UNAPPROVED_ISSUE: 'CC8.1',
        SECRET_REDACTED_IN_ARTIFACT: 'CC6.6',
        PII_REDACTED_IN_ARTIFACT: 'CC7.1',
    },
    ISO13485: {
        MISSING_CONFLUENCE_DOC: '4.2.4',
        BROKEN_DOC_LINK: '4.2.4',
        MISSING_SECURITY_QA_APPROVER: '7.3.6',
        ORPHAN_UNAPPROVED_ISSUE: '7.3.7',
        SECRET_REDACTED_IN_ARTIFACT: '7.5.6',
        PII_REDACTED_IN_ARTIFACT: '8.2.6',
    },
};

const PENALTIES = {
    CRITICAL: 35,
    HIGH: 15,
    MEDIUM: 5,
};

const SEVERITY_RANK = {
    CRITICAL: 0,
    HIGH: 1,
    MEDIUM: 2,
};

function isReleaseOrReviewStatus(status) {
    const s = String(status || '').trim().toLowerCase();
    return s === 'done' || s === 'ready for release' || s === 'in review';
}

export function evaluateCustomItem(item, framework = 'SOC2', index = 0) {
    const isIso = String(framework || '').toUpperCase() === 'ISO13485';
    const fwKey = isIso ? 'ISO13485' : 'SOC2';
    const ctrl = CONTROLS[fwKey];

    const key = String(item.key || `CUSTOM-${201 + index}`).trim().toUpperCase();
    const rawTitle = String(item.summary || 'Custom compliance scenario').trim();
    const rawDesc = String(item.description || '').trim();
    const status = String(item.status || 'Ready for Release');
    const specState = item.specState || 'verified'; // 'verified' | 'missing' | 'broken'
    const approvalState = item.approvalState || 'verified'; // 'verified' | 'unassigned'

    const titleScan = runGuardrailScan(rawTitle);
    const descScan = runGuardrailScan(rawDesc);
    const redactionCount = titleScan.totalRedactions + descScan.totalRedactions;

    const secretHits = (
        titleScan.counts.AWS_KEY + descScan.counts.AWS_KEY
        + titleScan.counts.AWS_SECRET + descScan.counts.AWS_SECRET
        + titleScan.counts.BEARER_TOKEN + descScan.counts.BEARER_TOKEN
        + titleScan.counts.API_KEY + descScan.counts.API_KEY
        + titleScan.counts.SECRET_ASSIGN + descScan.counts.SECRET_ASSIGN
        + titleScan.counts.DB_URI + descScan.counts.DB_URI
    );
    const piiHits = (
        titleScan.counts.EMAIL + descScan.counts.EMAIL
        + titleScan.counts.PHONE + descScan.counts.PHONE
        + titleScan.counts.SSN + descScan.counts.SSN
    );

    const gaps = [];
    const nodes = [];
    const edges = [];

    const needsGate = isReleaseOrReviewStatus(status);
    const hasMissingSpec = specState === 'missing';
    const hasBrokenSpec = specState === 'broken';
    const hasNoApprover = approvalState === 'unassigned';
    const seqBase = index + 1;

    if (hasMissingSpec) {
        gaps.push({
            gap_id: `CUST-${seqBase}A`,
            severity: needsGate ? 'CRITICAL' : 'HIGH',
            control: ctrl.MISSING_CONFLUENCE_DOC,
            category: 'MISSING_CONFLUENCE_DOC',
            issue_key: key,
            page_id: null,
            is_custom: true,
            title: isIso
                ? `Custom change ${key} lacks linked Design History/spec document`
                : `Custom change ${key} lacks linked Confluence specification`,
            description: `${key} ("${titleScan.sanitized}") is in "${status}" with no traceable Confluence specification attached.`,
            remediation: 'Attach an approved Confluence RFC/spec page documenting design intent, test evidence, and rollback steps.',
        });
    } else if (hasBrokenSpec) {
        const brokenId = `999${String(200 + index)}`;
        gaps.push({
            gap_id: `CUST-${seqBase}A`,
            severity: 'HIGH',
            control: ctrl.BROKEN_DOC_LINK,
            category: 'BROKEN_DOC_LINK',
            issue_key: key,
            page_id: brokenId,
            is_custom: true,
            title: `Broken Confluence link (${brokenId}) referenced by ${key}`,
            description: `${key} references Confluence page ${brokenId}, which could not be resolved during traceability verification.`,
            remediation: 'Replace the broken Confluence reference with a valid, active specification page.',
        });
    }

    if (hasNoApprover) {
        gaps.push({
            gap_id: `CUST-${seqBase}B`,
            severity: needsGate ? 'CRITICAL' : 'HIGH',
            control: ctrl.MISSING_SECURITY_QA_APPROVER,
            category: 'MISSING_SECURITY_QA_APPROVER',
            issue_key: key,
            page_id: null,
            is_custom: true,
            title: isIso
                ? `Missing QA/Security Design Verification sign-off on ${key}`
                : `Missing Security/QA change approval on ${key}`,
            description: `${key} ("${titleScan.sanitized}") has no designated Security or QA approver recorded while in "${status}".`,
            remediation: 'Assign an independent Security or QA reviewer and record sign-off before releasing.',
        });
    }

    if ((hasMissingSpec || hasBrokenSpec) && hasNoApprover && needsGate) {
        gaps.push({
            gap_id: `CUST-${seqBase}C`,
            severity: 'CRITICAL',
            control: ctrl.ORPHAN_UNAPPROVED_ISSUE,
            category: 'ORPHAN_UNAPPROVED_ISSUE',
            issue_key: key,
            page_id: null,
            is_custom: true,
            title: `Orphan unapproved custom change ${key} scheduled in release scope`,
            description: `${key} has neither a verified Confluence specification nor a Security/QA approver edge.`,
            remediation: 'Block release deployment until both a verified specification link and QA/Security sign-off are recorded.',
        });
    }

    if (secretHits > 0) {
        gaps.push({
            gap_id: `CUST-${seqBase}S`,
            severity: 'HIGH',
            control: ctrl.SECRET_REDACTED_IN_ARTIFACT,
            category: 'SECRET_REDACTED_IN_ARTIFACT',
            issue_key: key,
            page_id: null,
            is_custom: true,
            title: `${secretHits} credential/secret pattern${secretHits === 1 ? '' : 's'} scrubbed from ${key}`,
            description: `Pre-audit guardrails masked ${secretHits} sensitive token/credential pattern${secretHits === 1 ? '' : 's'} in ${key} before compliance evaluation.`,
            remediation: 'Rotate any exposed credentials immediately and store runtime secrets in a managed vault.',
        });
    }

    if (piiHits > 0) {
        gaps.push({
            gap_id: `CUST-${seqBase}P`,
            severity: 'MEDIUM',
            control: ctrl.PII_REDACTED_IN_ARTIFACT,
            category: 'PII_REDACTED_IN_ARTIFACT',
            issue_key: key,
            page_id: null,
            is_custom: true,
            title: `${piiHits} PII identifier${piiHits === 1 ? '' : 's'} redacted from ${key}`,
            description: `Guardrails deterministically masked ${piiHits} personal data pattern${piiHits === 1 ? '' : 's'} (email/phone/SSN) in ${key}.`,
            remediation: 'Replace live customer identifiers in ticket descriptions with synthetic placeholder fixtures.',
        });
    }

    const hasCritical = gaps.some((g) => g.severity === 'CRITICAL');
    const hasAnyGap = gaps.length > 0;
    const nodeStatus = hasCritical ? 'CRITICAL' : hasAnyGap ? 'WARNING' : 'VERIFIED';

    nodes.push({
        id: key,
        label: `${key}: ${titleScan.sanitized}`,
        node_type: 'jira_issue',
        status: nodeStatus,
        metadata: {
            issue_type: 'Custom Scenario',
            workflow_status: status,
            is_custom: true,
            spec_state: specState,
            approval_state: approvalState,
            redactions: redactionCount,
            description: descScan.sanitized || undefined,
            labels: ['custom-scenario', ...(redactionCount > 0 ? ['redacted'] : [])],
        },
    });

    if (specState === 'verified') {
        const specId = `CUST-SPEC-${key}`;
        nodes.push({
            id: specId,
            label: `Spec: ${key} Verification Document`,
            node_type: 'confluence_page',
            status: 'VERIFIED',
            metadata: {
                space_key: 'CUSTOM',
                version: 'v1',
                is_custom: true,
                owner: 'Custom Scenario',
            },
        });
        edges.push({
            source: key,
            target: specId,
            relationship: 'DOCUMENTED_BY',
            verified: true,
        });
    }

    if (approvalState === 'verified') {
        const approverId = 'approver:custom_sec_qa';
        nodes.push({
            id: approverId,
            label: 'Security & QA Gate (Verified)',
            node_type: 'approver',
            status: 'VERIFIED',
            metadata: {
                role: 'Security / QA Approver',
                is_custom: true,
            },
        });
        edges.push({
            source: key,
            target: approverId,
            relationship: 'APPROVED_BY',
            verified: true,
        });
    }

    return {
        key,
        nodes,
        edges,
        gaps,
        redactionCount,
        pagesAdded: specState === 'verified' ? 1 : 0,
        sanitizedTitle: titleScan.sanitized,
        sanitizedDescription: descScan.sanitized,
    };
}

function computeGapCounts(gaps) {
    let critical = 0;
    let high = 0;
    let medium = 0;
    for (const gap of gaps) {
        const sev = String(gap?.severity || 'MEDIUM').toUpperCase();
        if (sev === 'CRITICAL') critical += 1;
        else if (sev === 'HIGH') high += 1;
        else medium += 1;
    }
    return { total: gaps.length, critical, high, medium };
}

function computeScoreFromGaps(gaps, issuesCount) {
    if (issuesCount <= 0) return 100;
    let penalty = 0;
    for (const gap of gaps) {
        const sev = String(gap?.severity || 'MEDIUM').toUpperCase();
        penalty += PENALTIES[sev] || 5;
    }
    // Scale gently when many issues exist so scores remain informative (0..100).
    const factor = Math.min(1, 3 / Math.max(issuesCount, 3));
    const adjusted = Math.round(100 - Math.min(100, penalty * (0.55 + factor * 0.45)));
    return Math.max(0, Math.min(100, adjusted));
}

function computeVerdict(score, criticalCount) {
    if (criticalCount > 0) return 'HOLD';
    if (score >= 80) return 'CLEAR';
    if (score >= 60) return 'CAUTION';
    return 'HOLD';
}

export function mergeCustomItemsIntoAudit(baseAudit, customItems = [], framework = 'SOC2', projectKey = 'TV') {
    if (!Array.isArray(customItems) || customItems.length === 0) {
        return baseAudit;
    }

    const fwKey = String(framework || baseAudit?.framework || 'SOC2').toUpperCase() === 'ISO13485'
        ? 'ISO13485'
        : 'SOC2';

    const evaluated = customItems.map((item, idx) => evaluateCustomItem(item, fwKey, idx));

    const nodeMap = new Map();
    const edgeSeen = new Set();
    const mergedNodes = [];
    const mergedEdges = [];

    const pushNode = (node) => {
        if (!node || !node.id || nodeMap.has(node.id)) return;
        nodeMap.set(node.id, node);
        mergedNodes.push(node);
    };

    const pushEdge = (edge) => {
        if (!edge || !edge.source || !edge.target) return;
        const sig = `${edge.source}|${edge.target}|${edge.relationship}`;
        if (edgeSeen.has(sig)) return;
        edgeSeen.add(sig);
        mergedEdges.push(edge);
    };

    const baseNodes = baseAudit?.graphNodes || [];
    const baseEdges = baseAudit?.graphEdges || [];
    const baseGaps = baseAudit?.gaps || [];

    baseNodes.forEach(pushNode);
    baseEdges.forEach(pushEdge);

    const customGaps = [];
    let customRedactions = 0;
    let customPages = 0;

    evaluated.forEach((entry) => {
        entry.nodes.forEach(pushNode);
        entry.edges.forEach(pushEdge);
        customGaps.push(...entry.gaps);
        customRedactions += entry.redactionCount;
        customPages += entry.pagesAdded;
    });

    const mergedGaps = [...baseGaps, ...customGaps].sort((a, b) => {
        const ra = SEVERITY_RANK[String(a?.severity || 'MEDIUM').toUpperCase()] ?? 9;
        const rb = SEVERITY_RANK[String(b?.severity || 'MEDIUM').toUpperCase()] ?? 9;
        return ra - rb;
    });

    const gapCounts = computeGapCounts(mergedGaps);
    const issuesCount = (baseAudit?.issuesCount || 0) + evaluated.length;
    const pagesCount = (baseAudit?.pagesCount || 0) + customPages;
    const redactionCount = (baseAudit?.redactionCount || 0) + customRedactions;

    const readinessScore = baseAudit
        ? Math.max(
            0,
            Math.min(
                100,
                Math.round(
                    baseAudit.readinessScore
                    - Math.min(
                        baseAudit.readinessScore,
                        customGaps.reduce((sum, g) => sum + (PENALTIES[g.severity] || 5), 0) * 0.4
                    )
                )
            )
        )
        : computeScoreFromGaps(mergedGaps, issuesCount);

    const verdict = computeVerdict(readinessScore, gapCounts.critical);

    return {
        projectKey: baseAudit?.projectKey || projectKey || 'TV',
        framework: fwKey,
        siteUrl: baseAudit?.siteUrl || null,
        readinessScore,
        verdict,
        summary: baseAudit
            ? `${baseAudit.summary} Includes ${evaluated.length} custom scenario${evaluated.length === 1 ? '' : 's'}.`
            : `Evaluated ${evaluated.length} custom compliance scenario${evaluated.length === 1 ? '' : 's'} with ${gapCounts.total} open finding${gapCounts.total === 1 ? '' : 's'}.`,
        issuesCount,
        pagesCount,
        redactionCount,
        processingTimeMs: baseAudit?.processingTimeMs ?? 4,
        backendLatencyMs: baseAudit?.backendLatencyMs ?? 0,
        confluenceAvailable: baseAudit ? baseAudit.confluenceAvailable : true,
        confluenceNote: baseAudit?.confluenceNote || null,
        twgStatus: baseAudit?.twgStatus || {
            state: 'partial',
            available: false,
            usedFallback: true,
            method: 'custom-scenario-eval',
            queriedIssues: issuesCount,
            twgEdgeCount: 0,
            fallbackEdgeCount: mergedEdges.length,
            totalEdgeCount: mergedEdges.length,
            message: 'Custom scenarios evaluated locally with deterministic rules.',
            error: null,
        },
        endpointUsed: baseAudit?.endpointUsed || 'Custom Scenario Evaluator (client-side)',
        issueMetaByKey: baseAudit?.issueMetaByKey || {},
        gaps: mergedGaps,
        gapCounts,
        graphNodes: mergedNodes,
        graphEdges: mergedEdges,
        customItemsCount: evaluated.length,
    };
}
