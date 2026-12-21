import React, { useEffect, useMemo, useState } from 'react';
import {
    ArrowLeft,
    ArrowRight,
    Check,
    Copy,
    ExternalLink,
    FileText,
    Link2,
    ShieldAlert,
    UserCheck,
    X,
} from 'lucide-react';
import {
    buildRemediationSnippet,
    formatCategory,
    formatRelationship,
    getNodeStatusMeta,
    getSeverityMeta,
    safeCopyText,
    sanitizeExternalUrl,
} from '../utils/formatters';

function getNodeTypeLabel(nodeType) {
    if (nodeType === 'jira_issue') return 'Jira Issue';
    if (nodeType === 'confluence_page') return 'Confluence Spec';
    if (nodeType === 'missing') return 'Missing Evidence';
    return 'Approver / Reviewer';
}

function getNodeTypeIcon(nodeType) {
    if (nodeType === 'confluence_page') return FileText;
    if (nodeType === 'missing') return ShieldAlert;
    if (nodeType === 'approver') return UserCheck;
    return Link2;
}

function EvidenceDrawer({
    selection,
    result,
    onClose,
    onNavigateNode,
    isStandalone = false,
}) {
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        setCopied(false);
    }, [selection?.node?.id]);

    useEffect(() => {
        if (!selection) {
            return undefined;
        }
        function handleKeyDown(event) {
            if (event.key === 'Escape') {
                onClose();
            }
        }
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [selection, onClose]);

    const node = selection?.node || null;
    const allEdges = selection?.edges || [];
    const nodeMap = selection?.nodeMap || new Map();

    const linkedEdges = useMemo(() => {
        if (!node) return [];
        return allEdges
            .filter((e) => e.source === node.id || e.target === node.id)
            .map((e) => {
                const isOutgoing = e.source === node.id;
                const peerId = isOutgoing ? e.target : e.source;
                return {
                    edge: e,
                    direction: isOutgoing ? 'outgoing' : 'incoming',
                    peerId,
                    peerNode: nodeMap.get(peerId) || null,
                };
            });
    }, [allEdges, node, nodeMap]);

    const relatedGaps = useMemo(() => {
        if (!node || !result?.gaps) return [];
        const meta = node.metadata || {};

        return result.gaps.filter((gap) => {
            if (node.node_type === 'jira_issue') {
                return gap.issue_key === node.id;
            }
            if (node.node_type === 'confluence_page') {
                return gap.page_id === node.id;
            }
            if (node.node_type === 'missing') {
                if (meta.page_id && gap.page_id === meta.page_id) {
                    return true;
                }
                if (node.relatedIssueKey && gap.issue_key === node.relatedIssueKey) {
                    return gap.category === 'MISSING_CONFLUENCE_DOC' || gap.category === 'BROKEN_DOC_LINK';
                }
                if (Array.isArray(meta.affected_issues) && meta.affected_issues.includes(gap.issue_key)) {
                    return gap.category === 'MISSING_SECURITY_QA_APPROVER' || gap.category === 'ORPHAN_UNAPPROVED_ISSUE';
                }
            }
            return false;
        });
    }, [node, result]);

    const remediationSnippet = useMemo(() => {
        if (!node) return '';
        return buildRemediationSnippet(node, relatedGaps, result?.framework);
    }, [node, relatedGaps, result?.framework]);

    if (!node) {
        return null;
    }

    const statusMeta = getNodeStatusMeta(node.status);
    const TypeIcon = getNodeTypeIcon(node.node_type);
    const meta = node.metadata || {};
    const externalUrl = isStandalone
        ? null
        : (node.node_type === 'jira_issue'
            ? sanitizeExternalUrl(result?.issueMetaByKey?.[node.id]?.webUrl)
            : sanitizeExternalUrl(meta.url));

    const metadataEntries = Object.entries(meta).filter(([key, value]) => {
        if (key === 'url' || value === null || value === undefined || value === '') {
            return false;
        }
        if (Array.isArray(value) && value.length === 0) {
            return false;
        }
        return true;
    });

    const handleCopy = async () => {
        const ok = await safeCopyText(remediationSnippet);
        if (ok) {
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
        }
    };

    return (
        <div
            className="tv-drawer-backdrop"
            role="presentation"
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    onClose();
                }
            }}
        >
            <aside
                className="tv-drawer"
                role="dialog"
                aria-modal="true"
                aria-label={`Evidence details for ${node.id}`}
            >
                <div className="tv-drawer-header">
                    <div className="tv-drawer-title-group">
                        <div className="tv-drawer-eyebrow">
                            <TypeIcon size={12} strokeWidth={1.5} />
                            <span>{getNodeTypeLabel(node.node_type)}</span>
                            <span className={`tv-pill tv-pill-mono tv-pill-${statusMeta.tone}`}>
                                <span className={`tv-dot tv-dot-${statusMeta.tone}`} />
                                {statusMeta.label}
                            </span>
                            {meta.is_custom && (
                                <span className="tv-pill tv-pill-mono tv-pill-neutral" style={{ fontSize: 9.5 }}>
                                    Custom Scenario
                                </span>
                            )}
                        </div>
                        <h2 className="tv-drawer-title">{node.label}</h2>
                        <div className="tv-drawer-id">
                            <span className="tv-mono">{node.id}</span>
                            {externalUrl && (
                                <a
                                    href={externalUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="tv-drawer-link"
                                >
                                    Open in Atlassian
                                    <ExternalLink size={11} strokeWidth={1.5} />
                                </a>
                            )}
                        </div>
                    </div>

                    <button
                        type="button"
                        className="tv-btn tv-btn-ghost tv-btn-icon"
                        onClick={onClose}
                        aria-label="Close evidence drawer"
                    >
                        <X size={16} strokeWidth={1.5} />
                    </button>
                </div>

                <div className="tv-drawer-body">
                    {/* Metadata */}
                    <section className="tv-drawer-section">
                        <div className="tv-drawer-section-head">
                            <span>Artifact Metadata</span>
                        </div>
                        {metadataEntries.length > 0 ? (
                            <div className="tv-kv-grid">
                                {metadataEntries.map(([key, value]) => {
                                    const displayVal = Array.isArray(value)
                                        ? value.join(', ')
                                        : String(value);
                                    const isFull = displayVal.length > 26 || Array.isArray(value);
                                    return (
                                        <div
                                            key={key}
                                            className={`tv-kv-cell ${isFull ? 'is-full' : ''}`}
                                        >
                                            <div className="tv-kv-key">{formatCategory(key)}</div>
                                            <div className="tv-kv-val">{displayVal}</div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="tv-kv-grid">
                                <div className="tv-kv-cell is-full">
                                    <div className="tv-kv-key">Node Status</div>
                                    <div className="tv-kv-val">{statusMeta.label}</div>
                                </div>
                            </div>
                        )}
                    </section>

                    {/* Linked Edges */}
                    <section className="tv-drawer-section">
                        <div className="tv-drawer-section-head">
                            <span>Linked Edges</span>
                            <span className="tv-mono">{linkedEdges.length}</span>
                        </div>
                        {linkedEdges.length === 0 ? (
                            <div style={{ fontSize: 12, color: 'var(--tv-text-subtlest)' }}>
                                No graph relationships attached to this node.
                            </div>
                        ) : (
                            <div className="tv-edge-list">
                                {linkedEdges.map(({ edge, direction, peerId, peerNode }) => {
                                    const verified = Boolean(edge.verified) && !edge.synthesized;
                                    const label = peerNode?.label || peerId;
                                    return (
                                        <button
                                            key={edge.id}
                                            type="button"
                                            className="tv-edge-row-btn"
                                            disabled={!peerNode}
                                            onClick={() => peerNode && onNavigateNode(peerNode)}
                                            title={peerNode ? `Inspect ${peerId}` : peerId}
                                        >
                                            <span className="tv-edge-main">
                                                {direction === 'outgoing' ? (
                                                    <ArrowRight size={13} strokeWidth={1.5} style={{ color: 'var(--tv-text-subtlest)', flexShrink: 0 }} />
                                                ) : (
                                                    <ArrowLeft size={13} strokeWidth={1.5} style={{ color: 'var(--tv-text-subtlest)', flexShrink: 0 }} />
                                                )}
                                                <span className="tv-edge-target">{label}</span>
                                            </span>
                                            <span
                                                className={`tv-pill tv-pill-mono ${verified ? 'tv-pill-success' : 'tv-pill-danger'}`}
                                                style={{ fontSize: 9.5 }}
                                            >
                                                {formatRelationship(edge.relationship)}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </section>

                    {/* Failing Controls */}
                    <section className="tv-drawer-section">
                        <div className="tv-drawer-section-head">
                            <span>Failing Controls</span>
                            <span className="tv-mono">{relatedGaps.length}</span>
                        </div>
                        {relatedGaps.length === 0 ? (
                            <div style={{ fontSize: 12, color: 'var(--tv-success-fg)' }}>
                                No failing compliance controls mapped to this artifact.
                            </div>
                        ) : (
                            relatedGaps.map((gap) => {
                                const sevMeta = getSeverityMeta(gap.severity);
                                return (
                                    <div key={gap.gap_id} className="tv-gap-card">
                                        <div className="tv-gap-card-top">
                                            <span className={`tv-pill tv-pill-${sevMeta.tone}`}>
                                                <span className={`tv-dot tv-dot-${sevMeta.tone}`} />
                                                {sevMeta.label}
                                            </span>
                                            <span className="tv-mono" style={{ fontSize: 11, color: 'var(--tv-text-subtlest)' }}>
                                                {gap.control} · {gap.gap_id}
                                            </span>
                                        </div>
                                        <div className="tv-gap-card-title">{gap.title}</div>
                                        {gap.description && (
                                            <div className="tv-gap-card-desc">{gap.description}</div>
                                        )}
                                        {gap.remediation && (
                                            <div className="tv-gap-card-fix">
                                                <strong>Remediation:</strong> {gap.remediation}
                                            </div>
                                        )}
                                    </div>
                                );
                            })
                        )}
                    </section>

                    {/* Remediation Snippet */}
                    <section className="tv-drawer-section">
                        <div className="tv-drawer-section-head">
                            <span>Remediation Snippet</span>
                            <button
                                type="button"
                                className="tv-btn tv-btn-outline tv-btn-sm"
                                onClick={handleCopy}
                            >
                                {copied ? (
                                    <>
                                        <Check size={12} strokeWidth={1.75} />
                                        <span>Copied</span>
                                    </>
                                ) : (
                                    <>
                                        <Copy size={12} strokeWidth={1.5} />
                                        <span>Copy Snippet</span>
                                    </>
                                )}
                            </button>
                        </div>
                        <pre className="tv-snippet-box">{remediationSnippet}</pre>
                    </section>
                </div>

                <div className="tv-drawer-footer">
                    <span className="tv-mono" style={{ fontSize: 11, color: 'var(--tv-text-subtlest)' }}>
                        Press Esc to close
                    </span>
                    <button
                        type="button"
                        className="tv-btn tv-btn-outline tv-btn-sm"
                        onClick={onClose}
                    >
                        Close
                    </button>
                </div>
            </aside>
        </div>
    );
}

export default EvidenceDrawer;
