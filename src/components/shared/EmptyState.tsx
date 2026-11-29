import type { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6 border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md">
      <div className="w-10 h-10 flex items-center justify-center rounded-md bg-[#ECEEEA] dark:bg-[#1E2823] text-[#69736D] dark:text-[#A0AAA2] mb-3">
        <Icon className="w-5 h-5" aria-hidden="true" />
      </div>
      <h3 className="text-sm font-semibold text-[#202724] dark:text-[#E9EEE9] mb-1">
        {title}
      </h3>
      <p className="text-xs text-[#69736D] dark:text-[#A0AAA2] max-w-md leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 px-4 py-2 text-xs font-medium text-white bg-[#B76D50] hover:bg-[#9F5B40] dark:bg-[#C47A5D] dark:hover:bg-[#D48B6E] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
