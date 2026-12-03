import { Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/Feedback';
import { Avatar, PageHeader, Pagination, Section, Tabs } from '../../components/ui/Misc';
import { metaFor, EVENT_META } from '../../features/history/eventMeta';
import { useAsync } from '../../hooks/useAsync';
import { adminApi } from '../../services/endpoints';
import { ROLE_LABEL, fmtDateTime, cx } from '../../utils/format';

const GROUPS = [{ id: '', label: 'All' }, { id: 'assignments', label: 'Assignments' }, { id: 'status', label: 'Status' }, { id: 'comments', label: 'Comments' }, { id: 'testing', label: 'Testing' }, { id: 'resolution', label: 'Resolution' }];

function Events() {
  const [group, setGroup] = useState('');
  const [type, setType] = useState('');
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [ticket, setTicket] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => { const t = setTimeout(() => { setDq(q); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const { data, loading, error, reload } = useAsync(() => adminApi.audit({ group: group || undefined, eventType: type || undefined, q: dq, ticketId: ticket.trim(), from: from ? new Date(from).toISOString() : undefined, to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined, page, limit: 30 }), [group, type, dq, ticket, from, to, page], { live: true });
  return (
    <Section flush>
      <div className="space-y-3 border-b border-line p-3 sm:p-4">
        <div className="scroll-x flex gap-1.5">{GROUPS.map((g) => <button key={g.id} onClick={() => { setGroup(g.id); setPage(1); }} aria-pressed={group === g.id} className={cx('whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium', group === g.id ? 'border-brand bg-brand-soft text-brand-ink' : 'border-line text-muted hover:text-ink')}>{g.label}</button>)}</div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" /><input className="input pl-9" placeholder="Search descriptions and people…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search audit log" /></div>
          <input className="input" placeholder="Ticket, e.g. PRISM-0041" value={ticket} onChange={(e) => { setTicket(e.target.value); setPage(1); }} aria-label="Ticket id" />
          <select className="input" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} aria-label="Event type"><option value="">Any event</option>{Object.entries(EVENT_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</select>
          <div className="flex gap-2"><input type="date" className="input" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} aria-label="From" /><input type="date" className="input" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} aria-label="To" /></div>
        </div>
      </div>
      {loading && !data ? <div className="space-y-2 p-4">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        : error ? <ErrorState error={error} onRetry={reload} />
        : !data?.items.length ? <EmptyState title="No matching events" message="Audit records are permanent; adjust the filters to find them." />
        : (<>
          <div className="scroll-x"><table className="w-full min-w-[760px] text-[13px]">
            <thead><tr><th className="th">When</th><th className="th">Ticket</th><th className="th">Event</th><th className="th">Details</th><th className="th">By</th></tr></thead>
            <tbody className="divide-y divide-line">
              {data.items.map((h) => { const m = metaFor(h.eventType); const I = m.icon; return (
                <tr key={h.id} className="hover:bg-surface-2/60">
                  <td className="td whitespace-nowrap text-xs text-muted">{fmtDateTime(h.createdAt)}</td>
                  <td className="td font-semibold"><Link className="text-brand-ink hover:underline" to={`/tickets/${h.ticketId}`}>{h.ticketId}</Link></td>
                  <td className="td whitespace-nowrap"><span className="inline-flex items-center gap-2"><span className="flex h-6 w-6 items-center justify-center rounded-full" style={{ background: `rgb(${m.rgb} / .14)`, color: `rgb(${m.rgb})` }}><I className="h-3 w-3" /></span>{m.label}{h.visibility === 'INTERNAL' && <span className="badge" data-tone="warn">Internal</span>}</span></td>
                  <td className="td max-w-[380px]"><span className="line-clamp-2">{h.description}</span></td>
                  <td className="td whitespace-nowrap"><span className="inline-flex items-center gap-2"><Avatar name={h.performer.name} color={h.performer.avatarColor ?? '#64748b'} size={22} /><span className="leading-tight"><span className="block text-xs font-medium">{h.performer.name}</span><span className="block text-[10px] text-muted">{ROLE_LABEL[h.performer.role as keyof typeof ROLE_LABEL]}</span></span></span></td>
                </tr>
              ); })}
            </tbody>
          </table></div>
          <Pagination meta={data.meta} onPage={setPage} />
        </>)}
    </Section>
  );
}

function Security() {
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useAsync(() => adminApi.securityEvents(page), [page]);
  return (
    <Section flush>
      {loading && !data ? <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div> : error ? <ErrorState error={error} onRetry={reload} /> : !data?.items.length ? <EmptyState title="No events" /> : (<>
        <div className="scroll-x"><table className="w-full min-w-[560px] text-[13px]"><thead><tr><th className="th">When</th><th className="th">Event</th><th className="th">Account</th><th className="th">IP</th><th className="th">Result</th></tr></thead>
          <tbody className="divide-y divide-line">{data.items.map((e) => (
            <tr key={e._id}><td className="td whitespace-nowrap text-xs text-muted">{fmtDateTime(e.createdAt)}</td><td className="td font-medium">{e.type.replace(/_/g, ' ').toLowerCase()}</td><td className="td">{e.email ?? '—'}</td><td className="td text-xs text-muted">{e.ip ?? '—'}</td>
              <td className="td"><span className="badge" data-tone={e.success ? 'ok' : 'bad'}>{e.success ? <ShieldCheck className="h-3 w-3" /> : <ShieldAlert className="h-3 w-3" />}{e.success ? 'OK' : 'Failed'}</span></td></tr>
          ))}</tbody></table></div>
        <Pagination meta={data.meta} onPage={setPage} />
      </>)}
    </Section>
  );
}

export default function Audit() {
  const [tab, setTab] = useState<'events' | 'security'>('events');
  return (
    <div>
      <PageHeader title="Audit log" subtitle="Append-only. Records can’t be edited or deleted by anyone, including admins." />
      <Tabs value={tab} onChange={setTab} className="mb-5" tabs={[{ id: 'events', label: 'Ticket activity' }, { id: 'security', label: 'Security events' }]} />
      {tab === 'events' ? <Events /> : <Security />}
    </div>
  );
}
