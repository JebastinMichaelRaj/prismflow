import { ChevronDown, Search, ShieldCheck, ShieldAlert } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { EmptyState, ErrorState, Skeleton, Spinner } from '../../components/ui/Feedback';
import { Avatar } from '../../components/ui/Misc';
import { useAuth } from '../../context/AuthContext';
import { useAsync } from '../../hooks/useAsync';
import { ticketApi } from '../../services/endpoints';
import type { HistoryEntry } from '../../types';
import { cx, fmtDateTime, ROLE_LABEL, timeAgo } from '../../utils/format';
import { metaFor } from './eventMeta';

const GROUPS = [
  { id: 'all', label: 'All' },
  { id: 'assignments', label: 'Assignments' },
  { id: 'status', label: 'Status changes' },
  { id: 'comments', label: 'Comments' },
  { id: 'testing', label: 'Testing' },
  { id: 'resolution', label: 'Resolution' },
] as const;

function Values({ e }: { e: HistoryEntry }) {
  const show = (v: unknown) => (typeof v === 'object' && v !== null ? JSON.stringify(v, null, 2) : String(v));
  const hasPrev = e.previousValue !== null && e.previousValue !== undefined;
  const hasNew = e.newValue !== null && e.newValue !== undefined;
  if (!hasPrev && !hasNew) return null;
  return (
    <div className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
      {hasPrev && <div className="rounded-lg border border-line bg-surface-2 p-2.5"><p className="mb-1 font-semibold text-muted">Previous</p><pre className="whitespace-pre-wrap break-words font-sans">{show(e.previousValue)}</pre></div>}
      {hasNew && <div className="rounded-lg border border-line bg-surface-2 p-2.5"><p className="mb-1 font-semibold text-muted">New</p><pre className="whitespace-pre-wrap break-words font-sans">{show(e.newValue)}</pre></div>}
    </div>
  );
}

function Entry({ e, last, isAdmin }: { e: HistoryEntry; last: boolean; isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const m = metaFor(e.eventType);
  const Icon = m.icon;
  const expandable = (e.previousValue ?? e.newValue) != null || (isAdmin && !!e.hash);
  return (
    <li className="relative flex gap-3 pb-5">
      {!last && <span className="absolute left-[15px] top-8 h-[calc(100%-1.5rem)] w-px bg-line" aria-hidden />}
      <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-4 ring-surface" style={{ background: `rgb(${m.rgb} / .14)`, color: `rgb(${m.rgb})` }}><Icon className="h-4 w-4" /></span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="text-[13px] font-semibold">{m.label}</span>
          {e.visibility === 'INTERNAL' && <span className="badge" data-tone="warn">Internal</span>}
          <time className="text-[11px] text-faint" dateTime={e.createdAt} title={fmtDateTime(e.createdAt)}>{fmtDateTime(e.createdAt)} · {timeAgo(e.createdAt)}</time>
        </div>
        <p className="mt-0.5 break-words text-[13px] text-muted">{e.description}</p>
        <div className="mt-1.5 flex items-center gap-2 text-[11px] text-muted">
          <Avatar name={e.performer.name} color={e.performer.avatarColor ?? (e.performer.role === 'SYSTEM' ? '#64748b' : '#6366f1')} size={18} />
          <span className="font-medium text-ink">{e.performer.name}</span>
          <span className="rounded bg-surface-2 px-1.5 py-px">{ROLE_LABEL[e.performer.role as keyof typeof ROLE_LABEL] ?? e.performer.role}</span>
          <span className="text-faint">#{e.seq}</span>
          {expandable && (
            <button className="ml-auto inline-flex items-center gap-1 text-brand hover:underline" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
              Details <ChevronDown className={cx('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
            </button>
          )}
        </div>
        {open && (
          <div className="animate-fade-in">
            <Values e={e} />
            {isAdmin && e.hash && <p className="mt-2 break-all rounded-lg bg-surface-2 px-2.5 py-1.5 font-mono text-[10px] text-faint">sha256 {e.hash}<br />prev {e.prevHash}</p>}
          </div>
        )}
      </div>
    </li>
  );
}

export function Timeline({ ticketId, refreshKey }: { ticketId: string; refreshKey?: number }) {
  const { user } = useAuth();
  const [group, setGroup] = useState<(typeof GROUPS)[number]['id']>('all');
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  useEffect(() => { const t = setTimeout(() => setDq(q), 250); return () => clearTimeout(t); }, [q]);

  const { data, loading, error, reload } = useAsync(
    () => ticketApi.history(ticketId, { group: group === 'all' ? undefined : group, q: dq, from: from ? new Date(from).toISOString() : undefined, to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined, order: 'asc' }),
    [ticketId, group, dq, from, to, refreshKey], { live: true },
  );
  const [verify, setVerify] = useState<{ valid: boolean; checked: number } | null>(null);
  const [verifying, setVerifying] = useState(false);
  const isAdmin = user?.role === 'ADMIN';
  const items = data?.items ?? [];
  const filtered = group !== 'all' || !!dq || !!from || !!to;
  const rows = useMemo(() => items, [items]);

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3">
        <div className="scroll-x flex gap-1.5" role="group" aria-label="Filter history">
          {GROUPS.map((g) => (
            <button key={g.id} onClick={() => setGroup(g.id)} aria-pressed={group === g.id}
              className={cx('whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors', group === g.id ? 'border-brand bg-brand-soft text-brand-ink' : 'border-line text-muted hover:text-ink')}>{g.label}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
            <input className="input pl-9" placeholder="Search history…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search history" />
          </div>
          <input type="date" className="input w-auto" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
          <span className="text-xs text-faint">to</span>
          <input type="date" className="input w-auto" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
          {filtered && <button className="btn btn-ghost btn-sm" onClick={() => { setGroup('all'); setQ(''); setFrom(''); setTo(''); }}>Clear</button>}
          {isAdmin && (
            <button className="btn btn-secondary btn-sm ml-auto" disabled={verifying} onClick={async () => { setVerifying(true); try { setVerify(await ticketApi.verifyHistory(ticketId)); } finally { setVerifying(false); } }}>
              {verifying ? <Spinner /> : <ShieldCheck className="h-3.5 w-3.5" />}Verify integrity
            </button>
          )}
        </div>
        {verify && (
          <div className={cx('flex items-center gap-2 rounded-lg border px-3 py-2 text-xs', verify.valid ? 'border-ok/30 bg-ok/10' : 'border-bad/30 bg-bad/10')} role="status">
            {verify.valid ? <ShieldCheck className="h-4 w-4 text-ok" /> : <ShieldAlert className="h-4 w-4 text-bad" />}
            {verify.valid ? `All ${verify.checked} records verified — the chain is intact.` : 'Integrity check FAILED: at least one record was altered outside the application.'}
          </div>
        )}
      </div>
      {loading && !data ? <div className="space-y-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}</div>
        : error ? <ErrorState error={error} onRetry={reload} />
        : rows.length === 0 ? <EmptyState title={filtered ? 'No matching events' : 'No history yet'} message={filtered ? 'Try clearing the filters.' : undefined} />
        : <ol aria-label="Ticket history">{rows.map((e, i) => <Entry key={e.id} e={e} last={i === rows.length - 1} isAdmin={isAdmin} />)}</ol>}
    </div>
  );
}
