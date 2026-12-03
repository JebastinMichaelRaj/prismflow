import { ArrowLeft, CalendarClock, Clock, Layers, UserRound } from 'lucide-react';
import { ReactNode, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PriorityBadge, SlaBadge, StatusBadge } from '../../components/ui/Badges';
import { Banner, EmptyState, ErrorState, PageLoader } from '../../components/ui/Feedback';
import { Person, ProgressBar, Section, SkillChips, Tabs } from '../../components/ui/Misc';
import { useAuth } from '../../context/AuthContext';
import { Discussion } from '../../features/discussion/Discussion';
import { Files } from '../../features/discussion/Files';
import { Timeline } from '../../features/history/Timeline';
import { ActionPanel } from '../../features/tickets/ActionPanel';
import { LifecycleRail } from '../../features/tickets/LifecycleRail';
import { useAsync } from '../../hooks/useAsync';
import { ticketApi } from '../../services/endpoints';
import type { AssignmentRecord, TicketDetail as TD } from '../../types';
import { cx, dueIn, fmtDateTime, timeAgo } from '../../utils/format';

type Tab = 'overview' | 'timeline' | 'discussion' | 'files' | 'assignments';

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0"><dt className="text-[11px] font-medium uppercase tracking-wide text-faint">{label}</dt><dd className="mt-1 text-[13px]">{children}</dd></div>;
}

function AssignmentHistory({ ticketId }: { ticketId: string }) {
  const { data, loading, error, reload } = useAsync(() => ticketApi.assignments(ticketId), [ticketId], { live: true });
  if (loading && !data) return <PageLoader rows={2} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data?.length) return <EmptyState title="No assignments yet" message="Assignments and reassignments will be listed here permanently." />;
  const Row = ({ a }: { a: AssignmentRecord }) => (
    <li className="rounded-xl border border-line p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <Person user={a.assignee} size={28} />
        <span className="badge" data-tone={a.kind === 'DEV' ? 'info' : 'ok'}>{a.kind === 'DEV' ? 'Developer' : 'Tester'}</span>
        <span className="badge" data-tone={a.status === 'ACCEPTED' || a.status === 'COMPLETED' ? 'ok' : a.status === 'REJECTED' ? 'bad' : a.status === 'REASSIGNED' ? 'muted' : 'warn'}>{a.status.toLowerCase()}</span>
        {a.isBestMatch && <span className="badge" data-tone="ok">Best match</span>}
        {a.override && <span className="badge" data-tone="warn">Override</span>}
        <span className="ml-auto text-[11px] text-muted">{fmtDateTime(a.createdAt)}</span>
      </div>
      <dl className="mt-2.5 grid gap-x-4 gap-y-1.5 text-xs sm:grid-cols-3">
        <div><dt className="text-faint">Assigned by</dt><dd>{a.assignedBy}</dd></div>
        <div><dt className="text-faint">Skill match / score</dt><dd>{Math.round(a.skillMatch)}% / {a.score}</dd></div>
        {a.previousAssignee && <div><dt className="text-faint">Previously</dt><dd>{a.previousAssignee}</dd></div>}
        {a.deadline && <div><dt className="text-faint">Deadline</dt><dd>{fmtDateTime(a.deadline)}</dd></div>}
        {a.expectedCompletion && <div><dt className="text-faint">Expected completion</dt><dd>{fmtDateTime(a.expectedCompletion)}</dd></div>}
      </dl>
      {a.instructions && <p className="mt-2 rounded-lg bg-surface-2 px-2.5 py-1.5 text-xs text-muted">“{a.instructions}”</p>}
      {a.rejectReason && <p className="mt-2 text-xs text-bad">Rejected: {a.rejectReason}</p>}
      {a.reassignReason && <p className="mt-2 text-xs text-muted">Reassigned: {a.reassignReason}</p>}
      {a.overrideReason && <p className="mt-2 text-xs text-warn">Override reason: {a.overrideReason}</p>}
    </li>
  );
  return <ul className="space-y-3">{data.map((a) => <Row key={a.id} a={a} />)}</ul>;
}

