import React from 'react';
import {
    AlertTriangle,
    GitBranch,
    Lock,
    ShieldCheck,
} from 'lucide-react';
import {
    formatFrameworkLabel,
    formatLatency,
    formatNumber,
    getTwgStatusMeta,
    getVerdictMeta,
} from '../utils/formatters';
import { useScrollReveal } from '../utils/useScrollReveal';

function ScoreRing({ score, tone }) {
    const size = 52;
    const radius = 21;
    const circumference = 2 * Math.PI * radius;
    const clamped = Math.max(0, Math.min(100, Number(score) || 0));
    const dashOffset = circumference - (clamped / 100) * circumference;

    return (
        <svg
            className="tv-ring"
            viewBox={`0 0 ${size} ${size}`}
            aria-hidden="true"
        >
            <circle
                className="tv-ring-track"
                cx={size / 2}
                cy={size / 2}
                r={radius}
            />
            <circle
                className={`tv-ring-value is-${tone}`}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
        </svg>
    );
}

function TelemetryStrip({ result }) {
    const { ref, isVisible } = useScrollReveal({
        threshold: 0.05,
        fallbackMs: 600,
    });

    if (!result) {
        return null;
    }

    const verdictMeta = getVerdictMeta(result.verdict);
    const twgMeta = getTwgStatusMeta(result.twgStatus);
    const counts = result.gapCounts || { total: 0, critical: 0, high: 0, medium: 0 };

    return (
        <section
            ref={ref}
            className={`tv-telemetry tv-reveal ${isVisible ? 'is-visible' : ''}`}
            aria-label="Audit telemetry"
        >
            {/* 1. Readiness Score */}
            <div className="tv-metric">
                <div className="tv-metric-label">
                    <span>Readiness Score</span>
                    <ShieldCheck size={13} strokeWidth={1.5} />
                </div>
                <div className="tv-score-row">
                    <ScoreRing score={result.readinessScore} tone={verdictMeta.tone} />
                    <div className="tv-score-meta">
                        <div className="tv-metric-value-row">
                            <span className="tv-metric-value">{result.readinessScore}</span>
                            <span className="tv-metric-unit">/100</span>
                        </div>
                        <span className={`tv-pill tv-pill-mono tv-pill-${verdictMeta.tone}`}>
                            <span className={`tv-dot tv-dot-${verdictMeta.tone}`} />
                            {verdictMeta.label}
                        </span>
                    </div>
                </div>
                <div className="tv-metric-foot">
                    <span>{formatFrameworkLabel(result.framework)} posture</span>
                    <span>{verdictMeta.description}</span>
                </div>
            </div>

            {/* 2. Traceability Coverage */}
            <div className="tv-metric">
                <div className="tv-metric-label">
                    <span>Traceability Coverage</span>
                    <GitBranch size={13} strokeWidth={1.5} />
                </div>
                <div>
                    <div className="tv-metric-value-row">
                        <span className="tv-metric-value">{formatNumber(result.issuesCount)}</span>
                        <span className="tv-metric-unit">issues</span>
                        <span className="tv-metric-unit" style={{ marginLeft: 4 }}>
                            / {formatNumber(result.pagesCount)} specs
                        </span>
                    </div>
                    <div className="tv-metric-sub" style={{ marginTop: 8 }}>
                        <span
                            className={`tv-pill tv-pill-${twgMeta.tone}`}
                            title={result.twgStatus?.message || 'Teamwork Graph status'}
                        >
                            <span className={`tv-dot tv-dot-${twgMeta.tone}`} />
                            {twgMeta.label}
                        </span>
                        <span className="tv-metric-kv tv-mono" style={{ fontSize: 11 }}>
                            {formatNumber(result.graphEdges.length)} edges
                        </span>
                    </div>
                </div>
                <div className="tv-metric-foot">
                    <span>
                        {result.twgStatus
                            ? `${result.twgStatus.twgEdgeCount} TWG / ${result.twgStatus.fallbackEdgeCount} fallback`
                            : 'Link verification ready'}
                    </span>
                    <span>{result.confluenceAvailable ? 'Confluence active' : 'Confluence absent'}</span>
                </div>
            </div>

            {/* 3. Open Findings */}
            <div className="tv-metric">
                <div className="tv-metric-label">
                    <span>Open Findings</span>
                    <AlertTriangle size={13} strokeWidth={1.5} />
                </div>
                <div>
                    <div className="tv-metric-value-row">
                        <span className="tv-metric-value">{formatNumber(counts.total)}</span>
                        <span className="tv-metric-unit">
                            {counts.total === 1 ? 'gap' : 'gaps'}
                        </span>
                    </div>
                    <div className="tv-severity-breakdown" style={{ marginTop: 8 }}>
                        <span className="tv-sev-chip">
                            <span className="tv-dot tv-dot-danger" />
                            <strong>{counts.critical}</strong>
                            <span>Critical</span>
                        </span>
                        <span className="tv-sev-chip">
                            <span className="tv-dot tv-dot-warning" />
                            <strong>{counts.high}</strong>
                            <span>High</span>
                        </span>
                        <span className="tv-sev-chip">
                            <span className="tv-dot tv-dot-neutral" />
                            <strong>{counts.medium}</strong>
                            <span>Medium</span>
                        </span>
                    </div>
                </div>
                <div className="tv-metric-foot">
                    <span>Sorted by severity</span>
                    <span>{counts.critical > 0 ? 'Release-blocking' : 'No critical blockers'}</span>
                </div>
            </div>

            {/* 4. Guardrails & Engine */}
            <div className="tv-metric">
                <div className="tv-metric-label">
                    <span>Guardrails &amp; Engine</span>
                    <Lock size={13} strokeWidth={1.5} />
                </div>
                <div>
                    <div className="tv-metric-value-row">
                        <span className="tv-metric-value">{formatNumber(result.redactionCount)}</span>
                        <span className="tv-metric-unit">redacted</span>
                    </div>
                    <div className="tv-metric-sub" style={{ marginTop: 8 }}>
                        <span className={`tv-pill tv-pill-${result.redactionCount > 0 ? 'warning' : 'success'}`}>
                            <span className={`tv-dot tv-dot-${result.redactionCount > 0 ? 'warning' : 'success'}`} />
                            {result.redactionCount > 0 ? 'Secrets/PII Scrubbed' : 'No Leaks Found'}
                        </span>
                    </div>
                </div>
                <div className="tv-metric-foot">
                    <span className="tv-mono">
                        API {formatLatency(result.backendLatencyMs)}
                    </span>
                    <span className="tv-mono">
                        Engine {formatLatency(result.processingTimeMs)}
                    </span>
                </div>
            </div>
        </section>
    );
}

export default TelemetryStrip;

