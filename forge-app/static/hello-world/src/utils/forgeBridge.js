/**
 * Safe Forge bridge wrapper for TraceVault.
 * - Inside Jira (iframe / non-localhost), dynamically loads and calls the real
 *   `@forge/bridge` module with zero changes to production behavior.
 * - In standalone browser preview on localhost / 127.0.0.1, skips static
 *   `@forge/bridge` evaluation (which throws BridgeAPIError outside Jira) and
 *   returns deterministic mock payloads matching the exact resolver shapes.
 */

function detectStandalone() {
    if (typeof window === 'undefined') {
        return false;
    }
    try {
        const isTopLevel = window.self === window.top;
        const host = window.location.hostname;
        return isTopLevel && (host === 'localhost' || host === '127.0.0.1');
    } catch {
        // Cross-origin access to window.top throws inside a Jira host iframe.
        return false;
    }
}

export const isStandalone = detectStandalone();

let cachedBridge = null;

function getForgeBridge() {
    if (isStandalone) {
        return null;
    }
    if (cachedBridge) {
        return cachedBridge;
    }
    if (typeof globalThis === 'undefined' || !globalThis.__bridge?.callBridge) {
        return null;
    }
    try {
        // Synchronous require keeps @forge/bridge inside main.js (no async chunks)
        // while avoiding module-evaluation BridgeAPIError crashes on localhost.
        cachedBridge = require('@forge/bridge');
        return cachedBridge;
    } catch {
        return null;
    }
}

function delay(ms) {
    return new Promise((resolve) => {
        window.setTimeout(resolve, ms);
    });
}

const MOCK_SITE_URL = 'https://tracevault-demo.atlassian.net';

function buildMockProjectContext() {
    return {
        ok: true,
        projectKey: 'TV',
        project: {
            key: 'TV',
            name: 'TraceVault Compliance Core',
        },
        cloudId: 'local-preview-cloud-id',
        siteUrl: MOCK_SITE_URL,
    };
}

function buildMockSeedResponse(projectKey = 'TV') {
    const key = projectKey || 'TV';
    return {
        ok: true,
        summary: `Seeded 4 compliance scenarios (${key}-101..${key}-104) and 2 Confluence specifications (local preview).`,
        createdIssues: [
            { key: `${key}-101`, url: `${MOCK_SITE_URL}/browse/${key}-101` },
            { key: `${key}-102`, url: `${MOCK_SITE_URL}/browse/${key}-102` },
            { key: `${key}-103`, url: `${MOCK_SITE_URL}/browse/${key}-103` },
            { key: `${key}-104`, url: `${MOCK_SITE_URL}/browse/${key}-104` },
        ],
        createdPages: [
            {
                id: '904210',
                title: 'RFC-14: OAuth2 Token Rotation Spec',
                url: `${MOCK_SITE_URL}/wiki/spaces/SEC/pages/904210`,
            },
            {
                id: '904218',
                title: 'FMEA-07: Payment Webhook Risk Register',
                url: `${MOCK_SITE_URL}/wiki/spaces/SEC/pages/904218`,
            },
        ],
        warnings: [],
    };
}

