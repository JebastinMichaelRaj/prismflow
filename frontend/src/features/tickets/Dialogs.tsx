import { Plus, Star, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Banner, Spinner } from '../../components/ui/Feedback';
import { SelectField, TextArea, TextField } from '../../components/ui/Form';
import { Modal } from '../../components/ui/Modal';
import { useLive } from '../../context/LiveContext';
import { toApiError } from '../../services/api';
import type { Priority, TicketDetail } from '../../types';
import { cx } from '../../utils/format';

/** Wraps an async submit with busy + server error state shared by every dialog. */
function useSubmit(onClose: () => void) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fieldErrs, setFieldErrs] = useState<Record<string, string>>({});
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setErr(null); setFieldErrs({});
    try { await fn(); onClose(); }
    catch (e) { const a = toApiError(e); setErr(a.message); if (a.details) setFieldErrs(a.details); }
    setBusy(false);
  };
  return { busy, err, fieldErrs, run, setErr };
}

function Footer({ busy, onClose, label, danger, disabled, onSubmit }: { busy: boolean; onClose: () => void; label: string; danger?: boolean; disabled?: boolean; onSubmit: () => void }) {
  return (<>
    <button className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
    <button className={cx('btn', danger ? 'btn-danger' : 'btn-primary')} onClick={onSubmit} disabled={busy || disabled}>{busy ? <Spinner /> : label}</button>
  </>);
}

