import { asUser, route } from '@forge/api';

const MAX_ISSUES_PER_AUDIT = 50;
const REMOTE_LINK_BATCH_SIZE = 5;
const MAX_CONFLUENCE_SPACE_PAGES = 25;

// Regexes matching explicit affirmative approval statements without matching
// negative phrasing such as "missing Security/QA sign-off" or "pending approval".
const EXPLICIT_APPROVED_BY_RE = /^\s*(?:approved|signed[\s-]?off|verified)\s+by\s*[:\-]\s*(.+)$/gim;
const EXPLICIT_STATUS_LINE_RE = /^\s*approval\s+status\s*[:\-]\s*(approved|verified|signed[\s-]?off|pending|rejected|denied)\b/gim;
const LABEL_APPROVER_PREFIX_RE = /^approver[:\-](.+)$/i;

const KNOWN_APPROVAL_LABELS = new Map([
    ['security-approved', 'Security'],
    ['sec-approved', 'Security'],
    ['appsec-approved', 'AppSec'],
    ['qa-approved', 'QA'],
    ['quality-approved', 'QA'],
    ['compliance-approved', 'Compliance'],
]);

const SYNTHETIC_LEAK_EMAIL = 'audit-leak@example.com';
const SYNTHETIC_LEAK_AWS_KEY = 'AKIAIOSFODNN7EXAMPLE';

function sanitizeProjectKey(projectKey) {
    const clean = String(projectKey || '').trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]*$/.test(clean)) {
        throw new Error(`Invalid Jira project key: "${projectKey}". Expected alphanumeric key such as SEC or MED.`);
    }
    return clean;
}

/**
 * Recursively flatten Atlassian Document Format (ADF) nodes into plain text.
 */
function adfToPlainText(node) {
    if (!node) {
        return '';
    }
    if (typeof node === 'string') {
        return node;
    }
    if (Array.isArray(node)) {
        return node.map(adfToPlainText).filter(Boolean).join('');
    }
    if (typeof node !== 'object') {
        return '';
    }

    if (node.type === 'text') {
        return node.text || '';
    }
    if (node.type === 'hardBreak') {
        return '\n';
    }
    if (node.type === 'inlineCard' && node.attrs?.url) {
        return node.attrs.url;
    }

    const childText = Array.isArray(node.content)
        ? node.content.map(adfToPlainText).join('')
        : '';

    if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'listItem' || node.type === 'blockquote') {
        return `${childText}\n`;
    }
    if (node.type === 'codeBlock') {
        return `\n${childText}\n`;
    }
    return childText;
}

/**
 * Build a minimal valid ADF document from multi-line plain text.
 */
function plainTextToAdf(text) {
    const lines = String(text || '').split(/\r?\n/);
    const content = lines.map((line) => {
        if (!line.trim()) {
            return { type: 'paragraph', content: [] };
        }
        return {
            type: 'paragraph',
            content: [{ type: 'text', text: line }],
        };
    });

    return {
        version: 1,
        type: 'doc',
        content: content.length > 0 ? content : [{ type: 'paragraph', content: [] }],
    };
}

/**
 * Strip Confluence XHTML/storage markup down to readable plain text.
 */
function htmlToPlainText(html) {
    if (!html || typeof html !== 'string') {
        return '';
    }
    return html
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/[ \t]+/g, ' ')
        .replace(/\n\s*\n+/g, '\n')
        .trim();
}

