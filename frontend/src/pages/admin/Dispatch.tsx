import { CheckSquare, GitBranchPlus, Inbox, RefreshCw, Users2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PriorityBadge, SlaBadge, StatusBadge } from '../../components/ui/Badges';
import { EmptyState, ErrorState, Skeleton } from '../../components/ui/Feedback';
import { PageHeader, Person, Section, SkillChips, Tabs } from '../../components/ui/Misc';
import { AssignModal } from '../../features/assignment/AssignModal';
import { RecommendationCard } from '../../features/assignment/RecommendationCard';
import { useAsync } from '../../hooks/useAsync';
import { ticketApi } from '../../services/endpoints';
import { cx, dueIn } from '../../utils/format';

type Mode = 'intake' | 'reassign' | 'qa';
const MODES: Record<Mode, { label: string; kind: 'DEV' | 'TEST'; query: Record<string, string | number>; empty: string; action: string }> = {
  intake: { label: 'Intake queue', kind: 'DEV', query: { scope: 'unassigned', sort: 'priority', order: 'desc', limit: 50 }, empty: 'The intake queue is clear. Nothing is waiting to be assigned.', action: 'Route to member' },
  reassign: { label: 'Reassign', kind: 'DEV', query: { status: 'ASSIGNED,IN_PROGRESS,CODE_REVIEW', sort: 'priority', order: 'desc', limit: 50 }, empty: 'No assigned tickets to move.', action: 'Reassign to member' },
  qa: { label: 'Assign testers', kind: 'TEST', query: { status: 'ASSIGNED,IN_PROGRESS,CODE_REVIEW,QA_PENDING', tester: 'unassigned', sort: 'priority', order: 'desc', limit: 50 }, empty: 'Every active ticket already has a tester.', action: 'Assign tester' },
};

