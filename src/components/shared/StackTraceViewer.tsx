import { useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { StackFrame } from '../../shared/types';

interface StackTraceViewerProps {
  frames: StackFrame[];
  rawStack: string | null;
}

export function StackTraceViewer({ frames, rawStack }: StackTraceViewerProps) {
  const [showLibraryFrames, setShowLibraryFrames] = useState(false);
  const [showRaw, setShowRaw] = useState(false);
  const [copied, setCopied] = useState(false);

  const hasAppFrames = frames.some((f) => f.inApp);
  const libraryCount = frames.filter((f) => !f.inApp).length;
  const visibleFrames =
    showLibraryFrames || !hasAppFrames ? frames : frames.filter((f) => f.inApp);

  const handleCopy = async () => {
    const text =
      rawStack ||
      frames
        .map(
          (f) =>
            `at ${f.functionName} (${f.filename}${f.line !== null ? `:${f.line}` : ''}${f.column !== null ? `:${f.column}` : ''})`
        )
        .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unsupported
    }
  };

  if (frames.length === 0 && !rawStack) {
    return (
      <div className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#ECEEEA]/60 dark:bg-[#1E2823]/60 rounded-md px-4 py-3 text-xs text-[#69736D] dark:text-[#A0AAA2]">
        No stack trace was attached to this event. Grouping fell back to exception type and normalized message.
      </div>
    );
  }

  return (
    <div className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-[#ECEEEA]/60 dark:bg-[#1E2823]/70 border-b border-[#DDE2DC] dark:border-[#2B3730]">
        <div className="flex items-center gap-3 text-xs">
          <span className="font-semibold text-[#202724] dark:text-[#E9EEE9]">
            Stack Trace
          </span>
          <span className="text-[#69736D] dark:text-[#A0AAA2] tabular-nums">
            {frames.length} frame{frames.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {libraryCount > 0 && hasAppFrames && (
            <button
              type="button"
              onClick={() => setShowLibraryFrames((v) => !v)}
              className="px-2.5 py-1 text-xs font-medium text-[#202724] dark:text-[#E9EEE9] bg-[#FFFFFF] dark:bg-[#171F1B] border border-[#DDE2DC] dark:border-[#2B3730] hover:border-[#B76D50] dark:hover:border-[#C47A5D] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showLibraryFrames
                ? 'Hide vendor frames'
                : `Show ${libraryCount} vendor frame${libraryCount === 1 ? '' : 's'}`}
            </button>
          )}
          {rawStack && (
            <button
              type="button"
              onClick={() => setShowRaw((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#69736D] dark:text-[#A0AAA2] hover:text-[#202724] dark:hover:text-[#E9EEE9] border border-[#DDE2DC] dark:border-[#2B3730] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showRaw ? (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              Raw
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#69736D] dark:text-[#A0AAA2] hover:text-[#202724] dark:hover:text-[#E9EEE9] border border-[#DDE2DC] dark:border-[#2B3730] rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            aria-label="Copy stack trace"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-[#2F7D57] dark:text-[#48A878]" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      {visibleFrames.length > 0 && (
        <ol className="divide-y divide-[#DDE2DC] dark:divide-[#2B3730]">
          {visibleFrames.map((frame, index) => (
            <li
              key={`${frame.filename}-${frame.line}-${index}`}
              className={`px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs font-mono ${
                frame.inApp
                  ? 'bg-[#FFFFFF] dark:bg-[#171F1B]'
                  : 'bg-[#ECEEEA]/40 dark:bg-[#111714]/50 text-[#69736D] dark:text-[#A0AAA2]'
              }`}
            >
              <div className="min-w-0 break-all">
                <span
                  className={`font-medium ${
                    frame.inApp
                      ? 'text-[#202724] dark:text-[#E9EEE9]'
                      : 'text-[#69736D] dark:text-[#A0AAA2]'
                  }`}
                >
                  {frame.functionName}
                </span>
                <span className="text-[#69736D] dark:text-[#A0AAA2] mx-1.5">in</span>
                <span
                  className={
                    frame.inApp
                      ? 'text-[#B76D50] dark:text-[#C47A5D]'
                      : 'text-[#69736D] dark:text-[#A0AAA2]'
                  }
                >
                  {frame.filename}
                </span>
                {frame.line !== null && (
                  <span className="text-[#69736D] dark:text-[#A0AAA2] tabular-nums">
                    :{frame.line}
                    {frame.column !== null ? `:${frame.column}` : ''}
                  </span>
                )}
              </div>
              <span className="font-sans text-[11px] uppercase tracking-wider text-[#69736D] dark:text-[#A0AAA2] shrink-0">
                {frame.inApp ? 'Application' : 'Vendor'}
              </span>
            </li>
          ))}
        </ol>
      )}

      <AnimatePresence initial={false}>
        {showRaw && rawStack && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18 }}
            className="border-t border-[#DDE2DC] dark:border-[#2B3730] bg-[#ECEEEA]/70 dark:bg-[#111714] overflow-hidden"
          >
            <pre className="p-3.5 text-xs font-mono text-[#202724] dark:text-[#E9EEE9] overflow-x-auto whitespace-pre-wrap break-words leading-relaxed">
              {rawStack}
            </pre>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
