import React, { useEffect } from 'react';
import {
    Cpu,
    Lock,
    Play,
    ShieldCheck,
    X,
} from 'lucide-react';
import { FRAMEWORK_OPTIONS, formatFrameworkLabel } from '../utils/formatters';

const RULES_BY_FRAMEWORK = {
    SOC2: [
        {
            control: 'CC8.1',
            category: 'Change Control',
            title: 'Linked Confluence Spec & Change Evidence',
            severity: 'CRITICAL',
            penalty: '-35 pts',
            description: 'Every Done, In Review, or Ready for Release Jira issue must link to an active Confluence specification or RFC page.',
        },
        {
            control: 'CC6.1',
            category: 'Approval Gate',
            title: 'Independent Security / QA Sign-Off',
            severity: 'CRITICAL',
            penalty: '-35 pts',
            description: 'Verifies an approved Security, AppSec, Compliance, or QA reviewer edge exists before release promotion.',
        },
        {
            control: 'CC8.1',
            category: 'Orphan Change',
            title: 'Orphan Unapproved Release Issue',
            severity: 'CRITICAL',
            penalty: '-35 pts',
            description: 'Flags changes lacking both a verified specification link and an authorized Security/QA approver edge.',
        },
        {
            control: 'CC3.2',
            category: 'Risk Assessment',
            title: 'Spec / Risk Analysis Coverage',
            severity: 'HIGH',
            penalty: '-15 pts',
            description: 'Confirms linked documentation captures architectural design intent, risk review, or threat model notes.',
        },
        {
            control: 'CC7.2',
            category: 'Graph Integrity',
            title: 'Teamwork Graph Link Verification',
            severity: 'MEDIUM',
            penalty: '-5 pts',
            description: 'Detects unverified, broken, or dangling Jira-to-Confluence edges returned by Teamwork Graph traversal.',
        },
        {
            control: 'GUARDRAIL',
            category: 'Pre-Audit Scrub',
            title: 'Secret, Token & PII Redaction',
            severity: 'HIGH',
            penalty: 'Scrubbed',
            description: 'Masks AWS keys, Bearer tokens, API keys, DB URIs, emails, phones, and SSNs deterministically before audit storage.',
        },
    ],
    ISO13485: [
        {
            control: '7.3.6',
            category: 'Design Verification',
            title: 'Independent QA / Security Verification Sign-Off',
            severity: 'CRITICAL',
            penalty: '-35 pts',
            description: 'Ensures regulated changes carry verified RA/QA or Security sign-off prior to release into production.',
        },
        {
            control: '7.3.7',
            category: 'Design Changes',
            title: 'Orphan Unapproved Design Change',
            severity: 'CRITICAL',
            penalty: '-35 pts',
            description: 'Blocks design changes scheduled for release without documented validation and approver traceability.',
        },
        {
            control: '4.2.4',
            category: 'Control of Documents',
            title: 'Controlled DHF / Confluence Specification Link',
            severity: 'CRITICAL',
            penalty: '-35 pts',
            description: 'Verifies Jira issues trace to an active, controlled Confluence design specification without broken page links.',
        },
        {
            control: '7.3.9',
            category: 'Risk Management',
            title: 'FMEA / Hazard Risk Traceability',
            severity: 'HIGH',
            penalty: '-15 pts',
            description: 'Checks that high-impact changes reference a valid FMEA, hazard, or risk assessment record.',
        },
        {
            control: '7.3.3',
            category: 'Design Inputs',
            title: 'Requirements & Spec Completeness',
            severity: 'HIGH',
            penalty: '-15 pts',
            description: 'Confirms linked Confluence documentation satisfies design input naming and specification structure.',
        },
        {
            control: '4.2.5',
            category: 'Control of Records',
            title: 'Unverified / Dangling Traceability Edge',
            severity: 'MEDIUM',
            penalty: '-5 pts',
            description: 'Flags unverified or stale Teamwork Graph edges requiring controlled record confirmation.',
        },
        {
            control: 'GUARDRAIL',
            category: 'Pre-Audit Scrub',
            title: 'Secret, Token & PII Redaction',
            severity: 'HIGH',
            penalty: 'Scrubbed',
            description: 'Redacts credentials, API tokens, DB connection strings, and personal identifiers prior to evaluation.',
        },
    ],
};

function getRuleTone(severity) {
    if (severity === 'CRITICAL') return 'danger';
    if (severity === 'HIGH') return 'warning';
    return 'neutral';
}

