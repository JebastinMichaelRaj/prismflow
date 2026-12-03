import { Download, FileSpreadsheet, FileText, Table2 } from 'lucide-react';
import { useState } from 'react';
import { ErrorState, PageLoader, Spinner } from '../../components/ui/Feedback';
import { PageHeader, Section, StatCard, Tabs } from '../../components/ui/Misc';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { reportApi } from '../../services/endpoints';
import { cx, saveBlob } from '../../utils/format';
import { Link } from 'react-router-dom';

const iso = (d: Date) => d.toISOString().slice(0, 10);
const PRESETS = [{ id: 7, label: '7 days' }, { id: 30, label: '30 days' }, { id: 90, label: '90 days' }, { id: 365, label: '12 months' }];

function Bars({ rows, a = 'created', b = 'resolved' }: { rows: Array<Record<string, number | string>>; a?: string; b?: string }) {
  const max = Math.max(1, ...rows.map((r) => Math.max(Number(r[a]), Number(r[b]))));
  if (!rows.length) return <p className="py-10 text-center text-xs text-muted">No tickets in this range.</p>;
  return (
    <div>
      <div className="flex h-44 items-end gap-1.5 overflow-x-auto pb-1" role="img" aria-label="Ticket volume chart">
        {rows.map((r) => (
          <div key={String(r.date)} className="group flex min-w-[22px] flex-1 flex-col items-center justify-end gap-1" title={`${r.date}: ${r[a]} created, ${r[b]} resolved`}>
            <div className="flex h-36 w-full items-end justify-center gap-0.5">
              <div className="w-1/2 max-w-[14px] rounded-t bg-brand/80" style={{ height: `${(Number(r[a]) / max) * 100}%`, minHeight: Number(r[a]) ? 3 : 0 }} />
              <div className="w-1/2 max-w-[14px] rounded-t bg-flow/80" style={{ height: `${(Number(r[b]) / max) * 100}%`, minHeight: Number(r[b]) ? 3 : 0 }} />
            </div>
            <span className="text-[9px] text-faint">{String(r.date).slice(rows.length > 14 ? 8 : 5)}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 flex gap-4 text-[11px] text-muted"><span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-brand/80" />Created</span><span className="inline-flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm bg-flow/80" />Resolved</span></p>
    </div>
  );
}

function HBar({ rows }: { rows: Array<{ name: string; count: number }> }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  if (!rows.length) return <p className="py-6 text-center text-xs text-muted">No data.</p>;
  return <ul className="space-y-2.5">{rows.map((r) => <li key={r.name}><div className="mb-1 flex justify-between text-xs"><span>{r.name}</span><b className="tabular-nums">{r.count}</b></div><div className="h-1.5 rounded-full bg-line"><div className="h-full rounded-full bg-brand" style={{ width: `${(r.count / max) * 100}%` }} /></div></li>)}</ul>;
}

const Table = ({ head, rows, empty }: { head: string[]; rows: Array<Array<React.ReactNode>>; empty: string }) => (
  <div className="scroll-x"><table className="w-full min-w-[480px] text-[13px]"><thead><tr>{head.map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
    <tbody className="divide-y divide-line">{rows.length ? rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="td">{c ?? '—'}</td>)}</tr>) : <tr><td className="td py-8 text-center text-muted" colSpan={head.length}>{empty}</td></tr>}</tbody></table></div>
);

export default function Reports() {
  const toast = useToast();
  const [days, setDays] = useState(30);
  const [from, setFrom] = useState(iso(new Date(Date.now() - 30 * 86400000)));
  const [to, setTo] = useState(iso(new Date()));
  const [vol, setVol] = useState<'daily' | 'monthly'>('daily');
  const [busy, setBusy] = useState<string | null>(null);
  const params = { from: new Date(`${from}T00:00:00`).toISOString(), to: new Date(`${to}T23:59:59`).toISOString() };
  const { data, loading, error, reload } = useAsync(() => reportApi.get(params), [from, to]);
  const preset = (d: number) => { setDays(d); setFrom(iso(new Date(Date.now() - d * 86400000))); setTo(iso(new Date())); };
  const exp = async (fmt: 'xlsx' | 'pdf' | 'csv') => {
    setBusy(fmt);
    try { saveBlob(await reportApi.export(fmt, params), `prismflow-report-${to}.${fmt}`); toast.success(`${fmt.toUpperCase()} exported`); }
    catch (e) { toast.fail(e, 'Export failed'); }
    setBusy(null);
  };
  const t = data?.totals;

  return (
    <div>
      <PageHeader title="Reports & analytics" subtitle="Volume, resolution speed, people and quality — for any date range."
        actions={(['xlsx', 'pdf', 'csv'] as const).map((f) => <button key={f} className="btn btn-secondary" disabled={busy !== null} onClick={() => exp(f)}>{busy === f ? <Spinner /> : f === 'xlsx' ? <FileSpreadsheet className="h-4 w-4" /> : f === 'pdf' ? <FileText className="h-4 w-4" /> : <Table2 className="h-4 w-4" />}{f === 'xlsx' ? 'Excel' : f.toUpperCase()}</button>)} />
      <div className="card card-pad mb-5 flex flex-wrap items-end gap-3">
        <div className="flex gap-1" role="group" aria-label="Range presets">{PRESETS.map((p) => <button key={p.id} onClick={() => preset(p.id)} className={cx('btn btn-sm', days === p.id ? 'btn-primary' : 'btn-secondary')}>{p.label}</button>)}</div>
        <label className="text-xs text-muted">From<input type="date" className="input mt-1 w-40" value={from} max={to} onChange={(e) => { setFrom(e.target.value); setDays(0); }} /></label>
        <label className="text-xs text-muted">To<input type="date" className="input mt-1 w-40" value={to} min={from} onChange={(e) => { setTo(e.target.value); setDays(0); }} /></label>
      </div>
      {loading && !data ? <PageLoader /> : error || !data ? <div className="card"><ErrorState error={error ?? { message: 'No data' }} onRetry={reload} /></div> : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
            <StatCard label="Created" value={t.created} />
            <StatCard label="Resolved" value={t.resolved} tone="ok" />
            <StatCard label="Avg resolution" value={t.avgResolutionHours === null ? '—' : `${t.avgResolutionHours}h`} />
            <StatCard label="Avg first response" value={t.avgFirstResponseHours === null ? '—' : `${t.avgFirstResponseHours}h`} hint={t.responseMetPercent === null ? undefined : `${t.responseMetPercent}% within target`} />
            <StatCard label="Pending now" value={t.pendingNow} />
            <StatCard label="Overdue now" value={t.overdueNow} tone={t.overdueNow ? 'bad' : 'ok'} />
            <StatCard label="Reopened" value={t.reopened} tone={t.reopened ? 'warn' : 'ok'} />
            <StatCard label="QA rejection rate" value={t.qaRejectionRate === null ? '—' : `${t.qaRejectionRate}%`} hint={`${t.qaTests} tests`} />
          </div>
          <Section title="Ticket volume" actions={<Tabs value={vol} onChange={setVol} tabs={[{ id: 'daily', label: 'Daily' }, { id: 'monthly', label: 'Monthly' }]} className="border-0" />}><Bars rows={data.volume[vol]} /></Section>
          <div className="grid gap-5 lg:grid-cols-2">
            <Section title="By category"><HBar rows={data.byCategory} /></Section>
            <Section title="By priority"><HBar rows={data.byPriority} /></Section>
          </div>
          <Section title="Assignment performance">
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {[['Assignments', data.assignmentPerformance.totalAssignments], ['Avg time to assign', data.assignmentPerformance.avgHoursToAssign === null ? '—' : `${data.assignmentPerformance.avgHoursToAssign}h`], ['Acceptance rate', data.assignmentPerformance.acceptanceRate === null ? '—' : `${data.assignmentPerformance.acceptanceRate}%`], ['Rejected', data.assignmentPerformance.rejected], ['Reassignments', data.assignmentPerformance.reassignments], ['Best-match rate', data.assignmentPerformance.bestMatchRate === null ? '—' : `${data.assignmentPerformance.bestMatchRate}%`]].map(([k, v]) => <div key={k as string}><dt className="text-[11px] text-muted">{k}</dt><dd className="mt-0.5 text-xl font-semibold tabular-nums">{v}</dd></div>)}
            </dl>
            <p className="mt-3 text-xs text-muted">{data.assignmentPerformance.overrides} capacity override{data.assignmentPerformance.overrides === 1 ? '' : 's'} in this period.</p>
          </Section>
          <Section title="Developer performance" flush><Table empty="No developers" head={['Developer', 'Assigned', 'Completed', 'Avg resolution (h)', 'QA rejections', 'SLA met']} rows={data.staffPerformance.map((s: any) => [<b key="n">{s.name}</b>, s.assigned, s.completed, s.avgResolutionHours, s.qaRejections, s.slaMetPercent === null ? '—' : `${s.slaMetPercent}%`])} /></Section>
          <Section title="Tester performance" flush><Table empty="No testers" head={['Tester', 'Tests', 'Passed', 'Failed', 'Pass rate']} rows={data.testerPerformance.map((s: any) => [<b key="n">{s.name}</b>, s.tested, s.passed, s.failed, s.passRate === null ? '—' : `${s.passRate}%`])} /></Section>
          <div className="grid gap-5 xl:grid-cols-2">
            <Section title="Overdue tickets" flush><Table empty="Nothing overdue 🎉" head={['Ticket', 'Title', 'Assignee', 'Overdue']} rows={data.overdue.slice(0, 12).map((o: any) => [<Link key="i" className="font-semibold text-brand-ink hover:underline" to={`/tickets/${o.ticketId}`}>{o.ticketId}</Link>, <span key="t" className="line-clamp-1">{o.title}</span>, o.assignee, `${o.hoursOverdue}h`])} /></Section>
            <Section title="Reopened tickets" flush><Table empty="No reopened tickets" head={['Ticket', 'Title', 'Assignee', 'Times']} rows={data.reopened.slice(0, 12).map((o: any) => [<Link key="i" className="font-semibold text-brand-ink hover:underline" to={`/tickets/${o.ticketId}`}>{o.ticketId}</Link>, <span key="t" className="line-clamp-1">{o.title}</span>, o.assignee, o.reopenCount])} /></Section>
          </div>
        </div>
      )}
      {void Download}
    </div>
  );
}
