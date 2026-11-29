import React, { useState } from 'react';
import { ArrowRight, Lock, Moon, Sun, Terminal } from 'lucide-react';
import { motion } from 'motion/react';
import { useAuth } from '../../context/AuthContext';
import { ApiClientError } from '../../lib/api';

export function AuthScreen() {
  const { signIn, signUp, signInDemo, theme, toggleTheme } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'signin') {
        await signIn(email, password);
      } else {
        await signUp({
          name,
          email,
          password,
          workspaceName: workspaceName.trim() || undefined,
        });
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to reach authentication service.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemo = async () => {
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await signInDemo();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to open demo workspace.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F5F1] dark:bg-[#111714] text-[#202724] dark:text-[#E9EEE9] flex flex-col">
      <header className="px-6 py-4 flex items-center justify-between border-b border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B]">
        <div className="flex items-center gap-2.5">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="text-[#B76D50] dark:text-[#C47A5D]"
          >
            <rect x="2" y="3" width="20" height="4" rx="1" fill="currentColor" />
            <rect x="2" y="10" width="14" height="4" rx="1" fill="currentColor" fillOpacity="0.72" />
            <rect x="2" y="17" width="9" height="4" rx="1" fill="currentColor" fillOpacity="0.45" />
          </svg>
          <span className="text-base font-semibold tracking-tight">TraceStack</span>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          className="p-2 rounded-md border border-[#DDE2DC] dark:border-[#2B3730] text-[#69736D] dark:text-[#A0AAA2] hover:text-[#202724] dark:hover:text-[#E9EEE9] cursor-pointer"
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md overflow-hidden"
        >
          {/* Left Technical Context */}
          <div className="lg:col-span-5 p-6 sm:p-8 bg-[#ECEEEA]/65 dark:bg-[#1E2823]/75 border-b lg:border-b-0 lg:border-r border-[#DDE2DC] dark:border-[#2B3730] flex flex-col justify-between gap-6">
            <div>
              <p className="text-xs font-medium text-[#B76D50] dark:text-[#C47A5D] mb-2">
                Developer-First Observability
              </p>
              <h1 className="text-2xl font-semibold tracking-tight text-balance mb-3">
                From production signal to verified fix.
              </h1>
              <p className="text-xs text-[#69736D] dark:text-[#A0AAA2] leading-relaxed">
                Ingest structured error events over HTTPS, group occurrences deterministically with SHA-256 fingerprinting, inspect stack frames, and document root causes in one focused workspace.
              </p>

              <ul className="mt-6 space-y-2.5 text-xs text-[#202724] dark:text-[#E9EEE9]">
                <li className="flex items-start gap-2">
                  <Terminal className="w-3.5 h-3.5 mt-0.5 text-[#B76D50] dark:text-[#C47A5D] shrink-0" aria-hidden="true" />
                  <span>Workspace-isolated projects with SHA-256 hashed API ingestion keys</span>
                </li>
                <li className="flex items-start gap-2">
                  <Lock className="w-3.5 h-3.5 mt-0.5 text-[#B76D50] dark:text-[#C47A5D] shrink-0" aria-hidden="true" />
                  <span>Automatic credential redaction boundary before persistence</span>
                </li>
              </ul>
            </div>

            <div className="pt-4 border-t border-[#DDE2DC] dark:border-[#2B3730]">
              <p className="text-xs text-[#69736D] dark:text-[#A0AAA2] mb-2.5">
                Inspect pre-seeded workspaces (Acme Core Platform &amp; Northstar Commerce) with real SQLite persistence:
              </p>
              <button
                type="button"
                onClick={handleDemo}
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-[#202724] dark:text-[#E9EEE9] bg-[#FFFFFF] dark:bg-[#171F1B] border border-[#DDE2DC] dark:border-[#2B3730] hover:border-[#B76D50] dark:hover:border-[#C47A5D] rounded-md transition-colors cursor-pointer disabled:opacity-50"
              >
                <span>Open Demo Workspace (Alex Rivera)</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Right Form */}
          <div className="lg:col-span-7 p-6 sm:p-8">
            <div className="flex items-center gap-1 p-1 bg-[#ECEEEA] dark:bg-[#1E2823] rounded-md mb-6 w-fit">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                }}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'signin'
                    ? 'bg-[#FFFFFF] dark:bg-[#171F1B] text-[#202724] dark:text-[#E9EEE9] shadow-xs'
                    : 'text-[#69736D] dark:text-[#A0AAA2] hover:text-[#202724] dark:hover:text-[#E9EEE9]'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                }}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'signup'
                    ? 'bg-[#FFFFFF] dark:bg-[#171F1B] text-[#202724] dark:text-[#E9EEE9] shadow-xs'
                    : 'text-[#69736D] dark:text-[#A0AAA2] hover:text-[#202724] dark:hover:text-[#E9EEE9]'
                }`}
              >
                Create account
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 px-3.5 py-2.5 text-xs text-[#8F2424] dark:text-[#F28B82] bg-[#B83B3B]/10 dark:bg-[#E06C6C]/15 border border-[#B83B3B]/30 dark:border-[#E06C6C]/30 rounded-md"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-xs font-medium text-[#202724] dark:text-[#E9EEE9] mb-1.5"
                  >
                    Full name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Jordan Lee"
                    className="w-full px-3 py-2 text-sm bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md text-[#202724] dark:text-[#E9EEE9]"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-[#202724] dark:text-[#E9EEE9] mb-1.5"
                >
                  Work email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="engineer@company.dev"
                  className="w-full px-3 py-2 text-sm bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md text-[#202724] dark:text-[#E9EEE9]"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-[#202724] dark:text-[#E9EEE9] mb-1.5"
                >
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={mode === 'signup' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'Minimum 8 characters' : 'Enter your password'}
                  className="w-full px-3 py-2 text-sm bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md text-[#202724] dark:text-[#E9EEE9]"
                />
              </div>

              {mode === 'signup' && (
                <div>
                  <label
                    htmlFor="auth-workspace"
                    className="block text-xs font-medium text-[#202724] dark:text-[#E9EEE9] mb-1.5"
                  >
                    Initial workspace name <span className="text-[#69736D] dark:text-[#A0AAA2]">(optional)</span>
                  </label>
                  <input
                    id="auth-workspace"
                    type="text"
                    value={workspaceName}
                    onChange={(e) => setWorkspaceName(e.target.value)}
                    placeholder="Core Engineering"
                    className="w-full px-3 py-2 text-sm bg-[#F5F5F1] dark:bg-[#111714] border border-[#DDE2DC] dark:border-[#2B3730] rounded-md text-[#202724] dark:text-[#E9EEE9]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full px-4 py-2.5 text-xs font-semibold text-white bg-[#B76D50] hover:bg-[#9F5B40] dark:bg-[#C47A5D] dark:hover:bg-[#D48B6E] rounded-md transition-colors cursor-pointer disabled:opacity-50"
              >
                {submitting
                  ? 'Authenticating...'
                  : mode === 'signin'
                    ? 'Sign in to TraceStack'
                    : 'Create account & workspace'}
              </button>
            </form>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
