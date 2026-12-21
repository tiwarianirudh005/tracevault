import React, { useState } from 'react';
import {
    AlertCircle,
    CheckCircle2,
    Database,
    ExternalLink,
    Info,
    Loader2,
    Play,
    RefreshCw,
    X,
} from 'lucide-react';
import { formatFrameworkLabel, sanitizeExternalUrl } from '../utils/formatters';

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

export function SeedResultBanner({ seedResult, onRunAudit, onDismiss, isBusy }) {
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
                                const url = sanitizeExternalUrl(issue.url);
                                return url ? (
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
                                const url = sanitizeExternalUrl(page.url);
                                return url ? (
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

export function EmptyWorkspaceState({
    projectKey,
    projectName,
    framework,
    onSeedDemo,
    onRunAudit,
    isAuditing,
    isSeeding,
}) {
    const busy = isAuditing || isSeeding;
    const fwLabel = formatFrameworkLabel(framework);

    return (
        <div className="tv-empty-wrap">
            <div className="tv-empty-frame">
                <div className="tv-empty-top">
                    <span>Compliance Audit Workspace</span>
                    <span className="tv-mono">
                        {projectKey || 'UNSCOPED'} · {fwLabel}
                    </span>
                </div>

                <div className="tv-empty-body">
                    <h1 className="tv-empty-title">
                        No audit snapshot loaded for {projectKey || 'this project'}
                    </h1>
                    <p className="tv-empty-desc">
                        {projectName ? `${projectName} (${projectKey})` : `Project ${projectKey || 'context'}`}{' '}
                        is ready for live traceability evaluation. Run an audit against existing Jira issues and
                        Confluence specifications, or seed four deterministic compliance scenarios to inspect gap
                        detection, Teamwork Graph verification, and guardrail redaction.
                    </p>

                    <div className="tv-pipeline-grid" aria-label="Audit pipeline stages">
                        <div className="tv-pipeline-cell">
                            <span className="tv-pipeline-step">01</span>
                            <span className="tv-pipeline-name">Jira Issues</span>
                            <span className="tv-pipeline-note">Status, labels &amp; sign-offs</span>
                        </div>
                        <div className="tv-pipeline-cell">
                            <span className="tv-pipeline-step">02</span>
                            <span className="tv-pipeline-name">Confluence Docs</span>
                            <span className="tv-pipeline-note">Specs, RFCs &amp; FMEA risk</span>
                        </div>
                        <div className="tv-pipeline-cell">
                            <span className="tv-pipeline-step">03</span>
                            <span className="tv-pipeline-name">Teamwork Graph</span>
                            <span className="tv-pipeline-note">Cross-product link checks</span>
                        </div>
                        <div className="tv-pipeline-cell">
                            <span className="tv-pipeline-step">04</span>
                            <span className="tv-pipeline-name">FastAPI Engine</span>
                            <span className="tv-pipeline-note">Guardrails &amp; {fwLabel} rules</span>
                        </div>
                    </div>

                    <div className="tv-empty-actions">
                        <div className="tv-empty-buttons">
                            <button
                                type="button"
                                className="tv-btn tv-btn-primary"
                                disabled={!projectKey || busy}
                                onClick={onRunAudit}
                            >
                                {isAuditing ? (
                                    <Loader2 size={14} strokeWidth={1.5} className="tv-spin" />
                                ) : (
                                    <Play size={13} strokeWidth={1.5} />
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
                            POST /api/v1/audit · Deterministic
                        </span>
                    </div>
                </div>
            </div>
        </div>
    );
}

export function MissingProjectState() {
    return (
        <div className="tv-empty-wrap">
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

