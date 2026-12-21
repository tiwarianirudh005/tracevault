import { asUser } from '@forge/api';

const MAX_TWG_ISSUES = 25;

// GraphQL query for Atlassian Teamwork Graph (`requestTeamworkGraph`).
// Fetches Jira work item context and attempts to resolve linked resources/users.
const TWG_WORK_ITEM_QUERY = `
query TraceVaultIssueRelationships($id: ID!) {
    jiraWorkItem(id: $id) {
        id
        key
        webUrl
        status {
            name
        }
        assignee {
            name
            accountId
        }
    }
}
`;

// Secondary lightweight GraphQL query used via GraphQL gateway when TWG curated fields
// are unavailable on a site or under a different SDK method.
const GATEWAY_GRAPH_QUERY = `
query TraceVaultGatewayRelationships($id: ID!) {
    issue(id: $id) {
        id
        key
        webUrl
        remoteLinks {
            id
            globalId
            title
            url
        }
    }
}
`;

/**
 * Normalize an edge into the exact `GraphEdge` shape expected by `backend/app/schemas.py`.
 */
function toGraphEdge(source, target, relationship = 'RELATES_TO', verified = false) {
    const cleanSource = String(source || '').trim();
    const cleanTarget = String(target || '').trim();
    const cleanRelationship = String(relationship || 'RELATES_TO').trim() || 'RELATES_TO';

    if (!cleanSource || !cleanTarget) {
        return null;
    }

    return {
        source: cleanSource,
        target: cleanTarget,
        relationship: cleanRelationship,
        verified: Boolean(verified),
    };
}

function addUniqueEdge(edgeMap, edge) {
    if (!edge) {
        return false;
    }
    const key = `${edge.source}::${edge.target}::${edge.relationship.toUpperCase()}`;
    const existing = edgeMap.get(key);

    // Prefer verified Teamwork Graph edges over unverified fallback edges.
    if (!existing || (!existing.verified && edge.verified)) {
        edgeMap.set(key, edge);
        return true;
    }
    return false;
}

function extractConfluencePageIdFromUrl(value) {
    if (!value || typeof value !== 'string') {
        return null;
    }
    const paramMatch = value.match(/[?&]pageId=(\d+)/i);
    if (paramMatch) {
        return paramMatch[1];
    }
    const pathMatch = value.match(/\/pages\/(\d+)/i);
    if (pathMatch) {
        return pathMatch[1];
    }
    return null;
}

/**
 * Map Jira remote links and issue links into fallback `GraphEdge` entries.
 * These are marked `verified: false` unless corroborated by Teamwork Graph.
 */
function buildFallbackEdges({ remoteLinksByIssue = {}, issueLinksByIssue = {}, knownPageIds = new Set() }) {
    const fallbackEdges = [];

    for (const [issueKey, remoteLinks] of Object.entries(remoteLinksByIssue)) {
        if (!Array.isArray(remoteLinks)) {
            continue;
        }
        for (const link of remoteLinks) {
            const pageId = link.pageId
                || extractConfluencePageIdFromUrl(link.globalId)
                || extractConfluencePageIdFromUrl(link.url);
            if (pageId && (knownPageIds.size === 0 || knownPageIds.has(String(pageId)))) {
                fallbackEdges.push(toGraphEdge(issueKey, String(pageId), 'DOCUMENTS', false));
            }
        }
    }

    for (const [issueKey, issueLinks] of Object.entries(issueLinksByIssue)) {
        if (!Array.isArray(issueLinks)) {
            continue;
        }
        for (const link of issueLinks) {
            if (!link?.targetKey) {
                continue;
            }
            const normalizedType = String(link.typeName || 'RELATES_TO')
                .trim()
                .toUpperCase()
                .replace(/[^A-Z0-9]+/g, '_')
                .replace(/^_|_$/g, '') || 'RELATES_TO';
            fallbackEdges.push(toGraphEdge(issueKey, link.targetKey, normalizedType, false));
        }
    }

    return fallbackEdges.filter(Boolean);
}

/**
 * Extract relationship edges from a Teamwork Graph `jiraWorkItem` payload.
 */
function extractTwgEdgesFromWorkItem(issueKey, workItem) {
    const edges = [];
    if (!workItem || typeof workItem !== 'object') {
        return edges;
    }

    // If assignee metadata is returned, record a non-approval ownership edge.
    // Never fabricate an APPROVED_BY edge from assignee alone.
    const assigneeName = workItem.assignee?.name?.trim();
    if (assigneeName) {
        const slug = assigneeName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
        if (slug) {
            edges.push(toGraphEdge(issueKey, `user:${slug}`, 'ASSIGNED_TO', true));
        }
    }

    return edges.filter(Boolean);
}

function extractGatewayEdgesFromIssue(issueKey, issueNode) {
    const edges = [];
    if (!issueNode || typeof issueNode !== 'object') {
        return edges;
    }

    if (Array.isArray(issueNode.remoteLinks)) {
        for (const link of issueNode.remoteLinks) {
            const pageId = extractConfluencePageIdFromUrl(link?.globalId)
                || extractConfluencePageIdFromUrl(link?.url);
            if (pageId) {
                edges.push(toGraphEdge(issueKey, pageId, 'DOCUMENTS', true));
            }
        }
    }

    return edges.filter(Boolean);
}

/**
 * Query Atlassian Teamwork Graph for Jira-to-Confluence and user relationships.
 * Gracefully degrades to Jira remote/issue link fallbacks if Teamwork Graph is
 * unavailable, unauthorized, or has not indexed newly seeded issues yet.
 *
 * Returns `{ edges, twgStatus }`.
 */
