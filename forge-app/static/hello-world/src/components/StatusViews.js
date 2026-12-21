import React, { useState } from 'react';
import {
    AlertCircle,
    ArrowRight,
    ArrowUpRight,
    CheckCircle2,
    Cpu,
    Database,
    ExternalLink,
    GitBranch,
    Info,
    Layers,
    Loader2,
    Lock,
    Play,
    Plus,
    RefreshCw,
    ShieldAlert,
    ShieldCheck,
    X,
} from 'lucide-react';
import { formatFrameworkLabel, sanitizeExternalUrl } from '../utils/formatters';
import { useScrollReveal } from '../utils/useScrollReveal';

export function ErrorBanner({ error, onRetry, onDismiss, isBusy }) {
    const [showDetails, setShowDetails] = useState(false);

    if (!error) {
        return null;
    }

    const isColdStart = error.code === 'BACKEND_COLD_START_OR_UNAVAILABLE'
        || error.code === 'BACKEND_TIMEOUT'
        || error.status === 502
        || error.status === 503
        || error.status === 504;

    return (
        <div className="tv-banner tv-banner-danger" role="alert">
            <div className="tv-banner-body">
                <AlertCircle size={15} strokeWidth={1.5} className="tv-banner-icon" />
                <div className="tv-banner-content">
                    <div className="tv-banner-title">
                        <span>{error.message || 'Audit request failed.'}</span>
                        {(error.code || error.status) && (
                            <span className="tv-pill tv-pill-mono tv-pill-danger" style={{ fontSize: 10 }}>
                                {error.status ? `HTTP ${error.status}` : error.code}
                            </span>
                        )}
                    </div>
                    {error.hint && (
                        <div className="tv-banner-hint">{error.hint}</div>
                    )}
                    {isColdStart && !error.hint && (
                        <div className="tv-banner-hint">
                            The FastAPI audit service may be waking from a cold start. Wait a few seconds and retry.
                        </div>
                    )}
                    {error.details && showDetails && (
                        <pre className="tv-banner-details">{error.details}</pre>
                    )}
                </div>
            </div>

            <div className="tv-banner-actions">
                {error.details && (
                    <button
                        type="button"
                        className="tv-btn tv-btn-outline tv-btn-sm"
                        onClick={() => setShowDetails((prev) => !prev)}
                    >
                        {showDetails ? 'Hide Details' : 'Details'}
                    </button>
                )}
                {onRetry && (
                    <button
                        type="button"
                        className="tv-btn tv-btn-outline tv-btn-sm"
                        disabled={isBusy}
                        onClick={onRetry}
                    >
                        <RefreshCw size={12} strokeWidth={1.5} />
                        <span>Retry Audit</span>
                    </button>
                )}
                {onDismiss && (
                    <button
                        type="button"
                        className="tv-btn tv-btn-ghost tv-btn-icon"
                        onClick={onDismiss}
                        aria-label="Dismiss error"
                    >
                        <X size={14} strokeWidth={1.5} />
                    </button>
                )}
            </div>
        </div>
    );
}

