import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

interface MetadataInspectorProps {
  title: string;
  data: Record<string, unknown>;
}

function renderValue(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

export function MetadataInspector({ title, data }: MetadataInspectorProps) {
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const entries = Object.entries(data);

  if (entries.length === 0) {
    return (
      <div className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md px-3.5 py-2.5 flex items-center justify-between text-xs">
        <span className="font-semibold text-[#202724] dark:text-[#E9EEE9]">{title}</span>
        <span className="text-[#69736D] dark:text-[#A0AAA2]">None</span>
      </div>
    );
  }

  return (
    <div className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md overflow-hidden">
      <div className="px-3.5 py-2 bg-[#ECEEEA]/60 dark:bg-[#1E2823]/70 border-b border-[#DDE2DC] dark:border-[#2B3730] flex items-center justify-between">
        <h3 className="text-xs font-semibold text-[#202724] dark:text-[#E9EEE9]">{title}</h3>
        <span className="text-[11px] text-[#69736D] dark:text-[#A0AAA2] tabular-nums">
          {entries.length} key{entries.length === 1 ? '' : 's'}
        </span>
      </div>
      <dl className="divide-y divide-[#DDE2DC] dark:divide-[#2B3730]">
        {entries.map(([key, value]) => {
          const isComplex = typeof value === 'object' && value !== null;
          const isExpanded = !!expandedKeys[key];
          const strVal = renderValue(value);
          const isLong = strVal.length > 96 || isComplex;
          const isRedacted = strVal === '[REDACTED]';

          return (
            <div key={key} className="px-3.5 py-2 text-xs">
              <div className="flex items-start justify-between gap-3">
                <dt className="font-mono text-[#69736D] dark:text-[#A0AAA2] shrink-0">
                  {key}
                </dt>
                <dd className="font-mono text-right break-all min-w-0">
                  {isLong ? (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }))
                      }
                      className="inline-flex items-center gap-1 text-[#B76D50] dark:text-[#C47A5D] hover:underline cursor-pointer"
                    >
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {isExpanded ? 'Collapse' : `${strVal.slice(0, 48)}…`}
                    </button>
                  ) : (
                    <span
                      className={
                        isRedacted
                          ? 'px-1.5 py-0.5 rounded-xs bg-[#B7791F]/12 text-[#8A5A10] dark:text-[#E5B567]'
                          : 'text-[#202724] dark:text-[#E9EEE9]'
                      }
                    >
                      {strVal}
                    </span>
                  )}
                </dd>
              </div>
              {isLong && isExpanded && (
                <pre className="mt-2 p-2.5 rounded-sm bg-[#ECEEEA]/60 dark:bg-[#111714] text-[11px] font-mono text-[#202724] dark:text-[#E9EEE9] overflow-x-auto whitespace-pre-wrap break-words">
                  {isComplex ? JSON.stringify(value, null, 2) : strVal}
                </pre>
              )}
            </div>
          );
        })}
      </dl>
    </div>
  );
}