function escapeHtml(text) {
    return String(text || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function extractConfluencePageId(value) {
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

function deriveSiteUrl(url) {
    if (!url || typeof url !== 'string') {
        return null;
    }
    try {
        return new URL(url).origin;
    } catch {
        return null;
    }
}

function addUnique(list, seen, value) {
    const clean = String(value || '').trim();
    if (!clean) {
        return;
    }
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
        seen.add(key);
        list.push(clean);
    }
}

/**
 * Extract approvers, approval status, and explicit approval evidence flag from issue
 * labels and comments. Avoids false positives from negative text in descriptions.
 */
function extractIssueApprovalMetadata(labels = [], comments = []) {
    const approvers = [];
    const seenApprovers = new Set();
    let approvalStatus = null;
    let hasApprovalEvidence = false;

    for (const rawLabel of labels) {
        const label = String(rawLabel || '').trim();
        const lower = label.toLowerCase();

        const mappedRole = KNOWN_APPROVAL_LABELS.get(lower);
        if (mappedRole) {
            addUnique(approvers, seenApprovers, mappedRole);
            hasApprovalEvidence = true;
            if (!approvalStatus) {
                approvalStatus = 'Approved';
            }
            continue;
        }

        const approverMatch = label.match(LABEL_APPROVER_PREFIX_RE);
        if (approverMatch) {
            const roleName = approverMatch[1].replace(/[-_]+/g, ' ').trim();
            addUnique(approvers, seenApprovers, roleName);
            continue;
        }

        if (lower === 'approved' || lower === 'signed-off') {
            approvalStatus = 'Approved';
            hasApprovalEvidence = true;
        } else if (lower === 'approval-rejected' || lower === 'rejected') {
            approvalStatus = 'Rejected';
        } else if (lower === 'approval-pending' || lower === 'pending-approval') {
            if (!approvalStatus) {
                approvalStatus = 'Pending';
            }
        }
    }

    for (const commentText of comments) {
        EXPLICIT_APPROVED_BY_RE.lastIndex = 0;
        let match;
        while ((match = EXPLICIT_APPROVED_BY_RE.exec(commentText)) !== null) {
            const parts = match[1].split(/[,;]/);
            for (const part of parts) {
                addUnique(approvers, seenApprovers, part);
            }
            hasApprovalEvidence = true;
            if (!approvalStatus) {
                approvalStatus = 'Approved';
            }
        }

        EXPLICIT_STATUS_LINE_RE.lastIndex = 0;
        while ((match = EXPLICIT_STATUS_LINE_RE.exec(commentText)) !== null) {
            const rawStatus = match[1].toLowerCase();
            if (rawStatus === 'rejected' || rawStatus === 'denied') {
                approvalStatus = 'Rejected';
                hasApprovalEvidence = false;
            } else if (rawStatus === 'approved' || rawStatus === 'verified' || rawStatus === 'signed-off' || rawStatus === 'signed off') {
                if (approvalStatus !== 'Rejected') {
                    approvalStatus = 'Approved';
                    hasApprovalEvidence = true;
                }
            } else if (rawStatus === 'pending' && !approvalStatus) {
                approvalStatus = 'Pending';
            }
        }
    }

    return {
        approvers,
        approvalStatus,
        hasApprovalEvidence,
    };
}

function extractPageApprovedBy(labels = [], content = '') {
    const approvedBy = [];
    const seen = new Set();

    for (const label of labels) {
        const lower = String(label || '').trim().toLowerCase();
        const mapped = KNOWN_APPROVAL_LABELS.get(lower);
        if (mapped) {
            addUnique(approvedBy, seen, mapped);
        }
        const match = String(label || '').match(LABEL_APPROVER_PREFIX_RE);
        if (match) {
            addUnique(approvedBy, seen, match[1].replace(/[-_]+/g, ' '));
        }
    }

    EXPLICIT_APPROVED_BY_RE.lastIndex = 0;
    let match;
    while ((match = EXPLICIT_APPROVED_BY_RE.exec(content)) !== null) {
        const parts = match[1].split(/[,;]/);
        for (const part of parts) {
            addUnique(approvedBy, seen, part);
        }
    }

    return approvedBy;
}

function inferConfluencePageType(title = '', labels = []) {
    const lowerLabels = labels.map((l) => String(l).toLowerCase());
    const haystack = `${title} ${lowerLabels.join(' ')}`.toLowerCase();

    if (lowerLabels.some((l) => ['risk', 'hazard', 'fmea', 'threat-model'].includes(l)) || /\b(risk|fmea|hazard|threat)\b/.test(haystack)) {
        return 'risk';
    }
    if (lowerLabels.includes('approval') || /\bapproval\b/.test(haystack)) {
        return 'approval';
    }
    if (lowerLabels.includes('design') || /\bdesign\b/.test(haystack)) {
        return 'design';
    }
    if (lowerLabels.some((l) => ['spec', 'specification', 'rfc', 'adr', 'requirements'].includes(l)) || /\b(spec|specification|rfc|adr|requirements?)\b/.test(haystack)) {
        return 'spec';
    }
    return 'general';
}

async function searchJiraIssues(projectKey) {
    const jql = `project = "${projectKey}" ORDER BY updated DESC`;
    const fields = ['summary', 'description', 'status', 'issuetype', 'labels', 'comment', 'issuelinks', 'assignee', 'reporter'];

    // Primary: Jira Cloud enhanced JQL search endpoint (`/rest/api/3/search/jql`).
    const primaryRes = await asUser().requestJira(route`/rest/api/3/search/jql`, {
        method: 'POST',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            jql,
            fields,
            maxResults: MAX_ISSUES_PER_AUDIT,
        }),
    });

    if (primaryRes.ok) {
        const data = await primaryRes.json();
        return Array.isArray(data?.issues) ? data.issues : [];
    }

    // Fallback to legacy `/rest/api/3/search` only if the enhanced endpoint is absent.
    if (primaryRes.status === 404 || primaryRes.status === 405 || primaryRes.status === 410) {
        const fallbackRes = await asUser().requestJira(
            route`/rest/api/3/search?jql=${jql}&fields=${fields.join(',')}&maxResults=${MAX_ISSUES_PER_AUDIT}`,
            { headers: { Accept: 'application/json' } }
        );
        if (!fallbackRes.ok) {
            const errText = await fallbackRes.text();
            throw new Error(`Jira search failed (HTTP ${fallbackRes.status}): ${errText.slice(0, 300)}`);
        }
        const data = await fallbackRes.json();
        return Array.isArray(data?.issues) ? data.issues : [];
    }

    const errText = await primaryRes.text();
    throw new Error(`Jira search/jql failed (HTTP ${primaryRes.status}): ${errText.slice(0, 300)}`);
}