export function ReasonDialog({ open, onClose, title, description, label = 'Reason', confirmLabel = 'Confirm', danger, minLength = 3, onSubmit }: {
  open: boolean; onClose: () => void; title: string; description?: string; label?: string; confirmLabel?: string; danger?: boolean; minLength?: number; onSubmit: (reason: string) => Promise<unknown>;
}) {
  const [reason, setReason] = useState('');
  const [local, setLocal] = useState<string | null>(null);
  const s = useSubmit(onClose);
  useEffect(() => { if (open) { setReason(''); setLocal(null); s.setErr(null); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = () => { if (reason.trim().length < minLength) return setLocal(`Please provide at least ${minLength} characters`); s.run(() => onSubmit(reason.trim())); };
  return (
    <Modal open={open} onClose={onClose} title={title} description={description} size="sm" footer={<Footer busy={s.busy} onClose={onClose} label={confirmLabel} danger={danger} onSubmit={go} />}>
      <div className="space-y-3">
        {s.err && <Banner tone="bad">{s.err}</Banner>}
        <TextArea label={label} value={reason} onChange={(e) => { setReason(e.target.value); setLocal(null); }} error={local ?? s.fieldErrs.reason} rows={4} maxLength={1000} autoFocus required />
      </div>
    </Modal>
  );
}

export function SubmitReviewDialog({ open, onClose, onSubmit }: { open: boolean; onClose: () => void; onSubmit: (summary: string, details?: string) => Promise<unknown> }) {
  const [summary, setSummary] = useState('');
  const [details, setDetails] = useState('');
  const [fe, setFe] = useState<Record<string, string>>({});
  const s = useSubmit(onClose);
  useEffect(() => { if (open) { setSummary(''); setDetails(''); setFe({}); s.setErr(null); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = () => { if (summary.trim().length < 10) return setFe({ summary: 'Summarise the fix in at least 10 characters' }); s.run(() => onSubmit(summary.trim(), details.trim() || undefined)); };
  return (
    <Modal open={open} onClose={onClose} title="Submit resolution for code review" description="Describe what you changed. Testers read this before they start." footer={<Footer busy={s.busy} onClose={onClose} label="Submit for review" onSubmit={go} />}>
      <div className="space-y-4">
        {s.err && <Banner tone="bad">{s.err}</Banner>}
        <TextArea label="Resolution summary" rows={3} value={summary} onChange={(e) => setSummary(e.target.value)} error={fe.summary ?? s.fieldErrs.summary} maxLength={2000} required autoFocus />
        <TextArea label="Technical details (optional)" rows={5} value={details} onChange={(e) => setDetails(e.target.value)} hint="Root cause, files or services touched, how to verify, rollback notes." maxLength={10000} />
      </div>
    </Modal>
  );
}

export function ProgressDialog({ open, onClose, current, onSubmit }: { open: boolean; onClose: () => void; current: number; onSubmit: (progress: number, note: string) => Promise<unknown> }) {
  const [p, setP] = useState(current);
  const [note, setNote] = useState('');
  const [fe, setFe] = useState<string | null>(null);
  const s = useSubmit(onClose);
  useEffect(() => { if (open) { setP(current); setNote(''); setFe(null); s.setErr(null); } }, [open, current]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = () => { if (note.trim().length < 3) return setFe('Add a short note about what changed'); s.run(() => onSubmit(p, note.trim())); };
  return (
    <Modal open={open} onClose={onClose} title="Post a progress update" description="The requester and admins are notified." size="sm" footer={<Footer busy={s.busy} onClose={onClose} label="Post update" onSubmit={go} />}>
      <div className="space-y-4">
        {s.err && <Banner tone="bad">{s.err}</Banner>}
        <div>
          <label htmlFor="pg" className="label">Progress: <b className="tabular-nums text-ink">{p}%</b></label>
          <input id="pg" type="range" min={0} max={100} step={5} value={p} onChange={(e) => setP(Number(e.target.value))} className="w-full accent-[rgb(var(--c-brand))]" />
        </div>
        <TextArea label="What changed?" rows={3} value={note} onChange={(e) => setNote(e.target.value)} error={fe ?? s.fieldErrs.note} maxLength={500} required />
      </div>
    </Modal>
  );
}

interface Case { name: string; passed: boolean; notes: string }
export function TestResultDialog({ open, onClose, ticket, onSubmit }: { open: boolean; onClose: () => void; ticket: TicketDetail; onSubmit: (b: { result: 'PASSED' | 'FAILED'; comments: string; testCases: Array<{ name: string; passed: boolean; notes?: string }> }) => Promise<unknown> }) {
  const [result, setResult] = useState<'PASSED' | 'FAILED'>('PASSED');
  const [comments, setComments] = useState('');
  const [cases, setCases] = useState<Case[]>([{ name: '', passed: true, notes: '' }]);
  const [fe, setFe] = useState<Record<string, string>>({});
  const s = useSubmit(onClose);
  useEffect(() => { if (open) { setResult('PASSED'); setComments(''); setCases([{ name: '', passed: true, notes: '' }]); setFe({}); s.setErr(null); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const filled = cases.filter((c) => c.name.trim());
  const anyFailed = filled.some((c) => !c.passed);
  const go = () => {
    const e: Record<string, string> = {};
    if (comments.trim().length < 3) e.comments = result === 'FAILED' ? 'Explain what failed so the developer can fix it' : 'Add a short testing comment';
    if (result === 'PASSED' && anyFailed) e.cases = 'A ticket cannot pass while a test case is marked as failed';
    if (result === 'FAILED' && filled.length > 0 && !anyFailed) e.cases = 'Mark at least one failing test case, or remove the cases';
    setFe(e);
    if (Object.keys(e).length) return;
    s.run(() => onSubmit({ result, comments: comments.trim(), testCases: filled.map((c) => ({ name: c.name.trim(), passed: c.passed, notes: c.notes.trim() || undefined })) }));
  };
  const upd = (i: number, patch: Partial<Case>) => setCases((l) => l.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  return (
    <Modal open={open} onClose={onClose} size="lg" title={`Record test result · ${ticket.ticketId}`} description="Failed tickets return to the developer with your feedback; passed tickets are resolved."
      footer={<Footer busy={s.busy} onClose={onClose} label={result === 'PASSED' ? 'Approve ticket' : 'Return to developer'} danger={result === 'FAILED'} onSubmit={go} />}>
      <div className="space-y-5">
        {s.err && <Banner tone="bad">{s.err}</Banner>}
        {ticket.resolution && <div className="rounded-lg border border-line bg-surface-2/60 p-3 text-xs"><p className="mb-1 font-semibold">Developer’s resolution</p><p className="whitespace-pre-wrap text-muted">{ticket.resolution.summary}</p></div>}
        <fieldset>
          <legend className="label">Outcome</legend>
          <div className="grid grid-cols-2 gap-2">
            {(['PASSED', 'FAILED'] as const).map((r) => (
              <label key={r} className={cx('flex cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-[13px] font-semibold transition-colors', result === r ? (r === 'PASSED' ? 'border-ok bg-ok/10 text-ok' : 'border-bad bg-bad/10 text-bad') : 'border-line text-muted hover:text-ink')}>
                <input type="radio" className="sr-only" name="result" checked={result === r} onChange={() => setResult(r)} />{r === 'PASSED' ? 'Passed' : 'Failed'}
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <p className="label">Test cases (optional)</p>
          <div className="space-y-2">
            {cases.map((c, i) => (
              <div key={i} className="grid grid-cols-[1fr_auto_auto] items-start gap-2 sm:grid-cols-[1.4fr_1fr_auto_auto]">
                <input className="input" placeholder="Test case name" value={c.name} onChange={(e) => upd(i, { name: e.target.value })} aria-label={`Test case ${i + 1} name`} />
                <input className="input col-span-3 order-last sm:order-none sm:col-span-1" placeholder="Notes" value={c.notes} onChange={(e) => upd(i, { notes: e.target.value })} aria-label={`Test case ${i + 1} notes`} />
                <label className={cx('flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium', c.passed ? 'border-ok/40 text-ok' : 'border-bad/40 text-bad')}><input type="checkbox" checked={c.passed} onChange={(e) => upd(i, { passed: e.target.checked })} />{c.passed ? 'Pass' : 'Fail'}</label>
                <button className="btn btn-ghost btn-icon" onClick={() => setCases((l) => (l.length > 1 ? l.filter((_, j) => j !== i) : [{ name: '', passed: true, notes: '' }]))} aria-label={`Remove test case ${i + 1}`}><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
          <button className="btn btn-ghost btn-sm mt-2" onClick={() => setCases((l) => [...l, { name: '', passed: true, notes: '' }])}><Plus className="h-3.5 w-3.5" />Add test case</button>
          {fe.cases && <p role="alert" className="mt-1 text-xs text-bad">{fe.cases}</p>}
        </div>
        <TextArea label="Testing comments" rows={4} value={comments} onChange={(e) => setComments(e.target.value)} error={fe.comments ?? s.fieldErrs.comments} maxLength={3000} required />
      </div>
    </Modal>
  );
}

export function FeedbackDialog({ open, onClose, onSubmit }: { open: boolean; onClose: () => void; onSubmit: (rating: number, comment?: string) => Promise<unknown> }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [fe, setFe] = useState<string | null>(null);
  const s = useSubmit(onClose);
  useEffect(() => { if (open) { setRating(0); setComment(''); setFe(null); s.setErr(null); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = () => { if (!rating) return setFe('Choose a rating'); s.run(() => onSubmit(rating, comment.trim() || undefined)); };
  return (
    <Modal open={open} onClose={onClose} title="How did we do?" description="Your feedback goes to the service desk." size="sm" footer={<Footer busy={s.busy} onClose={onClose} label="Send feedback" onSubmit={go} />}>
      <div className="space-y-4">
        {s.err && <Banner tone="bad">{s.err}</Banner>}
        <div role="radiogroup" aria-label="Rating" className="flex justify-center gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => { setRating(n); setFe(null); }} className="rounded-lg p-1.5 hover:bg-surface-2">
              <Star className={cx('h-8 w-8 transition-colors', n <= rating ? 'fill-warn text-warn' : 'text-line')} />
            </button>
          ))}
        </div>
        {fe && <p role="alert" className="text-center text-xs text-bad">{fe}</p>}
        <TextArea label="Comments (optional)" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={2000} />
      </div>
    </Modal>
  );
}

export function EditTicketDialog({ open, onClose, ticket, isAdmin, onSubmit }: { open: boolean; onClose: () => void; ticket: TicketDetail; isAdmin: boolean; onSubmit: (patch: Record<string, unknown>) => Promise<unknown> }) {
  const { meta } = useLive();
  const [f, setF] = useState({ title: ticket.title, description: ticket.description, category: ticket.category, priority: ticket.priority as Priority, dueDate: '' });
  const [fe, setFe] = useState<Record<string, string>>({});
  const s = useSubmit(onClose);
  useEffect(() => { if (open) { setF({ title: ticket.title, description: ticket.description, category: ticket.category, priority: ticket.priority, dueDate: ticket.dueDate ? ticket.dueDate.slice(0, 16) : '' }); setFe({}); s.setErr(null); } }, [open, ticket]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = () => {
    const e: Record<string, string> = {};
    if (f.title.trim().length < 5) e.title = 'Title needs at least 5 characters';
    if (f.description.trim().length < 10) e.description = 'Description needs at least 10 characters';
    setFe(e);
    if (Object.keys(e).length) return;
    const patch: Record<string, unknown> = {};
    if (f.title.trim() !== ticket.title) patch.title = f.title.trim();
    if (f.description.trim() !== ticket.description) patch.description = f.description.trim();
    if (isAdmin) {
      if (f.category !== ticket.category) patch.category = f.category;
      if (f.priority !== ticket.priority) patch.priority = f.priority;
      const was = ticket.dueDate ? ticket.dueDate.slice(0, 16) : '';
      if (f.dueDate !== was) patch.dueDate = f.dueDate ? new Date(f.dueDate).toISOString() : null;
    }
    if (!Object.keys(patch).length) return setFe({ _: 'You haven’t changed anything' });
    s.run(() => onSubmit(patch));
  };
  return (
    <Modal open={open} onClose={onClose} title={`Edit ${ticket.ticketId}`} size="lg" footer={<Footer busy={s.busy} onClose={onClose} label="Save changes" onSubmit={go} />}>
      <div className="space-y-4">
        {(s.err || fe._) && <Banner tone={fe._ ? 'warn' : 'bad'}>{s.err ?? fe._}</Banner>}
        <TextField label="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} error={fe.title ?? s.fieldErrs.title} maxLength={160} />
        <TextArea label="Description" rows={6} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} error={fe.description ?? s.fieldErrs.description} maxLength={10000} />
        {isAdmin && (
          <div className="grid gap-4 sm:grid-cols-3">
            <SelectField label="Category" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} hint="Changing it resets required skills to the category defaults.">{meta?.categories.map((c) => <option key={c.id}>{c.name}</option>)}</SelectField>
            <SelectField label="Priority" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as Priority })} hint="Recalculates the SLA deadline.">{meta?.priorities.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</SelectField>
            <TextField label="Due date" type="datetime-local" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} error={s.fieldErrs.dueDate} />
          </div>
        )}
      </div>
    </Modal>
  );
}