function Overview({ t }: { t: TD }) {
  const { user } = useAuth();
  const team = user!.role !== 'USER';
  const mine = t.assignment?.mine ?? (t.assignment?.dev ?? null);
  return (
    <div className="space-y-6">
      <div>
        <h3 className="mb-2 text-sm">Description</h3>
        <p className="whitespace-pre-wrap break-words rounded-xl border border-line bg-surface-2/50 p-4 text-[13px] leading-relaxed">{t.description}</p>
      </div>
      {t.status !== 'NEW' && t.progress > 0 && !['RESOLVED', 'CLOSED'].includes(t.status) && (
        <div><div className="mb-1.5 flex justify-between text-xs"><span className="font-medium">Progress</span><span className="tabular-nums text-muted">{t.progress}%</span></div><ProgressBar value={t.progress} tone="brand" label="Ticket progress" /></div>
      )}
      {t.resolution && (
        <div className="rounded-xl border border-ok/30 bg-ok/[0.06] p-4">
          <h3 className="mb-1.5 text-sm">Resolution</h3>
          <p className="whitespace-pre-wrap text-[13px]">{t.resolution.summary}</p>
          {t.resolution.details && team && <p className="mt-2 whitespace-pre-wrap border-t border-ok/20 pt-2 text-xs text-muted">{t.resolution.details}</p>}
          {t.resolution.submittedAt && <p className="mt-2 text-[11px] text-faint">Submitted {fmtDateTime(t.resolution.submittedAt)}</p>}
        </div>
      )}
      {team && t.qaFeedback && (
        <Banner tone={t.qaFeedback.result === 'PASSED' ? 'ok' : 'bad'}>
          <p className="mb-0.5 font-semibold">Latest QA result: {t.qaFeedback.result === 'PASSED' ? 'Passed' : 'Failed'}{t.qaRounds ? ` · ${t.qaRounds} failed round${t.qaRounds > 1 ? 's' : ''}` : ''}</p>
          <p className="text-[13px]">{t.qaFeedback.comments}</p>
        </Banner>
      )}
      {t.feedback && <div className="rounded-xl border border-line p-4 text-[13px]"><span className="font-semibold">Requester feedback: </span>{'★'.repeat(t.feedback.rating)}{'☆'.repeat(5 - t.feedback.rating)} {t.feedback.comment && <span className="text-muted">— {t.feedback.comment}</span>}</div>}
      {team && t.requiredSkills && t.requiredSkills.length > 0 && (
        <div><h3 className="mb-2 text-sm">Required skills</h3><SkillChips skills={t.requiredSkills} max={12} /></div>
      )}
      {team && mine && (mine.instructions || mine.deadline || mine.expectedCompletion) && (
        <div className="rounded-xl border border-brand/25 bg-brand-soft/60 p-4">
          <h3 className="mb-1.5 text-sm">Assignment instructions</h3>
          {mine.instructions && <p className="text-[13px]">{mine.instructions}</p>}
          <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
            {mine.deadline && <span>Deadline <b className="text-ink">{fmtDateTime(mine.deadline)}</b> ({dueIn(mine.deadline)})</span>}
            {mine.expectedCompletion && <span>Expected <b className="text-ink">{fmtDateTime(mine.expectedCompletion)}</b></span>}
          </p>
        </div>
      )}
    </div>
  );
}