async function fetchIssueRemoteLinks(issueKey) {
    try {
        const res = await asUser().requestJira(route`/rest/api/3/issue/${issueKey}/remotelink`, {
            headers: { Accept: 'application/json' },
        });
        if (!res.ok) {
            return [];
        }
        const data = await res.json();
        if (!Array.isArray(data)) {
            return [];
        }

        return data.map((item) => {
            const url = item?.object?.url || null;
            const globalId = item?.globalId || null;
            return {
                id: item?.id ? String(item.id) : null,
                globalId,
                title: item?.object?.title || '',
                url,
                pageId: extractConfluencePageId(globalId) || extractConfluencePageId(url),
            };
        });
    } catch {
        return [];
    }
}

async function fetchRemoteLinksInBatches(issueKeys) {
    const result = {};
    for (let i = 0; i < issueKeys.length; i += REMOTE_LINK_BATCH_SIZE) {
        const batch = issueKeys.slice(i, i + REMOTE_LINK_BATCH_SIZE);
        const settled = await Promise.all(
            batch.map(async (key) => ({ key, links: await fetchIssueRemoteLinks(key) }))
        );
        for (const entry of settled) {
            result[entry.key] = entry.links;
        }
    }
    return result;
}

function buildAbsoluteConfluenceUrl(siteUrl, linksObj) {
    if (!linksObj) {
        return null;
    }
    const base = linksObj.base || siteUrl || '';
    const webui = linksObj.webui || '';
    if (!webui) {
        return null;
    }
    if (/^https?:\/\//i.test(webui)) {
        return webui;
    }
    return base ? `${base.replace(/\/+$/, '')}${webui.startsWith('/') ? '' : '/'}${webui}` : webui;
}

async function fetchConfluencePageLabels(pageId) {
    try {
        const res = await asUser().requestConfluence(route`/wiki/api/v2/pages/${pageId}/labels?limit=25`, {
            headers: { Accept: 'application/json' },
        });
        if (!res.ok) {
            return [];
        }
        const data = await res.json();
        return Array.isArray(data?.results) ? data.results.map((item) => item.name).filter(Boolean) : [];
    } catch {
        return [];
    }
}

