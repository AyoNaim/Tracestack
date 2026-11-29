import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ChevronsUpDown,
  FolderGit2,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../../context/AuthContext';
import { api, ApiClientError } from '../../lib/api';
import type { ProjectDto, TimeRange } from '../../shared/types';

export type NavSection = 'overview' | 'issues' | 'events' | 'projects' | 'settings';

interface AppShellProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  breadcrumb: string;
  projects: ProjectDto[];
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  showSearchAndRange?: boolean;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'issues', label: 'Issues', icon: AlertCircle },
  { id: 'events', label: 'Events', icon: Activity },
  { id: 'projects', label: 'Projects', icon: FolderGit2 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const TIME_RANGES: Array<{ value: TimeRange; label: string }> = [
  { value: '1h', label: '1h' },
  { value: '24h', label: '24h' },
  { value: '7d', label: '7d' },
  { value: '30d', label: '30d' },
  { value: 'all', label: 'All' },
];

export function AppShell({
  activeSection,
  onNavigate,
  breadcrumb,
  projects,
  searchQuery = '',
  onSearchChange,
  showSearchAndRange = true,
  children,
}: AppShellProps) {
  const {
    token,
    user,
    workspaces,
    activeWorkspace,
    selectedProjectId,
    setSelectedProjectId,
    timeRange,
    setTimeRange,
    setActiveWorkspaceId,
    theme,
    toggleTheme,
    signOut,
    refreshWorkspaces,
  } = useAuth();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState('');
  const [wsError, setWsError] = useState<string | null>(null);
  const [creatingWs, setCreatingWs] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        if (searchInputRef.current) {
          e.preventDefault();
          searchInputRef.current.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || creatingWs) return;
    setWsError(null);
    setCreatingWs(true);
    try {
      const res = await api.createWorkspace(token, newWorkspaceName);
      await refreshWorkspaces(res.workspace.id);
      setNewWorkspaceName('');
      setCreateModalOpen(false);
    } catch (err) {
      setWsError(
        err instanceof ApiClientError ? err.message : 'Failed to create workspace.'
      );
    } finally {
      setCreatingWs(false);
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#FFFFFF] dark:bg-[#171F1B] border-r border-[#DDE2DC] dark:border-[#2B3730]">
      {/* Brand Header */}
      <div className="px-4 h-13 flex items-center justify-between border-b border-[#DDE2DC] dark:border-[#2B3730] shrink-0">
        <div className="flex items-center gap-2.5">
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="text-[#B76D50] dark:text-[#C47A5D] shrink-0"
          >
            <rect x="2" y="3" width="20" height="4" rx="1" fill="currentColor" />
            <rect x="2" y="10" width="14" height="4" rx="1" fill="currentColor" fillOpacity="0.72" />
            <rect x="2" y="17" width="9" height="4" rx="1" fill="currentColor" fillOpacity="0.45" />
          </svg>
          <span className="text-sm font-semibold tracking-tight text-[#202724] dark:text-[#E9EEE9] whitespace-nowrap">
            TraceStack
          </span>
        </div>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-[#69736D] dark:text-[#A0AAA2] hover:text-[#202724] dark:hover:text-[#E9EEE9] cursor-pointer"
          aria-label="Close navigation drawer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Workspace Selector */}
      <div className="p-3 border-b border-[#DDE2DC] dark:border-[#2B3730] relative">
        <button
          type="button"
          onClick={() => setWorkspaceMenuOpen((o) => !o)}
          className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left rounded-md bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] hover:border-[#B76D50] dark:hover:border-[#C47A5D] transition-colors cursor-pointer"
          aria-expanded={workspaceMenuOpen}
          aria-label="Switch workspace"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#202724] dark:text-[#E9EEE9] truncate">
              {activeWorkspace?.name ?? 'Select workspace'}
            </div>
            <div className="text-[11px] text-[#69736D] dark:text-[#A0AAA2] truncate">
              Role: {activeWorkspace?.role ?? '—'}
            </div>
          </div>
          <ChevronsUpDown className="w-3.5 h-3.5 text-[#69736D] dark:text-[#A0AAA2] shrink-0" aria-hidden="true" />
        </button>

        <AnimatePresence>
          {workspaceMenuOpen && (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14 }}
              className="absolute left-3 right-3 top-[66px] z-30 bg-[#FFFFFF] dark:bg-[#171F1B] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md shadow-md py-1"
            >
              <div className="px-2.5 py-1 text-[11px] font-medium text-[#69736D] dark:text-[#A0AAA2]">
                Workspaces
              </div>
              {workspaces.map((ws) => (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => {
                    setActiveWorkspaceId(ws.id);
                    setWorkspaceMenuOpen(false);
                  }}
                  className={`w-full px-2.5 py-1.5 text-left text-xs flex items-center justify-between gap-2 hover:bg-[#ECEEEA] dark:hover:bg-[#1E2823] cursor-pointer ${
                    ws.id === activeWorkspace?.id
                      ? 'font-semibold text-[#B76D50] dark:text-[#C47A5D]'
                      : 'text-[#202724] dark:text-[#E9EEE9]'
                  }`}
                >
                  <span className="truncate">{ws.name}</span>
                  <span className="text-[11px] text-[#69736D] dark:text-[#A0AAA2] shrink-0">
                    {ws.role}
                  </span>
                </button>
              ))}
              <div className="border-t border-[#DDE2DC] dark:border-[#2B3730] mt-1 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setWorkspaceMenuOpen(false);
                    setCreateModalOpen(true);
                  }}
                  className="w-full px-2.5 py-1.5 text-left text-xs font-medium text-[#B76D50] dark:text-[#C47A5D] hover:bg-[#ECEEEA] dark:hover:bg-[#1E2823] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  New workspace
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Primary Navigation */}
      <nav className="flex-1 px-2.5 py-3 space-y-0.5" aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                setMobileMenuOpen(false);
              }}
              className={`relative w-full px-3 py-2 rounded-md text-xs font-medium flex items-center gap-2.5 transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'text-[#202724] dark:text-[#E9EEE9] bg-[#ECEEEA] dark:bg-[#1E2823]'
                  : 'text-[#69736D] dark:text-[#A0AAA2] hover:text-[#202724] dark:hover:text-[#E9EEE9] hover:bg-[#ECEEEA]/60 dark:hover:bg-[#1E2823]/60'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="nav-active-indicator"
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[#B76D50] dark:bg-[#C47A5D]"
                  aria-hidden="true"
                />
              )}
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive ? 'text-[#B76D50] dark:text-[#C47A5D]' : ''
                }`}
                aria-hidden="true"
              />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* User & Session Footer */}
      <div className="p-3 border-t border-[#DDE2DC] dark:border-[#2B3730] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-medium text-[#202724] dark:text-[#E9EEE9] truncate">
            {user?.name}
          </div>
          <div className="text-[11px] text-[#69736D] dark:text-[#A0AAA2] truncate">
            {user?.email}
          </div>
        </div>
        <button
          type="button"
          onClick={signOut}
          title="Sign out"
          aria-label="Sign out"
          className="p-2 rounded-md text-[#69736D] dark:text-[#A0AAA2] hover:text-[#202724] dark:hover:text-[#E9EEE9] hover:bg-[#ECEEEA] dark:hover:bg-[#1E2823] transition-colors cursor-pointer shrink-0"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F5F5F1] dark:bg-[#111714] text-[#202724] dark:text-[#E9EEE9] flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:bg-[#B76D50] focus:text-white focus:text-xs focus:rounded-md"
      >
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[240px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/45"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-[260px] max-w-[80vw] h-full"
            >
              {sidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (Compact 3-zone header) */}
        <header className="sticky top-0 z-20 h-13 px-4 sm:px-6 bg-[#FFFFFF]/95 dark:bg-[#171F1B]/95 backdrop-blur-xs border-b border-[#DDE2DC] dark:border-[#2B3730] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-1 text-[#69736D] dark:text-[#A0AAA2] hover:text-[#202724] dark:hover:text-[#E9EEE9] cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-xs sm:text-sm font-semibold text-[#202724] dark:text-[#E9EEE9] truncate">
              {breadcrumb}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {showSearchAndRange && onSearchChange && (
              <div className="hidden md:flex items-center relative">
                <Search
                  className="w-3.5 h-3.5 text-[#69736D] dark:text-[#A0AAA2] absolute left-2.5 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Search ( / )"
                  aria-label="Search issues or events"
                  className="w-48 lg:w-56 pl-8 pr-2.5 py-1.5 text-xs bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md text-[#202724] dark:text-[#E9EEE9]"
                />
              </div>
            )}

            {showSearchAndRange && projects.length > 0 && (
              <select
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                aria-label="Filter by project"
                className="hidden sm:block px-2.5 py-1.5 text-xs bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md text-[#202724] dark:text-[#E9EEE9] max-w-[160px]"
              >
                <option value="">All projects</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.environment})
                  </option>
                ))}
              </select>
            )}

            {showSearchAndRange && (
              <div
                className="hidden sm:flex items-center p-0.5 bg-[#ECEEEA] dark:bg-[#1E2823] rounded-md"
                role="group"
                aria-label="Time range"
              >
                {TIME_RANGES.map((tr) => (
                  <button
                    key={tr.value}
                    type="button"
                    onClick={() => setTimeRange(tr.value)}
                    className={`px-2 py-1 text-[11px] font-mono rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                      timeRange === tr.value
                        ? 'bg-[#FFFFFF] dark:bg-[#171F1B] text-[#202724] dark:text-[#E9EEE9] font-semibold shadow-2xs'
                        : 'text-[#69736D] dark:text-[#A0AAA2] hover:text-[#202724] dark:hover:text-[#E9EEE9]'
                    }`}
                  >
                    {tr.label}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-md border border-[#DDE2DC] dark:border-[#2B3730] text-[#69736D] dark:text-[#A0AAA2] hover:text-[#202724] dark:hover:text-[#E9EEE9] cursor-pointer"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main id="main-content" className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Create Workspace Modal */}
      <AnimatePresence>
        {createModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-ws-title"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCreateModalOpen(false)}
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
                <h2 id="new-ws-title" className="text-sm font-semibold">
                  Create Workspace
                </h2>
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="p-1 text-[#69736D] hover:text-[#202724] dark:hover:text-[#E9EEE9] cursor-pointer"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {wsError && (
                <div className="mb-3 px-3 py-2 text-xs text-[#8F2424] dark:text-[#F28B82] bg-[#B83B3B]/10 rounded-md">
                  {wsError}
                </div>
              )}

              <form onSubmit={handleCreateWorkspace} className="space-y-4">
                <div>
                  <label
                    htmlFor="new-ws-name"
                    className="block text-xs font-medium mb-1.5"
                  >
                    Workspace name
                  </label>
                  <input
                    id="new-ws-name"
                    type="text"
                    required
                    minLength={2}
                    value={newWorkspaceName}
                    onChange={(e) => setNewWorkspaceName(e.target.value)}
                    placeholder="Platform Reliability"
                    className="w-full px-3 py-2 text-sm bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCreateModalOpen(false)}
                    className="px-3.5 py-2 text-xs font-medium border border-[#DDE2DC] dark:border-[#2B3730] rounded-md cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creatingWs}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#B76D50] hover:bg-[#9F5B40] dark:bg-[#C47A5D] dark:hover:bg-[#D48B6E] rounded-md cursor-pointer disabled:opacity-50"
                  >
                    {creatingWs ? 'Creating...' : 'Create workspace'}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
