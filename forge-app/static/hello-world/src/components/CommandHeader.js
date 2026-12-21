import React, { useEffect, useRef, useState } from 'react';
import {
    Braces,
    ChevronDown,
    Database,
    Download,
    FileText,
    Home,
    Loader2,
    LogIn,
    LogOut,
    Play,
    Plus,
    User,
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

function getUserInitials(user) {
    if (!user || !user.name) return 'G';
    const parts = user.name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'G';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getShortDisplayName(user) {
    if (!user || !user.name) return 'Guest';
    const trimmed = user.name.trim();
    const first = trimmed.split(/\s+/)[0] || trimmed;
    return first.length > 14 ? `${first.slice(0, 12)}…` : first;
}

function CommandHeader({
    projectKey,
    framework,
    onFrameworkChange,
    onSeedDemo,
    onOpenCustomData = null,
    onRunAudit,
    onExportMarkdown,
    onExportJson,
    isAuditing,
    isSeeding,
    hasAuditResult,
    auditFindingsCount = 0,
    canRun,
    isStandalone = false,
    activeView = 'overview',
    onNavigateView = null,
    onNavigateHome,
    user = null,
    onNavigateLanding = null,
    onNavigateAuth = null,
    onSignOut = null,
}) {
    const [exportOpen, setExportOpen] = useState(false);
    const [userMenuOpen, setUserMenuOpen] = useState(false);
    const dropdownRef = useRef(null);
    const userDropdownRef = useRef(null);

    useEffect(() => {
        if (!exportOpen && !userMenuOpen) {
            return undefined;
        }
        function handleClickOutside(event) {
            if (exportOpen && dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setExportOpen(false);
            }
            if (userMenuOpen && userDropdownRef.current && !userDropdownRef.current.contains(event.target)) {
                setUserMenuOpen(false);
            }
        }
        function handleKeyDown(event) {
            if (event.key === 'Escape') {
                setExportOpen(false);
                setUserMenuOpen(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [exportOpen, userMenuOpen]);

    const busy = isAuditing || isSeeding;

    return (
        <header className="tv-header">
            <div className="tv-header-left">
                <button
                    type="button"
                    className="tv-brand tv-brand-btn"
                    onClick={() => (onNavigateView ? onNavigateView('overview') : onNavigateHome && onNavigateHome())}
                    title="Go to Overview"
                    aria-label="Go to TraceVault Overview"
                >
                    <span className="tv-brand-mark">
                        <TraceVaultMark />
                    </span>
                    <span className="tv-brand-name">TraceVault</span>
                </button>

                <span className="tv-header-divider" aria-hidden="true" />

                <span
                    className={`tv-project-pill ${projectKey ? '' : 'tv-project-pill-muted'}`}
                    title={projectKey ? `Active Jira project: ${projectKey}` : 'No Jira project detected'}
                >
                    {projectKey || 'NO PROJECT'}
                </span>

                {isStandalone && (
                    <span
                        className="tv-preview-pill"
                        title="Running outside Jira on localhost with simulated compliance data"
                    >
                        <span className="tv-preview-dot" aria-hidden="true" />
                        <span>Local Preview</span>
                    </span>
                )}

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

            <nav className="tv-page-nav" aria-label="Primary pages">
                {[
                    { id: 'home', label: 'Home', href: '#/home' },
                    { id: 'overview', label: 'Overview', href: '#/overview' },
                    {
                        id: 'audit',
                        label: 'Audit',
                        href: '#/audit',
                        badge: hasAuditResult ? auditFindingsCount : null,
                    },
                    { id: 'guardrails', label: 'Guardrails', href: '#/guardrails' },
                ].map((tab) => {
                    const isActive = activeView === tab.id;
                    return (
                        <a
                            key={tab.id}
                            href={tab.href}
                            className={`tv-page-nav-tab ${isActive ? 'is-active' : ''}`}
                            aria-current={isActive ? 'page' : undefined}
                            onClick={(e) => {
                                e.preventDefault();
                                if (onNavigateView) {
                                    onNavigateView(tab.id);
                                }
                            }}
                        >
                            <span>{tab.label}</span>
                            {tab.badge !== null && tab.badge !== undefined && (
                                <span className={`tv-page-nav-badge ${tab.badge > 0 ? 'has-findings' : ''}`}>
                                    {tab.badge}
                                </span>
                            )}
                        </a>
                    );
                })}
            </nav>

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

                {onOpenCustomData && (
                    <button
                        type="button"
                        className="tv-btn tv-btn-outline"
                        disabled={busy}
                        onClick={onOpenCustomData}
                        title="Add your own custom Jira ticket scenario to evaluate alongside live/seeded data"
                    >
                        <Plus size={14} strokeWidth={1.75} />
                        <span>Add Custom Data</span>
                    </button>
                )}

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

                <span className="tv-header-divider" aria-hidden="true" />

                <div className="tv-dropdown" ref={userDropdownRef}>
                    <button
                        type="button"
                        className="tv-user-badge"
                        aria-haspopup="menu"
                        aria-expanded={userMenuOpen}
                        onClick={() => setUserMenuOpen((prev) => !prev)}
                        title={user ? `${user.name}${user.role ? ` · ${user.role}` : ''}` : 'Guest session'}
                    >
                        <span className={`tv-user-avatar ${user ? 'is-signed-in' : ''}`} aria-hidden="true">
                            {user ? getUserInitials(user) : <User size={11} strokeWidth={2} />}
                        </span>
                        <span className="tv-user-name">{getShortDisplayName(user)}</span>
                        <ChevronDown size={12} strokeWidth={1.75} className="tv-user-chevron" />
                    </button>

                    {userMenuOpen && (
                        <div className="tv-dropdown-menu tv-user-menu" role="menu">
                            <div className="tv-user-menu-head">
                                <div className="tv-user-menu-name">
                                    {user ? user.name : 'Guest'}
                                </div>
                                <div className="tv-user-menu-sub">
                                    {user ? (user.email || user.role) : 'Guest Workspace'}
                                </div>
                                {user?.role && (
                                    <span className="tv-user-menu-role">{user.role}</span>
                                )}
                            </div>

                            {onNavigateLanding && (
                                <button
                                    type="button"
                                    role="menuitem"
                                    className="tv-dropdown-item"
                                    onClick={() => {
                                        setUserMenuOpen(false);
                                        onNavigateLanding();
                                    }}
                                >
                                    <span className="tv-dropdown-item-left">
                                        <Home size={14} strokeWidth={1.5} />
                                        <span>Home</span>
                                    </span>
                                </button>
                            )}

                            {user && onSignOut ? (
                                <button
                                    type="button"
                                    role="menuitem"
                                    className="tv-dropdown-item tv-dropdown-item-danger"
                                    onClick={() => {
                                        setUserMenuOpen(false);
                                        onSignOut();
                                    }}
                                >
                                    <span className="tv-dropdown-item-left">
                                        <LogOut size={14} strokeWidth={1.5} />
                                        <span>Sign Out</span>
                                    </span>
                                </button>
                            ) : onNavigateAuth ? (
                                <button
                                    type="button"
                                    role="menuitem"
                                    className="tv-dropdown-item"
                                    onClick={() => {
                                        setUserMenuOpen(false);
                                        onNavigateAuth();
                                    }}
                                >
                                    <span className="tv-dropdown-item-left">
                                        <LogIn size={14} strokeWidth={1.5} />
                                        <span>Sign In</span>
                                    </span>
                                </button>
                            ) : null}
                        </div>
                    )}
                </div>
            </div>
        </header>
    );
}

export default CommandHeader;

