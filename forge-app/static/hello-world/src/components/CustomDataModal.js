import React, { useEffect, useMemo, useState } from 'react';
import {
    Info,
    Lock,
    Plus,
    ShieldCheck,
    Trash2,
    X,
} from 'lucide-react';
import { evaluateCustomItem } from '../utils/customEvaluator';
import { formatFrameworkLabel } from '../utils/formatters';

const STATUS_OPTIONS = [
    'Ready for Release',
    'Done',
    'In Review',
    'In Progress',
];

const SPEC_OPTIONS = [
    { value: 'verified', label: 'Verified Spec' },
    { value: 'missing', label: 'Missing Spec' },
    { value: 'broken', label: 'Broken Link' },
];

const APPROVAL_OPTIONS = [
    { value: 'verified', label: 'Verified Approver' },
    { value: 'unassigned', label: 'Unassigned' },
];

function suggestNextKey(projectKey, existingItems) {
    const prefix = projectKey || 'TV';
    const usedNums = new Set();
    existingItems.forEach((item) => {
        const match = String(item.key || '').match(/(\d+)$/);
        if (match) {
            usedNums.add(Number(match[1]));
        }
    });
    let num = 201;
    while (usedNums.has(num)) {
        num += 1;
    }
    return `${prefix}-${num}`;
}