export function SeedResultBanner({
    seedResult,
    onRunAudit,
    onDismiss,
    isBusy,
    isStandalone = false,
    onInspectItem = null,
}) {
    if (!seedResult) {
        return null;
    }

    const createdIssues = Array.isArray(seedResult.createdIssues) ? seedResult.createdIssues : [];
    const createdPages = Array.isArray(seedResult.createdPages) ? seedResult.createdPages : [];
    const warnings = Array.isArray(seedResult.warnings) ? seedResult.warnings : [];

    return (
        <div className="tv-banner tv-banner-success" role="status">
            <div className="tv-banner-body">
                <CheckCircle2 size={15} strokeWidth={1.5} className="tv-banner-icon" />
                <div className="tv-banner-content">
                    <div className="tv-banner-title">
                        <span>{seedResult.summary || 'Demo compliance scenarios seeded.'}</span>
                    </div>

                    {(createdIssues.length > 0 || createdPages.length > 0) && (
                        <div className="tv-seed-chips">
                            {createdIssues.map((issue) => {
                                if (isStandalone && onInspectItem) {
                                    return (
                                        <button
                                            key={issue.key}
                                            type="button"
                                            className="tv-seed-chip tv-seed-chip-btn"
                                            disabled={isBusy}
                                            onClick={() => onInspectItem(issue.key)}
                                            title={`Inspect ${issue.key} inside TraceVault`}
                                        >
                                            <span>{issue.key}</span>
                                        </button>
                                    );
                                }
                                const url = sanitizeExternalUrl(issue.url);
                                return url && !isStandalone ? (
                                    <a
                                        key={issue.key}
                                        href={url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="tv-seed-chip"
                                    >
                                        <span>{issue.key}</span>
                                        <ExternalLink size={10} strokeWidth={1.5} />
                                    </a>
                                ) : (
                                    <span key={issue.key} className="tv-seed-chip">
                                        {issue.key}
                                    </span>
                                );
                            })}
                            {createdPages.map((page) => {
                                if (isStandalone && onInspectItem) {
                                    return (
                                        <button
                                            key={page.id}
                                            type="button"
                                            className="tv-seed-chip tv-seed-chip-btn"
                                            disabled={isBusy}
                                            onClick={() => onInspectItem(page.id)}
                                            title={`Inspect PAGE-${page.id} inside TraceVault`}
                                        >
                                            <span>PAGE-{page.id}</span>
                                        </button>
                                    );
                                }
                                const url = sanitizeExternalUrl(page.url);
                                return url && !isStandalone ? (
                                    <a
                                        key={page.id}
                                        href={url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="tv-seed-chip"
                                    >
                                        <span>PAGE-{page.id}</span>
                                        <ExternalLink size={10} strokeWidth={1.5} />
                                    </a>
                                ) : (
                                    <span key={page.id} className="tv-seed-chip">
                                        PAGE-{page.id}
                                    </span>
                                );
                            })}
                        </div>
                    )}

                    {warnings.length > 0 && (
                        <ul className="tv-banner-warnings">
                            {warnings.map((warning, idx) => (
                                <li key={idx}>{warning}</li>
                            ))}
                        </ul>
                    )}
                </div>
            </div>

            <div className="tv-banner-actions">
                <button
                    type="button"
                    className="tv-btn tv-btn-primary tv-btn-sm"
                    disabled={isBusy}
                    onClick={onRunAudit}
                >
                    <Play size={11} strokeWidth={1.5} />
                    <span>Audit Seeded Data</span>
                </button>
                <button
                    type="button"
                    className="tv-btn tv-btn-ghost tv-btn-icon"
                    onClick={onDismiss}
                    aria-label="Dismiss notice"
                >
                    <X size={14} strokeWidth={1.5} />
                </button>
            </div>
        </div>
    );
}

export function InfoBanner({ message, onDismiss }) {
    if (!message) {
        return null;
    }

    return (
        <div className="tv-banner tv-banner-neutral" role="status">
            <div className="tv-banner-body">
                <Info size={14} strokeWidth={1.5} className="tv-banner-icon" />
                <div className="tv-banner-content">
                    <span className="tv-banner-text">{message}</span>
                </div>
            </div>
            {onDismiss && (
                <div className="tv-banner-actions">
                    <button
                        type="button"
                        className="tv-btn tv-btn-ghost tv-btn-icon"
                        onClick={onDismiss}
                        aria-label="Dismiss note"
                    >
                        <X size={14} strokeWidth={1.5} />
                    </button>
                </div>
            )}
        </div>
    );
}

function RevealItem({ delay = 0, className = '', children }) {
    const { ref, isVisible } = useScrollReveal({
        threshold: 0.05,
        fallbackMs: 600,
    });

    return (
        <div
            ref={ref}
            className={`tv-reveal ${isVisible ? 'is-visible' : ''} ${className}`.trim()}
            style={{ transitionDelay: `${delay}ms` }}
        >
            {children}
        </div>
    );
}

const FEATURE_CARDS = [
    {
        id: 'blocks-unapproved',
        icon: ShieldAlert,
        badge: 'Gate Control',
        tone: 'danger',
        title: 'Blocks Unapproved Releases',
        description:
            'Detects missing Security and QA sign-offs, orphan tickets, and incomplete approvals before releases ship to production.',
        meta: 'SOC2 CC8.1 · ISO 7.3.6',
    },
    {
        id: 'verifies-traceability',
        icon: GitBranch,
        badge: 'TWG Verified',
        tone: 'success',
        title: 'Verifies Spec Traceability',
        description:
            'Cross-checks Jira issues against Confluence specs, RFCs, and FMEA risk records using Teamwork Graph link validation.',
        meta: 'Jira <-> Confluence DAG',
    },
    {
        id: 'scrubs-secrets',
        icon: Lock,
        badge: 'Guardrails',
        tone: 'warning',
        title: 'Scrubs Secrets Before Audit',
        description:
            'Redacts API tokens, credentials, and PII deterministically prior to FastAPI evaluation and report generation.',
        meta: 'Zero-leak payload scan',
    },
];

export function EmptyWorkspaceState({
    projectKey,
    projectName,
    framework,
    onSeedDemo,
    onRunAudit,
    onViewLatestAudit,
    onOpenCustomData = null,
    onNavigateGuardrails = null,
    onOpenRuleEngine = null,
    onOpenAuditMap = null,
    onOpenApprovalGaps = null,
    onOpenGuardrailsPreset = null,
    hasAuditResult = false,
    isAuditing,
    isSeeding,
}) {
    const busy = isAuditing || isSeeding;
    const fwLabel = formatFrameworkLabel(framework);

    const architectureSteps = [
        {
            step: '01',
            icon: Layers,
            name: 'Jira & Confluence',
            note: 'Issues, specs, RFCs & sign-offs',
            actionLabel: 'Add Custom Data',
            onClick: onOpenCustomData,
        },
        {
            step: '02',
            icon: Lock,
            name: 'PII/Secret Guardrails',
            note: 'Pre-audit token redaction',
            actionLabel: 'Open Sandbox',
            onClick: onNavigateGuardrails,
        },
        {
            step: '03',
            icon: Cpu,
            name: 'FastAPI Rule Engine',
            note: `Deterministic ${fwLabel} checks`,
            actionLabel: 'Inspect Rules',
            onClick: onOpenRuleEngine,
        },
        {
            step: '04',
            icon: GitBranch,
            name: 'Traceability Map & Rovo Agent',
            note: 'Visual DAG & audit evidence',
            actionLabel: 'Open Map',
            onClick: onOpenAuditMap,
        },
    ];

    const featureActionMap = {
        'blocks-unapproved': {
            actionLabel: 'View Gate Gaps',
            onClick: onOpenApprovalGaps,
        },
        'verifies-traceability': {
            actionLabel: 'Open Map',
            onClick: onOpenAuditMap,
        },
        'scrubs-secrets': {
            actionLabel: 'Test AWS Leak',
            onClick: onOpenGuardrailsPreset ? () => onOpenGuardrailsPreset('aws-bearer') : onNavigateGuardrails,
        },
    };

    return (
        <div className="tv-empty-wrap">
            <div className="tv-launchpad">
                {/* 1. Dark-navy Blueprint Hero Banner */}
                <RevealItem delay={0}>
                    <section className="tv-hero" aria-label="TraceVault overview">
                        <div className="tv-hero-topbar">
                            <span className="tv-hero-eyebrow">
                                <ShieldCheck size={12} strokeWidth={1.75} />
                                <span>TraceVault Overview &amp; Launchpad</span>
                            </span>
                            <div className="tv-hero-badges">
                                <span className="tv-hero-chip">
                                    <span className="tv-hero-dot" />
                                    <span>{projectKey || 'UNSCOPED'}</span>
                                </span>
                                <span className="tv-hero-chip tv-hero-chip-fw">
                                    {fwLabel}
                                </span>
                            </div>
                        </div>

                        <div className="tv-hero-content">
                            <div className="tv-hero-copy">
                                <h1 className="tv-hero-title">
                                    Automated SOC2 &amp; ISO-13485 Release Gatekeeper
                                    <span className="tv-hero-title-sub"> for Jira, Confluence &amp; Rovo</span>
                                </h1>
                                <p className="tv-hero-desc">
                                    {projectName ? `${projectName} (${projectKey})` : `Project ${projectKey || 'context'}`}{' '}
                                    is connected and ready for evaluation. Run a live compliance audit against active
                                    artifacts, or seed four deterministic scenarios to inspect gap detection,
                                    Teamwork Graph verification, and secret redaction.
                                </p>
                            </div>

                            <div className="tv-hero-actions">
                                <div className="tv-empty-buttons">
                                    <button
                                        type="button"
                                        className="tv-btn tv-btn-hero-primary"
                                        disabled={!projectKey || busy}
                                        onClick={onRunAudit}
                                    >
                                        {isAuditing ? (
                                            <Loader2 size={14} strokeWidth={1.75} className="tv-spin" />
                                        ) : (
                                            <Play size={13} strokeWidth={1.75} />
                                        )}
                                        <span>Run Live Audit</span>
                                    </button>

                                    {hasAuditResult && onViewLatestAudit && (
                                        <button
                                            type="button"
                                            className="tv-btn tv-btn-hero-secondary"
                                            disabled={busy}
                                            onClick={onViewLatestAudit}
                                        >
                                            <span>View Latest Audit</span>
                                            <ArrowRight size={13} strokeWidth={1.75} />
                                        </button>
                                    )}

                                    <button
                                        type="button"
                                        className="tv-btn tv-btn-hero-outline"
                                        disabled={!projectKey || busy}
                                        onClick={onSeedDemo}
                                    >
                                        {isSeeding ? (
                                            <Loader2 size={14} strokeWidth={1.75} className="tv-spin" />
                                        ) : (
                                            <Database size={14} strokeWidth={1.5} />
                                        )}
                                        <span>Seed 4 Compliance Scenarios</span>
                                    </button>

                                    {onOpenCustomData && (
                                        <button
                                            type="button"
                                            className="tv-btn tv-btn-hero-outline"
                                            disabled={busy}
                                            onClick={onOpenCustomData}
                                        >
                                            <Plus size={14} strokeWidth={1.75} />
                                            <span>Add Custom Data</span>
                                        </button>
                                    )}
                                </div>

                                <span className="tv-hero-endpoint">
                                    POST /api/v1/audit · Deterministic
                                </span>
                            </div>
                        </div>
                    </section>
                </RevealItem>

                {/* 2. Compact 4-step Horizontal Architecture Flow */}
                <RevealItem delay={70}>
                    <section className="tv-flow-card" aria-label="Architecture pipeline flow">
                        <div className="tv-flow-header">
                            <span>Audit Pipeline Architecture</span>
                            <span className="tv-mono">4-STAGE DETERMINISTIC FLOW</span>
                        </div>
                        <div className="tv-flow-steps">
                            {architectureSteps.map((stage, idx) => {
                                const StageIcon = stage.icon;
                                return (
                                    <React.Fragment key={stage.step}>
                                        <button
                                            type="button"
                                            className="tv-flow-step tv-flow-step-btn tv-cascade-item"
                                            style={{ animationDelay: `${110 + idx * 65}ms` }}
                                            onClick={stage.onClick || undefined}
                                            title={stage.actionLabel}
                                        >
                                            <div className="tv-flow-step-top">
                                                <span className="tv-flow-step-num">{stage.step}</span>
                                                <span className="tv-flow-step-icon">
                                                    <StageIcon size={14} strokeWidth={1.6} />
                                                </span>
                                            </div>
                                            <div className="tv-flow-step-name">{stage.name}</div>
                                            <div className="tv-flow-step-note">{stage.note}</div>
                                            <div className="tv-card-cta">
                                                <span>{stage.actionLabel}</span>
                                                <ArrowUpRight size={12} strokeWidth={1.9} />
                                            </div>
                                        </button>
                                        {idx < architectureSteps.length - 1 && (
                                            <div className="tv-flow-arrow" aria-hidden="true">
                                                <ArrowRight size={15} strokeWidth={1.6} />
                                            </div>
                                        )}
                                    </React.Fragment>
                                );
                            })}
                        </div>
                    </section>
                </RevealItem>

                {/* 3. Three Feature Highlight Cards */}
                <section className="tv-features-grid" aria-label="Core compliance capabilities">
                    {FEATURE_CARDS.map((card, idx) => {
                        const CardIcon = card.icon;
                        const actionMeta = featureActionMap[card.id] || {};
                        return (
                            <RevealItem key={card.id} delay={190 + idx * 75} className="tv-feature-reveal">
                                <button
                                    type="button"
                                    className={`tv-feature-card tv-feature-card-btn is-${card.tone}`}
                                    onClick={actionMeta.onClick || undefined}
                                    title={actionMeta.actionLabel || card.title}
                                >
                                    <div className="tv-feature-top">
                                        <span className={`tv-feature-icon is-${card.tone}`}>
                                            <CardIcon size={15} strokeWidth={1.6} />
                                        </span>
                                        <span className={`tv-pill tv-pill-mono tv-pill-${card.tone}`} style={{ fontSize: 9.5 }}>
                                            <span className={`tv-dot tv-dot-${card.tone}`} />
                                            {card.badge}
                                        </span>
                                    </div>
                                    <h2 className="tv-feature-title">{card.title}</h2>
                                    <p className="tv-feature-desc">{card.description}</p>
                                    <div className="tv-feature-meta tv-feature-meta-row">
                                        <span>{card.meta}</span>
                                        <span className="tv-card-cta-inline">
                                            <span>{actionMeta.actionLabel}</span>
                                            <ArrowUpRight size={12} strokeWidth={1.9} />
                                        </span>
                                    </div>
                                </button>
                            </RevealItem>
                        );
                    })}
                </section>
            </div>
        </div>
    );
}

export function AuditEmptyState({
    projectKey,
    framework,
    onRunAudit,
    onSeedDemo,
    isAuditing,
    isSeeding,
}) {
    const busy = isAuditing || isSeeding;
    const fwLabel = formatFrameworkLabel(framework);

    return (
        <div className="tv-empty-wrap">
            <RevealItem delay={0} className="tv-empty-frame-wrap">
                <section className="tv-empty-frame tv-audit-empty-card" aria-label="Run audit prompt">
                    <div className="tv-empty-top">
                        <span>Audit Workspace · Ready</span>
                        <span className="tv-mono">{projectKey || 'UNSCOPED'} · {fwLabel}</span>
                    </div>
                    <div className="tv-empty-body">
                        <h1 className="tv-empty-title">No audit snapshot loaded yet</h1>
                        <p className="tv-empty-desc">
                            Run a live {fwLabel} audit against {projectKey ? `project ${projectKey}` : 'your active project'}{' '}
                            to populate the Readiness Score, Traceability Map, Findings Ledger, and What-If Simulator.
                            Or seed four compliance demonstration scenarios first.
                        </p>

                        <div className="tv-empty-actions">
                            <div className="tv-empty-buttons">
                                <button
                                    type="button"
                                    className="tv-btn tv-btn-primary"
                                    disabled={!projectKey || busy}
                                    onClick={onRunAudit}
                                >
                                    {isAuditing ? (
                                        <Loader2 size={14} strokeWidth={1.75} className="tv-spin" />
                                    ) : (
                                        <Play size={13} strokeWidth={1.75} />
                                    )}
                                    <span>Run Live Audit</span>
                                </button>

                                <button
                                    type="button"
                                    className="tv-btn tv-btn-outline"
                                    disabled={!projectKey || busy}
                                    onClick={onSeedDemo}
                                >
                                    {isSeeding ? (
                                        <Loader2 size={14} strokeWidth={1.5} className="tv-spin" />
                                    ) : (
                                        <Database size={14} strokeWidth={1.5} />
                                    )}
                                    <span>Seed 4 Compliance Scenarios</span>
                                </button>
                            </div>

                            <span className="tv-empty-hint">
                                POST /api/v1/audit · {fwLabel}
                            </span>
                        </div>
                    </div>
                </section>
            </RevealItem>
        </div>
    );
}

export function MissingProjectState() {
    return (
        <div className="tv-empty-wrap">
            <RevealItem delay={0} className="tv-empty-frame-wrap">
                <div className="tv-empty-frame">
                    <div className="tv-empty-top">
                        <span>Context Unavailable</span>
                        <span className="tv-mono">PROJECT_KEY_MISSING</span>
                    </div>
                    <div className="tv-empty-body">
                        <h1 className="tv-empty-title">Open TraceVault inside a Jira project</h1>
                        <p className="tv-empty-desc">
                            No active Jira project key was provided by the Forge host context. Navigate to a Jira
                            project and open TraceVault from the project sidebar to run live compliance audits.
                        </p>
                    </div>
                </div>
            </RevealItem>
        </div>
    );
}

export function LoadingWorkspaceState() {
    return (
        <div className="tv-loading-screen" role="status" aria-live="polite">
            <Loader2 size={18} strokeWidth={1.5} className="tv-spin" />
            <span>Initializing Jira project context...</span>
        </div>
    );
}

