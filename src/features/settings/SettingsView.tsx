import React, { useCallback, useEffect, useState } from 'react';
import { Shield, Trash2, UserPlus } from 'lucide-react';
import { motion } from 'motion/react';
import { SkeletonRows } from '../../components/shared/SkeletonRows';
import { useAuth } from '../../context/AuthContext';
import { api, ApiClientError } from '../../lib/api';
import { formatRelativeTime, ROLE_DESCRIPTIONS } from '../../lib/format';
import type {
  ActivityRecordDto,
  MembershipDto,
  WorkspaceRole,
} from '../../shared/types';

export function SettingsView() {
  const { token, user, activeWorkspace, refreshWorkspaces } = useAuth();
  const [wsName, setWsName] = useState(activeWorkspace?.name ?? '');
  const [savingWs, setSavingWs] = useState(false);
  const [wsSavedMsg, setWsSavedMsg] = useState<string | null>(null);

  const [members, setMembers] = useState<MembershipDto[]>([]);
  const [activities, setActivities] = useState<ActivityRecordDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'ADMIN' | 'MEMBER' | 'VIEWER'>('MEMBER');
  const [addingMember, setAddingMember] = useState(false);

  const canAdmin =
    activeWorkspace?.role === 'OWNER' || activeWorkspace?.role === 'ADMIN';
  const isOwner = activeWorkspace?.role === 'OWNER';

  useEffect(() => {
    setWsName(activeWorkspace?.name ?? '');
  }, [activeWorkspace]);

  const loadSettingsData = useCallback(async () => {
    if (!token || !activeWorkspace) return;
    setLoading(true);
    setError(null);
    try {
      const [mRes, aRes] = await Promise.all([
        api.listMembers(token, activeWorkspace.id),
        api.listActivity(token, activeWorkspace.id),
      ]);
      setMembers(mRes.members);
      setActivities(aRes.activities);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to load workspace settings.'
      );
    } finally {
      setLoading(false);
    }
  }, [token, activeWorkspace]);

  useEffect(() => {
    loadSettingsData();
  }, [loadSettingsData]);

  const handleRenameWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !activeWorkspace || savingWs) return;
    setSavingWs(true);
    setWsSavedMsg(null);
    setError(null);
    try {
      await api.updateWorkspace(token, activeWorkspace.id, wsName);
      await refreshWorkspaces(activeWorkspace.id);
      setWsSavedMsg('Workspace name updated.');
      await loadSettingsData();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to rename workspace.'
      );
    } finally {
      setSavingWs(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !activeWorkspace || addingMember) return;
    setAddingMember(true);
    setError(null);
    try {
      await api.addMember(token, activeWorkspace.id, {
        email: inviteEmail,
        role: inviteRole,
      });
      setInviteEmail('');
      await loadSettingsData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to add member.');
    } finally {
      setAddingMember(false);
    }
  };

  const handleRoleChange = async (membershipId: string, role: WorkspaceRole) => {
    if (!token || !activeWorkspace) return;
    setError(null);
    try {
      await api.updateMemberRole(token, activeWorkspace.id, membershipId, role);
      await loadSettingsData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to update role.');
    }
  };

  const handleRemoveMember = async (membershipId: string) => {
    if (!token || !activeWorkspace) return;
    setError(null);
    try {
      await api.removeMember(token, activeWorkspace.id, membershipId);
      await loadSettingsData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to remove member.');
    }
  };

  if (!activeWorkspace) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-5"
    >
      <div>
        <h1 className="text-base font-semibold text-[#202724] dark:text-[#E9EEE9]">
          Workspace Settings &amp; Access Control
        </h1>
        <p className="text-xs text-[#69736D] dark:text-[#A0AAA2]">
          Tenant boundary: <span className="font-mono">{activeWorkspace.slug}</span> · Your role:{' '}
          <strong className="text-[#202724] dark:text-[#E9EEE9]">{activeWorkspace.role}</strong>
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="px-4 py-2.5 text-xs text-[#8F2424] dark:text-[#F28B82] bg-[#B83B3B]/10 border border-[#B83B3B]/30 rounded-md"
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: General + Members */}
        <div className="xl:col-span-7 space-y-5">
          <section className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md p-4">
            <h2 className="text-sm font-semibold mb-3">General</h2>
            <form onSubmit={handleRenameWorkspace} className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[200px]">
                <label htmlFor="ws-name" className="block text-xs font-medium mb-1">
                  Workspace name
                </label>
                <input
                  id="ws-name"
                  type="text"
                  required
                  minLength={2}
                  disabled={!canAdmin}
                  value={wsName}
                  onChange={(e) => setWsName(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md disabled:opacity-60"
                />
              </div>
              {canAdmin && (
                <button
                  type="submit"
                  disabled={savingWs}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#B76D50] hover:bg-[#9F5B40] dark:bg-[#C47A5D] dark:hover:bg-[#D48B6E] rounded-md cursor-pointer disabled:opacity-50"
                >
                  {savingWs ? 'Saving...' : 'Save name'}
                </button>
              )}
            </form>
            {wsSavedMsg && (
              <p className="mt-2 text-xs text-[#246344] dark:text-[#6EC497]">{wsSavedMsg}</p>
            )}
          </section>

          <section className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md p-4 space-y-4">
            <div>
              <h2 className="text-sm font-semibold">Workspace Members</h2>
              <p className="text-xs text-[#69736D] dark:text-[#A0AAA2] mt-0.5">
                {ROLE_DESCRIPTIONS[activeWorkspace.role]}
              </p>
            </div>

            {canAdmin && (
              <form onSubmit={handleAddMember} className="flex flex-wrap gap-2">
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="Registered user email (e.g. priya@tracestack.dev)"
                  aria-label="Member email address"
                  className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md"
                />
                <select
                  value={inviteRole}
                  onChange={(e) =>
                    setInviteRole(e.target.value as 'ADMIN' | 'MEMBER' | 'VIEWER')
                  }
                  aria-label="Member role"
                  className="px-2.5 py-1.5 text-xs bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md"
                >
                  <option value="ADMIN">ADMIN</option>
                  <option value="MEMBER">MEMBER</option>
                  <option value="VIEWER">VIEWER</option>
                </select>
                <button
                  type="submit"
                  disabled={addingMember}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#B76D50] hover:bg-[#9F5B40] dark:bg-[#C47A5D] dark:hover:bg-[#D48B6E] rounded-md cursor-pointer disabled:opacity-50"
                >
                  <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add member
                </button>
              </form>
            )}

            {loading ? (
              <SkeletonRows rows={3} />
            ) : (
              <div className="border border-[#DDE2DC] dark:border-[#2B3730] rounded-md divide-y divide-[#DDE2DC] dark:divide-[#2B3730]">
                {members.map((m) => {
                  const isSelf = m.userId === user?.id;
                  const canEditTarget =
                    canAdmin && (isOwner || m.role !== 'OWNER');
                  return (
                    <div
                      key={m.id}
                      className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[#202724] dark:text-[#E9EEE9]">
                          {m.name}{' '}
                          {isSelf && (
                            <span className="text-[11px] text-[#69736D] dark:text-[#A0AAA2]">
                              (you)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#69736D] dark:text-[#A0AAA2]">
                          {m.email}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {canEditTarget ? (
                          <select
                            value={m.role}
                            onChange={(e) =>
                              handleRoleChange(m.id, e.target.value as WorkspaceRole)
                            }
                            aria-label={`Role for ${m.name}`}
                            className="px-2 py-1 text-xs bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-sm"
                          >
                            {isOwner && <option value="OWNER">OWNER</option>}
                            <option value="ADMIN">ADMIN</option>
                            <option value="MEMBER">MEMBER</option>
                            <option value="VIEWER">VIEWER</option>
                          </select>
                        ) : (
                          <span className="px-2 py-1 text-[11px] font-mono text-[#69736D] dark:text-[#A0AAA2]">
                            {m.role}
                          </span>
                        )}

                        {canEditTarget && !isSelf && (
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(m.id)}
                            className="p-1.5 text-[#A63A3A] dark:text-[#EB827D] hover:bg-[#C44545]/10 rounded-sm cursor-pointer"
                            aria-label={`Remove ${m.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md p-4 space-y-2">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#B76D50] dark:text-[#C47A5D]" aria-hidden="true" />
              <h2 className="text-sm font-semibold">Security &amp; Redaction Policy</h2>
            </div>
            <p className="text-xs text-[#69736D] dark:text-[#A0AAA2] leading-relaxed">
              Every query and mutation is strictly scoped server-side to verified workspace membership. Ingestion keys are hashed with SHA-256 and cannot authenticate user sessions. Prior to persistence, the ingestion pipeline strips bearer tokens, API key patterns, and sensitive keys (passwords, secrets, authorization headers, cookies) up to depth 6. Unstructured free-text PII outside known credential patterns is not guaranteed to be detected.
            </p>
          </section>
        </div>

        {/* Right: Workspace Audit Trail */}
        <section className="xl:col-span-5 border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md p-4 self-start">
          <h2 className="text-sm font-semibold mb-3">Workspace Audit Log</h2>
          {loading ? (
            <SkeletonRows rows={6} />
          ) : activities.length === 0 ? (
            <p className="text-xs text-[#69736D] dark:text-[#A0AAA2]">
              No activity records yet.
            </p>
          ) : (
            <ul className="divide-y divide-[#DDE2DC] dark:divide-[#2B3730]">
              {activities.map((act) => (
                <li key={act.id} className="py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                    <span className="font-medium text-[#202724] dark:text-[#E9EEE9]">
                      {act.actorName} ·{' '}
                      <span className="font-mono text-[11px] text-[#B76D50] dark:text-[#C47A5D]">
                        {act.action}
                      </span>
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-[#69736D] dark:text-[#A0AAA2] shrink-0">
                      {formatRelativeTime(act.createdAt)}
                    </span>
                  </div>
                  <p className="text-[#69736D] dark:text-[#A0AAA2] break-words">
                    {act.detail}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </motion.div>
  );
}
