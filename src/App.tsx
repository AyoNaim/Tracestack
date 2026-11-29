import { useCallback, useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { AppShell, type NavSection } from './components/layout/AppShell';
import { EventDetailDrawer } from './components/shared/EventDetailDrawer';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthScreen } from './features/auth/AuthScreen';
import { OverviewView } from './features/dashboard/OverviewView';
import { EventsView } from './features/events/EventsView';
import { IssueDetailView } from './features/issues/IssueDetailView';
import { IssuesView } from './features/issues/IssuesView';
import { ProjectsView } from './features/projects/ProjectsView';
import { SettingsView } from './features/settings/SettingsView';
import { api } from './lib/api';
import type { LogEventDto, ProjectDto } from './shared/types';

function AuthenticatedWorkspace() {
  const { token, activeWorkspace } = useAuth();
  const [section, setSection] = useState<NavSection>('overview');
  const [activeIssueId, setActiveIssueId] = useState<string | null>(null);
  const [inspectedEvent, setInspectedEvent] = useState<LogEventDto | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [projects, setProjects] = useState<ProjectDto[]>([]);

  const loadProjects = useCallback(async () => {
    if (!token || !activeWorkspace) return;
    try {
      const res = await api.listProjects(token, activeWorkspace.id);
      setProjects(res.projects);
    } catch {
      setProjects([]);
    }
  }, [token, activeWorkspace]);

  useEffect(() => {
    setActiveIssueId(null);
    setInspectedEvent(null);
    setSearchQuery('');
    loadProjects();
  }, [activeWorkspace?.id, loadProjects]);

  const handleNavigate = (next: NavSection) => {
    setSection(next);
    setActiveIssueId(null);
  };

  const handleOpenIssue = (issueId: string) => {
    setSection('issues');
    setActiveIssueId(issueId);
  };

  const breadcrumb = (() => {
    const wsName = activeWorkspace?.name ?? 'Workspace';
    if (section === 'issues' && activeIssueId) {
      return `${wsName} / Issues / Investigation`;
    }
    const labelMap: Record<NavSection, string> = {
      overview: 'Overview',
      issues: 'Issues',
      events: 'Events',
      projects: 'Projects & Credentials',
      settings: 'Settings',
    };
    return `${wsName} / ${labelMap[section]}`;
  })();

  const showSearchAndRange =
    section === 'overview' || (section === 'issues' && !activeIssueId) || section === 'events';

  return (
    <>
      <AppShell
        activeSection={section}
        onNavigate={handleNavigate}
        breadcrumb={breadcrumb}
        projects={projects}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        showSearchAndRange={showSearchAndRange}
      >
        {section === 'overview' && (
          <OverviewView
            onOpenIssue={handleOpenIssue}
            onInspectEvent={setInspectedEvent}
            onNavigate={handleNavigate}
          />
        )}

        {section === 'issues' && !activeIssueId && (
          <IssuesView searchQuery={searchQuery} onOpenIssue={handleOpenIssue} />
        )}

        {section === 'issues' && activeIssueId && (
          <IssueDetailView
            issueId={activeIssueId}
            onBack={() => setActiveIssueId(null)}
          />
        )}

        {section === 'events' && (
          <EventsView
            searchQuery={searchQuery}
            onInspectEvent={setInspectedEvent}
            onOpenIssue={handleOpenIssue}
          />
        )}

        {section === 'projects' && (
          <ProjectsView
            projects={projects}
            onProjectsChanged={loadProjects}
            onOpenIssue={handleOpenIssue}
          />
        )}

        {section === 'settings' && <SettingsView />}
      </AppShell>

      <EventDetailDrawer
        event={inspectedEvent}
        onClose={() => setInspectedEvent(null)}
        onOpenIssue={handleOpenIssue}
      />
    </>
  );
}

function TraceStackRoot() {
  const { token, user } = useAuth();
  if (!token || !user) {
    return <AuthScreen />;
  }
  return <AuthenticatedWorkspace />;
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AuthProvider>
        <TraceStackRoot />
      </AuthProvider>
    </MotionConfig>
  );
}
