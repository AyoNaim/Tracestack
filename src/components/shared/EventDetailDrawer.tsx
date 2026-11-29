import { useEffect } from 'react';
import { ArrowUpRight, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { formatUtcTimestamp } from '../../lib/format';
import type { LogEventDto } from '../../shared/types';
import { MetadataInspector } from './MetadataInspector';
import { SeverityBadge } from './SeverityBadge';
import { StackTraceViewer } from './StackTraceViewer';

interface EventDetailDrawerProps {
  event: LogEventDto | null;
  onClose: () => void;
  onOpenIssue?: (issueId: string) => void;
}

export function EventDetailDrawer({
  event,
  onClose,
  onOpenIssue,
}: EventDetailDrawerProps) {
  useEffect(() => {
    if (!event) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [event, onClose]);

  return (
    <AnimatePresence>
      {event && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="event-drawer-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#202724]/35 dark:bg-black/60"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-2xl h-full bg-[#F5F5F1] dark:bg-[#111714] border-l border-[#DDE2DC] dark:border-[#2B3730] flex flex-col overflow-hidden"
          >
            <header className="px-5 py-4 bg-[#FFFFFF] dark:bg-[#171F1B] border-b border-[#DDE2DC] dark:border-[#2B3730] flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  <SeverityBadge severity={event.severity} />
                  <span className="text-xs text-[#69736D] dark:text-[#A0AAA2] font-mono">
                    {event.projectName} · {event.environment}
                  </span>
                </div>
                <h2
                  id="event-drawer-title"
                  className="text-sm font-semibold text-[#202724] dark:text-[#E9EEE9] break-words"
                >
                  {event.exceptionType ? `${event.exceptionType}: ` : ''}
                  {event.message}
                </h2>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="p-2 text-[#69736D] hover:text-[#202724] dark:text-[#A0AAA2] dark:hover:text-[#E9EEE9] rounded-md border border-[#DDE2DC] dark:border-[#2B3730] cursor-pointer shrink-0"
                aria-label="Close event details"
              >
                <X className="w-4 h-4" />
              </button>
            </header>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-[#69736D] dark:text-[#A0AAA2] mb-0.5">Event ID</div>
                  <div className="font-mono text-[#202724] dark:text-[#E9EEE9] break-all">
                    {event.id}
                  </div>
                </div>
                <div>
                  <div className="text-[#69736D] dark:text-[#A0AAA2] mb-0.5">Timestamp</div>
                  <div className="font-mono tabular-nums text-[#202724] dark:text-[#E9EEE9]">
                    {formatUtcTimestamp(event.timestamp)}
                  </div>
                </div>
                <div>
                  <div className="text-[#69736D] dark:text-[#A0AAA2] mb-0.5">Fingerprint</div>
                  <div className="font-mono text-[#202724] dark:text-[#E9EEE9]">
                    {event.fingerprint}
                  </div>
                </div>
                <div>
                  <div className="text-[#69736D] dark:text-[#A0AAA2] mb-0.5">Associated Issue</div>
                  {onOpenIssue ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenIssue(event.errorGroupId);
                      }}
                      className="inline-flex items-center gap-1 text-[#B76D50] dark:text-[#C47A5D] hover:underline font-medium text-left cursor-pointer"
                    >
                      <span className="truncate max-w-[220px]">{event.issueTitle}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </button>
                  ) : (
                    <span className="text-[#202724] dark:text-[#E9EEE9]">{event.issueTitle}</span>
                  )}
                </div>
              </div>

              <StackTraceViewer frames={event.stackFrames} rawStack={event.stackTraceRaw} />
              <MetadataInspector title="Tags" data={event.tags} />
              <MetadataInspector title="Context" data={event.context} />
              <MetadataInspector title="Metadata" data={event.metadata} />
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