async function fetchConfluencePageById(pageId, siteUrl, spaceKeyById = {}) {
    // Primary: Confluence REST API v2.
    try {
        const res = await asUser().requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=storage`, {
            headers: { Accept: 'application/json' },
        });
        if (res.ok) {
            const page = await res.json();
            const labels = await fetchConfluencePageLabels(pageId);
            const content = htmlToPlainText(page?.body?.storage?.value || '');
            const title = String(page?.title || `Confluence Page ${pageId}`).trim();

            return {
                id: String(page.id || pageId),
                title,
                content,
                page_type: inferConfluencePageType(title, labels),
                url: buildAbsoluteConfluenceUrl(siteUrl, page?._links),
                approved_by: extractPageApprovedBy(labels, content),
                labels,
                space_key: spaceKeyById[String(page.spaceId)] || null,
            };
        }
        if (res.status === 404) {
            // Fall through to try v1 before declaring missing.
        }
    } catch {
        // Fall through to v1.
    }

    // Fallback: Confluence REST API v1.
    try {
        const res = await asUser().requestConfluence(
            route`/wiki/rest/api/content/${pageId}?expand=body.storage,space,metadata.labels`,
            { headers: { Accept: 'application/json' } }
        );
        if (!res.ok) {
            return null;
        }
        const page = await res.json();
        const labels = Array.isArray(page?.metadata?.labels?.results)
            ? page.metadata.labels.results.map((item) => item.name).filter(Boolean)
            : [];
        const content = htmlToPlainText(page?.body?.storage?.value || '');
        const title = String(page?.title || `Confluence Page ${pageId}`).trim();

        return {
            id: String(page.id || pageId),
            title,
            content,
            page_type: inferConfluencePageType(title, labels),
            url: buildAbsoluteConfluenceUrl(siteUrl, page?._links),
            approved_by: extractPageApprovedBy(labels, content),
            labels,
            space_key: page?.space?.key || null,
        };
    } catch {
        return null;
    }
}

async function listConfluenceSpaces() {
    // Primary: Confluence REST API v2.
    try {
        const res = await asUser().requestConfluence(route`/wiki/api/v2/spaces?limit=25`, {
            headers: { Accept: 'application/json' },
        });
        if (res.ok) {
            const data = await res.json();
            const spaces = Array.isArray(data?.results) ? data.results : [];
            return {
                available: true,
                spaces: spaces.map((s) => ({
                    id: String(s.id),
                    key: s.key,
                    name: s.name || s.key,
                    type: s.type || 'global',
                })),
            };
        }
        if (res.status === 404 || res.status === 403 || res.status === 401) {
            return { available: false, spaces: [], reason: `Confluence spaces unavailable (HTTP ${res.status}).` };
        }
    } catch (err) {
        // Try v1 below.
    }

    // Fallback: Confluence REST API v1.
    try {
        const res = await asUser().requestConfluence(route`/wiki/rest/api/space?limit=25`, {
            headers: { Accept: 'application/json' },
        });
        if (!res.ok) {
            return { available: false, spaces: [], reason: `Confluence spaces unavailable (HTTP ${res.status}).` };
        }
        const data = await res.json();
        const spaces = Array.isArray(data?.results) ? data.results : [];
        return {
            available: true,
            spaces: spaces.map((s) => ({
                id: String(s.id || s.key),
                key: s.key,
                name: s.name || s.key,
                type: s.type || 'global',
            })),
        };
    } catch (err) {
        return { available: false, spaces: [], reason: err?.message || 'Confluence is not reachable on this site.' };
    }
}

async function fetchPagesInSpace(space, siteUrl) {
    if (!space?.id) {
        return [];
    }
    try {
        const res = await asUser().requestConfluence(
            route`/wiki/api/v2/spaces/${space.id}/pages?limit=${MAX_CONFLUENCE_SPACE_PAGES}&body-format=storage`,
            { headers: { Accept: 'application/json' } }
        );
        if (!res.ok) {
            return [];
        }
        const data = await res.json();
        const pages = Array.isArray(data?.results) ? data.results : [];

        return pages.map((page) => {
            const content = htmlToPlainText(page?.body?.storage?.value || '');
            const title = String(page?.title || `Confluence Page ${page.id}`).trim();
            return {
                id: String(page.id),
                title,
                content,
                page_type: inferConfluencePageType(title, []),
                url: buildAbsoluteConfluenceUrl(siteUrl, page?._links),
                approved_by: extractPageApprovedBy([], content),
                labels: [],
                space_key: space.key || null,
            };
        });
    } catch {
        return [];
    }
}

/**
 * Fetch live Jira issues, remote links, issue links, and linked/space Confluence pages
 * for a Jira project, normalized to exact `JiraIssueNode` and `ConfluencePageNode` shapes.
 */
export async function fetchProjectAuditData(projectKey, { cloudId = null } = {}) {
    const cleanProjectKey = sanitizeProjectKey(projectKey);
    const rawIssues = await searchJiraIssues(cleanProjectKey);

    let siteUrl = null;
    for (const raw of rawIssues) {
        if (raw?.self) {
            siteUrl = deriveSiteUrl(raw.self);
            if (siteUrl) {
                break;
            }
        }
    }

    const issueKeys = rawIssues.map((issue) => issue.key).filter(Boolean);
    const remoteLinksByIssue = await fetchRemoteLinksInBatches(issueKeys);

    const issues = [];
    const issueLinksByIssue = {};
    const issueMetaByKey = {};
    const referencedPageIds = new Set();

    for (const raw of rawIssues) {
        const key = raw.key;
        const fields = raw.fields || {};
        const description = adfToPlainText(fields.description).trim();
        const comments = Array.isArray(fields.comment?.comments)
            ? fields.comment.comments
                .map((comment) => adfToPlainText(comment?.body).trim())
                .filter(Boolean)
            : [];
        const labels = Array.isArray(fields.labels)
            ? fields.labels.map((label) => String(label).trim()).filter(Boolean)
            : [];

        const remoteLinks = remoteLinksByIssue[key] || [];
        const linkedPageIds = [];
        const seenPageIds = new Set();
        for (const link of remoteLinks) {
            if (link.pageId && !seenPageIds.has(link.pageId)) {
                seenPageIds.add(link.pageId);
                linkedPageIds.push(link.pageId);
                referencedPageIds.add(link.pageId);
            }
        }

        const issueLinks = [];
        if (Array.isArray(fields.issuelinks)) {
            for (const link of fields.issuelinks) {
                if (link?.outwardIssue?.key) {
                    issueLinks.push({
                        targetKey: link.outwardIssue.key,
                        typeName: link.type?.outward || link.type?.name || 'RELATES_TO',
                        direction: 'outward',
                    });
                } else if (link?.inwardIssue?.key) {
                    issueLinks.push({
                        targetKey: link.inwardIssue.key,
                        typeName: link.type?.inward || link.type?.name || 'RELATES_TO',
                        direction: 'inward',
                    });
                }
            }
        }
        issueLinksByIssue[key] = issueLinks;

        issueMetaByKey[key] = {
            id: raw.id ? String(raw.id) : null,
            ari: cloudId && raw.id ? `ari:cloud:jira:${cloudId}:issue/${raw.id}` : null,
            webUrl: siteUrl ? `${siteUrl}/browse/${key}` : null,
        };

        const approval = extractIssueApprovalMetadata(labels, comments);

        issues.push({
            key,
            summary: String(fields.summary || key).trim(),
            description,
            status: String(fields.status?.name || 'Open').trim(),
            issue_type: String(fields.issuetype?.name || 'Story').trim(),
            approvers: approval.approvers,
            approval_status: approval.approvalStatus,
            labels,
            linked_page_ids: linkedPageIds,
            has_approval_evidence: approval.hasApprovalEvidence,
            comments,
        });
    }

    // Fetch Confluence spaces and referenced pages (degrade gracefully if Confluence is absent).
    const spaceResult = await listConfluenceSpaces();
    const confluenceAvailable = spaceResult.available || referencedPageIds.size > 0;
    const confluenceNote = spaceResult.available ? null : (spaceResult.reason || null);
    const spaceKeyById = {};
    for (const space of spaceResult.spaces) {
        spaceKeyById[space.id] = space.key;
    }

    const pagesById = new Map();

    // 1. Fetch every explicitly referenced Confluence page ID first.
    if (referencedPageIds.size > 0) {
        const fetched = await Promise.all(
            Array.from(referencedPageIds).map((pageId) =>
                fetchConfluencePageById(pageId, siteUrl, spaceKeyById)
            )
        );
        for (const page of fetched) {
            if (page?.id) {
                pagesById.set(page.id, page);
            }
        }
    }

    // 2. Also include pages from a matching project space (if present) for visibility.
    if (spaceResult.available && spaceResult.spaces.length > 0) {
        const matchingSpace = spaceResult.spaces.find(
            (s) => String(s.key || '').toUpperCase() === cleanProjectKey
        );
        if (matchingSpace) {
            const spacePages = await fetchPagesInSpace(matchingSpace, siteUrl);
            for (const page of spacePages) {
                if (page?.id && !pagesById.has(page.id)) {
                    pagesById.set(page.id, page);
                }
            }
        }
    }

    return {
        projectKey: cleanProjectKey,
        cloudId,
        siteUrl,
        issues,
        pages: Array.from(pagesById.values()),
        remoteLinksByIssue,
        issueLinksByIssue,
        issueMetaByKey,
        confluenceAvailable,
        confluenceNote,
    };
}

async function resolveDefaultIssueType(projectKey) {
    try {
        const res = await asUser().requestJira(route`/rest/api/3/project/${projectKey}`, {
            headers: { Accept: 'application/json' },
        });
        if (!res.ok) {
            return { name: 'Task', siteUrl: null };
        }
        const project = await res.json();
        const siteUrl = deriveSiteUrl(project?.self);
        const issueTypes = Array.isArray(project?.issueTypes)
            ? project.issueTypes.filter((it) => !it.subtask)
            : [];

        const preferred = issueTypes.find((it) => /^story$/i.test(it.name))
            || issueTypes.find((it) => /^task$/i.test(it.name))
            || issueTypes[0];

        return {
            name: preferred?.name || 'Task',
            siteUrl,
        };
    } catch {
        return { name: 'Task', siteUrl: null };
    }
}

async function createConfluencePage(space, title, htmlBody, siteUrl) {
    // Primary: Confluence REST API v2.
    const v2Res = await asUser().requestConfluence(route`/wiki/api/v2/pages`, {
        method: 'POST',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            spaceId: space.id,
            status: 'current',
            title,
            body: {
                representation: 'storage',
                value: htmlBody,
            },
        }),
    });

    if (v2Res.ok) {
        const page = await v2Res.json();
        const pageId = String(page.id);
        return {
            id: pageId,
            title: page.title || title,
            spaceKey: space.key,
            url: buildAbsoluteConfluenceUrl(siteUrl, page?._links),
        };
    }

    // Fallback: Confluence REST API v1.
    const v1Res = await asUser().requestConfluence(route`/wiki/rest/api/content`, {
        method: 'POST',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            type: 'page',
            title,
            space: { key: space.key },
            body: {
                storage: {
                    representation: 'storage',
                    value: htmlBody,
                },
            },
        }),
    });

    if (!v1Res.ok) {
        const errText = await v1Res.text();
        throw new Error(`Confluence page creation failed (HTTP ${v1Res.status}): ${errText.slice(0, 250)}`);
    }

    const page = await v1Res.json();
    const pageId = String(page.id);
    return {
        id: pageId,
        title: page.title || title,
        spaceKey: space.key,
        url: buildAbsoluteConfluenceUrl(siteUrl, page?._links),
    };
}

async function createJiraIssue({ projectKey, issueTypeName, summary, description, labels }) {
    const res = await asUser().requestJira(route`/rest/api/3/issue`, {
        method: 'POST',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            fields: {
                project: { key: projectKey },
                issuetype: { name: issueTypeName },
                summary,
                description: plainTextToAdf(description),
                labels,
            },
        }),
    });

    if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Jira issue creation failed (HTTP ${res.status}): ${errText.slice(0, 300)}`);
    }

    return res.json();
}