function buildMockAuditResponse(payload = {}) {
    const projectKey = payload.projectKey || 'TV';
    const isIso = String(payload.framework || '').toUpperCase() === 'ISO13485';
    const framework = isIso ? 'ISO13485' : 'SOC2';

    const k1 = `${projectKey}-101`;
    const k2 = `${projectKey}-102`;
    const k3 = `${projectKey}-103`;
    const k4 = `${projectKey}-104`;

    const gaps = isIso
        ? [
            {
                gap_id: 'GAP-001',
                severity: 'CRITICAL',
                control: '7.3.6',
                category: 'MISSING_SECURITY_QA_APPROVER',
                issue_key: k2,
                page_id: null,
                title: 'Missing Design Verification sign-off for payment webhook worker',
                description: `${k2} is marked Ready for Release without an independent QA/Security verification approval recorded in Jira.`,
                remediation: 'Assign a QA or Security reviewer and record verification approval before releasing.',
            },
            {
                gap_id: 'GAP-002',
                severity: 'CRITICAL',
                control: '7.3.7',
                category: 'MISSING_CONFLUENCE_DOC',
                issue_key: k4,
                page_id: null,
                title: 'Emergency hotfix lacks linked design validation specification',
                description: `${k4} introduces an audit log ingestion change with no traceable Confluence DHF/spec document.`,
                remediation: 'Link an approved Confluence validation specification summarizing test evidence and rollback steps.',
            },
            {
                gap_id: 'GAP-003',
                severity: 'CRITICAL',
                control: '7.3.6',
                category: 'ORPHAN_UNAPPROVED_ISSUE',
                issue_key: k4,
                page_id: null,
                title: 'Unapproved hotfix ticket scheduled in active release window',
                description: `${k4} has neither a documented risk assessment nor a Security/QA approver edge.`,
                remediation: 'Block release deployment until QA sign-off and design change documentation are attached.',
            },
            {
                gap_id: 'GAP-004',
                severity: 'HIGH',
                control: '7.3.3',
                category: 'BROKEN_DOC_LINK',
                issue_key: k2,
                page_id: '999404',
                title: 'Broken Confluence link to archived design input page 999404',
                description: `${k2} references Confluence page 999404, which could not be resolved during Teamwork Graph traversal.`,
                remediation: 'Replace the broken reference with the current controlled Confluence page ID.',
            },
            {
                gap_id: 'GAP-005',
                severity: 'HIGH',
                control: '7.1',
                category: 'INCOMPLETE_RISK_REVIEW',
                issue_key: k2,
                page_id: '904218',
                title: 'FMEA-07 risk register missing residual severity score',
                description: 'Confluence risk record 904218 omits post-mitigation severity values required for ISO-13485 risk management.',
                remediation: 'Update FMEA-07 with residual severity/probability ratings and approver date.',
            },
            {
                gap_id: 'GAP-006',
                severity: 'HIGH',
                control: '7.5.6',
                category: 'SECRET_REDACTED_IN_ARTIFACT',
                issue_key: k3,
                page_id: null,
                title: 'Credential token detected and scrubbed prior to audit',
                description: `1 API credential pattern was redacted from ${k3} description comments before rule engine evaluation.`,
                remediation: 'Rotate the exposed credential immediately and move secrets into a managed vault.',
            },
            {
                gap_id: 'GAP-007',
                severity: 'MEDIUM',
                control: '8.2.6',
                category: 'PII_REDACTED_IN_ARTIFACT',
                issue_key: k3,
                page_id: '904210',
                title: 'Email PII redacted from Confluence test evidence excerpt',
                description: '1 personal email identifier was scrubbed from RFC-14 sample payload logs before evaluation.',
                remediation: 'Replace live customer identifiers in test logs with synthetic placeholder fixtures.',
            },
            {
                gap_id: 'GAP-008',
                severity: 'MEDIUM',
                control: '4.2.5',
                category: 'STALE_APPROVAL_METADATA',
                issue_key: k1,
                page_id: '904210',
                title: 'Controlled document revision stamp requires renewal check',
                description: `RFC-14 (page 904210) is linked to ${k1} and verified, but its QMS effective-date footer is older than 180 days.`,
                remediation: 'Confirm document revision validity and update the effective-date metadata field.',
            },
        ]
        : [
            {
                gap_id: 'GAP-001',
                severity: 'CRITICAL',
                control: 'CC8.1',
                category: 'MISSING_SECURITY_QA_APPROVER',
                issue_key: k2,
                page_id: null,
                title: 'Missing Security/QA change approval for webhook retry worker',
                description: `${k2} is ready for production release without an independent Security or QA approver linked in Jira.`,
                remediation: 'Request sign-off from a designated Security/QA approver before merging to release.',
            },
            {
                gap_id: 'GAP-002',
                severity: 'CRITICAL',
                control: 'CC8.1',
                category: 'MISSING_CONFLUENCE_DOC',
                issue_key: k4,
                page_id: null,
                title: 'Hotfix ticket lacks linked Confluence change specification',
                description: `${k4} modifies audit log ingestion with no traceable RFC or post-incident specification in Confluence.`,
                remediation: 'Attach a Confluence RFC/change spec documenting impact analysis, test output, and rollback steps.',
            },
            {
                gap_id: 'GAP-003',
                severity: 'CRITICAL',
                control: 'CC6.1',
                category: 'ORPHAN_UNAPPROVED_ISSUE',
                issue_key: k4,
                page_id: null,
                title: 'Orphan unapproved hotfix detected in release scope',
                description: `${k4} has no verified specification edge and no Security/QA approval edge.`,
                remediation: 'Hold release promotion until peer review, spec link, and QA approval are recorded.',
            },
            {
                gap_id: 'GAP-004',
                severity: 'HIGH',
                control: 'CC7.2',
                category: 'BROKEN_DOC_LINK',
                issue_key: k2,
                page_id: '999404',
                title: 'Broken Confluence link to page 999404',
                description: `${k2} references Confluence page 999404, which returned not-found during Teamwork Graph verification.`,
                remediation: 'Update the Jira issue link to point to an active, accessible Confluence specification page.',
            },
            {
                gap_id: 'GAP-005',
                severity: 'HIGH',
                control: 'CC6.6',
                category: 'SECRET_REDACTED_IN_ARTIFACT',
                issue_key: k3,
                page_id: null,
                title: 'API secret redacted prior to compliance evaluation',
                description: `1 sensitive API key string was detected and masked in ${k3} comments before reaching FastAPI.`,
                remediation: 'Revoke and rotate the leaked key and store runtime credentials in a secrets manager.',
            },
            {
                gap_id: 'GAP-006',
                severity: 'HIGH',
                control: 'A1.2',
                category: 'INCOMPLETE_RISK_REVIEW',
                issue_key: k2,
                page_id: '904218',
                title: 'FMEA-07 risk register missing recovery SLA verification',
                description: 'Confluence risk register 904218 does not confirm failover retry backoff limits for webhook outages.',
                remediation: 'Record measured recovery timing and alerting thresholds inside FMEA-07.',
            },
            {
                gap_id: 'GAP-007',
                severity: 'MEDIUM',
                control: 'CC7.1',
                category: 'PII_REDACTED_IN_ARTIFACT',
                issue_key: k3,
                page_id: '904210',
                title: 'Customer email PII scrubbed from sample log payload',
                description: '1 email address inside RFC-14 sample output was deterministically redacted before audit storage.',
                remediation: 'Sanitize documentation examples using synthetic domains such as example.com.',
            },
            {
                gap_id: 'GAP-008',
                severity: 'MEDIUM',
                control: 'PI1.4',
                category: 'MISSING_ROLLBACK_CHECKLIST',
                issue_key: k1,
                page_id: '904210',
                title: 'Rollback window metadata missing from release checklist',
                description: `${k1} is verified and approved, but RFC-14 omits explicit key-rotation rollback duration notes.`,
                remediation: 'Add expected rollback timing and dual-key overlap verification steps to RFC-14.',
            },
        ];

    const graphNodes = [
        {
            id: k1,
            label: `${k1}: Rotate OAuth2 signing keys before v2.4 release`,
            node_type: 'jira_issue',
            status: 'VERIFIED',
            metadata: {
                issue_type: 'Story',
                workflow_status: 'Approved',
                assignee: 'Maya Patel',
                priority: 'High',
                labels: ['compliance', 'oauth2', 'release-v2.4'],
            },
        },
        {
            id: k2,
            label: `${k2}: Deploy payment webhook retry worker`,
            node_type: 'jira_issue',
            status: 'CRITICAL',
            metadata: {
                issue_type: 'Task',
                workflow_status: 'Ready for Release',
                assignee: 'Liam OConnor',
                priority: 'Critical',
                labels: ['payments', 'release-v2.4'],
            },
        },
        {
            id: k3,
            label: `${k3}: Migrate PII export job to encrypted bucket`,
            node_type: 'jira_issue',
            status: 'WARNING',
            metadata: {
                issue_type: 'Story',
                workflow_status: 'In Review',
                assignee: 'Priya Nair',
                priority: 'High',
                labels: ['security', 'pii-redacted'],
            },
        },
        {
            id: k4,
            label: `${k4}: Emergency hotfix for audit log ingestion timeout`,
            node_type: 'jira_issue',
            status: 'CRITICAL',
            metadata: {
                issue_type: 'Bug',
                workflow_status: 'Done',
                assignee: 'Alex Rivera',
                priority: 'Critical',
                labels: ['hotfix', 'orphan-change'],
            },
        },
        {
            id: '904210',
            label: 'RFC-14: OAuth2 Token Rotation Spec',
            node_type: 'confluence_page',
            status: 'VERIFIED',
            metadata: {
                space_key: 'SEC',
                version: 'v4',
                owner: 'Maya Patel',
                url: `${MOCK_SITE_URL}/wiki/spaces/SEC/pages/904210`,
            },
        },
        {
            id: '904218',
            label: 'FMEA-07: Payment Webhook Risk Register',
            node_type: 'confluence_page',
            status: 'WARNING',
            metadata: {
                space_key: 'SEC',
                version: 'v2',
                owner: 'Daniel Cho',
                url: `${MOCK_SITE_URL}/wiki/spaces/SEC/pages/904218`,
            },
        },
        {
            id: 'approver:sec_lead',
            label: 'Maya Patel (Security)',
            node_type: 'approver',
            status: 'VERIFIED',
            metadata: {
                role: 'Security Approver',
                team: 'Trust & Security',
            },
        },
        {
            id: 'approver:qa_lead',
            label: 'Daniel Cho (QA)',
            node_type: 'approver',
            status: 'VERIFIED',
            metadata: {
                role: 'QA Release Reviewer',
                team: 'Quality Engineering',
            },
        },
    ];

    const graphEdges = [
        { source: k1, target: '904210', relationship: 'DOCUMENTED_BY', verified: true },
        { source: k1, target: 'approver:sec_lead', relationship: 'APPROVED_BY', verified: true },
        { source: k1, target: 'approver:qa_lead', relationship: 'REVIEWED_BY', verified: true },
        { source: k2, target: '904218', relationship: 'RISK_ASSESSED_BY', verified: false },
        { source: k3, target: '904210', relationship: 'REFERENCES_SPEC', verified: true },
        { source: k3, target: 'approver:sec_lead', relationship: 'APPROVED_BY', verified: true },
    ];

    return {
        ok: true,
        projectKey,
        framework,
        siteUrl: MOCK_SITE_URL,
        issuesCount: 4,
        pagesCount: 2,
        confluenceAvailable: true,
        confluenceNote: null,
        twgStatus: {
            state: 'partial',
            available: true,
            usedFallback: true,
            method: 'local-preview-mock',
            queriedIssues: 4,
            twgEdgeCount: 4,
            fallbackEdgeCount: 2,
            totalEdgeCount: 6,
            message: 'Simulated Teamwork Graph preview (localhost standalone mode).',
            error: null,
        },
        backendLatencyMs: isIso ? 412 : 368,
        endpointUsed: '/api/v1/audit (local preview mock)',
        issueMetaByKey: {
            [k1]: { webUrl: `${MOCK_SITE_URL}/browse/${k1}` },
            [k2]: { webUrl: `${MOCK_SITE_URL}/browse/${k2}` },
            [k3]: { webUrl: `${MOCK_SITE_URL}/browse/${k3}` },
            [k4]: { webUrl: `${MOCK_SITE_URL}/browse/${k4}` },
        },
        audit: {
            project_key: projectKey,
            framework,
            readiness_score: isIso ? 48 : 54,
            verdict: 'HOLD',
            summary: isIso
                ? 'Local preview ISO-13485 audit found 3 critical, 3 high, and 2 medium gaps across 4 Jira issues and 2 Confluence specs. 2 sensitive tokens/PII items were scrubbed prior to evaluation.'
                : 'Local preview SOC2 audit found 3 critical, 3 high, and 2 medium gaps across 4 Jira issues and 2 Confluence specs. 2 sensitive tokens/PII items were scrubbed prior to evaluation.',
            evaluated_issues: 4,
            evaluated_pages: 2,
            redaction_count: 2,
            processing_time_ms: isIso ? 148 : 126,
            gaps,
            graph_nodes: graphNodes,
            graph_edges: graphEdges,
        },
    };
}

