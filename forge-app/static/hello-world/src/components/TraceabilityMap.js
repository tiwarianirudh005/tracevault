import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    Maximize2,
    Minus,
    Plus,
    RotateCcw,
} from 'lucide-react';
import {
    formatRelationship,
    getNodeStatusMeta,
    stripIssuePrefix,
} from '../utils/formatters';

const DEFAULT_NODE_W = 248;
const NODE_H = 72;
const NODE_GAP_Y = 18;
const DEFAULT_COL_GAP_X = 128;
const PAD_X = 28;
const PAD_TOP = 54;
const PAD_BOTTOM = 30;
const MIN_CANVAS_WIDTH = 940;

function computeLayoutMetrics(containerWidth) {
    const safeWidth = typeof containerWidth === 'number' && Number.isFinite(containerWidth) && containerWidth > 0
        ? containerWidth
        : (PAD_X * 2 + DEFAULT_NODE_W * 3 + DEFAULT_COL_GAP_X * 2);
    const targetWidth = Math.max(MIN_CANVAS_WIDTH, Math.floor(safeWidth));
    const innerW = targetWidth - PAD_X * 2;
    const initialGap = Math.max(84, Math.min(180, Math.round(innerW * 0.13)));
    const nodeW = Math.max(DEFAULT_NODE_W, Math.min(360, Math.floor((innerW - initialGap * 2) / 3)));
    const colGapX = Math.max(76, Math.floor((innerW - nodeW * 3) / 2));
    const canvasWidth = PAD_X * 2 + nodeW * 3 + colGapX * 2;
    return { nodeW, colGapX, canvasWidth };
}

const ZOOM_MIN = 0.6;
const ZOOM_MAX = 1.6;
const ZOOM_STEP = 0.15;

const STATUS_SORT_RANK = {
    CRITICAL: 0,
    MISSING: 0,
    WARNING: 1,
    UNVERIFIED: 1,
    OK: 2,
    VERIFIED: 2,
};

function truncate(text, maxLen) {
    const str = String(text || '').trim();
    if (str.length <= maxLen) {
        return str;
    }
    return `${str.slice(0, Math.max(0, maxLen - 1)).trim()}...`;
}