function RuleEngineDrawer({
    isOpen,
    framework,
    onFrameworkChange,
    auditResult,
    onRunAudit,
    onClose,
    isBusy = false,
}) {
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

    if (!isOpen) {
        return null;
    }

    const activeFw = String(framework || 'SOC2').toUpperCase() === 'ISO13485' ? 'ISO13485' : 'SOC2';
    const rules = RULES_BY_FRAMEWORK[activeFw];
    const gaps = auditResult?.gaps || [];

    const countHits = (control) => {
        if (!auditResult) return null;
        if (control === 'GUARDRAIL') {
            return auditResult.redactionCount || 0;
        }
        return gaps.filter((g) => String(g.control || '').toUpperCase() === control.toUpperCase()).length;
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
                aria-label="FastAPI Rule Engine Inspector"
            >
                <div className="tv-drawer-header">
                    <div className="tv-drawer-title-group">
                        <div className="tv-drawer-eyebrow">
                            <Cpu size={12} strokeWidth={1.7} />
                            <span>Rule Engine Inspector</span>
                            <span className="tv-pill tv-pill-mono tv-pill-success" style={{ fontSize: 9.5 }}>
                                Deterministic
                            </span>
                        </div>
                        <h2 className="tv-drawer-title">
                            {formatFrameworkLabel(activeFw)} Compliance Ruleset
                        </h2>
                        <div className="tv-drawer-id">
                            <span className="tv-mono">POST /api/v1/audit</span>
                            <span>·</span>
                            <span>{rules.length} active checks</span>
                        </div>
                    </div>

                    <button
                        type="button"
                        className="tv-btn tv-btn-ghost tv-btn-icon"
                        onClick={onClose}
                        aria-label="Close rule engine inspector"
                    >
                        <X size={16} strokeWidth={1.6} />
                    </button>
                </div>

                <div className="tv-drawer-body">
                    <section className="tv-drawer-section">
                        <div className="tv-drawer-section-head">
                            <span>Framework Ruleset</span>
                            <div className="tv-segmented" role="group" aria-label="Switch inspector framework">
                                {FRAMEWORK_OPTIONS.map((opt) => (
                                    <button
                                        key={opt.value}
                                        type="button"
                                        className={`tv-segmented-btn ${activeFw === opt.value ? 'is-active' : ''}`}
                                        aria-pressed={activeFw === opt.value}
                                        onClick={() => onFrameworkChange(opt.value)}
                                    >
                                        {opt.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="tv-re-list">
                            {rules.map((rule, idx) => {
                                const tone = getRuleTone(rule.severity);
                                const hits = countHits(rule.control);
                                const isGuardrail = rule.control === 'GUARDRAIL';
                                return (
                                    <div key={`${rule.control}-${idx}`} className={`tv-re-card is-${tone}`}>
                                        <div className="tv-re-card-top">
                                            <div className="tv-re-badges">
                                                <span className="tv-mono tv-re-ctrl">
                                                    {isGuardrail ? (
                                                        <span className="tv-re-guard-label">
                                                            <Lock size={10} strokeWidth={2} />
                                                            GUARDRAIL
                                                        </span>
                                                    ) : (
                                                        rule.control
                                                    )}
                                                </span>
                                                <span className={`tv-pill tv-pill-mono tv-pill-${tone}`} style={{ fontSize: 9.5 }}>
                                                    {rule.severity}
                                                </span>
                                            </div>
                                            <span className="tv-mono tv-re-penalty">{rule.penalty}</span>
                                        </div>

                                        <div className="tv-re-title">{rule.title}</div>
                                        <div className="tv-re-desc">{rule.description}</div>

                                        <div className="tv-re-foot">
                                            <span>{rule.category}</span>
                                            {hits !== null ? (
                                                <span className={`tv-mono tv-re-hits ${hits > 0 ? 'has-hits' : ''}`}>
                                                    {isGuardrail
                                                        ? `${hits} redacted`
                                                        : `${hits} finding${hits === 1 ? '' : 's'}`}
                                                </span>
                                            ) : (
                                                <span className="tv-mono tv-re-hits">Awaiting audit</span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                </div>

                <div className="tv-drawer-footer">
                    <span className="tv-mono" style={{ fontSize: 11, color: 'var(--tv-text-subtlest)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <ShieldCheck size={13} strokeWidth={1.6} />
                        No LLM drift · Zero external storage
                    </span>
                    <div style={{ display: 'flex', gap: 8 }}>
                        <button
                            type="button"
                            className="tv-btn tv-btn-outline btn-sm tv-btn-sm"
                            onClick={onClose}
                        >
                            Close
                        </button>
                        <button
                            type="button"
                            className="tv-btn tv-btn-primary tv-btn-sm"
                            disabled={isBusy}
                            onClick={() => {
                                onClose();
                                onRunAudit();
                            }}
                        >
                            <Play size={11} strokeWidth={1.8} />
                            <span>Run Audit Now</span>
                        </button>
                    </div>
                </div>
            </aside>
        </div>
    );
}

export default RuleEngineDrawer;
