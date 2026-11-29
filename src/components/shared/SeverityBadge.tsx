import { AlertOctagon, AlertTriangle, Info, OctagonX } from 'lucide-react';
import { SEVERITY_META } from '../../lib/format';
import type { EventSeverity } from '../../shared/types';

export function SeverityBadge({ severity }: { severity: EventSeverity }) {
  const meta = SEVERITY_META[severity];
  const Icon =
    severity === 'fatal'
      ? OctagonX
      : severity === 'error'
        ? AlertOctagon
        : severity === 'warning'
          ? AlertTriangle
          : Info;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium border rounded-sm whitespace-nowrap shrink-0 ${meta.bgClass} ${meta.textClass} ${meta.borderClass}`}
    >
      <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}
