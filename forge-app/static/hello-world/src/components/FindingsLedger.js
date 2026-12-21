import React, { useEffect, useMemo, useState } from 'react';
import {
    Check,
    ChevronDown,
    ChevronRight,
    Copy,
    GitBranch,
    Search,
    ShieldCheck,
    X,
} from 'lucide-react';
import {
    buildSingleGapSnippet,
    formatCategory,
    getSeverityMeta,
    safeCopyText,
} from '../utils/formatters';

const FILTER_OPTIONS = [
    { key: 'ALL', label: 'All' },
    { key: 'CRITICAL', label: 'Critical' },
    { key: 'HIGH', label: 'High' },
    { key: 'MEDIUM', label: 'Medium' },
];

const APPROVAL_GATE_CATEGORIES = new Set([
    'MISSING_SECURITY_QA_APPROVER',
    'ORPHAN_UNAPPROVED_ISSUE',
    'REJECTED_APPROVAL',
]);

const APPROVAL_GATE_CONTROLS = new Set(['CC8.1', 'CC6.1', '7.3.6', '7.3.7']);

function FindingsLedger({ result, onInspectNodeId, categoryFilterRequest = null }) {
    const [searchQuery, setSearchQuery] = useState('');
    const [severityFilter, setSeverityFilter] = useState('ALL');
    const [categoryFilter, setCategoryFilter] = useState(
        categoryFilterRequest?.value || null
    );
    const [expandedIds, setExpandedIds] = useState({});
    const [copiedGapId, setCopiedGapId] = useState(null);

    useEffect(() => {
        if (categoryFilterRequest && categoryFilterRequest.nonce) {
            setCategoryFilter(categoryFilterRequest.value || null);
            setSeverityFilter('ALL');
            setSearchQuery('');
        }
    }, [categoryFilterRequest]);

    const gaps = result?.gaps || [];
    const counts = result?.gapCounts || { total: 0, critical: 0, high: 0, medium: 0 };

    const nodeIds = useMemo(() => {
        const set = new Set();
        for (const node of result?.graphNodes || []) {
            set.add(node.id);
        }
        return set;
    }, [result]);

    const filteredGaps = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return gaps.filter((gap) => {
            if (categoryFilter === 'APPROVAL_GATES') {
                const cat = String(gap.category || '').toUpperCase();
                const ctrl = String(gap.control || '').toUpperCase();
                if (!APPROVAL_GATE_CATEGORIES.has(cat) && !APPROVAL_GATE_CONTROLS.has(ctrl)) {
                    return false;
                }
            }
            const sev = String(gap?.severity || 'MEDIUM').toUpperCase();
            if (severityFilter !== 'ALL' && sev !== severityFilter) {
                return false;
            }
            if (!q) {
                return true;
            }
            const haystack = [
                gap.gap_id,
                gap.control,
                gap.issue_key,
                gap.page_id,
                gap.title,
                gap.category,
                gap.description,
                gap.remediation,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return haystack.includes(q);
        });
    }, [gaps, searchQuery, severityFilter, categoryFilter]);

    const getFilterCount = (key) => {
        if (key === 'ALL') return counts.total;
        if (key === 'CRITICAL') return counts.critical;
        if (key === 'HIGH') return counts.high;
        return counts.medium;
    };

    const toggleRow = (gapId) => {
        setExpandedIds((prev) => ({
            ...prev,
            [gapId]: !prev[gapId],
        }));
    };

    const handleCopyGap = async (event, gap) => {
        event.stopPropagation();
        const ok = await safeCopyText(buildSingleGapSnippet(gap, result?.framework));
        if (ok) {
            setCopiedGapId(gap.gap_id);
            setTimeout(() => {
                setCopiedGapId((curr) => (curr === gap.gap_id ? null : curr));
            }, 1800);
        }
    };

    return (
        <div className="tv-ledger">
            <div className="tv-ledger-toolbar">
                <div className="tv-search-wrap">
                    <span className="tv-search-icon">
                        <Search size={13} strokeWidth={1.5} />
                    </span>
                    <input
                        type="text"
                        className="tv-search-input"
                        value={searchQuery}
                        onChange={(event) => setSearchQuery(event.target.value)}
                        placeholder="Filter by key, control ID, title, or remediation..."
                        aria-label="Filter compliance findings"
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            className="tv-search-clear"
                            onClick={() => setSearchQuery('')}
                            aria-label="Clear search"
                        >
                            <X size={13} strokeWidth={1.5} />
                        </button>
                    )}
                </div>

                <div className="tv-filter-pills" role="group" aria-label="Severity filters">
                    {categoryFilter === 'APPROVAL_GATES' && (
                        <button
                            type="button"
                            className="tv-filter-pill is-active tv-filter-pill-scope"
                            onClick={() => setCategoryFilter(null)}
                            title="Clear approval & release gate filter"
                        >
                            <span>Approval &amp; Release Gates</span>
                            <X size={11} strokeWidth={2} />
                        </button>
                    )}
                    {FILTER_OPTIONS.map((option) => {
                        const active = severityFilter === option.key;
                        return (
                            <button
                                key={option.key}
                                type="button"
                                className={`tv-filter-pill ${active ? 'is-active' : ''}`}
                                aria-pressed={active}
                                onClick={() => setSeverityFilter(option.key)}
                            >
                                {option.key === 'CRITICAL' && !active && (
                                    <span className="tv-dot tv-dot-danger" />
                                )}
                                {option.key === 'HIGH' && !active && (
                                    <span className="tv-dot tv-dot-warning" />
                                )}
                                {option.key === 'MEDIUM' && !active && (
                                    <span className="tv-dot tv-dot-neutral" />
                                )}
                                <span>{option.label}</span>
                                <span className="tv-filter-count">{getFilterCount(option.key)}</span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {gaps.length === 0 ? (
                <div className="tv-ledger-empty">
                    <ShieldCheck size={24} strokeWidth={1.5} style={{ color: 'var(--tv-success-fg)' }} />
                    <div className="tv-ledger-empty-title">No open compliance findings</div>
                    <div className="tv-ledger-empty-desc">
                        All evaluated Jira issues, Confluence specs, and approval edges satisfied the{' '}
                        {result?.framework === 'ISO13485' ? 'ISO-13485' : 'SOC2'} control ruleset.
                    </div>
                </div>
            ) : filteredGaps.length === 0 ? (
                <div className="tv-ledger-empty">
                    <div className="tv-ledger-empty-title">No findings match the current filters</div>
                    <div className="tv-ledger-empty-desc">
                        Adjust your search text or switch severity filters to view all {gaps.length} open finding(s).
                    </div>
                    <button
                        type="button"
                        className="tv-btn tv-btn-outline tv-btn-sm"
                        style={{ marginTop: 4 }}
                        onClick={() => {
                            setSearchQuery('');
                            setSeverityFilter('ALL');
                            setCategoryFilter(null);
                        }}
                    >
                        Reset Filters
                    </button>
                </div>
            ) : (
                <div className="tv-table-wrap">
                    <table className="tv-table">
                        <thead>
                            <tr>
                                <th className="tv-col-chevron" aria-label="Expand" />
                                <th className="tv-col-severity">Severity</th>
                                <th className="tv-col-control">Control</th>
                                <th className="tv-col-artifact">Artifact</th>
                                <th>Finding</th>
                                <th className="tv-col-status">Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredGaps.map((gap) => {
                                const isExpanded = Boolean(expandedIds[gap.gap_id]);
                                const sevMeta = getSeverityMeta(gap.severity);
                                const artifactLabel = gap.issue_key || (gap.page_id ? `PAGE-${gap.page_id}` : 'GRAPH');
                                const inspectableId = gap.issue_key && nodeIds.has(gap.issue_key)
                                    ? gap.issue_key
                                    : (gap.page_id && nodeIds.has(gap.page_id) ? gap.page_id : null);

                                return (
                                    <React.Fragment key={gap.gap_id}>
                                        <tr
                                            className={`tv-row ${isExpanded ? 'is-expanded' : ''}`}
                                            onClick={() => toggleRow(gap.gap_id)}
                                            aria-expanded={isExpanded}
                                        >
                                            <td className="tv-col-chevron">
                                                {isExpanded ? (
                                                    <ChevronDown size={14} strokeWidth={1.5} />
                                                ) : (
                                                    <ChevronRight size={14} strokeWidth={1.5} />
                                                )}
                                            </td>
                                            <td className="tv-col-severity">
                                                <span className={`tv-pill tv-pill-${sevMeta.tone}`}>
                                                    <span className={`tv-dot tv-dot-${sevMeta.tone}`} />
                                                    {sevMeta.label}
                                                </span>
                                            </td>
                                            <td className="tv-col-control">
                                                <span className="tv-mono" style={{ fontSize: 12, fontWeight: 600 }}>
                                                    {gap.control || '--'}
                                                </span>
                                            </td>
                                            <td className="tv-col-artifact">
                                                <span className="tv-mono" style={{ fontSize: 12, color: 'var(--tv-text-subtle)' }}>
                                                    {artifactLabel}
                                                </span>
                                            </td>
                                            <td>
                                                <div className="tv-finding-title" title={gap.title}>
                                                    {gap.title}
                                                </div>
                                                <div className="tv-finding-sub">
                                                    <span className="tv-mono">{gap.gap_id}</span>
                                                    <span>{formatCategory(gap.category)}</span>
                                                    {gap.is_custom && (
                                                        <span className="tv-pill tv-pill-mono tv-pill-neutral" style={{ fontSize: 9.5, height: 17, padding: '0 5px' }}>
                                                            Custom Scenario
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="tv-col-status">
                                                <span className="tv-pill tv-pill-neutral">Open</span>
                                            </td>
                                        </tr>

                                        {isExpanded && (
                                            <tr className="tv-row-detail">
                                                <td colSpan={6}>
                                                    <div className="tv-detail-inner">
                                                        <div>
                                                            <div className="tv-detail-label">Description</div>
                                                            <div className="tv-detail-text">
                                                                {gap.description || 'No additional detail reported.'}
                                                            </div>
                                                            {gap.page_id && (
                                                                <div style={{ marginTop: 6, fontSize: 11.5, color: 'var(--tv-text-subtlest)' }}>
                                                                    Confluence Page ID:{' '}
                                                                    <span className="tv-mono">{gap.page_id}</span>
                                                                </div>
                                                            )}
                                                        </div>

                                                        <div>
                                                            <div className="tv-detail-label">Remediation Instructions</div>
                                                            <div className="tv-detail-text">
                                                                {gap.remediation || 'Review and attach required compliance evidence.'}
                                                            </div>
                                                            <div className="tv-detail-actions">
                                                                <button
                                                                    type="button"
                                                                    className="tv-btn tv-btn-outline tv-btn-sm"
                                                                    onClick={(event) => handleCopyGap(event, gap)}
                                                                >
                                                                    {copiedGapId === gap.gap_id ? (
                                                                        <>
                                                                            <Check size={12} strokeWidth={1.75} />
                                                                            <span>Copied</span>
                                                                        </>
                                                                    ) : (
                                                                        <>
                                                                            <Copy size={12} strokeWidth={1.5} />
                                                                            <span>Copy Remediation</span>
                                                                        </>
                                                                    )}
                                                                </button>

                                                                {inspectableId && (
                                                                    <button
                                                                        type="button"
                                                                        className="tv-btn tv-btn-outline tv-btn-sm"
                                                                        onClick={(event) => {
                                                                            event.stopPropagation();
                                                                            onInspectNodeId(inspectableId);
                                                                        }}
                                                                    >
                                                                        <GitBranch size={12} strokeWidth={1.5} />
                                                                        <span>Inspect in Map</span>
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </React.Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}

export default FindingsLedger;
