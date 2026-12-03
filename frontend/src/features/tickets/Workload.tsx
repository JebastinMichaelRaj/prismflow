import { AvailabilityBadge } from '../../components/ui/Badges';
import { Avatar, ProgressBar } from '../../components/ui/Misc';
import type { WorkloadRow } from '../../types';

export function WorkloadList({ rows, empty }: { rows: WorkloadRow[]; empty?: string }) {
  if (!rows.length) return <p className="py-6 text-center text-xs text-muted">{empty ?? 'No team members yet.'}</p>;
  return (
    <ul className="space-y-4">
      {rows.map((r) => (
        <li key={r.userId}>
          <div className="mb-1.5 flex items-center gap-2.5">
            <Avatar name={r.name} color={r.avatarColor} size={28} />
            <div className="min-w-0 flex-1 leading-tight"><p className="truncate text-[13px] font-medium">{r.name}</p><p className="truncate text-[11px] text-muted">{r.title}</p></div>
            <AvailabilityBadge value={r.availability} />
            <span className="w-14 text-right text-xs font-semibold tabular-nums">{r.active}/{r.maxCapacity}</span>
          </div>
          <ProgressBar value={r.workloadPercent} label={`${r.name} workload`} />
          <p className="mt-1 text-[11px] text-muted">{r.workloadPercent}% loaded · {r.availableCapacity} free · {r.completed} completed</p>
        </li>
      ))}
    </ul>
  );
}