/**
 * Enable Atlassian host theme tokens and kick off the Forge context handshake
 * inside Jira without blocking first render; apply safe light-theme defaults
 * in standalone localhost preview so the UI is never blank or dark.
 */
export function enableHostTheme() {
    if (isStandalone) {
        if (typeof document !== 'undefined' && document.documentElement) {
            document.documentElement.classList.add('tv-standalone');
            document.documentElement.setAttribute('data-color-mode', 'light');
        }
        return;
    }

    try {
        const bridge = getForgeBridge();
        if (bridge?.view?.getContext) {
            Promise.resolve(bridge.view.getContext()).catch(() => null);
        }
        if (bridge?.view?.theme?.enable) {
            Promise.resolve(bridge.view.theme.enable()).catch(() => null);
        }
    } catch {
        // Safe fallback outside Forge host environment.
    }
}

/**
 * Safely open an external link via Forge router inside Jira, or window.open
 * in standalone localhost preview.
 */
export async function openExternalUrl(url) {
    if (!url || typeof url !== 'string') {
        return;
    }
    if (isStandalone) {
        window.open(url, '_blank', 'noopener,noreferrer');
        return;
    }
    try {
        const bridge = getForgeBridge();
        if (bridge?.router?.open) {
            await bridge.router.open(url);
            return;
        }
    } catch {
        // Fallback below.
    }
    window.open(url, '_blank', 'noopener,noreferrer');
}

/**
 * Invoke a Forge backend resolver inside Jira, or return realistic mock data
 * in standalone localhost preview.
 */
export async function invokeBridge(functionKey, payload) {
    if (!isStandalone) {
        const bridge = getForgeBridge();
        if (!bridge?.invoke) {
            return {
                ok: false,
                error: {
                    code: 'BRIDGE_UNAVAILABLE',
                    message: 'Unable to establish a connection with the Forge Custom UI bridge.',
                    hint: 'Confirm this page is loaded inside Jira with the TraceVault Forge app installed.',
                },
            };
        }
        return bridge.invoke(functionKey, payload);
    }

    switch (functionKey) {
    case 'getProjectContext':
        await delay(140);
        return buildMockProjectContext();

    case 'seedDemoWorkspace':
    case 'seedDemoData':
        await delay(320);
        return buildMockSeedResponse(payload?.projectKey || 'TV');

    case 'runAudit':
        await delay(380);
        return buildMockAuditResponse(payload);

    default:
        return {
            ok: false,
            error: {
                code: 'UNKNOWN_PREVIEW_HANDLER',
                message: `No standalone preview handler registered for "${functionKey}".`,
            },
        };
    }
}