function CustomDataModal({
    isOpen,
    onClose,
    projectKey,
    framework,
    customItems = [],
    onAddCustomItem,
    onRemoveCustomItem,
    onClearCustomItems,
}) {
    const [ticketKey, setTicketKey] = useState('');
    const [summary, setSummary] = useState('');
    const [status, setStatus] = useState('Ready for Release');
    const [specState, setSpecState] = useState('missing');
    const [approvalState, setApprovalState] = useState('unassigned');
    const [description, setDescription] = useState('');
    const [error, setError] = useState('');

    useEffect(() => {
        if (isOpen) {
            setTicketKey(suggestNextKey(projectKey, customItems));
            setError('');
        }
    }, [isOpen, projectKey, customItems]);

    useEffect(() => {
        if (!isOpen) return undefined;
        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                onClose();
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, onClose]);

    const preview = useMemo(() => {
        if (!isOpen) return null;
        return evaluateCustomItem(
            {
                key: ticketKey || suggestNextKey(projectKey, customItems),
                summary: summary || 'Preview ticket',
                status,
                specState,
                approvalState,
                description,
            },
            framework,
            customItems.length
        );
    }, [isOpen, ticketKey, projectKey, customItems, summary, status, specState, approvalState, description, framework]);

    if (!isOpen) {
        return null;
    }

    const handleSubmit = (event) => {
        event.preventDefault();
        const cleanKey = ticketKey.trim().toUpperCase();
        const cleanSummary = summary.trim();

        if (!cleanKey) {
            setError('Ticket key is required (e.g. TV-201).');
            return;
        }
        if (cleanSummary.length < 3) {
            setError('Enter a concise summary/title (at least 3 characters).');
            return;
        }

        onAddCustomItem({
            id: `${cleanKey}-${Date.now()}`,
            key: cleanKey,
            summary: cleanSummary,
            status,
            specState,
            approvalState,
            description: description.trim(),
            createdAt: new Date().toISOString(),
        });

        setSummary('');
        setDescription('');
        setSpecState('missing');
        setApprovalState('unassigned');
        setError('');
        onClose();
    };

    const fwLabel = formatFrameworkLabel(framework);

    return (
        <div
            className="tv-modal-backdrop"
            role="presentation"
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    onClose();
                }
            }}
        >
            <div
                className="tv-modal"
                role="dialog"
                aria-modal="true"
                aria-label="Add Custom Compliance Scenario"
            >
                <div className="tv-modal-header">
                    <div>
                        <div className="tv-modal-eyebrow">
                            <Plus size={12} strokeWidth={2} />
                            <span>Custom Compliance Scenario · {fwLabel}</span>
                        </div>
                        <h2 className="tv-modal-title">Add Custom Data</h2>
                    </div>

                    <button
                        type="button"
                        className="tv-btn tv-btn-ghost tv-btn-icon"
                        onClick={onClose}
                        aria-label="Close modal"
                    >
                        <X size={16} strokeWidth={1.6} />
                    </button>
                </div>

                <form className="tv-modal-body" onSubmit={handleSubmit} noValidate>
                    <div className="tv-modal-note">
                        <Info size={14} strokeWidth={1.6} className="tv-modal-note-icon" />
                        <span>
                            Inside Jira, real issues created in this project are also scanned automatically
                            on <strong>Run Audit</strong>. Custom scenarios are layered cleanly without
                            altering Jira records.
                        </span>
                    </div>

                    <div className="tv-modal-row">
                        <div className="tv-auth-field" style={{ flex: '0 0 132px' }}>
                            <label className="tv-auth-label" htmlFor="tv-custom-key">
                                Ticket Key
                            </label>
                            <div className="tv-auth-input-wrap">
                                <input
                                    id="tv-custom-key"
                                    type="text"
                                    className="tv-auth-input tv-mono"
                                    value={ticketKey}
                                    onChange={(e) => {
                                        setTicketKey(e.target.value);
                                        if (error) setError('');
                                    }}
                                    placeholder="TV-201"
                                />
                            </div>
                        </div>

                        <div className="tv-auth-field" style={{ flex: '1 1 auto' }}>
                            <label className="tv-auth-label" htmlFor="tv-custom-status">
                                Workflow Status
                            </label>
                            <select
                                id="tv-custom-status"
                                className="tv-modal-select"
                                value={status}
                                onChange={(e) => setStatus(e.target.value)}
                            >
                                {STATUS_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>{opt}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="tv-auth-field">
                        <label className="tv-auth-label" htmlFor="tv-custom-summary">
                            Summary / Title
                        </label>
                        <div className="tv-auth-input-wrap">
                            <input
                                id="tv-custom-summary"
                                type="text"
                                className="tv-auth-input"
                                value={summary}
                                onChange={(e) => {
                                    setSummary(e.target.value);
                                    if (error) setError('');
                                }}
                                placeholder="e.g. Deploy billing webhook token rotation service"
                            />
                        </div>
                    </div>

                    <div className="tv-auth-field">
                        <span className="tv-auth-label">Linked Confluence Spec?</span>
                        <div className="tv-auth-roles" role="radiogroup" aria-label="Linked Confluence Spec">
                            {SPEC_OPTIONS.map((opt) => (
                                <button
                                    key={opt.value}
                                    type="button"
                                    role="radio"
                                    aria-checked={specState === opt.value}
                                    className={`tv-auth-role-btn ${specState === opt.value ? 'is-active' : ''}`}
                                    onClick={() => setSpecState(opt.value)}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="tv-auth-field">
                        <span className="tv-auth-label">QA &amp; Security Sign-Off?</span>
                        <div className="tv-auth-roles is-two" role="radiogroup" aria-label="QA and Security Sign-Off">
                            {APPROVAL_OPTIONS.map((opt) => (
                                <button
                                    key={opt.value}
                                    type="button"
                                    role="radio"
                                    aria-checked={approvalState === opt.value}
                                    className={`tv-auth-role-btn ${approvalState === opt.value ? 'is-active' : ''}`}
                                    onClick={() => setApprovalState(opt.value)}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="tv-auth-field">
                        <label className="tv-auth-label" htmlFor="tv-custom-desc">
                            Description / Notes <span className="tv-modal-optional">(Optional)</span>
                        </label>
                        <textarea
                            id="tv-custom-desc"
                            className="tv-modal-textarea"
                            rows={3}
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            placeholder="Paste notes, links, or a test token/email (automatically scrubbed by guardrails)..."
                        />
                    </div>

                    {preview && (
                        <div className="tv-modal-preview">
                            <span className="tv-modal-preview-left">
                                <ShieldCheck size={13} strokeWidth={1.75} />
                                <span>
                                    Live preview: <strong>{preview.gaps.length}</strong> finding{preview.gaps.length === 1 ? '' : 's'}
                                </span>
                            </span>
                            <span className={`tv-pill tv-pill-mono ${preview.redactionCount > 0 ? 'tv-pill-warning' : 'tv-pill-success'}`}>
                                <Lock size={10} strokeWidth={1.8} />
                                <span>
                                    {preview.redactionCount > 0
                                        ? `${preview.redactionCount} redacted`
                                        : '0 leaks'}
                                </span>
                            </span>
                        </div>
                    )}

                    {error && (
                        <div className="tv-auth-error" role="alert">{error}</div>
                    )}

                    <div className="tv-modal-actions">
                        <button
                            type="button"
                            className="tv-btn tv-btn-outline"
                            onClick={onClose}
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="tv-btn tv-btn-primary"
                        >
                            <Plus size={14} strokeWidth={1.8} />
                            <span>Add &amp; Evaluate</span>
                        </button>
                    </div>
                </form>

                {customItems.length > 0 && (
                    <div className="tv-modal-existing">
                        <div className="tv-modal-existing-head">
                            <span>Active Custom Scenarios ({customItems.length})</span>
                            <button
                                type="button"
                                className="tv-modal-clear-btn"
                                onClick={onClearCustomItems}
                            >
                                Clear Custom Items
                            </button>
                        </div>
                        <div className="tv-modal-existing-list">
                            {customItems.map((item) => (
                                <div key={item.id} className="tv-modal-existing-item">
                                    <span className="tv-pill tv-pill-mono tv-pill-neutral" style={{ fontSize: 10 }}>
                                        Custom Scenario
                                    </span>
                                    <span className="tv-mono" style={{ fontWeight: 600, fontSize: 11 }}>
                                        {item.key}
                                    </span>
                                    <span className="tv-modal-existing-title">{item.summary}</span>
                                    <button
                                        type="button"
                                        className="tv-btn tv-btn-ghost tv-btn-icon"
                                        style={{ width: 22, height: 22 }}
                                        onClick={() => onRemoveCustomItem(item.id)}
                                        aria-label={`Remove ${item.key}`}
                                        title={`Remove ${item.key}`}
                                    >
                                        <Trash2 size={12} strokeWidth={1.6} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

export default CustomDataModal;