async function addJiraComment(issueKey, text) {
    try {
        await asUser().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
            method: 'POST',
            headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ body: plainTextToAdf(text) }),
        });
    } catch {
        // Non-fatal fallback: labels also carry approval metadata.
    }
}

async function linkConfluencePageToIssue(issueKey, page) {
    if (!page?.id) {
        return false;
    }
    const targetUrl = page.url || `https://atlassian.net/wiki/pages/${page.id}`;
    const res = await asUser().requestJira(route`/rest/api/3/issue/${issueKey}/remotelink`, {
        method: 'POST',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            globalId: `appId=tracevault-confluence&pageId=${page.id}`,
            application: {
                type: 'com.atlassian.confluence',
                name: 'Confluence',
            },
            relationship: 'mentioned in',
            object: {
                url: targetUrl,
                title: page.title,
                summary: `Confluence compliance document (${page.spaceKey || 'wiki'})`,
            },
        }),
    });
    return res.ok;
}

async function transitionIssueIfPossible(issueKey, desiredCategory) {
    try {
        const res = await asUser().requestJira(route`/rest/api/3/issue/${issueKey}/transitions`, {
            headers: { Accept: 'application/json' },
        });
        if (!res.ok) {
            return null;
        }
        const data = await res.json();
        const transitions = Array.isArray(data?.transitions) ? data.transitions : [];

        let target = null;
        if (desiredCategory === 'done') {
            target = transitions.find((t) => /^(done|closed|resolved)$/i.test(t.name))
                || transitions.find((t) => t.to?.statusCategory?.key === 'done');
        } else if (desiredCategory === 'review') {
            target = transitions.find((t) => /in\s*review|code\s*review|review/i.test(t.name))
                || transitions.find((t) => /in\s*progress/i.test(t.name))
                || transitions.find((t) => t.to?.statusCategory?.key === 'indeterminate');
        }

        if (!target) {
            return null;
        }

        const moveRes = await asUser().requestJira(route`/rest/api/3/issue/${issueKey}/transitions`, {
            method: 'POST',
            headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ transition: { id: target.id } }),
        });

        return moveRes.ok ? (target.to?.name || target.name) : null;
    } catch {
        return null;
    }
}

