import { AlertTriangle, Check, Sparkles } from 'lucide-react';
import { AvailabilityBadge } from '../../components/ui/Badges';
import { Avatar, ProgressBar, SkillChips } from '../../components/ui/Misc';
import type { Recommendation } from '../../types';
import { cx } from '../../utils/format';

const BLOCK_TEXT = { UNAVAILABLE: 'Unavailable', AT_CAPACITY: 'At capacity' } as const;

export function MatchPill({ value }: { value: number | null }) {
  if (value === null) return <span className="badge" data-tone="muted">No required skills</span>;
  const tone = value >= 75 ? 'ok' : value >= 40 ? 'warn' : 'bad';
  return <span className="badge" data-tone={tone}>{Math.round(value)}% skill match</span>;
}

export function RecommendationCard({ r, selected, onSelect, actionLabel, currentId, compact }: {
  r: Recommendation; selected?: boolean; onSelect?: () => void; actionLabel?: string; currentId?: string | null; compact?: boolean;
}) {
  const isCurrent = currentId === r.userId;
  return (
    <div
      className={cx('relative flex flex-col rounded-xl border bg-surface p-3.5 text-left transition-colors', selected ? 'border-brand ring-2 ring-brand/25' : 'border-line hover:border-brand/40', !r.eligible && 'bg-surface-2/60')}
      data-testid={`rec-${r.userId}`}
    >
      {r.bestMatch && <span className="absolute -top-2.5 right-3 inline-flex items-center gap-1 rounded-full bg-flow px-2 py-0.5 text-[10px] font-bold tracking-wide text-white dark:text-[#06281c]"><Sparkles className="h-3 w-3" />BEST MATCH</span>}
      <div className="flex items-start gap-3">
        <Avatar name={r.user.name} color={r.user.avatarColor} size={38} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{r.user.name}</p>
          <p className="truncate text-xs text-muted">{r.user.title ?? 'Team member'}</p>
        </div>
        <MatchPill value={r.skillMatch} />
      </div>

      {!compact && <div className="mt-3"><SkillChips skills={r.skills} highlight={r.matchedSkills} /></div>}
      {r.missingSkills.length > 0 && <p className="mt-2 text-[11px] text-muted">Below required level: <span className="text-ink">{r.missingSkills.join(', ')}</span></p>}

      <div className="mt-3">
        <div className="mb-1 flex items-center justify-between text-[11px]">
          <span className="text-muted">Workload</span>
          <span className="font-medium tabular-nums">{r.activeCount} / {r.maxCapacity} active · {r.workloadPercent}%</span>
        </div>
        <ProgressBar value={r.workloadPercent} label={`${r.name} workload`} />
      </div>

      <dl className="mt-3 grid grid-cols-4 gap-1 text-center">
        {[['Assigned', r.totalAssigned], ['Active', r.activeCount], ['Done', r.completedCount], ['Free', r.availableCapacity]].map(([k, v]) => (
          <div key={k as string} className="rounded-lg bg-surface-2 py-1.5"><dd className="text-sm font-semibold tabular-nums">{v}</dd><dt className="text-[10px] text-muted">{k}</dt></div>
        ))}
      </dl>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <AvailabilityBadge value={r.availability} />
        <span className="badge" data-tone="info" title="Composite score from skills, workload, experience and availability">Score {r.score}</span>
        {r.blockers.map((b) => <span key={b} className="badge" data-tone="bad"><AlertTriangle className="h-3 w-3" />{BLOCK_TEXT[b]}</span>)}
      </div>

      {onSelect && (
        <button
          className={cx('btn btn-sm mt-3.5 w-full', isCurrent ? 'btn-secondary' : selected ? 'btn-primary' : 'btn-secondary')}
          onClick={onSelect} disabled={isCurrent} aria-pressed={selected}
        >
          {isCurrent ? <><Check className="h-3.5 w-3.5" />Currently assigned</> : selected ? <><Check className="h-3.5 w-3.5" />Selected</> : (actionLabel ?? 'Select')}
        </button>
      )}
    </div>
  );
}
