import React, { useEffect, useMemo, useState } from 'react';
import {
    Check,
    Copy,
    Lock,
    RotateCcw,
    ShieldCheck,
    Trash2,
} from 'lucide-react';
import { safeCopyText } from '../utils/formatters';

const REDACTION_RULES = [
    {
        id: 'DB_URI',
        tag: '[REDACTED:DB_URI]',
        label: 'Database URI',
        category: 'Credential',
        tone: 'warning',
        regex: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|mssql|amqp):\/\/[^\s'"`<>]+/gi,
        replace: () => '[REDACTED:DB_URI]',
    },
    {
        id: 'AWS_KEY',
        tag: '[REDACTED:AWS_KEY]',
        label: 'AWS Access Key',
        category: 'Secret',
        tone: 'danger',
        regex: /\b(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}\b/g,
        replace: () => '[REDACTED:AWS_KEY]',
    },
    {
        id: 'AWS_SECRET',
        tag: '[REDACTED:AWS_SECRET]',
        label: 'AWS Secret Key',
        category: 'Secret',
        tone: 'danger',
        regex: /(aws_secret_access_key\s*[:=]\s*['"]?)([A-Za-z0-9/+=]{40})(['"]?)/gi,
        replace: (_m, prefix, _secret, suffix) => `${prefix}[REDACTED:AWS_SECRET]${suffix}`,
    },
    {
        id: 'BEARER_TOKEN',
        tag: '[REDACTED:BEARER_TOKEN]',
        label: 'Bearer Token',
        category: 'Secret',
        tone: 'danger',
        regex: /\b(bearer\s+)([A-Za-z0-9\-._~+/]{16,}=*)/gi,
        replace: (_m, prefix) => `${prefix}[REDACTED:BEARER_TOKEN]`,
    },
    {
        id: 'API_KEY',
        tag: '[REDACTED:API_KEY]',
        label: 'API / Platform Token',
        category: 'Secret',
        tone: 'danger',
        regex: /\b(?:sk-[A-Za-z0-9_-]{16,}|pk_(?:live|test)_[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{30,}|ATATT[0-9A-Za-z_-]{20,})\b/g,
        replace: () => '[REDACTED:API_KEY]',
    },
    {
        id: 'SECRET_ASSIGN',
        tag: '[REDACTED:SECRET_ASSIGN]',
        label: 'Assigned Secret',
        category: 'Credential',
        tone: 'warning',
        regex: /\b((?:api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|secret[_-]?key)\s*[:=]\s*['"]?)([A-Za-z0-9_\-./+=]{12,})(['"]?)/gi,
        replace: (_m, prefix, _secret, suffix) => `${prefix}[REDACTED:SECRET_ASSIGN]${suffix}`,
    },
    {
        id: 'SSN',
        tag: '[REDACTED:SSN]',
        label: 'Social Security No.',
        category: 'PII',
        tone: 'neutral',
        regex: /\b\d{3}-\d{2}-\d{4}\b/g,
        replace: () => '[REDACTED:SSN]',
    },
    {
        id: 'EMAIL',
        tag: '[REDACTED:EMAIL]',
        label: 'Email Address',
        category: 'PII',
        tone: 'neutral',
        regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
        replace: () => '[REDACTED:EMAIL]',
    },
    {
        id: 'PHONE',
        tag: '[REDACTED:PHONE]',
        label: 'Phone Number',
        category: 'PII',
        tone: 'neutral',
        regex: /(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g,
        replace: () => '[REDACTED:PHONE]',
    },
];

const RULE_BY_TAG = REDACTION_RULES.reduce((acc, rule) => {
    acc[rule.tag] = rule;
    return acc;
}, {});

const LEAK_PRESETS = [
    {
        id: 'aws-bearer',
        label: 'AWS + Bearer Leak',
        tag: 'Secrets',
        sample: [
            'Issue TV-103: Migrate export worker credentials before v2.4 release',
            '',
            'Deploy notes pasted during incident triage:',
            'AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE',
            'aws_secret_access_key=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
            'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ0di1hZ2VudCJ9.kQ9x',
            'CI token fallback: ghp_1a2B3c4D5e6F7g8H9i0J1k2L3m4N5o6P7q8R',
        ].join('\n'),
    },
    {
        id: 'customer-pii',
        label: 'Customer PII Ticket',
        tag: 'PII',
        sample: [
            'Escalation comment attached to TV-102:',
            '',
            'Customer Jordan Rivera reported webhook retries failed after checkout.',
            'Contact email: jordan.rivera@northstar-health.example',
            'Callback phone: (415) 555-0194',
            'Verification record SSN: 123-45-6789',
            'Secondary CC: qa-lead@tracevault-internal.io',
        ].join('\n'),
    },
    {
        id: 'db-connection',
        label: 'DB Connection String',
        tag: 'Credentials',
        sample: [
            'RFC-14 Appendix: Staging replication snippet (scrub before audit)',
            '',
            'Primary DB: postgres://audit_svc:s3cr3tP@ssw0rd!@db-prod.internal:5432/tracevault',
            'Cache URL: redis://default:r3d1sTok3n99@cache.internal:6379/0',
            'Document store: mongodb+srv://tv_user:m0ng0Pass88@cluster0.internal.net/evidence',
            'api_key="live_internal_982347abcedf9012"',
            'Owner: ops-oncall@company.example',
        ].join('\n'),
    },
];

function applyGuardrails(inputText) {
    const counts = {};
    REDACTION_RULES.forEach((rule) => {
        counts[rule.id] = 0;
    });

    let sanitized = String(inputText || '');
    let totalRedactions = 0;

    REDACTION_RULES.forEach((rule) => {
        const pattern = new RegExp(rule.regex.source, rule.regex.flags);
        sanitized = sanitized.replace(pattern, (...args) => {
            counts[rule.id] += 1;
            totalRedactions += 1;
            return rule.replace(...args);
        });
    });

    return {
        sanitized,
        counts,
        totalRedactions,
    };
}

function renderHighlightedPreview(sanitizedText) {
    if (!sanitizedText) {
        return (
            <span className="tv-gr-placeholder">
                Paste a Jira description, Confluence excerpt, or select a preset above to preview deterministic redaction.
            </span>
        );
    }

    const tokenPattern = /(\[REDACTED:[A-Z_]+\])/g;
    const parts = sanitizedText.split(tokenPattern);

    return parts.map((part, idx) => {
        const matchedRule = RULE_BY_TAG[part];
        if (matchedRule) {
            return (
                <span
                    key={`${matchedRule.id}-${idx}`}
                    className={`tv-gr-chip is-${matchedRule.tone}`}
                    title={`Matched rule: ${matchedRule.label} (${matchedRule.category})`}
                >
                    {part}
                </span>
            );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
}

function GuardrailsPage({ presetRequest = null }) {
    const [activePresetId, setActivePresetId] = useState(LEAK_PRESETS[0].id);
    const [rawInput, setRawInput] = useState(LEAK_PRESETS[0].sample);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        if (!presetRequest || !presetRequest.id) return;
        const target = LEAK_PRESETS.find((p) => p.id === presetRequest.id);
        if (target) {
            setActivePresetId(target.id);
            setRawInput(target.sample);
            setCopied(false);
        }
    }, [presetRequest]);

    const scanResult = useMemo(() => applyGuardrails(rawInput), [rawInput]);
    const activeRulesCount = useMemo(
        () => REDACTION_RULES.filter((r) => (scanResult.counts[r.id] || 0) > 0).length,
        [scanResult.counts]
    );
    const lineCount = useMemo(
        () => (rawInput ? rawInput.split('\n').length : 0),
        [rawInput]
    );

    const handleSelectPreset = (preset) => {
        setActivePresetId(preset.id);
        setRawInput(preset.sample);
        setCopied(false);
    };

    const handleReset = () => {
        const preset = LEAK_PRESETS.find((p) => p.id === activePresetId) || LEAK_PRESETS[0];
        setRawInput(preset.sample);
        setCopied(false);
    };

    const handleCopy = async () => {
        if (!scanResult.sanitized) return;
        const ok = await safeCopyText(scanResult.sanitized);
        if (ok) {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
        }
    };

    return (
        <main className="tv-gr-page">
            <div className="tv-gr-inner">
                {/* Compact Dark-Navy Blueprint Header */}
                <section className="tv-gr-hero" aria-label="Guardrails sandbox header">
                    <div className="tv-gr-hero-copy">
                        <div className="tv-hero-eyebrow">
                            <Lock size={12} strokeWidth={1.75} />
                            <span>Pre-Audit Guardrails Sandbox</span>
                        </div>
                        <h1 className="tv-gr-hero-title">
                            PII &amp; Secret Redaction Engine
                        </h1>
                        <p className="tv-gr-hero-desc">
                            Test TraceVault&apos;s deterministic regex scrubbers before payloads reach
                            the compliance engine or audit report exports.
                        </p>
                    </div>

                    <div className="tv-gr-hero-stats">
                        <div className="tv-gr-stat-box">
                            <span className="tv-gr-stat-val">{scanResult.totalRedactions}</span>
                            <span className="tv-gr-stat-label">Redactions</span>
                        </div>
                        <div className="tv-gr-stat-box">
                            <span className="tv-gr-stat-val">{activeRulesCount}/{REDACTION_RULES.length}</span>
                            <span className="tv-gr-stat-label">Rules Fired</span>
                        </div>
                    </div>
                </section>

                {/* One-click leak presets bar */}
                <section className="tv-gr-presets-bar" aria-label="Sample leak presets">
                    <span className="tv-gr-presets-label">Presets</span>
                    <div className="tv-gr-presets-list">
                        {LEAK_PRESETS.map((preset) => {
                            const active = activePresetId === preset.id && rawInput === preset.sample;
                            return (
                                <button
                                    key={preset.id}
                                    type="button"
                                    className={`tv-gr-preset-btn ${active ? 'is-active' : ''}`}
                                    onClick={() => handleSelectPreset(preset)}
                                >
                                    <span>{preset.label}</span>
                                    <span className="tv-gr-preset-tag">{preset.tag}</span>
                                </button>
                            );
                        })}
                    </div>

                    <div className="tv-gr-presets-actions">
                        <button
                            type="button"
                            className="tv-btn tv-btn-outline tv-btn-sm"
                            onClick={handleReset}
                            title="Restore selected preset sample"
                        >
                            <RotateCcw size={12} strokeWidth={1.6} />
                            <span>Reset</span>
                        </button>
                        <button
                            type="button"
                            className="tv-btn tv-btn-outline tv-btn-sm"
                            disabled={!rawInput}
                            onClick={() => {
                                setRawInput('');
                                setActivePresetId(null);
                                setCopied(false);
                            }}
                        >
                            <Trash2 size={12} strokeWidth={1.6} />
                            <span>Clear</span>
                        </button>
                    </div>
                </section>

                {/* Two-column Live Input / Redacted Output Grid */}
                <section className="tv-gr-grid" aria-label="Interactive redaction workspace">
                    {/* Raw Input */}
                    <div className="tv-gr-panel">
                        <div className="tv-gr-panel-head">
                            <span className="tv-gr-panel-title">Raw Input Payload</span>
                            <span className="tv-mono tv-gr-panel-meta">
                                {lineCount} lines · {rawInput.length} chars
                            </span>
                        </div>
                        <textarea
                            className="tv-gr-textarea"
                            aria-label="Raw input payload"
                            placeholder="Paste text containing AWS keys, Bearer tokens, DB URIs, or PII..."
                            spellCheck={false}
                            value={rawInput}
                            onChange={(e) => {
                                setRawInput(e.target.value);
                                setCopied(false);
                            }}
                        />
                        <div className="tv-gr-panel-foot">
                            <span>Jira descriptions, Confluence excerpts, or incident comments</span>
                            <span className="tv-mono">Runs locally in browser</span>
                        </div>
                    </div>

                    {/* Live Sanitized Preview */}
                    <div className="tv-gr-panel">
                        <div className="tv-gr-panel-head">
                            <span className="tv-gr-panel-title">Scrubbed Output Preview</span>
                            <button
                                type="button"
                                className="tv-btn tv-btn-primary tv-btn-sm"
                                disabled={!scanResult.sanitized}
                                onClick={handleCopy}
                            >
                                {copied ? (
                                    <>
                                        <Check size={12} strokeWidth={2} />
                                        <span>Copied</span>
                                    </>
                                ) : (
                                    <>
                                        <Copy size={12} strokeWidth={1.6} />
                                        <span>Copy Scrubbed Output</span>
                                    </>
                                )}
                            </button>
                        </div>
                        <div
                            className="tv-gr-preview"
                            role="region"
                            aria-label="Scrubbed output preview"
                        >
                            {renderHighlightedPreview(scanResult.sanitized)}
                        </div>
                        <div className="tv-gr-panel-foot">
                            <span className="tv-gr-status-inline">
                                <ShieldCheck size={13} strokeWidth={1.75} />
                                {scanResult.totalRedactions > 0
                                    ? `${scanResult.totalRedactions} sensitive match${scanResult.totalRedactions === 1 ? '' : 'es'} replaced`
                                    : 'No sensitive patterns detected'}
                            </span>
                            <span className="tv-mono">Deterministic regex pass</span>
                        </div>
                    </div>
                </section>

                {/* Rule Breakdown Counters */}
                <section className="tv-gr-rules-card" aria-label="Rule breakdown counters">
                    <div className="tv-flow-header">
                        <span>Rule Breakdown Counters</span>
                        <span className="tv-mono">
                            {REDACTION_RULES.length} ACTIVE PATTERNS · {scanResult.totalRedactions} TOTAL HITS
                        </span>
                    </div>
                    <div className="tv-gr-rules-grid">
                        {REDACTION_RULES.map((rule) => {
                            const count = scanResult.counts[rule.id] || 0;
                            const fired = count > 0;
                            return (
                                <div
                                    key={rule.id}
                                    className={`tv-gr-rule-item ${fired ? `is-fired is-${rule.tone}` : ''}`}
                                >
                                    <div className="tv-gr-rule-top">
                                        <span className="tv-gr-rule-label">{rule.label}</span>
                                        <span className={`tv-gr-rule-count ${fired ? 'is-fired' : ''}`}>
                                            {count}
                                        </span>
                                    </div>
                                    <div className="tv-gr-rule-meta">
                                        <span className="tv-mono">{rule.tag}</span>
                                        <span className="tv-gr-rule-cat">{rule.category}</span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </section>
            </div>
        </main>
    );
}

export default GuardrailsPage;
