import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GitBranch, ListChecks } from 'lucide-react';
import { enableHostTheme, invokeBridge, isStandalone } from './utils/forgeBridge';

import CommandHeader from './components/CommandHeader';
import Landing3D from './components/Landing3D';
import AuthView, { clearStoredUser, readStoredUser } from './components/AuthView';
import GuardrailsPage from './components/GuardrailsPage';
import CustomDataModal from './components/CustomDataModal';
import RuleEngineDrawer from './components/RuleEngineDrawer';
import AuditProgress from './components/AuditProgress';
import TelemetryStrip from './components/TelemetryStrip';
import TraceabilityMap, { buildGraphModel } from './components/TraceabilityMap';
import FindingsLedger from './components/FindingsLedger';
import EvidenceDrawer from './components/EvidenceDrawer';
import { mergeCustomItemsIntoAudit } from './utils/customEvaluator';
import {
    AuditEmptyState,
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
    home: 0,
    auth: 1,
    overview: 2,
    audit: 3,
    guardrails: 4,
};

const VALID_VIEWS = Object.keys(VIEW_ORDER);

function parseViewFromHash() {
    if (!isStandalone || typeof window === 'undefined') return 'home';
    const raw = String(window.location.hash || '').replace(/^#\/?/, '').split('?')[0].trim().toLowerCase();
    if (VALID_VIEWS.includes(raw)) {
        return raw;
    }
    return 'home';
}

function writeViewHash(view, replace = false) {
    if (!isStandalone || typeof window === 'undefined') return;
    const nextHash = `#/${VALID_VIEWS.includes(view) ? view : 'home'}`;
    if (window.location.hash === nextHash) return;
    try {
        if (replace && window.history && typeof window.history.replaceState === 'function') {
            window.history.replaceState(null, '', nextHash);
        } else {
            window.location.hash = nextHash;
        }
    } catch (_err) {
        // Fallback silently inside restricted iframes.
    }
}

function App() {
    const [contextLoading, setContextLoading] = useState(true);
    const [projectContext, setProjectContext] = useState({
        projectKey: null,
        projectName: null,
        cloudId: null,
        siteUrl: null,
    });

    const [framework, setFramework] = useState('SOC2');
    const [activeView, setActiveView] = useState(() => parseViewFromHash());
    const [viewDirection, setViewDirection] = useState('forward');
    const [user, setUser] = useState(() => readStoredUser());
    const [activeTab, setActiveTab] = useState('map');
    const [tabDirection, setTabDirection] = useState('forward');
    const lastViewRef = useRef(activeView);

    const [isAuditing, setIsAuditing] = useState(false);
    const [isSeeding, setIsSeeding] = useState(false);

    const [auditResult, setAuditResult] = useState(null);
    const [seedResult, setSeedResult] = useState(null);
    const [errorState, setErrorState] = useState(null);
    const [dismissedConfluenceNote, setDismissedConfluenceNote] = useState(false);

    const [drawerSelection, setDrawerSelection] = useState(null);
    const [customItems, setCustomItems] = useState([]);
    const [customModalOpen, setCustomModalOpen] = useState(false);
    const [ruleEngineOpen, setRuleEngineOpen] = useState(false);
    const [guardrailsPresetRequest, setGuardrailsPresetRequest] = useState(null);
    const [ledgerCategoryRequest, setLedgerCategoryRequest] = useState(null);
    const pendingInspectIdRef = useRef(null);
    const pendingAuditTargetRef = useRef(null);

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

    const mergedAuditResult = useMemo(
        () => mergeCustomItemsIntoAudit(auditResult, customItems, framework, projectContext.projectKey),
        [auditResult, customItems, framework, projectContext.projectKey]
    );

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
                const pendingId = pendingInspectIdRef.current;
                pendingInspectIdRef.current = null;
                const pendingTarget = pendingAuditTargetRef.current;
                pendingAuditTargetRef.current = null;

                if (pendingId) {
                    const combined = mergeCustomItemsIntoAudit(normalized, customItems, fw, key);
                    const model = buildGraphModel(combined);
                    const targetNode = model.nodeMap.get(pendingId);
                    setTabDirection('backward');
                    setActiveTab('map');
                    setDrawerSelection(targetNode ? {
                        node: targetNode,
                        edges: model.edges,
                        nodeMap: model.nodeMap,
                    } : null);
                } else if (pendingTarget === 'approval_gaps') {
                    setTabDirection('forward');
                    setActiveTab('ledger');
                    setLedgerCategoryRequest({ value: 'APPROVAL_GATES', nonce: Date.now() });
                    setDrawerSelection(null);
                } else if (pendingTarget === 'map') {
                    setTabDirection('backward');
                    setActiveTab('map');
                    setDrawerSelection(null);
                } else {
                    setDrawerSelection(null);
                }
                setViewDirection('forward');
                lastViewRef.current = 'audit';
                setActiveView('audit');
                writeViewHash('audit');
            } else {
                pendingInspectIdRef.current = null;
                pendingAuditTargetRef.current = null;
                setErrorState(res?.error || {
                    code: 'AUDIT_FAILED',
                    message: 'TraceVault could not complete the compliance audit.',
                    hint: 'Check backend connectivity and retry.',
                });
            }
        } catch (err) {
            pendingInspectIdRef.current = null;
            pendingAuditTargetRef.current = null;
            setErrorState({
                code: 'INVOKE_ERROR',
                message: err?.message || 'Unexpected error while invoking runAudit.',
                hint: 'If the backend is waking from cold start, wait briefly and retry.',
            });
        } finally {
            setIsAuditing(false);
        }
    }, [projectContext.projectKey, customItems]);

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
            pendingInspectIdRef.current = null;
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
        if (!mergedAuditResult) return;
        const stamp = new Date().toISOString().slice(0, 10);
        const filename = `tracevault-${mergedAuditResult.projectKey}-${mergedAuditResult.framework}-${stamp}.md`;
        triggerFileDownload(buildMarkdownReport(mergedAuditResult), filename, 'text/markdown;charset=utf-8');
    }, [mergedAuditResult]);

    const handleExportJson = useCallback(() => {
        if (!mergedAuditResult) return;
        const stamp = new Date().toISOString().slice(0, 10);
        const filename = `tracevault-${mergedAuditResult.projectKey}-${mergedAuditResult.framework}-${stamp}.json`;
        triggerFileDownload(buildJsonReport(mergedAuditResult), filename, 'application/json;charset=utf-8');
    }, [mergedAuditResult]);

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

    // Normalize initial URL hash and sync browser Back / Forward via hashchange
    // only in standalone localhost preview; never mutate the iframe URL inside Jira.
    useEffect(() => {
        if (!isStandalone) return undefined;
        writeViewHash(parseViewFromHash(), true);

        const handleHashChange = () => {
            const nextView = parseViewFromHash();
            const prevView = lastViewRef.current;
            if (nextView === prevView) return;
            const prevIdx = VIEW_ORDER[prevView] ?? 0;
            const nextIdx = VIEW_ORDER[nextView] ?? 0;
            lastViewRef.current = nextView;
            setDrawerSelection(null);
            setViewDirection(nextIdx >= prevIdx ? 'forward' : 'backward');
            setActiveView(nextView);
            scrollToTop();
        };

        window.addEventListener('hashchange', handleHashChange);
        return () => window.removeEventListener('hashchange', handleHashChange);
    }, [scrollToTop]);

    const navigateToView = useCallback((nextView, options = {}) => {
        const target = VALID_VIEWS.includes(nextView) ? nextView : 'home';
        setDrawerSelection(null);
        const prevView = lastViewRef.current;
        if (target !== prevView) {
            const prevIdx = VIEW_ORDER[prevView] ?? 0;
            const nextIdx = VIEW_ORDER[target] ?? 0;
            lastViewRef.current = target;
            setViewDirection(nextIdx >= prevIdx ? 'forward' : 'backward');
            setActiveView(target);
        }
        writeViewHash(target, Boolean(options.replace));
        scrollToTop();
    }, [scrollToTop]);

    const handleNavigateLanding = useCallback(() => {
        navigateToView('home');
    }, [navigateToView]);

    const handleNavigateAuth = useCallback(() => {
        navigateToView('auth');
    }, [navigateToView]);

    const handleNavigateHome = useCallback(() => {
        navigateToView('overview');
    }, [navigateToView]);

    const handleAuthenticated = useCallback((profile) => {
        setUser(profile);
        navigateToView('overview');
    }, [navigateToView]);

    const handleSignOut = useCallback(() => {
        clearStoredUser();
        setUser(null);
        navigateToView('auth');
    }, [navigateToView]);

    const handleViewLatestAudit = useCallback(() => {
        if (!mergedAuditResult) return;
        navigateToView('audit');
    }, [mergedAuditResult, navigateToView]);

    const handleNavigateGuardrails = useCallback(() => {
        navigateToView('guardrails');
    }, [navigateToView]);

    const handleOpenGuardrailsPreset = useCallback((presetId) => {
        setGuardrailsPresetRequest({ id: presetId, nonce: Date.now() });
        navigateToView('guardrails');
    }, [navigateToView]);

    const handleOpenAuditMap = useCallback(() => {
        if (mergedAuditResult) {
            setTabDirection('backward');
            setActiveTab('map');
            navigateToView('audit');
            return;
        }
        pendingAuditTargetRef.current = 'map';
        executeAudit(framework);
    }, [mergedAuditResult, navigateToView, executeAudit, framework]);

    const handleOpenApprovalGaps = useCallback(() => {
        if (mergedAuditResult) {
            setTabDirection('forward');
            setActiveTab('ledger');
            setLedgerCategoryRequest({ value: 'APPROVAL_GATES', nonce: Date.now() });
            navigateToView('audit');
            return;
        }
        pendingAuditTargetRef.current = 'approval_gaps';
        executeAudit(framework);
    }, [mergedAuditResult, navigateToView, executeAudit, framework]);

    const handleAddCustomItem = useCallback((item) => {
        setCustomItems((prev) => [...prev, item]);
        setDrawerSelection(null);
        setTabDirection('backward');
        setActiveTab('map');
        navigateToView('audit');
    }, [navigateToView]);

    const handleRemoveCustomItem = useCallback((itemId) => {
        setCustomItems((prev) => prev.filter((item) => item.id !== itemId));
        setDrawerSelection(null);
    }, []);

    const handleClearCustomItems = useCallback(() => {
        setCustomItems([]);
        setDrawerSelection(null);
    }, []);

    const handleTabChange = useCallback((nextTab) => {
        if (nextTab === activeTab) return;
        setTabDirection(nextTab === 'ledger' ? 'forward' : 'backward');
        setActiveTab(nextTab);
    }, [activeTab]);

    const handleInspectNodeId = useCallback((nodeId) => {
        if (!mergedAuditResult || !nodeId) return;
        const model = buildGraphModel(mergedAuditResult);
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
    }, [mergedAuditResult]);

    const handleOpenSeedItem = useCallback((artifactId) => {
        if (!artifactId) return;
        if (mergedAuditResult) {
            const model = buildGraphModel(mergedAuditResult);
            const targetNode = model.nodeMap.get(artifactId);
            setViewDirection('forward');
            lastViewRef.current = 'audit';
            setActiveView('audit');
            writeViewHash('audit');
            setTabDirection('backward');
            setActiveTab('map');
            if (targetNode) {
                setDrawerSelection({
                    node: targetNode,
                    edges: model.edges,
                    nodeMap: model.nodeMap,
                });
            }
            scrollToTop();
            return;
        }
        pendingInspectIdRef.current = artifactId;
        executeAudit(framework);
    }, [mergedAuditResult, executeAudit, framework, scrollToTop]);

    const hasBanners = Boolean(
        errorState
        || seedResult
        || customItems.length > 0
        || (mergedAuditResult && !mergedAuditResult.confluenceAvailable && mergedAuditResult.confluenceNote && !dismissedConfluenceNote)
    );

    const projectKey = projectContext.projectKey;
    const isBusy = isAuditing || isSeeding;
    const totalGaps = mergedAuditResult?.gapCounts?.total || 0;
    const hasCritical = (mergedAuditResult?.gapCounts?.critical || 0) > 0;

    if (activeView === 'home') {
        return (
            <div className="tv-shell tv-shell-studio">
                <div
                    key="view-home"
                    className={`tv-view-stage tv-view-studio ${viewDirection === 'backward' ? 'tv-slide-backward' : 'tv-slide-forward'}`}
                >
                    <Landing3D
                        onGoToAuth={handleNavigateAuth}
                        onSkipToDashboard={handleNavigateHome}
                        onNavigateView={navigateToView}
                        hasAuditResult={Boolean(mergedAuditResult)}
                        auditFindingsCount={totalGaps}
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
                onOpenCustomData={() => setCustomModalOpen(true)}
                onRunAudit={() => executeAudit(framework)}
                onExportMarkdown={handleExportMarkdown}
                onExportJson={handleExportJson}
                isAuditing={isAuditing}
                isSeeding={isSeeding}
                hasAuditResult={Boolean(mergedAuditResult)}
                auditFindingsCount={totalGaps}
                canRun={Boolean(projectKey) && !contextLoading}
                isStandalone={isStandalone}
                activeView={activeView}
                onNavigateView={navigateToView}
                onNavigateHome={handleNavigateHome}
                user={user}
                onNavigateLanding={handleNavigateLanding}
                onNavigateAuth={handleNavigateAuth}
                onSignOut={handleSignOut}
            />

            <AuditProgress isAuditing={isAuditing} isSeeding={isSeeding} />

            {hasBanners && activeView !== 'guardrails' && (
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
                        isStandalone={isStandalone}
                        onInspectItem={handleOpenSeedItem}
                        onRunAudit={() => {
                            setSeedResult(null);
                            executeAudit(framework);
                        }}
                        onDismiss={() => setSeedResult(null)}
                    />
                    {mergedAuditResult && !mergedAuditResult.confluenceAvailable && mergedAuditResult.confluenceNote && !dismissedConfluenceNote && (
                        <InfoBanner
                            message={`Confluence note: ${mergedAuditResult.confluenceNote} Audit evaluated Jira artifacts without remote wiki spaces.`}
                            onDismiss={() => setDismissedConfluenceNote(true)}
                        />
                    )}
                    {customItems.length > 0 && (
                        <div className="tv-banner tv-banner-neutral tv-custom-banner" role="status">
                            <div className="tv-banner-body">
                                <span className="tv-pill tv-pill-mono tv-pill-neutral" style={{ fontSize: 10 }}>
                                    Custom Scenario
                                </span>
                                <span className="tv-banner-text" style={{ marginTop: 0 }}>
                                    {customItems.length} custom item{customItems.length === 1 ? '' : 's'} merged into audit evaluation ({customItems.map((c) => c.key).join(', ')}).
                                </span>
                            </div>
                            <div className="tv-banner-actions">
                                <button
                                    type="button"
                                    className="tv-btn tv-btn-outline tv-btn-sm"
                                    onClick={() => setCustomModalOpen(true)}
                                >
                                    Manage
                                </button>
                                <button
                                    type="button"
                                    className="tv-btn tv-btn-outline tv-btn-sm"
                                    onClick={handleClearCustomItems}
                                >
                                    Clear Custom Items
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {activeView === 'guardrails' ? (
                <div
                    key="view-guardrails"
                    className={`tv-view-stage ${viewDirection === 'backward' ? 'tv-slide-backward' : 'tv-slide-forward'}`}
                >
                    <GuardrailsPage presetRequest={guardrailsPresetRequest} />
                </div>
            ) : contextLoading ? (
                <LoadingWorkspaceState />
            ) : !projectKey ? (
                <MissingProjectState />
            ) : activeView === 'overview' ? (
                <div
                    key="view-overview"
                    className={`tv-view-stage ${viewDirection === 'backward' ? 'tv-slide-backward' : 'tv-slide-forward'}`}
                >
                    <EmptyWorkspaceState
                        projectKey={projectKey}
                        projectName={projectContext.projectName}
                        framework={framework}
                        onSeedDemo={handleSeedDemo}
                        onRunAudit={() => executeAudit(framework)}
                        onViewLatestAudit={mergedAuditResult ? handleViewLatestAudit : null}
                        onOpenCustomData={() => setCustomModalOpen(true)}
                        onNavigateGuardrails={handleNavigateGuardrails}
                        onOpenRuleEngine={() => setRuleEngineOpen(true)}
                        onOpenAuditMap={handleOpenAuditMap}
                        onOpenApprovalGaps={handleOpenApprovalGaps}
                        onOpenGuardrailsPreset={handleOpenGuardrailsPreset}
                        hasAuditResult={Boolean(mergedAuditResult)}
                        isAuditing={isAuditing}
                        isSeeding={isSeeding}
                    />
                </div>
            ) : !mergedAuditResult ? (
                <div
                    key="view-audit-empty"
                    className={`tv-view-stage ${viewDirection === 'backward' ? 'tv-slide-backward' : 'tv-slide-forward'}`}
                >
                    <AuditEmptyState
                        projectKey={projectKey}
                        framework={framework}
                        onRunAudit={() => executeAudit(framework)}
                        onSeedDemo={handleSeedDemo}
                        isAuditing={isAuditing}
                        isSeeding={isSeeding}
                    />
                </div>
            ) : (
                <div
                    key="view-audit"
                    className={`tv-view-stage tv-view-audit ${viewDirection === 'backward' ? 'tv-slide-backward' : 'tv-slide-forward'}`}
                >
                    <TelemetryStrip result={mergedAuditResult} />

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
                                <span className="tv-tab-count">{mergedAuditResult.graphNodes.length}</span>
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
                            {mergedAuditResult.projectKey} · {mergedAuditResult.framework === 'ISO13485' ? 'ISO-13485' : 'SOC2'} · {mergedAuditResult.graphEdges.length} edges
                        </div>
                    </div>

                    <main className="tv-workspace">
                        <div
                            key={activeTab}
                            className={`tv-tab-panel ${tabDirection === 'backward' ? 'tv-slide-backward' : 'tv-slide-forward'}`}
                        >
                            {activeTab === 'map' ? (
                                <TraceabilityMap
                                    result={mergedAuditResult}
                                    selectedNodeId={drawerSelection?.node?.id || null}
                                    onSelectNode={handleSelectNode}
                                />
                            ) : (
                                <FindingsLedger
                                    result={mergedAuditResult}
                                    onInspectNodeId={handleInspectNodeId}
                                    categoryFilterRequest={ledgerCategoryRequest}
                                />
                            )}
                        </div>
                    </main>
                </div>
            )}

            <EvidenceDrawer
                selection={drawerSelection}
                result={mergedAuditResult}
                onClose={() => setDrawerSelection(null)}
                onNavigateNode={handleNavigateNode}
                isStandalone={isStandalone}
            />

            <CustomDataModal
                isOpen={customModalOpen}
                onClose={() => setCustomModalOpen(false)}
                projectKey={projectKey || 'TV'}
                framework={framework}
                customItems={customItems}
                onAddCustomItem={handleAddCustomItem}
                onRemoveCustomItem={handleRemoveCustomItem}
                onClearCustomItems={handleClearCustomItems}
            />

            <RuleEngineDrawer
                isOpen={ruleEngineOpen}
                framework={framework}
                onFrameworkChange={handleFrameworkChange}
                auditResult={mergedAuditResult}
                onRunAudit={() => executeAudit(framework)}
                onClose={() => setRuleEngineOpen(false)}
                isBusy={isBusy}
            />
        </div>
    );
}

export default App;