/**
 * One-click demo workspace seeder creating 4 compliance showcase issues in `projectKey`
 * and matching Confluence spec/risk pages when Confluence is available on the site.
 */
export async function seedDemoWorkspace(projectKey) {
    const cleanProjectKey = sanitizeProjectKey(projectKey);
    const { name: issueTypeName, siteUrl } = await resolveDefaultIssueType(cleanProjectKey);
    const warnings = [];
    const createdPages = [];
    const createdIssues = [];

    // Attempt to locate a usable Confluence space on the site.
    const spaceResult = await listConfluenceSpaces();
    let targetSpace = null;
    if (spaceResult.available && spaceResult.spaces.length > 0) {
        targetSpace = spaceResult.spaces.find((s) => String(s.key || '').toUpperCase() === cleanProjectKey)
            || spaceResult.spaces.find((s) => s.type === 'global')
            || spaceResult.spaces[0];
    }

    let compliantSpecPage = null;
    let draftSpecPage = null;
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');

    if (targetSpace) {
        try {
            compliantSpecPage = await createConfluencePage(
                targetSpace,
                `[TraceVault Demo] Audit Log Rotation Spec & Risk Assessment (${cleanProjectKey} ${stamp})`,
                `<p><strong>Document Type:</strong> Specification &amp; Risk Assessment (FMEA)</p>`
                    + `<p><strong>Project:</strong> ${escapeHtml(cleanProjectKey)}</p>`
                    + `<p>Defines AES-256 log rotation controls, immutable archival retention, and failure mode analysis for SOC2 CC8.1 and ISO-13485 7.3.9.</p>`
                    + `<p>Approved by: Security Team, QA Lead</p>`,
                siteUrl
            );
            createdPages.push({ ...compliantSpecPage, role: 'compliant_spec_and_risk' });
        } catch (err) {
            warnings.push(`Could not create compliant Confluence spec page: ${err.message}`);
        }

        try {
            draftSpecPage = await createConfluencePage(
                targetSpace,
                `[TraceVault Demo] Webhook Retry Policy Spec (${cleanProjectKey} ${stamp})`,
                `<p><strong>Document Type:</strong> Draft Specification</p>`
                    + `<p><strong>Project:</strong> ${escapeHtml(cleanProjectKey)}</p>`
                    + `<p>Outlines exponential backoff and dead-letter queueing for outbound compliance webhooks. Pending Security and QA review.</p>`,
                siteUrl
            );
            createdPages.push({ ...draftSpecPage, role: 'draft_spec_pending_qa' });
        } catch (err) {
            warnings.push(`Could not create draft Confluence spec page: ${err.message}`);
        }
    } else {
        warnings.push(
            spaceResult.reason
                || 'No accessible Confluence space found; seeded Jira issues without Confluence pages.'
        );
    }

    // Issue 1: Compliant (linked spec + risk page, Security & QA approval, Done).
    const issue1 = await createJiraIssue({
        projectKey: cleanProjectKey,
        issueTypeName,
        summary: '[TraceVault Demo] Implement encrypted audit log rotation',
        description:
            'Implements tamper-evident audit log rotation compliant with SOC2 CC8.1 and ISO-13485 design controls.\n'
            + (compliantSpecPage
                ? `Linked specification and risk assessment: ${compliantSpecPage.title}`
                : 'Seeded without Confluence page because no Confluence space was accessible.'),
        labels: [
            'tracevault-demo',
            'compliance',
            'soc2',
            'approved',
            'security-approved',
            'qa-approved',
            'approver:security-team',
            'approver:qa-lead',
        ],
    });
    await addJiraComment(
        issue1.key,
        'Approval Status: Approved\nApproved by: Security Team\nApproved by: QA Lead\nAll design controls and verification tests passed.'
    );
    if (compliantSpecPage) {
        const linked = await linkConfluencePageToIssue(issue1.key, compliantSpecPage);
        if (!linked) {
            warnings.push(`Failed to attach Confluence remote link to ${issue1.key}.`);
        }
    }
    const status1 = await transitionIssueIfPossible(issue1.key, 'done');
    createdIssues.push({
        key: issue1.key,
        id: issue1.id,
        role: 'compliant',
        summary: '[TraceVault Demo] Implement encrypted audit log rotation',
        status: status1 || 'Created (default status)',
        linkedPageId: compliantSpecPage?.id || null,
        url: siteUrl ? `${siteUrl}/browse/${issue1.key}` : null,
    });

    // Issue 2: Orphan Done — CRITICAL (no linked spec, no approval evidence).
    const issue2 = await createJiraIssue({
        projectKey: cleanProjectKey,
        issueTypeName,
        summary: '[TraceVault Demo] Emergency production RBAC bypass hotfix',
        description:
            'Urgent hotfix deployed directly during an incident window. Intentionally missing linked Confluence spec/risk doc and approval evidence to trigger HOLD + CRITICAL gap.',
        labels: ['tracevault-demo', 'hotfix', 'orphan-demo'],
    });
    const status2 = await transitionIssueIfPossible(issue2.key, 'done');
    if (!status2) {
        warnings.push(`Could not auto-transition ${issue2.key} to Done; transition it manually to trigger ORPHAN_UNAPPROVED_ISSUE.`);
    }
    createdIssues.push({
        key: issue2.key,
        id: issue2.id,
        role: 'orphan_done_critical',
        summary: '[TraceVault Demo] Emergency production RBAC bypass hotfix',
        status: status2 || 'Created (default status)',
        linkedPageId: null,
        url: siteUrl ? `${siteUrl}/browse/${issue2.key}` : null,
    });

    // Issue 3: In Review / Missing QA (linked draft spec, awaiting Security/QA sign-off).
    const issue3 = await createJiraIssue({
        projectKey: cleanProjectKey,
        issueTypeName,
        summary: '[TraceVault Demo] Add outbound webhook retry backoff policy',
        description:
            'Code is ready for review with a linked draft specification. Intentionally awaiting Security/QA sign-off to demonstrate missing approver detection.',
        labels: ['tracevault-demo', 'compliance', 'approval-pending'],
    });
    if (draftSpecPage) {
        const linked = await linkConfluencePageToIssue(issue3.key, draftSpecPage);
        if (!linked) {
            warnings.push(`Failed to attach Confluence remote link to ${issue3.key}.`);
        }
    }
    const status3 = await transitionIssueIfPossible(issue3.key, 'review');
    createdIssues.push({
        key: issue3.key,
        id: issue3.id,
        role: 'in_review_missing_qa',
        summary: '[TraceVault Demo] Add outbound webhook retry backoff policy',
        status: status3 || 'Created (default status)',
        linkedPageId: draftSpecPage?.id || null,
        url: siteUrl ? `${siteUrl}/browse/${issue3.key}` : null,
    });

    // Issue 4: Leaked Secret/PII Guardrail Demo (triggers FastAPI redaction regexes live).
    const issue4 = await createJiraIssue({
        projectKey: cleanProjectKey,
        issueTypeName,
        summary: '[TraceVault Demo] Verify PII and credential redaction guardrail',
        description:
            'Synthetic guardrail test payload (safe dummy values — not real credentials):\n'
            + `Reported contact: ${SYNTHETIC_LEAK_EMAIL}\n`
            + `Sample key string: ${SYNTHETIC_LEAK_AWS_KEY}\n`
            + 'FastAPI guardrails should redact both values before audit scoring.',
        labels: ['tracevault-demo', 'guardrail-demo', 'pii-test'],
    });
    createdIssues.push({
        key: issue4.key,
        id: issue4.id,
        role: 'guardrail_redaction_demo',
        summary: '[TraceVault Demo] Verify PII and credential redaction guardrail',
        status: 'Created (default status)',
        linkedPageId: null,
        url: siteUrl ? `${siteUrl}/browse/${issue4.key}` : null,
    });

    return {
        ok: true,
        projectKey: cleanProjectKey,
        issueTypeUsed: issueTypeName,
        confluenceAvailable: Boolean(targetSpace),
        confluenceSpaceKey: targetSpace?.key || null,
        createdIssues,
        createdPages,
        warnings,
        summary: `Seeded ${createdIssues.length} demo Jira issue(s) and ${createdPages.length} Confluence page(s) in ${cleanProjectKey}.`,
    };
}
