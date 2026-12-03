import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PriorityBadge, SlaBadge, StatusBadge } from '../../components/ui/Badges';
import { Person } from '../../components/ui/Misc';
import type { Ticket } from '../../types';
import { cx, dueIn, timeAgo } from '../../utils/format';

interface Props {
  tickets: Ticket[];
  showTester?: boolean;
  showCreator?: boolean;
  selectable?: boolean;
  selected?: Set<string>;
  onToggle?: (key: string) => void;
  onToggleAll?: (keys: string[]) => void;
  sort?: string;
  order?: 'asc' | 'desc';
  onSort?: (field: string) => void;
}

function SortTh({ field, label, sort, order, onSort }: { field?: string; label: string; sort?: string; order?: string; onSort?: (f: string) => void }) {
  if (!field || !onSort) return <th className="th" scope="col">{label}</th>;
  const active = sort === field;
  const Icon = !active ? ChevronsUpDown : order === 'asc' ? ArrowUp : ArrowDown;
  return (
    <th className="th" scope="col" aria-sort={active ? (order === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button className="inline-flex items-center gap-1 uppercase tracking-wide hover:text-ink" onClick={() => onSort(field)}>{label}<Icon className={cx('h-3 w-3', !active && 'opacity-40')} /></button>
    </th>
  );
}

export function TicketTable({ tickets, showTester, showCreator, selectable, selected, onToggle, onToggleAll, sort, order, onSort }: Props) {
  const keys = tickets.map((t) => t.ticketId);
  const allOn = selectable && keys.length > 0 && keys.every((k) => selected?.has(k));
  return (
    <>
      {/* wide screens: data table */}
      <div className="scroll-x hidden md:block">
        <table className="w-full min-w-[820px] text-[13px]">
          <thead>
            <tr>
              {selectable && <th className="th w-10"><input type="checkbox" aria-label="Select all" checked={!!allOn} onChange={() => onToggleAll?.(keys)} /></th>}
              <SortTh field="ticketId" label="Ticket" sort={sort} order={order} onSort={onSort} />
              <SortTh field="title" label="Title" sort={sort} order={order} onSort={onSort} />
              <SortTh field="status" label="Status" sort={sort} order={order} onSort={onSort} />
              <SortTh field="priority" label="Priority" sort={sort} order={order} onSort={onSort} />
              {showCreator && <SortTh label="Requester" />}
              <SortTh label="Assignee" />
              {showTester && <SortTh label="Tester" />}
              <SortTh field="sla" label="SLA" sort={sort} order={order} onSort={onSort} />
              <SortTh field="updatedAt" label="Updated" sort={sort} order={order} onSort={onSort} />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {tickets.map((t) => (
              <tr key={t.id} className="transition-colors hover:bg-surface-2/70">
                {selectable && <td className="td"><input type="checkbox" aria-label={`Select ${t.ticketId}`} checked={!!selected?.has(t.ticketId)} onChange={() => onToggle?.(t.ticketId)} /></td>}
                <td className="td whitespace-nowrap font-semibold text-brand-ink"><Link to={`/tickets/${t.ticketId}`} className="hover:underline">{t.ticketId}</Link></td>
                <td className="td max-w-[320px]"><Link to={`/tickets/${t.ticketId}`} className="block truncate font-medium hover:text-brand">{t.title}</Link><span className="text-[11px] text-muted">{t.category}</span></td>
                <td className="td"><StatusBadge status={t.status} /></td>
                <td className="td"><PriorityBadge priority={t.priority} /></td>
                {showCreator && <td className="td"><Person user={t.creator} sub={t.creator.title ?? undefined} size={24} /></td>}
                <td className="td"><Person user={t.assignee} size={24} /></td>
                {showTester && <td className="td">{t.tester ? <Person user={t.tester} size={24} /> : <span className="text-faint">—</span>}</td>}
                <td className="td"><div className="flex flex-col items-start gap-0.5"><SlaBadge sla={t.sla} />{t.slaDueAt && !['MET', 'BREACHED', 'NA'].includes(t.sla) && <span className="text-[11px] text-muted">{dueIn(t.slaDueAt)}</span>}</div></td>
                <td className="td whitespace-nowrap text-xs text-muted">{timeAgo(t.lastUpdateAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* narrow screens: stacked cards */}
      <ul className="divide-y divide-line md:hidden">
        {tickets.map((t) => (
          <li key={t.id} className="flex gap-3 px-4 py-3.5">
            {selectable && <input className="mt-1" type="checkbox" aria-label={`Select ${t.ticketId}`} checked={!!selected?.has(t.ticketId)} onChange={() => onToggle?.(t.ticketId)} />}
            <Link to={`/tickets/${t.ticketId}`} className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-brand-ink">{t.ticketId}</span><span className="text-[11px] text-muted">{timeAgo(t.lastUpdateAt)}</span></div>
              <p className="mt-0.5 line-clamp-2 text-[13px] font-medium">{t.title}</p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5"><StatusBadge status={t.status} /><PriorityBadge priority={t.priority} /><SlaBadge sla={t.sla} /></div>
              {t.assignee && <p className="mt-2 text-[11px] text-muted">Assigned to <b className="text-ink">{t.assignee.name}</b></p>}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