export function buildGraphModel(result, containerWidth) {
    const { nodeW, colGapX, canvasWidth } = computeLayoutMetrics(containerWidth);
    const rawNodes = Array.isArray(result?.graphNodes) ? result.graphNodes : [];
    const rawEdges = Array.isArray(result?.graphEdges) ? result.graphEdges : [];
    const gaps = Array.isArray(result?.gaps) ? result.gaps : [];

    const nodeMap = new Map();
    for (const node of rawNodes) {
        nodeMap.set(node.id, { ...node });
    }

    const edges = rawEdges.map((edge, idx) => ({
        id: `${edge.source}::${edge.target}::${edge.relationship || 'RELATES_TO'}::${idx}`,
        source: edge.source,
        target: edge.target,
        relationship: edge.relationship || 'RELATES_TO',
        verified: Boolean(edge.verified),
        synthesized: false,
    }));

    // Ensure any endpoint from raw edges that belongs to TWG assignees (`user:*`)
    // is rendered cleanly in column 3 rather than silently dropped.
    for (const edge of edges) {
        if (!nodeMap.has(edge.target) && edge.target.startsWith('user:')) {
            const name = edge.target.slice(5).replace(/_/g, ' ');
            nodeMap.set(edge.target, {
                id: edge.target,
                label: name || edge.target,
                node_type: 'approver',
                status: 'OK',
                metadata: { role: 'Assignee (TWG)' },
            });
        }
    }

    const edgeTargetsBySource = new Map();
    for (const edge of edges) {
        if (!edgeTargetsBySource.has(edge.source)) {
            edgeTargetsBySource.set(edge.source, []);
        }
        edgeTargetsBySource.get(edge.source).push(edge.target);
    }

    // Group existing nodes into 3 deterministic columns.
    const issues = [];
    const docs = [];
    const approvers = [];

    for (const node of nodeMap.values()) {
        if (node.node_type === 'jira_issue') {
            issues.push(node);
        } else if (node.node_type === 'confluence_page' || node.node_type === 'missing') {
            docs.push(node);
        } else {
            approvers.push(node);
        }
    }

    // Synthesize explicit dashed missing-doc nodes for broken/missing links so orphan
    // issues are visually unmistakable on the DAG canvas.
    let missingDocCount = 0;
    const issuesMissingApprover = new Set();

    for (const gap of gaps) {
        if (!gap?.issue_key || !nodeMap.has(gap.issue_key)) {
            continue;
        }
        if (gap.category === 'BROKEN_DOC_LINK' && gap.page_id) {
            const missingId = `missing:page:${gap.page_id}`;
            if (!nodeMap.has(missingId)) {
                const missingNode = {
                    id: missingId,
                    label: `Missing Page ${gap.page_id}`,
                    node_type: 'missing',
                    status: 'MISSING',
                    metadata: {
                        reason: 'Broken Confluence link',
                        page_id: gap.page_id,
                    },
                    synthesized: true,
                    relatedIssueKey: gap.issue_key,
                };
                nodeMap.set(missingId, missingNode);
                docs.push(missingNode);
                missingDocCount += 1;
            }
            edges.push({
                id: `syn::${gap.issue_key}::${missingId}`,
                source: gap.issue_key,
                target: missingId,
                relationship: 'BROKEN_LINK',
                verified: false,
                synthesized: true,
            });
        } else if (gap.category === 'MISSING_CONFLUENCE_DOC') {
            const targets = edgeTargetsBySource.get(gap.issue_key) || [];
            const hasDocEdge = targets.some((t) => {
                const node = nodeMap.get(t);
                return node && (node.node_type === 'confluence_page' || node.node_type === 'missing');
            });
            if (!hasDocEdge) {
                const missingId = `missing:doc:${gap.issue_key}`;
                if (!nodeMap.has(missingId)) {
                    const missingNode = {
                        id: missingId,
                        label: 'No Linked Spec / Risk Doc',
                        node_type: 'missing',
                        status: 'MISSING',
                        metadata: {
                            reason: 'Missing Confluence specification',
                            control: gap.control || '',
                        },
                        synthesized: true,
                        relatedIssueKey: gap.issue_key,
                    };
                    nodeMap.set(missingId, missingNode);
                    docs.push(missingNode);
                    missingDocCount += 1;
                }
                edges.push({
                    id: `syn::${gap.issue_key}::${missingId}`,
                    source: gap.issue_key,
                    target: missingId,
                    relationship: 'MISSING_SPEC',
                    verified: false,
                    synthesized: true,
                });
            }
        } else if (
            gap.category === 'MISSING_SECURITY_QA_APPROVER'
            || gap.category === 'ORPHAN_UNAPPROVED_ISSUE'
        ) {
            issuesMissingApprover.add(gap.issue_key);
        }
    }

    if (issuesMissingApprover.size > 0) {
        const missingApproverId = 'missing:approver:security_qa';
        const missingApproverNode = {
            id: missingApproverId,
            label: 'Unassigned Security / QA',
            node_type: 'missing',
            status: 'MISSING',
            metadata: {
                reason: 'Approval sign-off required',
                affected_issues: Array.from(issuesMissingApprover),
            },
            synthesized: true,
        };
        nodeMap.set(missingApproverId, missingApproverNode);
        approvers.push(missingApproverNode);

        for (const issueKey of issuesMissingApprover) {
            edges.push({
                id: `syn::${issueKey}::${missingApproverId}`,
                source: issueKey,
                target: missingApproverId,
                relationship: 'MISSING_APPROVAL',
                verified: false,
                synthesized: true,
            });
        }
    }

    const sortByStatusThenId = (a, b) => {
        const ra = STATUS_SORT_RANK[String(a.status || '').toUpperCase()] ?? 3;
        const rb = STATUS_SORT_RANK[String(b.status || '').toUpperCase()] ?? 3;
        if (ra !== rb) return ra - rb;
        return String(a.id).localeCompare(String(b.id));
    };

    issues.sort(sortByStatusThenId);
    docs.sort((a, b) => {
        if (Boolean(a.synthesized) !== Boolean(b.synthesized)) {
            return a.synthesized ? 1 : -1;
        }
        return sortByStatusThenId(a, b);
    });
    approvers.sort((a, b) => {
        if (Boolean(a.synthesized) !== Boolean(b.synthesized)) {
            return a.synthesized ? 1 : -1;
        }
        return sortByStatusThenId(a, b);
    });

    const columns = [
        { key: 'issues', title: 'JIRA ISSUES', nodes: issues },
        { key: 'docs', title: 'CONFLUENCE SPECS & RISK DOCS', nodes: docs },
        { key: 'approvers', title: 'SECURITY / QA APPROVERS', nodes: approvers },
    ];

    const maxRows = Math.max(1, issues.length, docs.length, approvers.length);
    const bodyHeight = maxRows * NODE_H + Math.max(0, maxRows - 1) * NODE_GAP_Y;
    const canvasHeight = PAD_TOP + bodyHeight + PAD_BOTTOM;

    const positions = new Map();
    const colPositions = [];

    columns.forEach((col, colIdx) => {
        const x = PAD_X + colIdx * (nodeW + colGapX);
        const colHeight = col.nodes.length * NODE_H + Math.max(0, col.nodes.length - 1) * NODE_GAP_Y;
        const offsetY = PAD_TOP + Math.max(0, (bodyHeight - colHeight) / 2);

        colPositions.push({ ...col, x });

        col.nodes.forEach((node, rowIdx) => {
            const y = offsetY + rowIdx * (NODE_H + NODE_GAP_Y);
            positions.set(node.id, {
                x,
                y,
                colIdx,
                cx: x + nodeW / 2,
                cy: y + NODE_H / 2,
            });
        });
    });

    // Only keep edges whose endpoints have positions on canvas.
    const visibleEdges = edges.filter(
        (edge) => positions.has(edge.source) && positions.has(edge.target) && edge.source !== edge.target
    );

    // Build adjacency for hover path traversal (both upstream & downstream).
    const outgoing = new Map();
    const incoming = new Map();
    for (const edge of visibleEdges) {
        if (!outgoing.has(edge.source)) outgoing.set(edge.source, []);
        outgoing.get(edge.source).push(edge);
        if (!incoming.has(edge.target)) incoming.set(edge.target, []);
        incoming.get(edge.target).push(edge);
    }

    return {
        nodeMap,
        columns: colPositions,
        edges: visibleEdges,
        positions,
        outgoing,
        incoming,
        nodeW,
        colGapX,
        canvasWidth,
        canvasHeight,
        missingDocCount,
    };
}