export default function Dispatch() {
  const [mode, setMode] = useState<Mode>('intake');
  const cfg = MODES[mode];
  const queue = useAsync(() => ticketApi.list({ ...cfg.query } as never), [mode], { live: true });
  const [sel, setSel] = useState<string | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [modal, setModal] = useState<{ tickets: string[]; preselect?: string | null } | null>(null);
  const items = queue.data?.items ?? [];

  // keep the selection valid as the queue changes
  useEffect(() => {
    if (!items.length) { setSel(null); return; }
    if (!sel || !items.some((t) => t.ticketId === sel)) setSel(items[0].ticketId);
    setChecked((c) => new Set([...c].filter((k) => items.some((t) => t.ticketId === k))));
  }, [queue.data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setChecked(new Set()); setSel(null); }, [mode]);

  const ticket = items.find((t) => t.ticketId === sel) ?? null;
  const recs = useAsync(() => (sel ? ticketApi.recommendations(sel, cfg.kind) : Promise.resolve(null)), [sel, mode], { live: true });
  const current = recs.data ? (cfg.kind === 'DEV' ? recs.data.ticket.assignee : recs.data.ticket.tester) : null;
  const list = recs.data?.recommendations ?? [];
  const toggle = (k: string) => setChecked((c) => { const n = new Set(c); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const done = () => { queue.reload(); recs.reload(); setChecked(new Set()); };
  const bulkOk = mode === 'intake';
  const best = useMemo(() => list.find((r) => r.bestMatch), [list]);

  return (
    <div>
      <PageHeader title="Dispatch matrix" subtitle="Skill & capacity matching. Scores come from each person’s real skills, workload, availability and history."
        actions={<><button className="btn btn-secondary btn-icon" onClick={() => { queue.reload(); recs.reload(); }} aria-label="Refresh"><RefreshCw className="h-4 w-4" /></button>
          {bulkOk && <button className="btn btn-primary" disabled={checked.size < 1} onClick={() => setModal({ tickets: [...checked] })}><CheckSquare className="h-4 w-4" />Assign selected{checked.size ? ` (${checked.size})` : ''}</button>}</>} />
      <Tabs value={mode} onChange={setMode} className="mb-5" tabs={(Object.keys(MODES) as Mode[]).map((m) => ({ id: m, label: MODES[m].label, count: m === mode ? queue.data?.meta.total : undefined }))} />

      <div className="grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
        <Section title={<span className="inline-flex items-center gap-2"><Inbox className="h-4 w-4 text-muted" />{cfg.label}</span>} flush className="self-start">
          {queue.loading && !queue.data ? <div className="space-y-2 p-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[74px]" />)}</div>
            : queue.error ? <ErrorState error={queue.error} onRetry={queue.reload} />
            : items.length === 0 ? <EmptyState title="All clear" message={cfg.empty} />
            : (
              <ul className="max-h-[70vh] divide-y divide-line overflow-y-auto" role="listbox" aria-label="Tickets to route">
                {items.map((t) => (
                  <li key={t.id} role="option" aria-selected={sel === t.ticketId} className={cx('flex gap-2.5 px-3 py-3 transition-colors', sel === t.ticketId ? 'bg-brand-soft/70' : 'hover:bg-surface-2/70')}>
                    {bulkOk && <input type="checkbox" className="mt-1" aria-label={`Select ${t.ticketId} for bulk assignment`} checked={checked.has(t.ticketId)} onChange={() => toggle(t.ticketId)} />}
                    <button className="min-w-0 flex-1 text-left" onClick={() => setSel(t.ticketId)}>
                      <div className="flex items-center justify-between gap-2"><span className="text-xs font-bold text-brand-ink">{t.ticketId}</span><PriorityBadge priority={t.priority} /></div>
                      <p className="mt-0.5 line-clamp-2 text-[13px] font-medium leading-snug">{t.title}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted"><span>{t.category}</span><SlaBadge sla={t.sla} /><span>{dueIn(t.slaDueAt)}</span>{t.assignee && <span>· {t.assignee.name}</span>}</div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
        </Section>

        <section className="min-w-0 space-y-4">
          {!ticket ? <div className="card"><EmptyState icon={<Users2 className="h-5 w-5" />} title="Select a ticket" message="Pick a ticket from the queue to see ranked recommendations." /></div> : (
            <>
              <div className="card card-pad">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2"><Link to={`/tickets/${ticket.ticketId}`} className="text-sm font-bold text-brand-ink hover:underline">{ticket.ticketId}</Link><StatusBadge status={ticket.status} /><PriorityBadge priority={ticket.priority} /></div>
                    <h2 className="mt-1.5 text-base">{ticket.title}</h2>
                    <p className="mt-1 line-clamp-2 text-xs text-muted">{ticket.description}</p>
                  </div>
                  <div className="text-right text-xs text-muted"><p>Target category</p><p className="mt-0.5 rounded-md border border-line bg-surface-2 px-2 py-1 font-semibold text-ink">{ticket.category}</p></div>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line pt-3">
                  <div><p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-faint">Needs</p>{ticket.requiredSkills?.length ? <SkillChips skills={ticket.requiredSkills} max={10} /> : <span className="text-xs text-muted">No required skills listed</span>}</div>
                  {ticket.assignee && <div><p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-faint">Currently</p><Person user={ticket.assignee} size={22} sub="" /></div>}
                </div>
              </div>

              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-sm">{cfg.kind === 'DEV' ? 'Developers' : 'Testers'} ranked for this ticket</h2>
                  {best && <span className="text-xs text-muted">Best match: <b className="text-ink">{best.name}</b></span>}
                </div>
                {recs.loading && !recs.data ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[300px]" />)}</div>
                  : recs.error ? <div className="card"><ErrorState error={recs.error} onRetry={recs.reload} /></div>
                  : list.length === 0 ? <div className="card"><EmptyState title="No candidates" message="Create staff profiles under Users & staff first." /></div>
                  : (
                    <div className="grid gap-4 pt-1.5 sm:grid-cols-2 xl:grid-cols-3">
                      {list.map((r) => <RecommendationCard key={r.userId} r={r} currentId={current} actionLabel={cfg.action} onSelect={() => setModal({ tickets: [ticket.ticketId], preselect: r.userId })} />)}
                    </div>
                  )}
              </div>
            </>
          )}
        </section>
      </div>
      {modal && <AssignModal open onClose={() => setModal(null)} tickets={modal.tickets} kind={cfg.kind} preselect={modal.preselect} onDone={done} />}
      {void GitBranchPlus}
    </div>
  );
}
