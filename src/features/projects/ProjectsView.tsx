import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  FolderGit2,
  KeyRound,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { EmptyState } from '../../components/shared/EmptyState';
import { SkeletonRows } from '../../components/shared/SkeletonRows';
import { useAuth } from '../../context/AuthContext';
import { api, ApiClientError } from '../../lib/api';
import { formatNumber, formatRelativeTime } from '../../lib/format';
import type {
  ApiKeyDto,
  IngestionResponse,
  ProjectDto,
  ProjectEnvironment,
} from '../../shared/types';

interface ProjectsViewProps {
  projects: ProjectDto[];
  onProjectsChanged: () => Promise<void>;
  onOpenIssue: (issueId: string) => void;
}

export function ProjectsView({
  projects,
  onProjectsChanged,
  onOpenIssue,
}: ProjectsViewProps) {
  const { token, activeWorkspace } = useAuth();
  const [selectedId, setSelectedId] = useState<string>('');
  const [keys, setKeys] = useState<ApiKeyDto[]>([]);
  const [keysLoading, setKeysLoading] = useState(false);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create project modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEnv, setNewEnv] = useState<ProjectEnvironment>('production');
  const [newPlatform, setNewPlatform] = useState('node-typescript');
  const [creating, setCreating] = useState(false);

  // Edit project inline
  const [editName, setEditName] = useState('');
  const [editEnv, setEditEnv] = useState<ProjectEnvironment>('production');
  const [editPlatform, setEditPlatform] = useState('');
  const [savingProject, setSavingProject] = useState(false);

  // Delete safeguard
  const [deleteConfirmName, setDeleteConfirmName] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);

  // Create API key
  const [newKeyName, setNewKeyName] = useState('');
  const [creatingKey, setCreatingKey] = useState(false);

  // Live ingestion tester
  const [testApiKey, setTestApiKey] = useState('');
  const [testSeverity, setTestSeverity] = useState<'error' | 'fatal' | 'warning' | 'info'>('error');
  const [testExcType, setTestExcType] = useState('PaymentGatewayTimeout');
  const [testMessage, setTestMessage] = useState(
    'Gateway request timed out after 3000ms for checkout session cs_91820'
  );
  const [sendingTest, setSendingTest] = useState(false);
  const [testResult, setTestResult] = useState<IngestionResponse | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const canAdmin =
    activeWorkspace?.role === 'OWNER' || activeWorkspace?.role === 'ADMIN';

  const activeProject =
    projects.find((p) => p.id === selectedId) ?? projects[0] ?? null;

  useEffect(() => {
    if (activeProject) {
      setSelectedId(activeProject.id);
      setEditName(activeProject.name);
      setEditEnv(activeProject.environment);
      setEditPlatform(activeProject.platform);
    } else {
      setSelectedId('');
    }
  }, [activeProject]);

  const loadKeys = useCallback(async () => {
    if (!token || !activeWorkspace || !activeProject || !canAdmin) {
      setKeys([]);
      return;
    }
    setKeysLoading(true);
    try {
      const res = await api.listProjectKeys(
        token,
        activeWorkspace.id,
        activeProject.id
      );
      setKeys(res.keys);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load API keys.');
    } finally {
      setKeysLoading(false);
    }
  }, [token, activeWorkspace, activeProject, canAdmin]);

  useEffect(() => {
    loadKeys();
  }, [loadKeys]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !activeWorkspace || creating) return;
    setCreating(true);
    setError(null);
    try {
      const res = await api.createProject(token, activeWorkspace.id, {
        name: newName,
        environment: newEnv,
        platform: newPlatform,
      });
      await onProjectsChanged();
      setSelectedId(res.project.id);
      setNewName('');
      setCreateOpen(false);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create project.');
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !activeWorkspace || !activeProject || savingProject) return;
    setSavingProject(true);
    setError(null);
    try {
      await api.updateProject(token, activeWorkspace.id, activeProject.id, {
        name: editName,
        environment: editEnv,
        platform: editPlatform,
      });
      await onProjectsChanged();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update project.');
    } finally {
      setSavingProject(false);
    }
  };

  const handleDeleteProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !token ||
      !activeWorkspace ||
      !activeProject ||
      deleteConfirmName !== activeProject.name
    ) {
      return;
    }
    try {
      await api.deleteProject(token, activeWorkspace.id, activeProject.id);
      setDeleteOpen(false);
      setDeleteConfirmName('');
      await onProjectsChanged();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to delete project.');
    }
  };

  const handleGenerateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !activeWorkspace || !activeProject || creatingKey) return;
    setCreatingKey(true);
    setError(null);
    try {
      const created = await api.createProjectKey(
        token,
        activeWorkspace.id,
        activeProject.id,
        newKeyName || 'Collector Key'
      );
      setRevealedKey(created.plaintextKey);
      setTestApiKey(created.plaintextKey);
      setNewKeyName('');
      await loadKeys();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to generate API key.');
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRotateKey = async (keyId: string) => {
    if (!token || !activeWorkspace || !activeProject) return;
    setError(null);
    try {
      const rotated = await api.rotateProjectKey(
        token,
        activeWorkspace.id,
        activeProject.id,
        keyId
      );
      setRevealedKey(rotated.plaintextKey);
      setTestApiKey(rotated.plaintextKey);
      await loadKeys();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to rotate API key.');
    }
  };

  const handleRevokeKey = async (keyId: string) => {
    if (!token || !activeWorkspace || !activeProject) return;
    setError(null);
    try {
      await api.revokeProjectKey(token, activeWorkspace.id, activeProject.id, keyId);
      await loadKeys();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to revoke API key.');
    }
  };

  const handleCopyPlaintext = async () => {
    if (!revealedKey) return;
    try {
      await navigator.clipboard.writeText(revealedKey);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleSendTestEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testApiKey.trim() || sendingTest) return;
    setSendingTest(true);
    setTestError(null);
    setTestResult(null);
    try {
      const res = await api.sendIngestEvent(testApiKey.trim(), {
        eventType: 'exception',
        severity: testSeverity,
        exceptionType: testExcType,
        message: testMessage,
        stackTrace: [
          `${testExcType}: ${testMessage}`,
          '    at executeCheckout (src/services/checkout.ts:88:17)',
          '    at async handleRequest (src/routes/checkout.ts:34:12)',
          '    at Layer.handle (node_modules/express/lib/router/layer.js:95:5)',
        ].join('\n'),
        tags: { source: 'live-tester', region: 'local' },
        metadata: {
          api_key: 'demo_secret_automatically_redacted',
          latencyMs: 3012,
        },
      });
      setTestResult(res);
      await onProjectsChanged();
    } catch (err) {
      setTestError(
        err instanceof ApiClientError ? err.message : 'Test ingestion request failed.'
      );
    } finally {
      setSendingTest(false);
    }
  };

  const endpointUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/v1/ingest`
      : 'https://your-host/api/v1/ingest';

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-[#202724] dark:text-[#E9EEE9]">
            Projects &amp; Ingestion Credentials
          </h1>
          <p className="text-xs text-[#69736D] dark:text-[#A0AAA2]">
            Manage monitored applications and SHA-256 hashed project ingestion keys.
          </p>
        </div>

        {canAdmin && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#B76D50] hover:bg-[#9F5B40] dark:bg-[#C47A5D] dark:hover:bg-[#D48B6E] rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            New project
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="px-4 py-2.5 text-xs text-[#8F2424] dark:text-[#F28B82] bg-[#B83B3B]/10 border border-[#B83B3B]/30 rounded-md"
        >
          {error}
        </div>
      )}

      {projects.length === 0 ? (
        <EmptyState
          icon={FolderGit2}
          title="No projects in this workspace"
          description="Create a project to receive an isolated ingestion endpoint and API key."
          actionLabel={canAdmin ? 'Create first project' : undefined}
          onAction={canAdmin ? () => setCreateOpen(true) : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Project List */}
          <div className="lg:col-span-4 border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md overflow-hidden self-start">
            <div className="px-3.5 py-2.5 bg-[#ECEEEA]/60 dark:bg-[#1E2823]/70 border-b border-[#DDE2DC] dark:border-[#2B3730] text-xs font-semibold">
              Workspace Projects ({projects.length})
            </div>
            <ul className="divide-y divide-[#DDE2DC] dark:divide-[#2B3730]">
              {projects.map((p) => {
                const isSelected = p.id === activeProject?.id;
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(p.id);
                        setRevealedKey(null);
                      }}
                      className={`w-full px-3.5 py-3 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#ECEEEA] dark:bg-[#1E2823]'
                          : 'hover:bg-[#ECEEEA]/50 dark:hover:bg-[#1E2823]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#202724] dark:text-[#E9EEE9] truncate">
                          {p.name}
                        </span>
                        <span className="text-[11px] font-mono text-[#B76D50] dark:text-[#C47A5D] shrink-0">
                          {p.environment}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-[#69736D] dark:text-[#A0AAA2] flex items-center justify-between tabular-nums">
                        <span>{p.platform}</span>
                        <span className="font-mono">
                          {formatNumber(p.openIssueCount)} open · {formatNumber(p.totalEventCount)} ev
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Active Project Detail, Keys & Ingestion Tester */}
          {activeProject && (
            <div className="lg:col-span-8 space-y-5">
              {/* Project Metadata */}
              <section className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md p-4">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h2 className="text-sm font-semibold">Project Settings</h2>
                  <span className="text-[11px] font-mono text-[#69736D] dark:text-[#A0AAA2]">
                    ID: {activeProject.id}
                  </span>
                </div>

                <form
                  onSubmit={handleUpdateProject}
                  className="grid grid-cols-1 sm:grid-cols-3 gap-3"
                >
                  <div>
                    <label
                      htmlFor="proj-name"
                      className="block text-xs font-medium mb-1"
                    >
                      Name
                    </label>
                    <input
                      id="proj-name"
                      type="text"
                      disabled={!canAdmin}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="proj-env"
                      className="block text-xs font-medium mb-1"
                    >
                      Environment
                    </label>
                    <select
                      id="proj-env"
                      disabled={!canAdmin}
                      value={editEnv}
                      onChange={(e) =>
                        setEditEnv(e.target.value as ProjectEnvironment)
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md disabled:opacity-60"
                    >
                      <option value="production">production</option>
                      <option value="staging">staging</option>
                      <option value="development">development</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="proj-platform"
                      className="block text-xs font-medium mb-1"
                    >
                      Platform
                    </label>
                    <input
                      id="proj-platform"
                      type="text"
                      disabled={!canAdmin}
                      value={editPlatform}
                      onChange={(e) => setEditPlatform(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md disabled:opacity-60"
                    />
                  </div>

                  {canAdmin && (
                    <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setDeleteOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#A63A3A] dark:text-[#EB827D] border border-[#C44545]/30 hover:bg-[#C44545]/10 rounded-md cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Delete project
                      </button>

                      <button
                        type="submit"
                        disabled={savingProject}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#B76D50] hover:bg-[#9F5B40] dark:bg-[#C47A5D] dark:hover:bg-[#D48B6E] rounded-md cursor-pointer disabled:opacity-50"
                      >
                        {savingProject ? 'Saving...' : 'Save changes'}
                      </button>
                    </div>
                  )}
                </form>
              </section>

              {/* API Keys Section */}
              <section className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md p-4 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold">Ingestion API Keys</h2>
                  <p className="text-xs text-[#69736D] dark:text-[#A0AAA2] mt-0.5">
                    Keys are hashed with SHA-256 at rest and displayed once upon creation or rotation.
                  </p>
                </div>

                {revealedKey && (
                  <div className="p-3.5 border border-[#B76D50]/50 dark:border-[#C47A5D]/50 bg-[#B76D50]/10 dark:bg-[#C47A5D]/15 rounded-md space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#965035] dark:text-[#DDA088]">
                      <span>Copy this API key now — it will never be shown again</span>
                      <button
                        type="button"
                        onClick={() => setRevealedKey(null)}
                        className="text-[#69736D] hover:text-[#202724] dark:hover:text-[#E9EEE9] cursor-pointer"
                        aria-label="Dismiss key reveal"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 px-2.5 py-1.5 text-xs font-mono bg-[#FFFFFF] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-sm break-all">
                        {revealedKey}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopyPlaintext}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-[#FFFFFF] dark:bg-[#171F1B] border border-[#DDE2DC] dark:border-[#2B3730] rounded-sm cursor-pointer shrink-0"
                      >
                        {copiedKey ? (
                          <Check className="w-3.5 h-3.5 text-[#2F7D57]" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        {copiedKey ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  </div>
                )}

                {!canAdmin ? (
                  <div className="text-xs text-[#69736D] dark:text-[#A0AAA2]">
                    Workspace Admin or Owner role is required to view and manage ingestion keys.
                  </div>
                ) : (
                  <>
                    <form onSubmit={handleGenerateKey} className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={newKeyName}
                        onChange={(e) => setNewKeyName(e.target.value)}
                        placeholder="Key label (e.g. Production Worker)"
                        aria-label="New API key name"
                        className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md"
                      />
                      <button
                        type="submit"
                        disabled={creatingKey}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#B76D50] hover:bg-[#9F5B40] dark:bg-[#C47A5D] dark:hover:bg-[#D48B6E] rounded-md cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                        {creatingKey ? 'Generating...' : 'Generate key'}
                      </button>
                    </form>

                    {keysLoading ? (
                      <SkeletonRows rows={3} />
                    ) : keys.length === 0 ? (
                      <div className="text-xs text-[#69736D] dark:text-[#A0AAA2]">
                        No API keys created for this project yet.
                      </div>
                    ) : (
                      <div className="border border-[#DDE2DC] dark:border-[#2B3730] rounded-md divide-y divide-[#DDE2DC] dark:divide-[#2B3730]">
                        {keys.map((k) => {
                          const isRevoked = k.revokedAt !== null;
                          return (
                            <div
                              key={k.id}
                              className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-medium text-[#202724] dark:text-[#E9EEE9]">
                                    {k.name}
                                  </span>
                                  <span
                                    className={`px-1.5 py-0.5 text-[10px] font-medium border rounded-sm ${
                                      isRevoked
                                        ? 'text-[#69736D] dark:text-[#A0AAA2] border-[#DDE2DC] dark:border-[#2B3730]'
                                        : 'text-[#246344] dark:text-[#6EC497] bg-[#2F7D57]/10 border-[#2F7D57]/30'
                                    }`}
                                  >
                                    {isRevoked ? 'Revoked' : 'Active'}
                                  </span>
                                </div>
                                <div className="mt-0.5 text-[11px] font-mono text-[#69736D] dark:text-[#A0AAA2] tabular-nums">
                                  {k.prefix}•••• · Created {formatRelativeTime(k.createdAt)} ·{' '}
                                  {k.lastUsedAt
                                    ? `Last used ${formatRelativeTime(k.lastUsedAt)}`
                                    : 'Never used'}
                                </div>
                              </div>

                              {!isRevoked && (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleRotateKey(k.id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-[#DDE2DC] dark:border-[#2B3730] hover:border-[#B76D50] rounded-sm cursor-pointer"
                                  >
                                    <RefreshCw className="w-3 h-3" aria-hidden="true" />
                                    Rotate
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRevokeKey(k.id)}
                                    className="px-2.5 py-1 text-[11px] font-medium text-[#A63A3A] dark:text-[#EB827D] border border-[#C44545]/30 hover:bg-[#C44545]/10 rounded-sm cursor-pointer"
                                  >
                                    Revoke
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </section>

              {/* Connection Snippet & Live Ingestion Tester */}
              <section className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md p-4 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold">
                    Connection Instructions &amp; Live Ingestion Tester
                  </h2>
                  <p className="text-xs text-[#69736D] dark:text-[#A0AAA2] mt-0.5">
                    Send individual events or batches up to 50 events to{' '}
                    <code className="font-mono text-[#202724] dark:text-[#E9EEE9]">
                      POST /api/v1/ingest
                    </code>
                    . Sensitive fields (passwords, tokens, API keys) are automatically redacted before persistence.
                  </p>
                </div>

                <pre className="p-3 rounded-md bg-[#ECEEEA]/80 dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] text-[11px] font-mono overflow-x-auto leading-relaxed">
{`curl -X POST "${endpointUrl}" \\
  -H "Content-Type: application/json" \\
  -H "X-TraceStack-Key: ${revealedKey || 'ts_live_your_project_key'}" \\
  -d '{"eventType":"exception","severity":"error","exceptionType":"TypeError","message":"Checkout failed"}'`}
                </pre>

                <form onSubmit={handleSendTestEvent} className="space-y-3 pt-2 border-t border-[#DDE2DC] dark:border-[#2B3730]">
                  <div className="text-xs font-semibold">Send Live Test Event</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="test-key" className="block text-xs font-medium mb-1">
                        Ingestion API key
                      </label>
                      <input
                        id="test-key"
                        type="text"
                        required
                        value={testApiKey}
                        onChange={(e) => setTestApiKey(e.target.value)}
                        placeholder="Generate a key above or paste ts_live_..."
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md"
                      />
                    </div>
                    <div>
                      <label htmlFor="test-sev" className="block text-xs font-medium mb-1">
                        Severity
                      </label>
                      <select
                        id="test-sev"
                        value={testSeverity}
                        onChange={(e) =>
                          setTestSeverity(
                            e.target.value as 'error' | 'fatal' | 'warning' | 'info'
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-xs bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md"
                      >
                        <option value="fatal">fatal</option>
                        <option value="error">error</option>
                        <option value="warning">warning</option>
                        <option value="info">info</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="test-exc" className="block text-xs font-medium mb-1">
                        Exception type
                      </label>
                      <input
                        id="test-exc"
                        type="text"
                        value={testExcType}
                        onChange={(e) => setTestExcType(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md"
                      />
                    </div>
                    <div>
                      <label htmlFor="test-msg" className="block text-xs font-medium mb-1">
                        Message
                      </label>
                      <input
                        id="test-msg"
                        type="text"
                        required
                        value={testMessage}
                        onChange={(e) => setTestMessage(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md"
                      />
                    </div>
                  </div>

                  {testError && (
                    <div className="px-3 py-2 text-xs text-[#8F2424] dark:text-[#F28B82] bg-[#B83B3B]/10 rounded-md">
                      {testError}
                    </div>
                  )}

                  {testResult && (
                    <div className="px-3 py-2.5 text-xs text-[#246344] dark:text-[#6EC497] bg-[#2F7D57]/10 border border-[#2F7D57]/30 rounded-md flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono">
                        Ingested {testResult.ingestedCount} event · Group {testResult.issueIds[0]?.slice(0, 8)}
                      </span>
                      {testResult.issueIds[0] && (
                        <button
                          type="button"
                          onClick={() => onOpenIssue(testResult.issueIds[0])}
                          className="font-semibold underline cursor-pointer"
                        >
                          Inspect grouped issue
                        </button>
                      )}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={sendingTest || !testApiKey.trim()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#B76D50] hover:bg-[#9F5B40] dark:bg-[#C47A5D] dark:hover:bg-[#D48B6E] rounded-md cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    {sendingTest ? 'Ingesting...' : 'Send test event'}
                  </button>
                </form>
              </section>
            </div>
          )}
        </div>
      )}

      {/* Create Project Modal */}
      <AnimatePresence>
        {createOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-proj-title"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCreateOpen(false)}
              className="fixed inset-0 bg-black/45"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.16 }}
              className="relative z-10 w-full max-w-md bg-[#FFFFFF] dark:bg-[#171F1B] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md p-5"
            >
              <div className="flex items-center justify-between mb-4">
                <h2 id="create-proj-title" className="text-sm font-semibold">
                  Create Project
                </h2>
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="p-1 text-[#69736D] cursor-pointer"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleCreateProject} className="space-y-4">
                <div>
                  <label htmlFor="new-proj-name" className="block text-xs font-medium mb-1">
                    Project name
                  </label>
                  <input
                    id="new-proj-name"
                    type="text"
                    required
                    minLength={2}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="payments-api"
                    className="w-full px-3 py-2 text-sm bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="new-proj-env" className="block text-xs font-medium mb-1">
                      Environment
                    </label>
                    <select
                      id="new-proj-env"
                      value={newEnv}
                      onChange={(e) => setNewEnv(e.target.value as ProjectEnvironment)}
                      className="w-full px-3 py-2 text-xs bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md"
                    >
                      <option value="production">production</option>
                      <option value="staging">staging</option>
                      <option value="development">development</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="new-proj-plat" className="block text-xs font-medium mb-1">
                      Platform
                    </label>
                    <input
                      id="new-proj-plat"
                      type="text"
                      required
                      value={newPlatform}
                      onChange={(e) => setNewPlatform(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setCreateOpen(false)}
                    className="px-3.5 py-2 text-xs font-medium border border-[#DDE2DC] dark:border-[#2B3730] rounded-md cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#B76D50] hover:bg-[#9F5B40] dark:bg-[#C47A5D] dark:hover:bg-[#D48B6E] rounded-md cursor-pointer disabled:opacity-50"
                  >
                    {creating ? 'Creating...' : 'Create project'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Project Confirmation Modal */}
      <AnimatePresence>
        {deleteOpen && activeProject && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="del-proj-title"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDeleteOpen(false)}
              className="fixed inset-0 bg-black/45"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.16 }}
              className="relative z-10 w-full max-w-md bg-[#FFFFFF] dark:bg-[#171F1B] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md p-5"
            >
              <h2 id="del-proj-title" className="text-sm font-semibold text-[#A63A3A] dark:text-[#EB827D] mb-2">
                Delete Project &ldquo;{activeProject.name}&rdquo;
              </h2>
              <p className="text-xs text-[#69736D] dark:text-[#A0AAA2] mb-4 leading-relaxed">
                This permanently deletes the project, all API keys, error groups, events, and investigations. Type{' '}
                <strong className="font-mono text-[#202724] dark:text-[#E9EEE9]">
                  {activeProject.name}
                </strong>{' '}
                to confirm.
              </p>
              <form onSubmit={handleDeleteProject} className="space-y-4">
                <input
                  type="text"
                  required
                  value={deleteConfirmName}
                  onChange={(e) => setDeleteConfirmName(e.target.value)}
                  placeholder={activeProject.name}
                  aria-label="Confirm project name"
                  className="w-full px-3 py-2 text-xs font-mono bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteOpen(false);
                      setDeleteConfirmName('');
                    }}
                    className="px-3.5 py-2 text-xs font-medium border border-[#DDE2DC] dark:border-[#2B3730] rounded-md cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={deleteConfirmName !== activeProject.name}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#B83B3B] hover:bg-[#992D2D] rounded-md cursor-pointer disabled:opacity-40"
                  >
                    Delete permanently
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