export default function TicketDetail() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('overview');
  const [bump, setBump] = useState(0);
  const { data: t, loading, error, reload } = useAsync(() => ticketApi.get(id), [id], { live: true });
  const changed = () => { setBump((b) => b + 1); reload(); };

  if (loading && !t) return <PageLoader rows={3} />;
  if (error || !t) return (
    <div className="card"><ErrorState error={error ?? { message: 'Ticket not found' }} onRetry={reload} /><div className="pb-6 text-center"><Link className="btn btn-secondary btn-sm" to="/tickets"><ArrowLeft className="h-3.5 w-3.5" />Back to tickets</Link></div></div>
  );
  const team = user!.role !== 'USER';
  const isAdmin = user!.role === 'ADMIN';
  const tabs = [
    { id: 'overview' as Tab, label: 'Overview' },
    { id: 'timeline' as Tab, label: 'History' },
    { id: 'discussion' as Tab, label: 'Discussion' },
    { id: 'files' as Tab, label: 'Files' },
    ...(isAdmin ? [{ id: 'assignments' as Tab, label: 'Assignments' }] : []),
  ];

  return (
    <div>
      <Link to="/tickets" className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink"><ArrowLeft className="h-3.5 w-3.5" />Tickets</Link>
      <header className="card mb-5 overflow-hidden">
        <div className="prism-rule rounded-none" />
        <div className="card-pad">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-bold text-brand-ink">{t.ticketId}</span>
            <StatusBadge status={t.status} /><PriorityBadge priority={t.priority} /><SlaBadge sla={t.sla} />
            {t.reopenCount > 0 && <span className="badge" data-tone="warn">Reopened ×{t.reopenCount}</span>}
          </div>
          <h1 className="mt-2 break-words text-xl sm:text-[22px]">{t.title}</h1>
          <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-4">
            <Fact label="Category"><span className="inline-flex items-center gap-1.5"><Layers className="h-3.5 w-3.5 text-faint" />{t.category}</span></Fact>
            <Fact label="Raised by"><Person user={t.creator} size={22} sub="" /><span className="mt-0.5 block text-[11px] text-muted">{fmtDateTime(t.createdAt)}</span></Fact>
            <Fact label="Developer">{t.assignee ? <Person user={t.assignee} size={22} sub="" /> : <span className="text-muted">Unassigned</span>}</Fact>
            {team ? <Fact label="Tester">{t.tester ? <Person user={t.tester} size={22} sub="" /> : <span className="text-muted">Not assigned</span>}</Fact>
              : <Fact label="Last update"><span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5 text-faint" />{timeAgo(t.lastUpdateAt)}</span></Fact>}
            <Fact label="SLA deadline"><span className="inline-flex items-center gap-1.5"><CalendarClock className="h-3.5 w-3.5 text-faint" />{fmtDateTime(t.slaDueAt)}</span>{t.slaDueAt && !['MET', 'BREACHED', 'NA'].includes(t.sla) && <span className={cx('mt-0.5 block text-[11px]', t.sla === 'OVERDUE' ? 'text-bad' : 'text-muted')}>{dueIn(t.slaDueAt)}</span>}</Fact>
            {team && <Fact label="First response">{t.firstResponseAt ? <><span className={cx(t.responseDueAt && new Date(t.firstResponseAt) > new Date(t.responseDueAt) ? 'text-bad' : 'text-ok')}>{t.responseDueAt && new Date(t.firstResponseAt) > new Date(t.responseDueAt) ? 'Late' : 'On time'}</span><span className="mt-0.5 block text-[11px] text-muted">{fmtDateTime(t.firstResponseAt)}</span></> : t.responseDueAt ? <>{fmtDateTime(t.responseDueAt)}<span className={cx('mt-0.5 block text-[11px]', new Date(t.responseDueAt) < new Date() ? 'text-bad' : 'text-muted')}>{dueIn(t.responseDueAt)}</span></> : <span className="text-muted">—</span>}</Fact>}
            <Fact label="Due date">{t.dueDate ? <>{fmtDateTime(t.dueDate)}<span className="mt-0.5 block text-[11px] text-muted">{dueIn(t.dueDate)}</span></> : <span className="text-muted">Not set</span>}</Fact>
            <Fact label="Latest update"><span className="line-clamp-2">{t.lastUpdateNote ?? '—'}</span><span className="mt-0.5 block text-[11px] text-muted">{team ? timeAgo(t.lastUpdateAt) : fmtDateTime(t.lastUpdateAt)}</span></Fact>
            <Fact label="Resolution">{t.resolution ? <span className="line-clamp-2">{t.resolution.summary}</span> : <span className="text-muted">{['RESOLVED', 'CLOSED'].includes(t.status) ? '—' : 'Pending'}</span>}{t.resolvedAt && <span className="mt-0.5 block text-[11px] text-muted">Resolved {fmtDateTime(t.resolvedAt)}</span>}</Fact>
          </dl>
          {t.creator.id !== user!.id && !team && <p className="mt-3 text-xs text-muted"><UserRound className="mr-1 inline h-3 w-3" />Raised by {t.creator.name}</p>}
        </div>
      </header>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          <Section title="Lifecycle"><LifecycleRail status={t.status} holdPrev={t.holdPreviousStatus} /></Section>
          <section className="card">
            <Tabs value={tab} onChange={setTab} tabs={tabs} className="px-3 sm:px-4" />
            <div className="card-pad">
              {tab === 'overview' && <Overview t={t} />}
              {tab === 'timeline' && <Timeline ticketId={t.ticketId} refreshKey={bump} />}
              {tab === 'discussion' && <Discussion ticket={t} />}
              {tab === 'files' && <Files ticket={t} onChanged={changed} />}
              {tab === 'assignments' && isAdmin && <AssignmentHistory ticketId={t.ticketId} />}
            </div>
          </section>
        </div>
        <aside className="space-y-5 xl:sticky xl:top-20 xl:self-start">
          <Section title="Actions"><ActionPanel ticket={t} onChanged={changed} /></Section>
        </aside>
      </div>
    </div>
  );
}
