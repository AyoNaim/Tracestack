import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { TimeRange, UserDto, WorkspaceDto } from '../shared/types';

export type ThemeMode = 'light' | 'dark';

interface AuthContextValue {
  token: string | null;
  user: UserDto | null;
  workspaces: WorkspaceDto[];
  activeWorkspace: WorkspaceDto | null;
  selectedProjectId: string;
  timeRange: TimeRange;
  theme: ThemeMode;
  setSelectedProjectId: (id: string) => void;
  setTimeRange: (range: TimeRange) => void;
  setActiveWorkspaceId: (id: string) => void;
  toggleTheme: () => void;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (input: {
    name: string;
    email: string;
    password: string;
    workspaceName?: string;
  }) => Promise<void>;
  signInDemo: () => Promise<void>;
  signOut: () => void;
  refreshWorkspaces: (selectId?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  const stored = window.localStorage.getItem('tracestack_theme');
  if (stored === 'dark' || stored === 'light') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Session token kept strictly in React memory (never persisted in localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserDto | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceDto[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceIdState] = useState<string>('');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [timeRange, setTimeRange] = useState<TimeRange>('7d');
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem('tracestack_theme', theme);
    } catch {
      // Ignore storage failures
    }
  }, [theme]);

  const applySession = useCallback(
    (session: { token: string; user: UserDto; workspaces: WorkspaceDto[] }) => {
      setToken(session.token);
      setUser(session.user);
      setWorkspaces(session.workspaces);
      setActiveWorkspaceIdState(session.workspaces[0]?.id ?? '');
      setSelectedProjectId('');
    },
    []
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      const session = await api.signIn({ email, password });
      applySession(session);
    },
    [applySession]
  );

  const signUp = useCallback(
    async (input: {
      name: string;
      email: string;
      password: string;
      workspaceName?: string;
    }) => {
      const session = await api.signUp(input);
      applySession(session);
    },
    [applySession]
  );

  const signInDemo = useCallback(async () => {
    const session = await api.signInDemo();
    applySession(session);
  }, [applySession]);

  const signOut = useCallback(() => {
    setToken(null);
    setUser(null);
    setWorkspaces([]);
    setActiveWorkspaceIdState('');
    setSelectedProjectId('');
  }, []);

  const refreshWorkspaces = useCallback(
    async (selectId?: string) => {
      if (!token) return;
      const res = await api.listWorkspaces(token);
      setWorkspaces(res.workspaces);
      if (selectId) {
        setActiveWorkspaceIdState(selectId);
        setSelectedProjectId('');
      } else if (!res.workspaces.some((w) => w.id === activeWorkspaceId)) {
        setActiveWorkspaceIdState(res.workspaces[0]?.id ?? '');
        setSelectedProjectId('');
      }
    },
    [token, activeWorkspaceId]
  );

  const setActiveWorkspaceId = useCallback((id: string) => {
    setActiveWorkspaceIdState(id);
    setSelectedProjectId('');
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0] ?? null;

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        workspaces,
        activeWorkspace,
        selectedProjectId,
        timeRange,
        theme,
        setSelectedProjectId,
        setTimeRange,
        setActiveWorkspaceId,
        toggleTheme,
        signIn,
        signUp,
        signInDemo,
        signOut,
        refreshWorkspaces,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
