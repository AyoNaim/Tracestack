import { useState } from 'react';
import { formatNumber } from '../../lib/format';
import type { OccurrenceBucket } from '../../shared/types';

interface EventVolumeChartProps {
  buckets: OccurrenceBucket[];
  height?: number;
  title?: string;
  unitLabel?: string;
}

export function EventVolumeChart({
  buckets,
  height = 180,
  title = 'Event Volume Over Time',
  unitLabel = 'Events per interval',
}: EventVolumeChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (buckets.length === 0) {
    return (
      <div className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-[#202724] dark:text-[#E9EEE9]">{title}</h2>
          <span className="text-xs text-[#69736D] dark:text-[#A0AAA2]">{unitLabel}</span>
        </div>
        <div
          className="flex items-center justify-center text-xs text-[#69736D] dark:text-[#A0AAA2] border border-dashed border-[#DDE2DC] dark:border-[#2B3730] rounded-sm"
          style={{ height }}
        >
          No events recorded in the selected time window.
        </div>
      </div>
    );
  }

  const maxTotal = Math.max(...buckets.map((b) => b.total), 1);
  const svgWidth = 640;
  const padLeft = 36;
  const padRight = 12;
  const padTop = 12;
  const padBottom = 26;
  const chartW = svgWidth - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const slotW = chartW / buckets.length;
  const barW = Math.max(6, Math.min(28, slotW * 0.62));

  const activeBucket = hoveredIdx !== null ? buckets[hoveredIdx] : null;

  return (
    <div className="border border-[#DDE2DC] dark:border-[#2B3730] bg-[#FFFFFF] dark:bg-[#171F1B] rounded-md p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-semibold text-[#202724] dark:text-[#E9EEE9]">{title}</h2>
          <span className="text-xs text-[#69736D] dark:text-[#A0AAA2]">{unitLabel}</span>
        </div>
        <div className="flex items-center gap-4 text-xs text-[#69736D] dark:text-[#A0AAA2] tabular-nums">
          {activeBucket ? (
            <span className="font-mono text-[#202724] dark:text-[#E9EEE9]">
              {activeBucket.label}: {formatNumber(activeBucket.total)} total ({formatNumber(activeBucket.errors)} errors)
            </span>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#69736D]/35 dark:bg-[#A0AAA2]/35" aria-hidden="true" />
                All events
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#B76D50] dark:bg-[#C47A5D]" aria-hidden="true" />
                Error / Fatal
              </span>
            </>
          )}
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${svgWidth} ${height}`}
          className="w-full h-auto min-w-[360px]"
          role="img"
          aria-label={`${title}: ${buckets.length} time intervals`}
        >
          {/* Horizontal grid lines */}
          {[0, 0.5, 1].map((ratio) => {
            const y = padTop + chartH * (1 - ratio);
            const val = Math.round(maxTotal * ratio);
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={svgWidth - padRight}
                  y2={y}
                  stroke="currentColor"
                  className="text-[#DDE2DC] dark:text-[#2B3730]"
                  strokeDasharray={ratio === 0 ? undefined : '2 3'}
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-[#69736D] dark:fill-[#A0AAA2] text-[10px] font-mono tabular-nums"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {buckets.map((bucket, idx) => {
            const xCenter = padLeft + slotW * idx + slotW / 2;
            const x = xCenter - barW / 2;
            const totalH = (bucket.total / maxTotal) * chartH;
            const errorH = (bucket.errors / maxTotal) * chartH;
            const yTotal = padTop + chartH - totalH;
            const yError = padTop + chartH - errorH;
            const isHovered = hoveredIdx === idx;

            const showLabel =
              buckets.length <= 8 ||
              idx === 0 ||
              idx === buckets.length - 1 ||
              idx % Math.ceil(buckets.length / 6) === 0;

            return (
              <g
                key={bucket.bucketStart}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={padLeft + slotW * idx}
                  y={padTop}
                  width={slotW}
                  height={chartH}
                  fill="transparent"
                />
                <rect
                  x={x}
                  y={yTotal}
                  width={barW}
                  height={Math.max(2, totalH)}
                  rx={1.5}
                  className={
                    isHovered
                      ? 'fill-[#69736D]/60 dark:fill-[#A0AAA2]/60'
                      : 'fill-[#69736D]/30 dark:fill-[#A0AAA2]/30'
                  }
                />
                {bucket.errors > 0 && (
                  <rect
                    x={x}
                    y={yError}
                    width={barW}
                    height={Math.max(2, errorH)}
                    rx={1.5}
                    className={
                      isHovered
                        ? 'fill-[#9F5B40] dark:fill-[#D48B6E]'
                        : 'fill-[#B76D50] dark:fill-[#C47A5D]'
                    }
                  />
                )}
                {showLabel && (
                  <text
                    x={xCenter}
                    y={height - 6}
                    textAnchor="middle"
                    className="fill-[#69736D] dark:fill-[#A0AAA2] text-[10px] font-mono tabular-nums"
                  >
                    {bucket.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