function computeConnectedSet(startId, outgoing, incoming) {
    const nodes = new Set([startId]);
    const edgeIds = new Set();

    // Traverse downstream
    const downQueue = [startId];
    const downVisited = new Set([startId]);
    while (downQueue.length > 0) {
        const current = downQueue.shift();
        const nextEdges = outgoing.get(current) || [];
        for (const edge of nextEdges) {
            edgeIds.add(edge.id);
            if (!downVisited.has(edge.target)) {
                downVisited.add(edge.target);
                nodes.add(edge.target);
                downQueue.push(edge.target);
            }
        }
    }

    // Traverse upstream
    const upQueue = [startId];
    const upVisited = new Set([startId]);
    while (upQueue.length > 0) {
        const current = upQueue.shift();
        const prevEdges = incoming.get(current) || [];
        for (const edge of prevEdges) {
            edgeIds.add(edge.id);
            if (!upVisited.has(edge.source)) {
                upVisited.add(edge.source);
                nodes.add(edge.source);
                upQueue.push(edge.source);
            }
        }
    }

    return { nodes, edgeIds };
}

function buildEdgePath(fromPos, toPos, nodeW) {
    const sameColumn = fromPos.colIdx === toPos.colIdx;
    const leftToRight = fromPos.colIdx <= toPos.colIdx;

    if (sameColumn) {
        const startX = fromPos.x + nodeW;
        const startY = fromPos.cy;
        const endX = toPos.x + nodeW;
        const endY = toPos.cy;
        const bulge = 36;
        return {
            d: `M ${startX} ${startY} C ${startX + bulge} ${startY}, ${endX + bulge} ${endY}, ${endX} ${endY}`,
            startX,
            startY,
            endX,
            endY,
            labelX: startX + bulge * 0.72,
            labelY: (startY + endY) / 2,
        };
    }

    const startX = leftToRight ? fromPos.x + nodeW : fromPos.x;
    const startY = fromPos.cy;
    const endX = leftToRight ? toPos.x : toPos.x + nodeW;
    const endY = toPos.cy;
    const span = Math.abs(endX - startX);
    const controlOffset = Math.max(48, span * 0.42);
    const c1x = leftToRight ? startX + controlOffset : startX - controlOffset;
    const c2x = leftToRight ? endX - controlOffset : endX + controlOffset;

    return {
        d: `M ${startX} ${startY} C ${c1x} ${startY}, ${c2x} ${endY}, ${endX} ${endY}`,
        startX,
        startY,
        endX,
        endY,
        labelX: (startX + endX) / 2,
        labelY: (startY + endY) / 2,
    };
}

