import Resolver from '@forge/resolver';
import { asUser, getAppContext, route } from '@forge/api';

import { fetchProjectAuditData, seedDemoWorkspace } from './atlassianData';
import { FastApiClientError, runFastApiAudit } from './fastapiClient';
import { fetchTeamworkGraphLinks } from './twgClient';

const SEVERITY_ORDER = {
    CRITICAL: 0,
    HIGH: 1,
    MEDIUM: 2,
};

function normalizeFramework(framework) {
    return String(framework || '').trim().toUpperCase() === 'ISO13485'
        ? 'ISO13485'
        : 'SOC2';
}

function extractActionInputs(event) {
    if (!event || typeof event !== 'object') {
        return {};
    }
    return event.payload && typeof event.payload === 'object' ? event.payload : event;
}

function resolveCloudId(context) {
    if (context?.cloudId) {
        return context.cloudId;
    }
    try {
        const appCtx = getAppContext?.();
        return appCtx?.cloudId || null;
    } catch {
        return null;
    }
}

function resolveProjectKeyFromContext(context) {
    return context?.extension?.project?.key || null;
}

function serializeError(err) {
    if (err instanceof FastApiClientError) {
        return err.toJSON();
    }
    return {
        code: 'INTERNAL_ERROR',
        status: null,
        message: err?.message || 'Unexpected error occurred.',
        hint: null,
    };
}

function sortGapsBySeverity(gaps = []) {
    return [...gaps].sort((a, b) => {
        const rankA = SEVERITY_ORDER[a?.severity] ?? 99;
        const rankB = SEVERITY_ORDER[b?.severity] ?? 99;
        return rankA - rankB;
    });
}

function countGapsBySeverity(gaps = []) {
    let critical = 0;
    let high = 0;
    let medium = 0;
    for (const gap of gaps) {
        if (gap?.severity === 'CRITICAL') {
            critical += 1;
        } else if (gap?.severity === 'HIGH') {
            high += 1;
        } else if (gap?.severity === 'MEDIUM') {
            medium += 1;
        }
    }
    return {
        critical,
        high,
        medium,
        total: gaps.length,
    };
}

/**
 * Shared live pipeline used by Custom UI resolvers, Rovo Agent, Rovo Skill, and MCP actions:
 *   Jira + Confluence -> Teamwork Graph -> FastAPI `/api/v1/audit`.
 */
async function executeLiveAudit({ projectKey, framework = 'SOC2', cloudId = null }) {
    const cleanProjectKey = String(projectKey || '').trim().toUpperCase();
    if (!cleanProjectKey) {
        throw new Error('A Jira projectKey is required to run a compliance audit.');
    }

    const normalizedFramework = normalizeFramework(framework);

    // 1. Fetch live Jira issues, remote links, issue links, and Confluence pages.
    const atlassianData = await fetchProjectAuditData(cleanProjectKey, { cloudId });

    // 2. Query Atlassian Teamwork Graph (with graceful fallback to Jira links).
    const { edges: graphLinks, twgStatus } = await fetchTeamworkGraphLinks({
        cloudId: atlassianData.cloudId,
        issues: atlassianData.issues,
        pages: atlassianData.pages,
        issueMetaByKey: atlassianData.issueMetaByKey,
        remoteLinksByIssue: atlassianData.remoteLinksByIssue,
        issueLinksByIssue: atlassianData.issueLinksByIssue,
    });

    // 3. Build exact `AuditRequest` payload matching `backend/app/schemas.py`.
    const auditRequest = {
        project_key: atlassianData.projectKey,
        issues: atlassianData.issues,
        pages: atlassianData.pages,
        graph_links: graphLinks,
        framework: normalizedFramework,
    };

    // 4. Call the live FastAPI audit backend.
    const { audit, backendLatencyMs, endpointUsed } = await runFastApiAudit(auditRequest);

    return {
        ok: true,
        projectKey: atlassianData.projectKey,
        framework: normalizedFramework,
        siteUrl: atlassianData.siteUrl,
        issuesCount: atlassianData.issues.length,
        pagesCount: atlassianData.pages.length,
        confluenceAvailable: atlassianData.confluenceAvailable,
        confluenceNote: atlassianData.confluenceNote,
        twgStatus,
        backendLatencyMs,
        endpointUsed,
        issueMetaByKey: atlassianData.issueMetaByKey,
        audit,
    };
}

// Custom UI resolver backing the TraceVault Jira project page.
const resolver = new Resolver();

/**
 * Resolver: getProjectContext
 * Returns active projectKey, cloudId, and basic project metadata from Forge context.
 */
