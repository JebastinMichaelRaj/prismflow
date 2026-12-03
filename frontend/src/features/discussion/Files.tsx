import { Download, FileText, Image as ImageIcon, Lock, Paperclip, UploadCloud } from 'lucide-react';
import { DragEvent, useRef, useState } from 'react';
import { EmptyState, ErrorState, Skeleton, Spinner } from '../../components/ui/Feedback';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { ticketApi } from '../../services/endpoints';
import type { TicketDetail } from '../../types';
import { cx, fmtBytes, fmtDateTime, saveBlob } from '../../utils/format';

const ACCEPT = '.png,.jpg,.jpeg,.gif,.webp,.pdf,.docx,.xlsx,.txt,.log,.csv,.json,.md';
const MAX_MB = 5;

export function Files({ ticket, onChanged }: { ticket: TicketDetail; onChanged: () => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const team = user?.role !== 'USER';
  const { data, loading, error, reload } = useAsync(() => ticketApi.attachments(ticket.ticketId), [ticket.ticketId], { live: true });
  const [internal, setInternal] = useState(false);
  const [report, setReport] = useState(false);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const closed = ['CLOSED', 'CANCELLED', 'REJECTED'].includes(ticket.status);

  const upload = async (list: File[]) => {
    if (!list.length) return;
    const big = list.find((f) => f.size > MAX_MB * 1024 * 1024);
    if (big) return toast.error('File too large', `${big.name} is over ${MAX_MB} MB.`);
    setBusy(true);
    try {
      const saved = await ticketApi.upload(ticket.ticketId, list.slice(0, 5), { internal: team && internal, testReport: user?.role === 'TESTER' && report });
      toast.success(`${saved.length} file${saved.length > 1 ? 's' : ''} uploaded`);
      await reload(); onChanged();
    } catch (e) { toast.fail(e, 'Upload failed'); }
    setBusy(false);
  };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); if (!closed) upload(Array.from(e.dataTransfer.files)); };

  return (
    <div>
      {!closed && (
        <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}
          className={cx('mb-5 rounded-xl border-2 border-dashed p-5 text-center transition-colors', drag ? 'border-brand bg-brand-soft' : 'border-line')}>
          <UploadCloud className="mx-auto h-6 w-6 text-faint" />
          <p className="mt-2 text-[13px]">Drag files here or <button className="font-medium text-brand hover:underline" onClick={() => ref.current?.click()}>browse</button></p>
          <p className="mt-0.5 text-[11px] text-faint">Images, PDF, Word/Excel, text, CSV, JSON — up to {MAX_MB} MB each, 5 files at a time. Contents are verified.</p>
          <input ref={ref} type="file" hidden multiple accept={ACCEPT} onChange={(e) => { upload(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
          {team && (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-xs text-muted">
              <label className="flex cursor-pointer items-center gap-1.5"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />Internal only</label>
              {user?.role === 'TESTER' && <label className="flex cursor-pointer items-center gap-1.5"><input type="checkbox" checked={report} onChange={(e) => setReport(e.target.checked)} />Test report</label>}
            </div>
          )}
          {busy && <p className="mt-3 inline-flex items-center gap-2 text-xs text-muted"><Spinner />Uploading and verifying…</p>}
        </div>
      )}
      {loading && !data ? <Skeleton className="h-16" />
        : error ? <ErrorState error={error} onRetry={reload} />
        : !data?.length ? <EmptyState icon={<Paperclip className="h-5 w-5" />} title="No attachments" message="Screenshots, logs and documents added to this ticket appear here." />
        : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {data.map((a) => {
              const Icon = a.mimeType.startsWith('image/') ? ImageIcon : FileText;
              return (
                <li key={a.id} className="flex items-center gap-3 px-3.5 py-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted"><Icon className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium">{a.name}</p>
                    <p className="text-[11px] text-muted">{fmtBytes(a.size)} · {a.uploadedBy.name ?? 'Unknown'} · {fmtDateTime(a.createdAt)}</p>
                  </div>
                  {a.kind === 'TEST_REPORT' && <span className="badge" data-tone="ok">Test report</span>}
                  {a.visibility === 'INTERNAL' && <span className="badge" data-tone="warn"><Lock className="h-3 w-3" />Internal</span>}
                  <button className="btn btn-secondary btn-sm" onClick={async () => { try { saveBlob(await ticketApi.download(a.id), a.name); } catch (e) { toast.fail(e, 'Download failed'); } }}><Download className="h-3.5 w-3.5" />Download</button>
                </li>
              );
            })}
          </ul>
        )}
    </div>
  );
}
