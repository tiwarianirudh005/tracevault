import React, { useEffect, useRef, useState } from 'react';
import {
    Braces,
    ChevronDown,
    Database,
    Download,
    FileText,
    Loader2,
    Play,
} from 'lucide-react';
import { FRAMEWORK_OPTIONS } from '../utils/formatters';

function TraceVaultMark() {
    return (
        <svg
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
        >
            <rect
                x="1.75"
                y="1.75"
                width="16.5"
                height="16.5"
                rx="3.25"
                stroke="currentColor"
                strokeWidth="1.5"
            />
            <path
                d="M5.5 6.5H10M10 6.5L14.5 10M10 6.5L5.5 13.5M14.5 10L10 13.5H5.5"
                stroke="currentColor"
                strokeWidth="1.35"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
            <circle cx="5.5" cy="6.5" r="1.4" fill="currentColor" />
            <circle cx="14.5" cy="10" r="1.4" fill="currentColor" />
            <circle cx="5.5" cy="13.5" r="1.4" fill="currentColor" />
        </svg>
    );
}

function CommandHeader({
    projectKey,
    framework,
    onFrameworkChange,
    onSeedDemo,
    onRunAudit,
    onExportMarkdown,
    onExportJson,
    isAuditing,
    isSeeding,
    hasAuditResult,
    canRun,
}) {
    const [exportOpen, setExportOpen] = useState(false);
    const dropdownRef = useRef(null);

    useEffect(() => {
        if (!exportOpen) {
            return undefined;
        }
        function handleClickOutside(event) {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setExportOpen(false);
            }
        }
        function handleKeyDown(event) {
            if (event.key === 'Escape') {
                setExportOpen(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [exportOpen]);

    const busy = isAuditing || isSeeding;

    return (
        <header className="tv-header">
            <div className="tv-header-left">
                <div className="tv-brand">
                    <span className="tv-brand-mark">
                        <TraceVaultMark />
                    </span>
                    <span className="tv-brand-name">TraceVault</span>
                </div>

                <span className="tv-header-divider" aria-hidden="true" />

                <span
                    className={`tv-project-pill ${projectKey ? '' : 'tv-project-pill-muted'}`}
                    title={projectKey ? `Active Jira project: ${projectKey}` : 'No Jira project detected'}
                >
                    {projectKey || 'NO PROJECT'}
                </span>

                <div
                    className="tv-segmented"
                    role="group"
                    aria-label="Compliance framework"
                >
                    {FRAMEWORK_OPTIONS.map((option) => {
                        const active = framework === option.value;
                        return (
                            <button
                                key={option.value}
                                type="button"
                                className={`tv-segmented-btn ${active ? 'is-active' : ''}`}
                                aria-pressed={active}
                                disabled={busy}
                                title={option.subtitle}
                                onClick={() => onFrameworkChange(option.value)}
                            >
                                {option.label}
                            </button>
                        );
                    })}
                </div>
            </div>

            <div className="tv-header-right">
                <button
                    type="button"
                    className="tv-btn tv-btn-outline"
                    disabled={!canRun || busy}
                    onClick={onSeedDemo}
                    title="Create 4 compliance demonstration issues and Confluence specs in this project"
                >
                    {isSeeding ? (
                        <Loader2 size={14} strokeWidth={1.5} className="tv-spin" />
                    ) : (
                        <Database size={14} strokeWidth={1.5} />
                    )}
                    <span>{isSeeding ? 'Seeding...' : 'Seed Demo Data'}</span>
                </button>

                <div className="tv-dropdown" ref={dropdownRef}>
                    <button
                        type="button"
                        className="tv-btn tv-btn-outline"
                        disabled={!hasAuditResult || busy}
                        aria-haspopup="menu"
                        aria-expanded={exportOpen}
                        onClick={() => setExportOpen((prev) => !prev)}
                        title={hasAuditResult ? 'Download audit report' : 'Run an audit first to export'}
                    >
                        <Download size={14} strokeWidth={1.5} />
                        <span>Export Report</span>
                        <ChevronDown size={13} strokeWidth={1.5} />
                    </button>

                    {exportOpen && (
                        <div className="tv-dropdown-menu" role="menu">
                            <button
                                type="button"
                                role="menuitem"
                                className="tv-dropdown-item"
                                onClick={() => {
                                    setExportOpen(false);
                                    onExportMarkdown();
                                }}
                            >
                                <span className="tv-dropdown-item-left">
                                    <FileText size={14} strokeWidth={1.5} />
                                    <span>Markdown Summary</span>
                                </span>
                                <span className="tv-dropdown-ext">.md</span>
                            </button>
                            <button
                                type="button"
                                role="menuitem"
                                className="tv-dropdown-item"
                                onClick={() => {
                                    setExportOpen(false);
                                    onExportJson();
                                }}
                            >
                                <span className="tv-dropdown-item-left">
                                    <Braces size={14} strokeWidth={1.5} />
                                    <span>Raw Audit Payload</span>
                                </span>
                                <span className="tv-dropdown-ext">.json</span>
                            </button>
                        </div>
                    )}
                </div>

                <button
                    type="button"
                    className="tv-btn tv-btn-primary"
                    disabled={!canRun || busy}
                    onClick={onRunAudit}
                >
                    {isAuditing ? (
                        <Loader2 size={14} strokeWidth={1.5} className="tv-spin" />
                    ) : (
                        <Play size={13} strokeWidth={1.5} />
                    )}
                    <span>{isAuditing ? 'Auditing...' : 'Run Audit'}</span>
                </button>
            </div>
        </header>
    );
}

export default CommandHeader;