function getNodeSubtitle(node, maxLen = 31) {
    const meta = node.metadata || {};
    if (node.node_type === 'jira_issue') {
        return truncate(stripIssuePrefix(node), maxLen);
    }
    if (node.node_type === 'confluence_page') {
        return truncate(node.label, maxLen);
    }
    if (node.node_type === 'missing') {
        return truncate(meta.reason || 'Compliance evidence gap', maxLen);
    }
    return truncate(meta.role || 'Sign-off role / reviewer', maxLen);
}

function getNodeMetaLine(node, maxLen = 30) {
    const meta = node.metadata || {};
    if (node.node_type === 'jira_issue') {
        const parts = [];
        if (meta.workflow_status) parts.push(String(meta.workflow_status));
        if (meta.approval_status && meta.approval_status !== 'Unspecified') {
            parts.push(String(meta.approval_status));
        }
        return truncate(parts.join(' · ') || 'Jira issue', maxLen);
    }
    if (node.node_type === 'confluence_page') {
        const pType = meta.page_type ? String(meta.page_type).toUpperCase() : 'DOC';
        const approvedCount = Array.isArray(meta.approved_by) ? meta.approved_by.length : 0;
        return approvedCount > 0 ? `${pType} · ${approvedCount} sign-off` : pType;
    }
    if (node.node_type === 'missing') {
        if (Array.isArray(meta.affected_issues)) {
            return `${meta.affected_issues.length} issue(s) missing sign-off`;
        }
        return meta.control ? `Control ${meta.control}` : 'Action required';
    }
    return node.status === 'VERIFIED' ? 'VERIFIED SIGN-OFF' : 'ASSIGNED';
}

function getNodeKeyText(node, maxLen = 22) {
    if (node.node_type === 'jira_issue') {
        return truncate(node.id, Math.min(maxLen, 18));
    }
    if (node.node_type === 'confluence_page') {
        return truncate(`PAGE-${node.id}`, Math.min(maxLen, 18));
    }
    if (node.node_type === 'missing') {
        return truncate(node.label, maxLen);
    }
    return truncate(node.label, maxLen);
}

