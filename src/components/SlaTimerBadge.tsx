import { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';
import { computeSlaInfo, formatMmSs, SLA_STATUS_LABELS, type SlaStatus } from '../types/food';

interface SlaTimerBadgeProps {
  startedAtMs: number;
  prepMinutes: number;
  completedAtMs?: number;
  slaStatus?: SlaStatus;
  compact?: boolean;
}

export function SlaTimerBadge({
  startedAtMs,
  prepMinutes,
  completedAtMs,
  slaStatus,
  compact = false,
}: SlaTimerBadgeProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (completedAtMs) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [completedAtMs]);

  const info = computeSlaInfo({
    startedAtMs,
    prepMinutes,
    completedAtMs,
    nowMs,
  });

  const resolvedStatus = completedAtMs && slaStatus ? slaStatus : info.status;

  const colorClass =
    resolvedStatus === 'on_time'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
      : resolvedStatus === 'late_5'
        ? 'bg-amber-50 border-amber-300 text-amber-800'
        : 'bg-red-50 border-red-300 text-red-700';

  const text = completedAtMs
    ? SLA_STATUS_LABELS[resolvedStatus]
    : info.overdueMs <= 0
      ? `Qoldi ${formatMmSs(info.remainingMs)}`
      : resolvedStatus === 'late_5'
        ? `+${formatMmSs(info.overdueMs)} kechikdi (≤5 daq)`
        : `+${formatMmSs(info.overdueMs)} kechikdi (5+ daq)`;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border font-mono-num font-bold whitespace-nowrap ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      } ${colorClass}`}
      title={`Me’yor: ${prepMinutes} daqiqa`}
    >
      <Timer className={compact ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
      <span>{text}</span>
    </span>
  );
}
