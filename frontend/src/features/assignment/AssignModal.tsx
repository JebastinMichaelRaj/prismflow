import { ShieldAlert } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Banner, ErrorState, Skeleton, Spinner } from '../../components/ui/Feedback';
import { TextArea, TextField } from '../../components/ui/Form';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { SkillChips } from '../../components/ui/Misc';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { toApiError } from '../../services/api';
import { AssignBody, ticketApi } from '../../services/endpoints';
import type { Recommendation } from '../../types';
import { RecommendationCard } from './RecommendationCard';

interface Props {
  open: boolean;
  onClose: () => void;
  /** one id for a normal assignment, several for bulk */
  tickets: string[];
  kind: 'DEV' | 'TEST';
  preselect?: string | null;
  onDone: () => void;
}

const toIso = (v: string) => (v ? new Date(v).toISOString() : undefined);
const nowLocal = () => { const d = new Date(Date.now() - new Date().getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };

export function AssignModal({ open, onClose, tickets, kind, preselect, onDone }: Props) {
  const toast = useToast();
  const bulk = tickets.length > 1;
  const rep = tickets[0];
  const recs = useAsync(() => (open && rep ? ticketApi.recommendations(rep, kind) : Promise.resolve(null)), [open, rep, kind]);
  const [sel, setSel] = useState<string | null>(null);
  const [instructions, setInstructions] = useState('');
  const [deadline, setDeadline] = useState('');
  const [expected, setExpected] = useState('');
  const [override, setOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [reassignReason, setReassignReason] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open) { setSel(preselect ?? null); setInstructions(''); setDeadline(''); setExpected(''); setOverride(false); setOverrideReason(''); setReassignReason(''); setErr(null); setFe({}); setConfirm(false); }
  }, [open, preselect, rep]);

  const list = recs.data?.recommendations ?? [];
  const info = recs.data?.ticket;
  const current = info ? (kind === 'DEV' ? info.assignee : info.tester) : null;
  const chosen: Recommendation | undefined = useMemo(() => list.find((r) => r.userId === sel), [list, sel]);
  const blocked = !!chosen && !chosen.eligible;
  const isReassign = !bulk && !!current;

  useEffect(() => { if (!blocked) { setOverride(false); setOverrideReason(''); } }, [blocked]);

  const validate = () => {
    const e: Record<string, string> = {};
    if (!sel) e.assignee = 'Choose someone to assign';
    if (blocked && !override) e.override = 'This person is blocked. Tick “Override” to assign anyway.';
    if (blocked && override && overrideReason.trim().length < 5) e.overrideReason = 'Explain the override (at least 5 characters)';
    if (deadline && new Date(deadline) < new Date()) e.deadline = 'Deadline must be in the future';
    if (expected && new Date(expected) < new Date()) e.expected = 'Expected completion must be in the future';
    if (deadline && expected && new Date(expected) > new Date(deadline)) e.expected = 'Expected completion must not be after the deadline';
    setFe(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (confirmed = false) => {
    if (!validate()) return;
    if (isReassign && !confirmed) return setConfirm(true);
    setBusy(true); setErr(null);
    const body: AssignBody = {
      assigneeId: sel!, instructions: instructions.trim() || undefined, deadline: toIso(deadline), expectedCompletion: toIso(expected),
      ...(blocked && override ? { override: true, overrideReason: overrideReason.trim() } : {}),
      ...(isReassign ? { confirmReassign: true, reassignReason: reassignReason.trim() || undefined } : {}),
    };
    try {
      if (bulk) {
        const r = await ticketApi.assignBulk({ ...body, tickets });
        if (r.failed) toast.error(`${r.failed} of ${tickets.length} could not be assigned`, r.results.filter((x) => !x.ok).map((x) => `${x.ticket}: ${x.error}`).join(' · '));
        if (r.succeeded) toast.success(`${r.succeeded} ticket${r.succeeded > 1 ? 's' : ''} assigned`);
      } else {
        await (kind === 'DEV' ? ticketApi.assign(rep, body) : ticketApi.assignTester(rep, body));
        toast.success(isReassign ? 'Reassigned' : kind === 'DEV' ? 'Developer assigned' : 'Tester assigned', `${chosen?.name} has been notified.`);
      }
      setConfirm(false); onDone(); onClose();
    } catch (e) {
      const a = toApiError(e);
      setConfirm(false);
      setErr(a.message);
      if (a.details) setFe((x) => ({ ...x, ...a.details }));
    }
    setBusy(false);
  };

  const noun = kind === 'DEV' ? 'developer' : 'tester';
  return (
    <>
      <Modal
        open={open} onClose={onClose} size="xl"
        title={bulk ? `Assign ${tickets.length} tickets` : isReassign ? `Reassign ${noun}` : `Assign ${noun}`}
        description={bulk ? 'Recommendations are computed from the first selected ticket; the server re-checks each ticket.' : info ? `${info.ticketId} · ${info.category} · ${info.priority.toLowerCase()} priority` : undefined}
        footer={<>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-primary" onClick={() => submit(false)} disabled={busy || !sel || recs.loading}>{busy ? <Spinner /> : isReassign ? 'Review reassignment' : bulk ? `Assign ${tickets.length} tickets` : `Assign ${noun}`}</button>
        </>}
      >
        {recs.loading && !recs.data ? <div className="grid gap-3 sm:grid-cols-2"><Skeleton className="h-52" /><Skeleton className="h-52" /></div>
          : recs.error ? <ErrorState error={recs.error} onRetry={recs.reload} />
          : (
            <div className="space-y-5">
              {err && <Banner tone="bad">{err}</Banner>}
              {info && info.requiredSkills.length > 0 && (
                <div className="rounded-lg border border-line bg-surface-2/60 px-3 py-2.5">
                  <p className="mb-1.5 text-xs font-medium text-muted">Required skills (level needed)</p>
                  <SkillChips skills={info.requiredSkills} max={12} />
                </div>
              )}
              <div>
                <p className="label">Choose a {noun}</p>
                <div className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup" aria-label={`Candidate ${noun}s`}>
                  {list.map((r) => <RecommendationCard key={r.userId} r={r} selected={sel === r.userId} onSelect={() => setSel(r.userId)} currentId={current} actionLabel="Select" />)}
                  {!list.length && <p className="col-span-full py-6 text-center text-sm text-muted">No {noun}s with a profile exist yet. Create one under Users & staff.</p>}
                </div>
                {fe.assignee && <p role="alert" className="mt-1.5 text-xs text-bad">{fe.assignee}</p>}
              </div>

              {blocked && chosen && (
                <div className="rounded-xl border border-warn/40 bg-warn/10 p-3.5">
                  <p className="flex items-center gap-2 text-[13px] font-semibold"><ShieldAlert className="h-4 w-4 text-warn" />{chosen.name} is {chosen.blockers.map((b) => (b === 'UNAVAILABLE' ? 'unavailable' : 'at maximum capacity')).join(' and ')}</p>
                  <p className="mt-1 text-xs text-muted">Assignment is blocked by default. As an admin you can override; the override and your reason are written to the audit log.</p>
                  <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-[13px]"><input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} />Override and assign anyway</label>
                  {fe.override && <p role="alert" className="mt-1 text-xs text-bad">{fe.override}</p>}
                  {override && <TextArea className="mt-2.5" label="Override reason (audited)" rows={2} value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} error={fe.overrideReason} required />}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <TextField label="Assignment deadline" type="datetime-local" min={nowLocal()} value={deadline} onChange={(e) => setDeadline(e.target.value)} error={fe.deadline} />
                <TextField label="Expected completion" type="datetime-local" min={nowLocal()} value={expected} onChange={(e) => setExpected(e.target.value)} error={fe.expectedCompletion ?? fe.expected} />
              </div>
              <TextArea label="Assignment instructions" rows={3} placeholder="Context, constraints or things to check first…" value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={2000} />
            </div>
          )}
      </Modal>
      <ConfirmDialog
        open={confirm} title={`Reassign to ${chosen?.name ?? 'this person'}?`} confirmLabel="Confirm reassignment" busy={busy}
        onCancel={() => setConfirm(false)} onConfirm={() => submit(true)}
        message={<><p>The ticket will move back to <b>Assigned</b> and the new {noun} must accept it again. The previous {noun} is notified and keeps read-only access to their past work.</p><p>This creates a permanent entry in the ticket history.</p></>}
      >
        <TextArea className="mt-3" label="Reason (optional)" rows={2} value={reassignReason} onChange={(e) => setReassignReason(e.target.value)} />
      </ConfirmDialog>
    </>
  );
}