export async function fetchTeamworkGraphLinks({
    cloudId = null,
    issues = [],
    pages = [],
    issueMetaByKey = {},
    remoteLinksByIssue = {},
    issueLinksByIssue = {},
} = {}) {
    const knownPageIds = new Set(pages.map((page) => String(page.id)));
    const edgeMap = new Map();
    const fallbackEdges = buildFallbackEdges({
        remoteLinksByIssue,
        issueLinksByIssue,
        knownPageIds,
    });

    const userApi = asUser();
    const hasRequestTwg = typeof userApi?.requestTeamworkGraph === 'function';
    const hasRequestGraph = typeof userApi?.requestGraph === 'function';

    let twgEdgeCount = 0;
    let twgAvailable = false;
    let twgErrors = [];
    let twgQueriedCount = 0;

    const queryTargets = issues
        .slice(0, MAX_TWG_ISSUES)
        .map((issue) => {
            const meta = issueMetaByKey[issue.key] || {};
            const issueId = meta.id || null;
            const ari = meta.ari || (cloudId && issueId ? `ari:cloud:jira:${cloudId}:issue/${issueId}` : null);
            return { key: issue.key, ari };
        })
        .filter((item) => Boolean(item.ari));

    if (queryTargets.length > 0 && (hasRequestTwg || hasRequestGraph)) {
        const results = await Promise.allSettled(
            queryTargets.map(async ({ key, ari }) => {
                twgQueriedCount += 1;

                if (hasRequestTwg) {
                    const response = await userApi.requestTeamworkGraph(
                        TWG_WORK_ITEM_QUERY,
                        { id: ari },
                        'TraceVaultIssueRelationships'
                    );
                    const payload = await response.json();

                    if (!response.ok) {
                        throw new Error(`TWG HTTP ${response.status} for ${key}`);
                    }
                    if (Array.isArray(payload?.errors) && payload.errors.length > 0) {
                        throw new Error(payload.errors.map((e) => e.message).join('; '));
                    }

                    twgAvailable = true;
                    return {
                        source: 'twg',
                        key,
                        edges: extractTwgEdgesFromWorkItem(key, payload?.data?.jiraWorkItem),
                    };
                }

                const response = await userApi.requestGraph(GATEWAY_GRAPH_QUERY, { id: ari });
                const payload = await response.json();

                if (!response.ok) {
                    throw new Error(`GraphQL Gateway HTTP ${response.status} for ${key}`);
                }
                if (Array.isArray(payload?.errors) && payload.errors.length > 0) {
                    throw new Error(payload.errors.map((e) => e.message).join('; '));
                }

                twgAvailable = true;
                return {
                    source: 'gateway',
                    key,
                    edges: extractGatewayEdgesFromIssue(key, payload?.data?.issue),
                };
            })
        );

        for (const result of results) {
            if (result.status === 'fulfilled') {
                for (const edge of result.value.edges) {
                    if (addUniqueEdge(edgeMap, edge)) {
                        twgEdgeCount += 1;
                    }
                }
            } else {
                twgErrors.push(result.reason?.message || String(result.reason));
            }
        }
    } else if (!cloudId) {
        twgErrors.push('Missing cloudId context; cannot construct Jira issue ARIs for Teamwork Graph.');
    } else if (!hasRequestTwg && !hasRequestGraph) {
        twgErrors.push('Installed @forge/api SDK does not expose requestTeamworkGraph or requestGraph.');
    }

    // Track Jira-derived fallback edges to complement TWG results (or cover unindexed items).
    let fallbackEdgeCount = 0;
    for (const edge of fallbackEdges) {
        const key = `${edge.source}::${edge.target}::${edge.relationship.toUpperCase()}`;
        if (!edgeMap.has(key)) {
            edgeMap.set(key, edge);
            fallbackEdgeCount += 1;
        }
    }

    const edges = Array.from(edgeMap.values());
    let state = 'fallback';
    let message = '';

    if (twgAvailable && twgEdgeCount > 0 && fallbackEdgeCount === 0) {
        state = 'live';
        message = `Teamwork Graph returned ${twgEdgeCount} verified relationship(s).`;
    } else if (twgAvailable && twgEdgeCount > 0 && fallbackEdgeCount > 0) {
        state = 'partial';
        message = `Teamwork Graph returned ${twgEdgeCount} verified relationship(s); supplemented with ${fallbackEdgeCount} Jira link fallback(s).`;
    } else if (twgAvailable && twgEdgeCount === 0) {
        state = 'unindexed';
        message = fallbackEdgeCount > 0
            ? `Teamwork Graph responded but has not indexed these issues yet; using ${fallbackEdgeCount} Jira link fallback(s).`
            : 'Teamwork Graph responded with no indexed relationships for the evaluated issues.';
    } else {
        state = 'fallback';
        message = fallbackEdgeCount > 0
            ? `Teamwork Graph unavailable; using ${fallbackEdgeCount} Jira remote/issue link fallback(s).`
            : 'Teamwork Graph unavailable and no Jira remote/issue links were found.';
    }

    return {
        edges,
        twgStatus: {
            state,
            available: twgAvailable,
            usedFallback: fallbackEdgeCount > 0 || !twgAvailable,
            method: hasRequestTwg ? 'requestTeamworkGraph' : (hasRequestGraph ? 'requestGraph' : 'none'),
            queriedIssues: twgQueriedCount,
            twgEdgeCount,
            fallbackEdgeCount,
            totalEdgeCount: edges.length,
            message,
            error: twgErrors.length > 0 ? twgErrors[0].slice(0, 300) : null,
        },
    };
}
