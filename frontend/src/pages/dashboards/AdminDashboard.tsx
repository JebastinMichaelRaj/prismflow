import { AlertTriangle, CheckCircle2, ClipboardList, Clock, FlaskConical, GitBranchPlus, Inbox, Loader, Pause, Ticket as TicketIcon, UserCheck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { ErrorState, PageLoader } from '../../components/ui/Feedback';
import { PageHeader, Section, StatCard } from '../../components/ui/Misc';
import { PriorityBadge, StatusBadge } from '../../components/ui/Badges';
import { useAuth } from '../../context/AuthContext';
import { metaFor } from '../../features/history/eventMeta';
import { WorkloadList } from '../../features/tickets/Workload';
import { useAsync } from '../../hooks/useAsync';
import { dashboardApi } from '../../services/endpoints';
import type { HistoryEntry, Ticket, WorkloadRow } from '../../types';
import { PRIORITIES } from '../../types';
import { cx, PRIORITY_LABEL, timeAgo } from '../../utils/format';
import { Avatar } from '../../components/ui/Misc';

interface Data {
  stats: Record<string, number>;
  byPriority: Record<string, number>;
  staffWorkload: WorkloadRow[];
  testerWorkload: WorkloadRow[];
  recentActivity: HistoryEntry[];
  board: Array<{ key: 'intake' | 'dispatch' | 'execution' | 'resolved'; count: number; tickets: Ticket[] }>;
}

const COLUMNS = {
  intake: { n: 1, title: 'User intake', sub: 'Unassigned requests', hue: '139 92 246' },
  dispatch: { n: 2, title: 'Admin dispatch', sub: 'Assigned queue', hue: '59 130 246' },
  execution: { n: 3, title: 'Dev & QA execution', sub: 'Active work', hue: '8 145 178' },
  resolved: { n: 4, title: 'Resolved audit', sub: 'Closed & preserved', hue: '5 150 105' },
} as const;

export default function AdminDashboard() {
  const { user } = useAuth();
  const nav = useNavigate();
  const { data, loading, error, reload } = useAsync<Data>(() => dashboardApi.get(), [], { live: true });
  if (loading && !data) return <PageLoader />;
  if (error || !data) return <div className="card"><ErrorState error={error ?? { message: 'No data' }} onRetry={reload} /></div>;
  const s = data.stats;
  const go = (qs: string) => () => nav(`/tickets?${qs}`);
  const totalPri = PRIORITIES.reduce((n, p) => n + (data.byPriority[p] ?? 0), 0);

  return (
    <div>
      <PageHeader title={`Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'}, ${user!.name.split(' ')[0]}`} subtitle="Here is what needs routing and what is at risk right now."
        actions={<Link to="/admin/dispatch" className="btn btn-primary"><GitBranchPlus className="h-4 w-4" />Open dispatch matrix</Link>} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <StatCard label="Total" value={s.total} icon={<TicketIcon className="h-4 w-4" />} onClick={go('')} />
        <StatCard label="Pending review" value={s.pending} icon={<Inbox className="h-4 w-4" />} onClick={go('status=NEW,OPEN')} />
        <StatCard label="Unassigned" value={s.unassigned} icon={<ClipboardList className="h-4 w-4" />} tone={s.unassigned ? 'warn' : 'ok'} onClick={go('assignee=unassigned&status=NEW,OPEN,REOPENED')} />
        <StatCard label="Assigned" value={s.assigned} icon={<UserCheck className="h-4 w-4" />} onClick={go('status=ASSIGNED')} />
        <StatCard label="In progress" value={s.inProgress} icon={<Loader className="h-4 w-4" />} onClick={go('status=IN_PROGRESS,CODE_REVIEW')} />
        <StatCard label="Pending QA" value={s.pendingQA} icon={<FlaskConical className="h-4 w-4" />} onClick={go('status=QA_PENDING,TESTING')} />
        <StatCard label="Resolved" value={s.resolved} icon={<CheckCircle2 className="h-4 w-4" />} tone="ok" onClick={go('status=RESOLVED,CLOSED')} />
        <StatCard label="Overdue" value={s.overdue} icon={<AlertTriangle className="h-4 w-4" />} tone={s.overdue ? 'bad' : 'ok'} hint={s.onHold ? `${s.onHold} on hold` : undefined} onClick={go('sla=OVERDUE')} />
      </div>

      <section aria-label="Lifecycle board" className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {data.board.map((col) => {
          const c = COLUMNS[col.key];
          return (
            <div key={col.key} className="card flex flex-col overflow-hidden">
              <div className="flex items-center gap-3 border-b border-line px-4 py-3" style={{ background: `linear-gradient(180deg, rgb(${c.hue} / .08), transparent)` }}>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold" style={{ background: `rgb(${c.hue} / .16)`, color: `rgb(${c.hue})` }}>{c.n}</span>
                <div className="min-w-0 flex-1 leading-tight"><p className="text-[13px] font-semibold">{c.title}</p><p className="text-[11px] text-muted">{c.sub}</p></div>
                <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-semibold tabular-nums">{col.count}</span>
              </div>
              <ul className="flex-1 space-y-2 p-3">
                {col.tickets.length === 0 && <li className="py-6 text-center text-xs text-faint">Empty</li>}
                {col.tickets.map((t) => (
                  <li key={t.id}>
                    <Link to={`/tickets/${t.ticketId}`} className="block rounded-lg border border-line bg-surface p-2.5 transition-colors hover:border-brand/50">
                      <div className="flex items-center justify-between gap-2"><span className="text-[11px] font-bold text-brand-ink">{t.ticketId}</span><PriorityBadge priority={t.priority} /></div>
                      <p className="mt-1 line-clamp-2 text-[13px] font-medium leading-snug">{t.title}</p>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-muted"><StatusBadge status={t.status} />{t.assignee ? <span className="inline-flex items-center gap-1"><Avatar name={t.assignee.name} color={t.assignee.avatarColor} size={16} />{t.assignee.name.split(' ')[0]}</span> : <span>Unassigned</span>}</div>
                    </Link>
                  </li>
                ))}
              </ul>
              {col.count > col.tickets.length && <Link className="border-t border-line px-4 py-2 text-center text-xs font-medium text-brand hover:bg-surface-2" to={`/tickets?status=${{ intake: 'NEW,OPEN', dispatch: 'ASSIGNED', execution: 'IN_PROGRESS,CODE_REVIEW,QA_PENDING,TESTING,ON_HOLD,REOPENED', resolved: 'RESOLVED,CLOSED' }[col.key]}`}>View all {col.count}</Link>}
            </div>
          );
        })}
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Section title="Developer workload" actions={<Link to="/admin/users" className="text-xs font-medium text-brand hover:underline">Manage</Link>} className="lg:col-span-1"><WorkloadList rows={data.staffWorkload} /></Section>
        <div className="space-y-5 lg:col-span-1">
          <Section title="Open tickets by priority">
            {totalPri === 0 ? <p className="py-4 text-center text-xs text-muted">No open tickets.</p> : (
              <>
                <div className="flex h-3 overflow-hidden rounded-full bg-line" role="img" aria-label="Priority distribution">
                  {PRIORITIES.map((p) => { const n = data.byPriority[p] ?? 0; return n ? <div key={p} data-pr={p} style={{ width: `${(n / totalPri) * 100}%`, background: 'rgb(var(--s))' }} title={`${PRIORITY_LABEL[p]}: ${n}`} /> : null; })}
                </div>
                <ul className="mt-4 space-y-2">
                  {[...PRIORITIES].reverse().map((p) => (
                    <li key={p}><Link to={`/tickets?priority=${p}&status=NEW,OPEN,ASSIGNED,IN_PROGRESS,CODE_REVIEW,QA_PENDING,TESTING,ON_HOLD,REOPENED`} className="flex items-center gap-2.5 rounded-lg px-1 py-1 text-[13px] hover:bg-surface-2" data-pr={p}>
                      <span className="badge-dot" /><span className="flex-1">{PRIORITY_LABEL[p]}</span><span className="font-semibold tabular-nums">{data.byPriority[p] ?? 0}</span>
                    </Link></li>
                  ))}
                </ul>
              </>
            )}
          </Section>
          <Section title="QA capacity"><WorkloadList rows={data.testerWorkload} empty="No testers yet." /></Section>
        </div>
        <Section title="Recent activity" className="lg:col-span-1" flush actions={<Link to="/admin/audit" className="text-xs font-medium text-brand hover:underline">Audit log</Link>}>
          <ul className="divide-y divide-line">
            {data.recentActivity.map((h) => { const m = metaFor(h.eventType); const I = m.icon; return (
              <li key={h.id}><Link to={`/tickets/${h.ticketId}`} className="flex gap-3 px-4 py-2.5 hover:bg-surface-2/70">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full" style={{ background: `rgb(${m.rgb} / .14)`, color: `rgb(${m.rgb})` }}><I className="h-3 w-3" /></span>
                <span className="min-w-0 flex-1"><span className="block text-xs"><b>{h.ticketId}</b> · {m.label}</span><span className="block truncate text-[11px] text-muted">{h.performer.name} — {h.description}</span></span>
                <span className="shrink-0 text-[11px] text-faint">{timeAgo(h.createdAt)}</span>
              </Link></li>
            ); })}
          </ul>
        </Section>
      </div>
      {void [Clock, Pause, cx]}
    </div>
  );
}