resolver.define('getProjectContext', async (req) => {
    const context = req?.context || {};
    const projectKey = resolveProjectKeyFromContext(context);
    const projectId = context?.extension?.project?.id || null;
    const projectType = context?.extension?.project?.type || null;
    const cloudId = resolveCloudId(context);
    let siteUrl = context?.siteUrl || null;
    let project = projectKey
        ? { key: projectKey, id: projectId, type: projectType, name: null }
        : null;

    if (projectKey) {
        try {
            const res = await asUser().requestJira(route`/rest/api/3/project/${projectKey}`, {
                headers: { Accept: 'application/json' },
            });
            if (res.ok) {
                const data = await res.json();
                project = {
                    key: data.key || projectKey,
                    id: data.id || projectId,
                    type: data.projectTypeKey || projectType,
                    name: data.name || null,
                    avatarUrl: data.avatarUrls?.['48x48'] || null,
                };
                if (!siteUrl && data.self) {
                    try {
                        siteUrl = new URL(data.self).origin;
                    } catch {
                        // Ignore malformed self URL.
                    }
                }
            }
        } catch {
            // Gracefully return context-derived project metadata if REST lookup fails.
        }
    }

    return {
        ok: true,
        projectKey,
        cloudId,
        siteUrl,
        accountId: context?.accountId || null,
        moduleKey: context?.moduleKey || null,
        project,
    };
});

/**
 * Resolver: runAudit
 * Runs the live compliance traceability pipeline and returns enriched results.
 */
resolver.define('runAudit', async (req) => {
    const payload = req?.payload || {};
    const context = req?.context || {};
    const projectKey = payload.projectKey || resolveProjectKeyFromContext(context);
    const framework = normalizeFramework(payload.framework);
    const cloudId = resolveCloudId(context);

    try {
        return await executeLiveAudit({ projectKey, framework, cloudId });
    } catch (err) {
        return {
            ok: false,
            projectKey: projectKey || '',
            framework,
            error: serializeError(err),
        };
    }
});

/**
 * Resolver: seedDemoWorkspace
 * Creates 4 compliance showcase Jira issues (and Confluence spec/risk pages if available).
 */
resolver.define('seedDemoWorkspace', async (req) => {
    const payload = req?.payload || {};
    const context = req?.context || {};
    const projectKey = payload.projectKey || resolveProjectKeyFromContext(context);

    try {
        return await seedDemoWorkspace(projectKey);
    } catch (err) {
        return {
            ok: false,
            projectKey: projectKey || '',
            createdIssues: [],
            createdPages: [],
            warnings: [],
            error: serializeError(err),
        };
    }
});

export const handler = resolver.getDefinitions();

/**
 * Rovo / MCP action: run-compliance-audit.
 * Evaluates a Jira project live against SOC2 or ISO13485.
 */
export async function runComplianceAudit(event, context) {
    const { projectKey = '', framework = 'SOC2' } = extractActionInputs(event);
    const normalizedFramework = normalizeFramework(framework);
    const cloudId = resolveCloudId(context);

    try {
        const result = await executeLiveAudit({ projectKey, framework: normalizedFramework, cloudId });
        const audit = result.audit || {};

        return {
            status: 'ok',
            project_key: audit.project_key || result.projectKey,
            framework: audit.framework || normalizedFramework,
            readiness_score: audit.readiness_score ?? 0,
            verdict: audit.verdict || 'HOLD',
            summary: audit.summary || '',
            gaps: sortGapsBySeverity(audit.gaps || []),
            gap_counts: countGapsBySeverity(audit.gaps || []),
            redaction_count: audit.redaction_count ?? 0,
            evaluated_issues: audit.evaluated_issues ?? result.issuesCount,
            evaluated_pages: audit.evaluated_pages ?? result.pagesCount,
            processing_time_ms: audit.processing_time_ms ?? 0,
            backend_latency_ms: result.backendLatencyMs,
            endpoint_used: result.endpointUsed,
            twg_status: result.twgStatus,
            confluence_available: result.confluenceAvailable,
        };
    } catch (err) {
        return {
            status: 'error',
            project_key: projectKey,
            framework: normalizedFramework,
            readiness_score: 0,
            verdict: 'HOLD',
            gaps: [],
            error: serializeError(err),
        };
    }
}

/**
 * Rovo / MCP action: get-traceability-gaps.
 * Returns prioritized open compliance traceability gaps for the specified Jira project.
 */
export async function getTraceabilityGaps(event, context) {
    const { projectKey = '', framework = 'SOC2' } = extractActionInputs(event);
    const normalizedFramework = normalizeFramework(framework);
    const cloudId = resolveCloudId(context);

    try {
        const result = await executeLiveAudit({ projectKey, framework: normalizedFramework, cloudId });
        const audit = result.audit || {};
        const prioritizedGaps = sortGapsBySeverity(audit.gaps || []);

        return {
            status: 'ok',
            project_key: audit.project_key || result.projectKey,
            framework: audit.framework || normalizedFramework,
            readiness_score: audit.readiness_score ?? 0,
            verdict: audit.verdict || 'HOLD',
            summary: audit.summary || '',
            gap_counts: countGapsBySeverity(prioritizedGaps),
            gaps: prioritizedGaps,
            evaluated_issues: audit.evaluated_issues ?? result.issuesCount,
            evaluated_pages: audit.evaluated_pages ?? result.pagesCount,
            twg_status: result.twgStatus,
            backend_latency_ms: result.backendLatencyMs,
        };
    } catch (err) {
        return {
            status: 'error',
            project_key: projectKey,
            framework: normalizedFramework,
            gaps: [],
            gap_counts: { critical: 0, high: 0, medium: 0, total: 0 },
            error: serializeError(err),
        };
    }
}
