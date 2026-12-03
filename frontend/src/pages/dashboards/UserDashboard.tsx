import { CheckCircle2, FlaskConical, Hammer, Inbox, Plus, Star, Ticket as TicketIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ErrorState, PageLoader } from '../../components/ui/Feedback';
import { PageHeader, Section, StatCard } from '../../components/ui/Misc';
import { Banner } from '../../components/ui/Feedback';
import { useAuth } from '../../context/AuthContext';
import { LifecycleRail } from '../../features/tickets/LifecycleRail';
import { TicketList } from '../../features/tickets/TicketList';
import { useAsync } from '../../hooks/useAsync';
import { dashboardApi } from '../../services/endpoints';
import type { Ticket } from '../../types';

interface Data { stats: Record<string, number>; recent: Ticket[] }

export default function UserDashboard() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useAsync<Data>(() => dashboardApi.get(), [], { live: true });
  if (loading && !data) return <PageLoader />;
  if (error || !data) return <div className="card"><ErrorState error={error ?? { message: 'No data' }} onRetry={reload} /></div>;
  const s = data.stats;
  const awaiting = data.recent.filter((t) => t.flags.canGiveFeedback);
  const live = data.recent.find((t) => !['RESOLVED', 'CLOSED', 'REJECTED', 'CANCELLED'].includes(t.status));
  return (
    <div>
      <PageHeader title={`Hello, ${user!.name.split(' ')[0]}`} subtitle="Raise an issue and follow it through every stage." actions={<Link to="/tickets/new" className="btn btn-primary"><Plus className="h-4 w-4" />Raise a ticket</Link>} />
      {awaiting.length > 0 && (
        <Banner tone="ok" className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <span><b>{awaiting[0].ticketId}</b> has been resolved{awaiting.length > 1 ? ` (and ${awaiting.length - 1} more)` : ''}. Check the fix and close the ticket — or reopen it if something is still wrong.</span>
          <Link className="btn btn-secondary btn-sm" to={`/tickets/${awaiting[0].ticketId}`}>Review</Link>
        </Banner>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="My tickets" value={s.total} icon={<TicketIcon className="h-4 w-4" />} />
        <StatCard label="Submitted" value={s.submitted} icon={<Inbox className="h-4 w-4" />} hint="Awaiting review" />
        <StatCard label="Being worked on" value={s.beingWorked} icon={<Hammer className="h-4 w-4" />} />
        <StatCard label="Being verified" value={s.inVerification} icon={<FlaskConical className="h-4 w-4" />} />
        <StatCard label="Resolved" value={s.resolved} icon={<CheckCircle2 className="h-4 w-4" />} tone="ok" />
        <StatCard label="Awaiting feedback" value={s.awaitingFeedback} icon={<Star className="h-4 w-4" />} tone={s.awaitingFeedback ? 'warn' : 'ok'} />
      </div>
      {live && (
        <Section className="mt-5" title={<>Your active ticket · <Link className="text-brand hover:underline" to={`/tickets/${live.ticketId}`}>{live.ticketId}</Link></>}>
          <p className="mb-4 text-[13px] font-medium">{live.title}</p>
          <LifecycleRail status={live.status} holdPrev={live.holdPreviousStatus} />
          {live.assignee && <p className="mt-4 text-xs text-muted">Handled by <b className="text-ink">{live.assignee.name}</b>{live.assignee.title ? `, ${live.assignee.title}` : ''}.</p>}
        </Section>
      )}
      <Section className="mt-5" title="Recent tickets" flush actions={<Link to="/tickets" className="text-xs font-medium text-brand hover:underline">View all</Link>}>
        <TicketList tickets={data.recent} showAssignee empty="You haven’t raised a ticket yet" />
      </Section>
    </div>
  );
}
