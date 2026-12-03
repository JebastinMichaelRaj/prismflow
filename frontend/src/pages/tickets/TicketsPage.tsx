import { FilterX, GitBranchPlus, Plus, RefreshCw, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/Feedback';
import { PageHeader, Pagination, Section } from '../../components/ui/Misc';
import { useAuth } from '../../context/AuthContext';
import { useLive } from '../../context/LiveContext';
import { MultiSelect } from '../../features/tickets/Filters';
import { TicketTable } from '../../features/tickets/TicketTable';
import { useAsync } from '../../hooks/useAsync';
import { adminApi, ticketApi } from '../../services/endpoints';
import { PRIORITIES, STATUSES } from '../../types';
import { PRIORITY_LABEL, SLA_LABEL, STATUS_LABEL } from '../../utils/format';

const csv = (v: string | null) => (v ? v.split(',').filter(Boolean) : []);

export default function TicketsPage() {
  const { user } = useAuth();
  const { meta } = useLive();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const role = user!.role;
  const g = (k: string) => params.get(k) ?? '';
  const status = csv(params.get('status'));
  const priority = csv(params.get('priority'));
  const sort = g('sort') || 'createdAt';
  const order = (g('order') || 'desc') as 'asc' | 'desc';
  const page = Number(g('page')) || 1;
  const limit = Number(g('limit')) || 15;

  const set = (patch: Record<string, string | string[] | number | undefined>, keepPage = false) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      const s = Array.isArray(v) ? v.join(',') : v === undefined ? '' : String(v);
      if (s) next.set(k, s); else next.delete(k);
    }
    if (!keepPage) next.delete('page');
    setParams(next, { replace: true });
  };

  const [q, setQ] = useState(g('q'));
  useEffect(() => { setQ(g('q')); }, [params.get('q')]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => { if (q !== g('q')) set({ q }); }, 300); return () => clearTimeout(t); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const staff = useAsync(() => (role === 'ADMIN' ? adminApi.workload('DEV') : Promise.resolve([])), [role]);
  const testers = useAsync(() => (role === 'ADMIN' ? adminApi.workload('TEST') : Promise.resolve([])), [role]);

  const query = useMemo(() => ({ q: g('q'), status, priority, category: g('category'), assignee: g('assignee'), tester: g('tester'), sla: g('sla'), from: g('from') ? new Date(g('from')).toISOString() : undefined, to: g('to') ? new Date(`${g('to')}T23:59:59`).toISOString() : undefined, sort, order, page, limit }), [params]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data, loading, error, reload } = useAsync(() => ticketApi.list(query), [JSON.stringify(query)], { live: true });

  const active = ['q', 'status', 'priority', 'category', 'assignee', 'tester', 'sla', 'from', 'to'].some((k) => params.get(k));
  const title = role === 'USER' ? 'My tickets' : role === 'ADMIN' ? 'All tickets' : role === 'STAFF' ? 'My assigned tickets' : 'Testing queue';
  const onSort = (f: string) => set({ sort: f, order: sort === f && order === 'desc' ? 'asc' : 'desc' }, true);

  return (
    <div>
      <PageHeader title={title} subtitle={data ? `${data.meta.total} ticket${data.meta.total === 1 ? '' : 's'}${active ? ' match your filters' : ''}` : ' '}
        actions={<>
          <button className="btn btn-secondary btn-icon" onClick={() => reload()} aria-label="Refresh"><RefreshCw className="h-4 w-4" /></button>
          {role === 'ADMIN' && <Link to="/admin/dispatch" className="btn btn-secondary"><GitBranchPlus className="h-4 w-4" />Dispatch</Link>}
          {(role === 'USER' || role === 'ADMIN') && <Link to="/tickets/new" className="btn btn-primary"><Plus className="h-4 w-4" />New ticket</Link>}
        </>} />
      <Section flush>
        <div className="space-y-3 border-b border-line p-3 sm:p-4">
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative sm:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
              <input className="input pl-9" placeholder={role === 'USER' ? 'Search by ID, title, category or status…' : 'Search ID, title, user, staff, tester, category…'} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search tickets" />
            </div>
            <MultiSelect label="Status" value={status} onChange={(v) => set({ status: v })} options={STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))} />
            <MultiSelect label="Priority" value={priority} onChange={(v) => set({ priority: v })} options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))} />
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
            <select className="input" value={g('category')} onChange={(e) => set({ category: e.target.value })} aria-label="Category"><option value="">All categories</option>{meta?.categories.map((c) => <option key={c.id}>{c.name}</option>)}</select>
            {role === 'ADMIN' && <select className="input" value={g('assignee')} onChange={(e) => set({ assignee: e.target.value })} aria-label="Assigned staff"><option value="">Any developer</option><option value="unassigned">Unassigned</option>{staff.data?.map((s) => <option key={s.userId} value={s.userId}>{s.name}</option>)}</select>}
            {role === 'ADMIN' && <select className="input" value={g('tester')} onChange={(e) => set({ tester: e.target.value })} aria-label="Assigned tester"><option value="">Any tester</option><option value="unassigned">No tester</option>{testers.data?.map((s) => <option key={s.userId} value={s.userId}>{s.name}</option>)}</select>}
            <select className="input" value={g('sla')} onChange={(e) => set({ sla: e.target.value })} aria-label="SLA status"><option value="">Any SLA status</option>{['ON_TRACK', 'AT_RISK', 'OVERDUE', 'MET', 'BREACHED'].map((s) => <option key={s} value={s}>{SLA_LABEL[s]}</option>)}</select>
            <input type="date" className="input" value={g('from')} max={g('to') || undefined} onChange={(e) => set({ from: e.target.value })} aria-label="Created from" title="Created from" />
            <input type="date" className="input" value={g('to')} min={g('from') || undefined} onChange={(e) => set({ to: e.target.value })} aria-label="Created to" title="Created to" />
          </div>
          {active && <button className="btn btn-ghost btn-sm" onClick={() => setParams(new URLSearchParams(), { replace: true })}><FilterX className="h-3.5 w-3.5" />Clear all filters</button>}
        </div>
        {loading && !data ? <div className="space-y-2 p-4">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}</div>
          : error ? <ErrorState error={error} onRetry={reload} />
          : !data?.items.length ? <EmptyState title={active ? 'No tickets match' : role === 'USER' ? 'You haven’t raised any tickets yet' : 'Nothing here yet'} message={active ? 'Adjust or clear the filters to see more.' : role === 'USER' ? 'Create your first ticket and follow it through the lifecycle.' : 'Tickets assigned to you will appear here.'} action={role === 'USER' && !active ? <Link to="/tickets/new" className="btn btn-primary"><Plus className="h-4 w-4" />New ticket</Link> : undefined} />
          : <>
            <TicketTable tickets={data.items} showTester={role !== 'USER'} showCreator={role !== 'USER'} sort={sort} order={order} onSort={onSort} />
            <Pagination meta={data.meta} onPage={(p) => { set({ page: p }, true); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
          </>}
      </Section>
      {void nav}
    </div>
  );
}