function TraceabilityMap({ result, selectedNodeId, onSelectNode }) {
    const [hoveredNodeId, setHoveredNodeId] = useState(null);
    const [zoom, setZoom] = useState(1);
    const viewportRef = useRef(null);
    const [viewportWidth, setViewportWidth] = useState(0);

    useEffect(() => {
        const node = viewportRef.current;
        if (!node) {
            return undefined;
        }

        const measure = () => {
            const available = Math.max(0, Math.floor(node.clientWidth - 40));
            setViewportWidth((prev) => (prev === available ? prev : available));
        };

        measure();

        let resizeObserver = null;
        if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(measure);
            resizeObserver.observe(node);
        }
        window.addEventListener('resize', measure);

        return () => {
            if (resizeObserver) {
                resizeObserver.disconnect();
            }
            window.removeEventListener('resize', measure);
        };
    }, []);

    const model = useMemo(
        () => buildGraphModel(result, viewportWidth || undefined),
        [result, viewportWidth]
    );
    const nodeW = model.nodeW;
    const colGapX = model.colGapX;
    const subtitleMax = Math.max(29, Math.floor((nodeW - 24) / 6.7));
    const keyMax = Math.max(20, Math.floor((nodeW - 92) / 6.8));

    const activeFocusId = hoveredNodeId || selectedNodeId;
    const connected = useMemo(() => {
        if (!activeFocusId || !model.positions.has(activeFocusId)) {
            return null;
        }
        return computeConnectedSet(activeFocusId, model.outgoing, model.incoming);
    }, [activeFocusId, model]);

    const issueGapCounts = useMemo(() => {
        const counts = new Map();
        for (const gap of result?.gaps || []) {
            if (gap?.issue_key) {
                counts.set(gap.issue_key, (counts.get(gap.issue_key) || 0) + 1);
            }
            if (gap?.page_id) {
                counts.set(gap.page_id, (counts.get(gap.page_id) || 0) + 1);
            }
        }
        return counts;
    }, [result]);

    const handleZoomIn = () => setZoom((z) => Math.min(ZOOM_MAX, Number((z + ZOOM_STEP).toFixed(2))));
    const handleZoomOut = () => setZoom((z) => Math.max(ZOOM_MIN, Number((z - ZOOM_STEP).toFixed(2))));
    const handleReset = () => {
        setZoom(1);
        setHoveredNodeId(null);
    };

    const totalRealNodes = (result?.graphNodes || []).length;
    if (totalRealNodes === 0) {
        return (
            <div className="tv-map-panel">
                <div className="tv-map-empty">
                    No Jira issues, Confluence pages, or graph nodes were returned for{' '}
                    <span className="tv-mono">{result?.projectKey || 'this project'}</span>.
                    Use <strong>Seed Demo Data</strong> to populate 4 sample compliance scenarios and re-run the audit.
                </div>
            </div>
        );
    }

    return (
        <div className="tv-map-panel">
            <div className="tv-map-toolbar">
                <div className="tv-map-legend">
                    <span className="tv-legend-item">
                        <span className="tv-legend-line" />
                        Verified graph link
                    </span>
                    <span className="tv-legend-item">
                        <span className="tv-legend-line is-neutral" />
                        Jira fallback link
                    </span>
                    <span className="tv-legend-item">
                        <span className="tv-legend-line is-dashed" />
                        Unverified / missing link
                    </span>
                    <span className="tv-legend-item" style={{ color: 'var(--tv-text-subtlest)' }}>
                        Hover to trace path · Click node for evidence
                    </span>
                </div>

                <div className="tv-zoom-controls" aria-label="Canvas zoom controls">
                    <button
                        type="button"
                        className="tv-btn tv-btn-ghost tv-btn-icon"
                        onClick={handleZoomOut}
                        disabled={zoom <= ZOOM_MIN}
                        title="Zoom out"
                        aria-label="Zoom out"
                    >
                        <Minus size={13} strokeWidth={1.5} />
                    </button>
                    <span className="tv-zoom-readout">{Math.round(zoom * 100)}%</span>
                    <button
                        type="button"
                        className="tv-btn tv-btn-ghost tv-btn-icon"
                        onClick={handleZoomIn}
                        disabled={zoom >= ZOOM_MAX}
                        title="Zoom in"
                        aria-label="Zoom in"
                    >
                        <Plus size={13} strokeWidth={1.5} />
                    </button>
                    <button
                        type="button"
                        className="tv-btn tv-btn-ghost tv-btn-icon"
                        onClick={handleReset}
                        title="Reset zoom"
                        aria-label="Reset zoom"
                    >
                        {zoom === 1 ? (
                            <Maximize2 size={12} strokeWidth={1.5} />
                        ) : (
                            <RotateCcw size={12} strokeWidth={1.5} />
                        )}
                    </button>
                </div>
            </div>

            <div className="tv-map-viewport" ref={viewportRef}>
                <div
                    className="tv-map-stage"
                    style={{
                        width: zoom === 1 ? '100%' : Math.round(model.canvasWidth * zoom),
                        minWidth: Math.round(model.canvasWidth * zoom),
                        height: Math.round(model.canvasHeight * zoom),
                    }}
                >
                    <svg
                        className="tv-dag-svg"
                        width={model.canvasWidth}
                        height={model.canvasHeight}
                        viewBox={`0 0 ${model.canvasWidth} ${model.canvasHeight}`}
                        style={{
                            transform: `scale(${zoom})`,
                            transformOrigin: 'top left',
                            display: 'block',
                            margin: '0 auto',
                        }}
                        role="img"
                        aria-label={`Traceability DAG for ${result?.projectKey || 'project'}`}
                    >
                        {/* Column headers & vertical guides */}
                        {model.columns.map((col, idx) => (
                            <g key={col.key}>
                                <text
                                    x={col.x}
                                    y={24}
                                    className="tv-dag-col-header"
                                >
                                    {col.title}
                                </text>
                                <text
                                    x={col.x + nodeW}
                                    y={24}
                                    textAnchor="end"
                                    className="tv-dag-col-count"
                                >
                                    {col.nodes.length}
                                </text>
                                <line
                                    x1={col.x}
                                    y1={34}
                                    x2={col.x + nodeW}
                                    y2={34}
                                    className="tv-dag-col-divider"
                                />
                                {idx < model.columns.length - 1 && (
                                    <line
                                        x1={col.x + nodeW + colGapX / 2}
                                        y1={14}
                                        x2={col.x + nodeW + colGapX / 2}
                                        y2={model.canvasHeight - 14}
                                        className="tv-dag-col-divider"
                                        strokeDasharray="3 5"
                                        opacity="0.45"
                                    />
                                )}
                            </g>
                        ))}

                        {/* Directed bezier edges */}
                        <g>
                            {model.edges.map((edge) => {
                                const fromPos = model.positions.get(edge.source);
                                const toPos = model.positions.get(edge.target);
                                if (!fromPos || !toPos) return null;

                                const geom = buildEdgePath(fromPos, toPos, nodeW);
                                const isMissing = !edge.verified || edge.synthesized;
                                const isHighlighted = connected ? connected.edgeIds.has(edge.id) : false;
                                const isDimmed = connected ? !isHighlighted : false;

                                let edgeClass = 'tv-dag-edge ';
                                if (isMissing) {
                                    edgeClass += 'is-missing';
                                } else if (edge.relationship.toUpperCase() === 'APPROVED_BY' || edge.verified) {
                                    edgeClass += 'is-verified';
                                } else {
                                    edgeClass += 'is-neutral';
                                }
                                if (isHighlighted) edgeClass += ' is-highlighted';
                                if (isDimmed) edgeClass += ' is-dimmed';

                                const showLabel = isHighlighted && connected;
                                const labelText = formatRelationship(edge.relationship);
                                const labelW = Math.max(54, labelText.length * 6.2 + 12);

                                return (
                                    <g key={edge.id}>
                                        <path d={geom.d} className={edgeClass} />
                                        {showLabel && (
                                            <g pointerEvents="none">
                                                <rect
                                                    x={geom.labelX - labelW / 2}
                                                    y={geom.labelY - 9}
                                                    width={labelW}
                                                    height={18}
                                                    rx="3"
                                                    className="tv-dag-edge-label-bg"
                                                />
                                                <text
                                                    x={geom.labelX}
                                                    y={geom.labelY + 3.2}
                                                    textAnchor="middle"
                                                    className="tv-dag-edge-label"
                                                >
                                                    {labelText}
                                                </text>
                                            </g>
                                        )}
                                    </g>
                                );
                            })}
                        </g>

                        {/* Nodes */}
                        <g>
                            {model.columns.map((col) =>
                                col.nodes.map((node) => {
                                    const pos = model.positions.get(node.id);
                                    if (!pos) return null;

                                    const statusMeta = getNodeStatusMeta(node.status);
                                    const isSelected = selectedNodeId === node.id;
                                    const isDimmed = connected ? !connected.nodes.has(node.id) : false;
                                    const isMissingNode = node.node_type === 'missing';
                                    const gapCount = issueGapCounts.get(node.id) || 0;

                                    const nodeClass = [
                                        'tv-dag-node',
                                        isSelected ? 'is-selected' : '',
                                        isDimmed ? 'is-dimmed' : '',
                                        isMissingNode ? 'is-missing' : '',
                                    ].filter(Boolean).join(' ');

                                    const hasIncoming = (model.incoming.get(node.id) || []).length > 0;
                                    const hasOutgoing = (model.outgoing.get(node.id) || []).length > 0;
                                    const outVerified = (model.outgoing.get(node.id) || []).every((e) => e.verified && !e.synthesized);
                                    const inVerified = (model.incoming.get(node.id) || []).every((e) => e.verified && !e.synthesized);

                                    const statusPillText = gapCount > 0
                                        ? `${gapCount} ${gapCount === 1 ? 'GAP' : 'GAPS'}`
                                        : statusMeta.label.toUpperCase();
                                    const pillW = Math.max(40, statusPillText.length * 6 + 10);

                                    return (
                                        <g
                                            key={node.id}
                                            className={nodeClass}
                                            transform={`translate(${pos.x}, ${pos.y})`}
                                            role="button"
                                            tabIndex={0}
                                            aria-label={`${node.node_type}: ${node.label} (${statusMeta.label})`}
                                            onMouseEnter={() => setHoveredNodeId(node.id)}
                                            onMouseLeave={() => setHoveredNodeId(null)}
                                            onClick={() => onSelectNode(node, model.edges, model.nodeMap)}
                                            onKeyDown={(event) => {
                                                if (event.key === 'Enter' || event.key === ' ') {
                                                    event.preventDefault();
                                                    onSelectNode(node, model.edges, model.nodeMap);
                                                }
                                            }}
                                        >
                                            <rect
                                                width={nodeW}
                                                height={NODE_H}
                                                rx="5"
                                                className="tv-dag-node-card"
                                            />
                                            {/* Left semantic indicator bar */}
                                            <rect
                                                x="0"
                                                y="0"
                                                width="3.5"
                                                height={NODE_H}
                                                rx="2"
                                                className={`tv-dag-node-accent is-${statusMeta.tone}`}
                                            />

                                            {/* Top line: key + compact status pill */}
                                            <text x="12" y="21" className="tv-dag-node-key">
                                                {getNodeKeyText(node, keyMax)}
                                            </text>
                                            <rect
                                                x={nodeW - pillW - 10}
                                                y="9"
                                                width={pillW}
                                                height="16"
                                                rx="8"
                                                fill={
                                                    statusMeta.tone === 'danger'
                                                        ? 'var(--tv-danger-bg)'
                                                        : statusMeta.tone === 'warning'
                                                            ? 'var(--tv-warning-bg)'
                                                            : 'var(--tv-success-bg)'
                                                }
                                                stroke={
                                                    statusMeta.tone === 'danger'
                                                        ? 'var(--tv-danger-border)'
                                                        : statusMeta.tone === 'warning'
                                                            ? 'var(--tv-warning-border)'
                                                            : 'var(--tv-success-border)'
                                                }
                                                strokeWidth="0.8"
                                            />
                                            <text
                                                x={nodeW - pillW / 2 - 10}
                                                y="20"
                                                textAnchor="middle"
                                                fontSize="9"
                                                fontWeight="600"
                                                fontFamily="var(--tv-font-mono)"
                                                fill={
                                                    statusMeta.tone === 'danger'
                                                        ? 'var(--tv-danger-fg)'
                                                        : statusMeta.tone === 'warning'
                                                            ? 'var(--tv-warning-fg)'
                                                            : 'var(--tv-success-fg)'
                                                }
                                            >
                                                {statusPillText}
                                            </text>

                                            {/* Middle line: summary / title */}
                                            <text x="12" y="41" className="tv-dag-node-title">
                                                {getNodeSubtitle(node, subtitleMax)}
                                            </text>

                                            {/* Bottom line: concise metadata */}
                                            <text x="12" y="58" className="tv-dag-node-meta">
                                                {getNodeMetaLine(node, subtitleMax)}
                                            </text>

                                            {/* Connection ports */}
                                            {hasIncoming && (
                                                <circle
                                                    cx="0"
                                                    cy={NODE_H / 2}
                                                    r="3.2"
                                                    className={`tv-dag-port ${inVerified ? 'is-verified' : 'is-missing'}`}
                                                />
                                            )}
                                            {hasOutgoing && (
                                                <circle
                                                    cx={nodeW}
                                                    cy={NODE_H / 2}
                                                    r="3.2"
                                                    className={`tv-dag-port ${outVerified ? 'is-verified' : 'is-missing'}`}
                                                />
                                            )}
                                        </g>
                                    );
                                })
                            )}
                        </g>
                    </svg>
                </div>
            </div>
        </div>
    );
}

export default TraceabilityMap;
