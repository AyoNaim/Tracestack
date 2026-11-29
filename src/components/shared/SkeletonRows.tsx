export function SkeletonRows({ rows = 6 }: { rows?: number }) {
  return (
    <div
      className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md divide-y divide-[#DDE2DC] dark:divide-[#2B3730]"
      aria-busy="true"
      aria-label="Loading records"
    >
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="h-[42px] px-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <div className="w-14 h-5 rounded-sm bg-[#ECEEEA] dark:bg-[#1E2823] animate-pulse shrink-0" />
            <div className="h-4 w-2/3 max-w-md rounded-sm bg-[#ECEEEA] dark:bg-[#1E2823] animate-pulse" />
          </div>
          <div className="hidden sm:flex items-center gap-4 shrink-0">
            <div className="w-12 h-4 rounded-sm bg-[#ECEEEA] dark:bg-[#1E2823] animate-pulse" />
            <div className="w-16 h-4 rounded-sm bg-[#ECEEEA] dark:bg-[#1E2823] animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  );
}
