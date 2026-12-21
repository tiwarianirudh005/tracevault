import React, { useCallback, useEffect, useState } from 'react';
import { GitBranch, ListChecks } from 'lucide-react';
import { enableHostTheme, invokeBridge, isStandalone } from './utils/forgeBridge';

import CommandHeader from './components/CommandHeader';
import Landing3D from './components/Landing3D';
import AuthView, { clearStoredUser, readStoredUser } from './components/AuthView';
import AuditProgress from './components/AuditProgress';
import TelemetryStrip from './components/TelemetryStrip';
import TraceabilityMap, { buildGraphModel } from './components/TraceabilityMap';
import FindingsLedger from './components/FindingsLedger';
import EvidenceDrawer from './components/EvidenceDrawer';
import {
    EmptyWorkspaceState,
    ErrorBanner,
    InfoBanner,
    LoadingWorkspaceState,
    MissingProjectState,
    SeedResultBanner,
} from './components/StatusViews';
import {
    buildJsonReport,
    buildMarkdownReport,
    normalizeAuditResult,
    triggerFileDownload,
} from './utils/formatters';

const VIEW_ORDER = {
    landing: 0,
    auth: 1,
    home: 2,
    audit: 3,
};

function App() {
    const [contextLoading, setContextLoading] = useState(true);
    const [projectContext, setProjectContext] = useState({
        projectKey: null,
        projectName: null,
        cloudId: null,
        siteUrl: null,
    });

    const [framework, setFramework] = useState('SOC2');
    const [activeView, setActiveView] = useState('landing');
    const [viewDirection, setViewDirection] = useState('forward');
    const [user, setUser] = useState(() => readStoredUser());
    const [activeTab, setActiveTab] = useState('map');
    const [tabDirection, setTabDirection] = useState('forward');

    const [isAuditing, setIsAuditing] = useState(false);
    const [isSeeding, setIsSeeding] = useState(false);

    const [auditResult, setAuditResult] = useState(null);
    const [seedResult, setSeedResult] = useState(null);
    const [errorState, setErrorState] = useState(null);
    const [dismissedConfluenceNote, setDismissedConfluenceNote] = useState(false);

    const [drawerSelection, setDrawerSelection] = useState(null);

    // Enable Atlassian Jira Light / Dark theme tokens on mount, or apply
    // light fallback tokens when running in standalone localhost preview.
    useEffect(() => {
        enableHostTheme();
    }, []);

    // Load active Jira project context from Forge resolver.
    useEffect(() => {
        let cancelled = false;

        async function loadContext() {
            setContextLoading(true);
            try {
                const res = await invokeBridge('getProjectContext');
                if (cancelled) return;
                if (res && res.ok !== false) {
                    setProjectContext({
                        projectKey: res.projectKey || res.project?.key || null,
                        projectName: res.project?.name || null,
                        cloudId: res.cloudId || null,
                        siteUrl: res.siteUrl || null,
                    });
                } else {
                    setErrorState(res?.error || {
                        code: 'CONTEXT_ERROR',
                        message: 'Unable to load Jira project context.',
                        hint: 'Refresh the Jira project page and try again.',
                    });
                }
            } catch (err) {
                if (!cancelled) {
                    setErrorState({
                        code: 'BRIDGE_ERROR',
                        message: err?.message || 'Failed to communicate with Forge resolver.',
                        hint: 'Confirm this page is loaded inside Jira with the TraceVault Forge app installed.',
                    });
                }
            } finally {
                if (!cancelled) {
                    setContextLoading(false);
                }
            }
        }

        loadContext();
        return () => {
            cancelled = true;
        };
    }, []);

    const executeAudit = useCallback(async (targetFramework) => {
        const key = projectContext.projectKey;
        if (!key) return;

        const fw = targetFramework === 'ISO13485' ? 'ISO13485' : 'SOC2';
        setIsAuditing(true);
        setErrorState(null);
        setDismissedConfluenceNote(false);

        try {
            const res = await invokeBridge('runAudit', {
                projectKey: key,
                framework: fw,
            });

            if (res && res.ok) {
                const normalized = normalizeAuditResult(res);
                setAuditResult(normalized);
                setDrawerSelection(null);
                setViewDirection('forward');
                setActiveView('audit');
            } else {
                setErrorState(res?.error || {
                    code: 'AUDIT_FAILED',
                    message: 'TraceVault could not complete the compliance audit.',
                    hint: 'Check backend connectivity and retry.',
                });
            }
        } catch (err) {
            setErrorState({
                code: 'INVOKE_ERROR',
                message: err?.message || 'Unexpected error while invoking runAudit.',
                hint: 'If the backend is waking from cold start, wait briefly and retry.',
            });
        } finally {
            setIsAuditing(false);
        }
    }, [projectContext.projectKey]);

    const handleFrameworkChange = useCallback((nextFramework) => {
        const normalized = nextFramework === 'ISO13485' ? 'ISO13485' : 'SOC2';
        if (normalized === framework) {
            return;
        }
        setFramework(normalized);
        if (auditResult && projectContext.projectKey) {
            executeAudit(normalized);
        }
    }, [framework, auditResult, projectContext.projectKey, executeAudit]);

    const handleSeedDemo = useCallback(async () => {
        const key = projectContext.projectKey;
        if (!key) return;

        setIsSeeding(true);
        setErrorState(null);
        setSeedResult(null);

        try {
            const res = await invokeBridge('seedDemoWorkspace', { projectKey: key });
            if (res && res.ok) {
                setSeedResult(res);
            } else {
                setErrorState(res?.error || {
                    code: 'SEED_FAILED',
                    message: 'Failed to seed demo compliance scenarios.',
                    hint: 'Verify you have permission to create Jira issues and Confluence pages in this project.',
                });
            }
        } catch (err) {
            setErrorState({
                code: 'INVOKE_ERROR',
                message: err?.message || 'Unexpected error while seeding demo data.',
                hint: 'Confirm Jira project permissions and retry.',
            });
        } finally {
            setIsSeeding(false);
        }
    }, [projectContext.projectKey]);

    const handleExportMarkdown = useCallback(() => {
        if (!auditResult) return;
        const stamp = new Date().toISOString().slice(0, 10);
        const filename = `tracevault-${auditResult.projectKey}-${auditResult.framework}-${stamp}.md`;
        triggerFileDownload(buildMarkdownReport(auditResult), filename, 'text/markdown;charset=utf-8');
    }, [auditResult]);

    const handleExportJson = useCallback(() => {
        if (!auditResult) return;
        const stamp = new Date().toISOString().slice(0, 10);
        const filename = `tracevault-${auditResult.projectKey}-${auditResult.framework}-${stamp}.json`;
        triggerFileDownload(buildJsonReport(auditResult), filename, 'application/json;charset=utf-8');
    }, [auditResult]);

    const handleSelectNode = useCallback((node, edges, nodeMap) => {
        setDrawerSelection({ node, edges, nodeMap });
    }, []);

    const handleNavigateNode = useCallback((peerNode) => {
        setDrawerSelection((prev) => {
            if (!prev) return null;
            return {
                node: peerNode,
                edges: prev.edges,
                nodeMap: prev.nodeMap,
            };
        });
    }, []);

    const scrollToTop = useCallback(() => {
        if (typeof window === 'undefined' || typeof window.scrollTo !== 'function') {
            return;
        }
        const reduced = typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    }, []);

    const navigateToView = useCallback((nextView) => {
        setDrawerSelection(null);
        setActiveView((prevView) => {
            const prevIdx = VIEW_ORDER[prevView] ?? 0;
            const nextIdx = VIEW_ORDER[nextView] ?? 0;
            setViewDirection(nextIdx >= prevIdx ? 'forward' : 'backward');
            return nextView;
        });
        scrollToTop();
    }, [scrollToTop]);

    const handleNavigateLanding = useCallback(() => {
        navigateToView('landing');
    }, [navigateToView]);

    const handleNavigateAuth = useCallback(() => {
        navigateToView('auth');
    }, [navigateToView]);

    const handleNavigateHome = useCallback(() => {
        navigateToView('home');
    }, [navigateToView]);

    const handleAuthenticated = useCallback((profile) => {
        setUser(profile);
        navigateToView('home');
    }, [navigateToView]);

    const handleSignOut = useCallback(() => {
        clearStoredUser();
        setUser(null);
        navigateToView('auth');
    }, [navigateToView]);

    const handleViewLatestAudit = useCallback(() => {
        if (!auditResult) return;
        navigateToView('audit');
    }, [auditResult, navigateToView]);

    const handleTabChange = useCallback((nextTab) => {
        if (nextTab === activeTab) return;
        setTabDirection(nextTab === 'ledger' ? 'forward' : 'backward');
        setActiveTab(nextTab);
    }, [activeTab]);

    const handleInspectNodeId = useCallback((nodeId) => {
        if (!auditResult || !nodeId) return;
        const model = buildGraphModel(auditResult);
        const targetNode = model.nodeMap.get(nodeId);
        setTabDirection('backward');
        setActiveTab('map');
        if (targetNode) {
            setDrawerSelection({
                node: targetNode,
                edges: model.edges,
                nodeMap: model.nodeMap,
            });
        }
    }, [auditResult]);

    const hasBanners = Boolean(
        errorState
        || seedResult
        || (auditResult && !auditResult.confluenceAvailable && auditResult.confluenceNote && !dismissedConfluenceNote)
    );

    const projectKey = projectContext.projectKey;
    const isBusy = isAuditing || isSeeding;
    const totalGaps = auditResult?.gapCounts?.total || 0;
    const hasCritical = (auditResult?.gapCounts?.critical || 0) > 0;

    if (activeView === 'landing') {
        return (
            <div className="tv-shell tv-shell-studio">
                <div
                    key="view-landing"
                    className={`tv-view-stage tv-view-studio ${viewDirection === 'backward' ? 'tv-slide-backward' : 'tv-slide-forward'}`}
                >
                    <Landing3D
                        onGoToAuth={handleNavigateAuth}
                        onSkipToDashboard={handleNavigateHome}
                    />
                </div>
            </div>
        );
    }

    if (activeView === 'auth') {
        return (
            <div className="tv-shell tv-shell-studio">
                <div
                    key="view-auth"
                    className={`tv-view-stage tv-view-studio ${viewDirection === 'backward' ? 'tv-slide-backward' : 'tv-slide-forward'}`}
                >
                    <AuthView
                        existingUser={user}
                        onAuthenticated={handleAuthenticated}
                        onSkipToDashboard={handleNavigateHome}
                        onBackToLanding={handleNavigateLanding}
                    />
                </div>
            </div>
        );
    }

    return (
        <div className="tv-shell">
            <CommandHeader
                projectKey={projectKey}
                framework={framework}
                onFrameworkChange={handleFrameworkChange}
                onSeedDemo={handleSeedDemo}
                onRunAudit={() => executeAudit(framework)}
                onExportMarkdown={handleExportMarkdown}
                onExportJson={handleExportJson}
                isAuditing={isAuditing}
                isSeeding={isSeeding}
                hasAuditResult={Boolean(auditResult)}
                canRun={Boolean(projectKey) && !contextLoading}
                isStandalone={isStandalone}
                activeView={activeView}
                onNavigateHome={handleNavigateHome}
                user={user}
                onNavigateLanding={handleNavigateLanding}
                onNavigateAuth={handleNavigateAuth}
                onSignOut={handleSignOut}
            />

            <AuditProgress isAuditing={isAuditing} isSeeding={isSeeding} />

            {hasBanners && (
                <div className="tv-banners">
                    <ErrorBanner
                        error={errorState}
                        isBusy={isBusy}
                        onRetry={() => executeAudit(framework)}
                        onDismiss={() => setErrorState(null)}
                    />
                    <SeedResultBanner
                        seedResult={seedResult}
                        isBusy={isBusy}
                        onRunAudit={() => {
                            setSeedResult(null);
                            executeAudit(framework);
                        }}
                        onDismiss={() => setSeedResult(null)}
                    />
                    {auditResult && !auditResult.confluenceAvailable && auditResult.confluenceNote && !dismissedConfluenceNote && (
                        <InfoBanner
                            message={`Confluence note: ${auditResult.confluenceNote} Audit evaluated Jira artifacts without remote wiki spaces.`}
                            onDismiss={() => setDismissedConfluenceNote(true)}
                        />
                    )}
                </div>
            )}

            {contextLoading ? (
                <LoadingWorkspaceState />
            ) : !projectKey ? (
                <MissingProjectState />
            ) : activeView === 'home' || !auditResult ? (
                <div
                    key="view-home"
                    className={`tv-view-stage ${viewDirection === 'backward' ? 'tv-slide-backward' : 'tv-slide-forward'}`}
                >
                    <EmptyWorkspaceState
                        projectKey={projectKey}
                        projectName={projectContext.projectName}
                        framework={framework}
                        onSeedDemo={handleSeedDemo}
                        onRunAudit={() => executeAudit(framework)}
                        onViewLatestAudit={auditResult ? handleViewLatestAudit : null}
                        hasAuditResult={Boolean(auditResult)}
                        isAuditing={isAuditing}
                        isSeeding={isSeeding}
                    />
                </div>
            ) : (
                <div
                    key="view-audit"
                    className={`tv-view-stage tv-view-audit ${viewDirection === 'backward' ? 'tv-slide-backward' : 'tv-slide-forward'}`}
                >
                    <TelemetryStrip result={auditResult} />

                    <div className="tv-tabs-bar">
                        <div className="tv-tabs" role="tablist" aria-label="Workspace views">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === 'map'}
                                className={`tv-tab ${activeTab === 'map' ? 'is-active' : ''}`}
                                onClick={() => handleTabChange('map')}
                            >
                                <GitBranch size={14} strokeWidth={1.5} />
                                <span>Traceability Map</span>
                                <span className="tv-tab-count">{auditResult.graphNodes.length}</span>
                            </button>

                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === 'ledger'}
                                className={`tv-tab ${activeTab === 'ledger' ? 'is-active' : ''}`}
                                onClick={() => handleTabChange('ledger')}
                            >
                                <ListChecks size={14} strokeWidth={1.5} />
                                <span>Findings Ledger</span>
                                <span className={`tv-tab-count ${hasCritical ? 'is-danger' : ''}`}>
                                    {totalGaps}
                                </span>
                            </button>
                        </div>

                        <div className="tv-tabs-meta">
                            {auditResult.projectKey} · {auditResult.framework === 'ISO13485' ? 'ISO-13485' : 'SOC2'} · {auditResult.graphEdges.length} edges
                        </div>
                    </div>

                    <main className="tv-workspace">
                        <div
                            key={activeTab}
                            className={`tv-tab-panel ${tabDirection === 'backward' ? 'tv-slide-backward' : 'tv-slide-forward'}`}
                        >
                            {activeTab === 'map' ? (
                                <TraceabilityMap
                                    result={auditResult}
                                    selectedNodeId={drawerSelection?.node?.id || null}
                                    onSelectNode={handleSelectNode}
                                />
                            ) : (
                                <FindingsLedger
                                    result={auditResult}
                                    onInspectNodeId={handleInspectNodeId}
                                />
                            )}
                        </div>
                    </main>
                </div>
            )}

            <EvidenceDrawer
                selection={drawerSelection}
                result={auditResult}
                onClose={() => setDrawerSelection(null)}
                onNavigateNode={handleNavigateNode}
            />
        </div>
    );
}

export default App;
