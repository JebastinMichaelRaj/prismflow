import { Paperclip, X } from 'lucide-react';
import { FormEvent, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Banner, Spinner } from '../../components/ui/Feedback';
import { SelectField, TextArea, TextField } from '../../components/ui/Form';
import { PageHeader, Section } from '../../components/ui/Misc';
import { useLive } from '../../context/LiveContext';
import { useToast } from '../../context/ToastContext';
import { toApiError } from '../../services/api';
import { ticketApi } from '../../services/endpoints';
import type { Priority } from '../../types';
import { fmtBytes } from '../../utils/format';

const HINT: Record<Priority, string> = { LOW: 'Minor issue, workaround exists', MEDIUM: 'Affects my work, no deadline pressure', HIGH: 'Blocks important work', CRITICAL: 'Business-critical outage' };

export default function NewTicket() {
  const { meta } = useLive();
  const nav = useNavigate();
  const toast = useToast();
  const [f, setF] = useState({ title: '', description: '', category: '', priority: 'MEDIUM' as Priority });
  const [files, setFiles] = useState<File[]>([]);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const fe: Record<string, string> = {};
    if (f.title.trim().length < 5) fe.title = 'Give your ticket a descriptive title (5+ characters)';
    if (f.description.trim().length < 10) fe.description = 'Describe the problem in at least 10 characters';
    if (!f.category) fe.category = 'Choose a category';
    const big = files.find((x) => x.size > 5 * 1024 * 1024);
    if (big) fe.files = `${big.name} is larger than 5 MB`;
    setErrs(fe);
    if (Object.keys(fe).length) return;
    setBusy(true); setErr(null);
    try {
      const t = await ticketApi.create({ title: f.title.trim(), description: f.description.trim(), category: f.category, priority: f.priority });
      if (files.length) {
        try { await ticketApi.upload(t.ticketId, files); } catch (e2) { toast.error('Ticket created, but an attachment failed', toApiError(e2).message); }
      }
      toast.success(`${t.ticketId} created`, 'The service desk has been notified.');
      nav(`/tickets/${t.ticketId}`, { replace: true });
    } catch (e2) {
      const a = toApiError(e2);
      if (a.details) setErrs(a.details);
      setErr(a.message);
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Raise a ticket" subtitle="Tell us what’s wrong. You can follow progress here as it moves through the lifecycle." />
      <Section>
        <form onSubmit={submit} className="space-y-5" noValidate>
          {err && <Banner tone="bad">{err}</Banner>}
          <TextField label="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} error={errs.title} maxLength={160} placeholder="e.g. Quarterly report fails with a timeout" required />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label="Category" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} error={errs.category} required>
              <option value="">Select a category…</option>
              {meta?.categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
            </SelectField>
            <SelectField label="How urgent is it?" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as Priority })} error={errs.priority} hint={`${HINT[f.priority]}. The service desk may adjust this.`}>
              {meta?.priorities.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </SelectField>
          </div>
          <TextArea label="Description" rows={7} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} error={errs.description} maxLength={10000} placeholder="What happened, what did you expect, and how can we reproduce it? Include error messages." required />
          <div>
            <p className="label">Attachments (optional)</p>
            <input ref={ref} type="file" hidden multiple accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.docx,.xlsx,.txt,.log,.csv,.json,.md" onChange={(e) => { setFiles((x) => [...x, ...Array.from(e.target.files ?? [])].slice(0, 5)); e.target.value = ''; }} />
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => ref.current?.click()}><Paperclip className="h-3.5 w-3.5" />Add files</button>
            <span className="ml-2 text-[11px] text-faint">Screenshots, logs, documents — up to 5 MB each</span>
            {files.length > 0 && <ul className="mt-2 space-y-1">{files.map((x, i) => <li key={i} className="flex items-center gap-2 rounded-lg bg-surface-2 px-2.5 py-1.5 text-xs"><Paperclip className="h-3 w-3 text-muted" /><span className="min-w-0 flex-1 truncate">{x.name}</span><span className="text-faint">{fmtBytes(x.size)}</span><button type="button" onClick={() => setFiles((l) => l.filter((_, j) => j !== i))} aria-label={`Remove ${x.name}`}><X className="h-3.5 w-3.5" /></button></li>)}</ul>}
            {errs.files && <p role="alert" className="mt-1 text-xs text-bad">{errs.files}</p>}
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-line pt-4">
            <Link to="/tickets" className="btn btn-secondary">Cancel</Link>
            <button className="btn btn-primary" disabled={busy}>{busy ? <><Spinner />Submitting…</> : 'Submit ticket'}</button>
          </div>
        </form>
      </Section>
    </div>
  );
}
