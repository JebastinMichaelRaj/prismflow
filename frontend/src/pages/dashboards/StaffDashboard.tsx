import { CheckCircle2, ClipboardCheck, FlaskConical, GitPullRequest, Inbox, Loader, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { AvailabilityBadge } from '../../components/ui/Badges';
import { ErrorState, PageLoader } from '../../components/ui/Feedback';
import { PageHeader, ProgressBar, Section, SkillChips, StatCard, Tabs } from '../../components/ui/Misc';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { TicketList } from '../../features/tickets/TicketList';
import { useAsync } from '../../hooks/useAsync';
import { adminApi, dashboardApi } from '../../services/endpoints';
import type { Availability, Skill, Ticket } from '../../types';
import { AVAILABILITY_LABEL } from '../../utils/format';

interface Data {
  stats: Record<string, number>;
  workload: { active: number; max: number; percent: number; available: number; availability: Availability; skills: Skill[] };
  lists: Record<'newAssignments' | 'inProgress' | 'codeReview' | 'pendingQA' | 'completed' | 'onHold', Ticket[]>;
  deadlines: Ticket[];
}

export function AvailabilityControl({ value, onChanged }: { value: Availability; onChanged: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <label className="flex items-center gap-2 text-xs text-muted">
      Availability
      <select className="input h-8 w-auto py-0 text-xs" value={value} disabled={busy} aria-label="Set availability"
        onChange={async (e) => { setBusy(true); try { await adminApi.setMyAvailability(e.target.value as Availability); toast.success('Availability updated', 'Admins see this when assigning work.'); onChanged(); } catch (err) { toast.fail(err); } setBusy(false); }}>
        {(['AVAILABLE', 'BUSY', 'AWAY', 'ON_LEAVE'] as Availability[]).map((a) => <option key={a} value={a}>{AVAILABILITY_LABEL[a]}</option>)}
      </select>
    </label>
  );
}

export default function StaffDashboard() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useAsync<Data>(() => dashboardApi.get(), [], { live: true });
  const [tab, setTab] = useState<keyof Data['lists']>('newAssignments');
  if (loading && !data) return <PageLoader />;
  if (error || !data) return <div className="card"><ErrorState error={error ?? { message: 'No data' }} onRetry={reload} /></div>;
  const s = data.stats;
  const w = data.workload;
  const tabs = [
    { id: 'newAssignments' as const, label: 'New assignments' }, { id: 'inProgress' as const, label: 'In progress' }, { id: 'codeReview' as const, label: 'Code review' },
    { id: 'pendingQA' as const, label: 'With QA' }, { id: 'completed' as const, label: 'Completed' }, { id: 'onHold' as const, label: 'On hold' },
  ].map((t) => ({ ...t, count: data.lists[t.id].length }));

  return (
    <div>
      <PageHeader title={`Your workspace, ${user!.name.split(' ')[0]}`} subtitle="Only tickets assigned to you are shown here." actions={<AvailabilityControl value={w.availability} onChanged={reload} />} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="New assignments" value={s.newAssignments} icon={<Inbox className="h-4 w-4" />} tone={s.newAssignments ? 'warn' : 'ok'} hint={s.newAssignments ? 'Waiting for you to respond' : undefined} />
        <StatCard label="In progress" value={s.inProgress} icon={<Loader className="h-4 w-4" />} />
        <StatCard label="Code review" value={s.codeReview} icon={<GitPullRequest className="h-4 w-4" />} />
        <StatCard label="Submitted to QA" value={s.pendingQA} icon={<FlaskConical className="h-4 w-4" />} />
        <StatCard label="Returned by QA" value={s.returnedByQA} icon={<RotateCcw className="h-4 w-4" />} tone={s.returnedByQA ? 'bad' : 'ok'} />
        <StatCard label="Completed" value={s.completed} icon={<CheckCircle2 className="h-4 w-4" />} tone="ok" />
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="card min-w-0">
          <Tabs tabs={tabs} value={tab} onChange={setTab} className="px-3 sm:px-4" />
          <TicketList tickets={data.lists[tab]} showProgress showQa empty={tab === 'newAssignments' ? 'No new assignments' : 'No tickets in this stage'} />
        </section>
        <div className="space-y-5">
          <Section title="My workload">
            <div className="flex items-end justify-between"><p className="text-3xl font-semibold tabular-nums">{w.active}<span className="text-base font-normal text-muted"> / {w.max}</span></p><AvailabilityBadge value={w.availability} /></div>
            <ProgressBar value={w.percent} className="mt-3" label="My workload" />
            <p className="mt-1.5 text-xs text-muted">{w.percent}% of capacity · {w.available} slot{w.available === 1 ? '' : 's'} free</p>
            <div className="mt-4 border-t border-line pt-3"><p className="mb-2 text-xs font-medium text-muted">My skills</p><SkillChips skills={w.skills} max={10} /></div>
          </Section>
          <Section title="Upcoming deadlines" flush><TicketList tickets={data.deadlines} empty="No deadlines set" /></Section>
        </div>
      </div>
      {void ClipboardCheck}
    </div>
  );
}
