import { Link } from 'react-router-dom';
import { PriorityBadge, SlaBadge, StatusBadge } from '../../components/ui/Badges';
import { EmptyState } from '../../components/ui/Feedback';
import { Person, ProgressBar } from '../../components/ui/Misc';
import type { Ticket } from '../../types';
import { dueIn, timeAgo } from '../../utils/format';

/** Compact list used inside dashboards. */
export function TicketList({ tickets, empty, showAssignee, showProgress, showQa }: { tickets: Ticket[]; empty?: string; showAssignee?: boolean; showProgress?: boolean; showQa?: boolean }) {
  if (!tickets.length) return <EmptyState title={empty ?? 'Nothing here'} />;
  return (
    <ul className="divide-y divide-line">
      {tickets.map((t) => (
        <li key={t.id}>
          <Link to={`/tickets/${t.ticketId}`} className="flex flex-col gap-2 px-4 py-3 transition-colors hover:bg-surface-2/70 sm:flex-row sm:items-center sm:gap-4 sm:px-5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2"><span className="text-xs font-bold text-brand-ink">{t.ticketId}</span><span className="text-[11px] text-muted">{t.category}</span></div>
              <p className="truncate text-[13px] font-medium">{t.title}</p>
              {showQa && t.qaFeedback && <p className="mt-0.5 line-clamp-1 text-[11px] text-bad">QA: {t.qaFeedback.comments}</p>}
              {showProgress && t.progress > 0 && <ProgressBar value={t.progress} tone="brand" className="mt-1.5 max-w-[240px]" label="Progress" />}
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              <StatusBadge status={t.status} /><PriorityBadge priority={t.priority} />
              {showAssignee && t.assignee && <Person user={t.assignee} size={22} sub="" />}
              <span className="flex min-w-[78px] flex-col items-end text-right"><SlaBadge sla={t.sla} /><span className="mt-0.5 text-[11px] text-muted">{['MET', 'BREACHED', 'NA'].includes(t.sla) ? timeAgo(t.lastUpdateAt) : dueIn(t.slaDueAt)}</span></span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
