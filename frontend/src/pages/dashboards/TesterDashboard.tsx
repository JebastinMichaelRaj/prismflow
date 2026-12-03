import { CheckCircle2, ClipboardList, FlaskConical, Inbox, ThumbsDown } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AvailabilityBadge } from '../../components/ui/Badges';
import { ErrorState, PageLoader } from '../../components/ui/Feedback';
import { PageHeader, ProgressBar, Section, SkillChips, StatCard, Tabs } from '../../components/ui/Misc';
import { useAuth } from '../../context/AuthContext';
import { metaFor } from '../../features/history/eventMeta';
import { TicketList } from '../../features/tickets/TicketList';
import { useAsync } from '../../hooks/useAsync';
import { dashboardApi } from '../../services/endpoints';
import type { Availability, HistoryEntry, Skill, Ticket } from '../../types';
import { timeAgo } from '../../utils/format';
import { AvailabilityControl } from './StaffDashboard';

interface Data {
  stats: Record<string, number>;
  workload: { active: number; max: number; percent: number; available: number; availability: Availability; skills: Skill[] };
  lists: Record<'pendingTesting' | 'testingInProgress' | 'approved' | 'rejected', Ticket[]>;
  results: HistoryEntry[];
}

export default function TesterDashboard() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useAsync<Data>(() => dashboardApi.get(), [], { live: true });
  const [tab, setTab] = useState<keyof Data['lists']>('pendingTesting');
  if (loading && !data) return <PageLoader />;
  if (error || !data) return <div className="card"><ErrorState error={error ?? { message: 'No data' }} onRetry={reload} /></div>;
  const s = data.stats, w = data.workload;
  const tabs = [
    { id: 'pendingTesting' as const, label: 'Pending testing' }, { id: 'testingInProgress' as const, label: 'Testing in progress' },
    { id: 'approved' as const, label: 'Approved' }, { id: 'rejected' as const, label: 'Rejected' },
  ].map((t) => ({ ...t, count: data.lists[t.id].length }));
  return (
    <div>
      <PageHeader title={`QA console, ${user!.name.split(' ')[0]}`} subtitle="Tickets assigned to you for verification." actions={<AvailabilityControl value={w.availability} onChanged={reload} />} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard label="New assignments" value={s.newAssignments} icon={<Inbox className="h-4 w-4" />} tone={s.newAssignments ? 'warn' : 'ok'} />
        <StatCard label="Pending testing" value={s.pendingTesting} icon={<ClipboardList className="h-4 w-4" />} />
        <StatCard label="Testing in progress" value={s.testingInProgress} icon={<FlaskConical className="h-4 w-4" />} />
        <StatCard label="Approved" value={s.approved} icon={<CheckCircle2 className="h-4 w-4" />} tone="ok" />
        <StatCard label="Rejected" value={s.rejected} icon={<ThumbsDown className="h-4 w-4" />} tone={s.rejected ? 'bad' : 'ok'} hint="Awaiting developer fixes" />
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="card min-w-0">
          <Tabs tabs={tabs} value={tab} onChange={setTab} className="px-3 sm:px-4" />
          <TicketList tickets={data.lists[tab]} showAssignee showQa={tab === 'rejected'} empty={tab === 'pendingTesting' ? 'Nothing waiting for testing' : 'No tickets here'} />
        </section>
        <div className="space-y-5">
          <Section title="My QA workload">
            <div className="flex items-end justify-between"><p className="text-3xl font-semibold tabular-nums">{w.active}<span className="text-base font-normal text-muted"> / {w.max}</span></p><AvailabilityBadge value={w.availability} /></div>
            <ProgressBar value={w.percent} className="mt-3" label="QA workload" />
            <p className="mt-1.5 text-xs text-muted">{w.available} slot{w.available === 1 ? '' : 's'} free</p>
            <div className="mt-4 border-t border-line pt-3"><SkillChips skills={w.skills} max={8} /></div>
          </Section>
          <Section title="Testing history" flush>
            {data.results.length === 0 ? <p className="px-5 py-8 text-center text-xs text-muted">Your recorded results will appear here.</p> : (
              <ul className="divide-y divide-line">
                {data.results.slice(0, 8).map((h) => { const m = metaFor(h.eventType); const I = m.icon; return (
                  <li key={h.id}><Link to={`/tickets/${h.ticketId}`} className="flex gap-3 px-4 py-2.5 hover:bg-surface-2/70">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full" style={{ background: `rgb(${m.rgb} / .14)`, color: `rgb(${m.rgb})` }}><I className="h-3 w-3" /></span>
                    <span className="min-w-0 flex-1"><span className="block text-xs"><b>{h.ticketId}</b> · {m.label}</span><span className="block truncate text-[11px] text-muted">{h.description}</span></span>
                    <span className="shrink-0 text-[11px] text-faint">{timeAgo(h.createdAt)}</span>
                  </Link></li>
                ); })}
              </ul>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
