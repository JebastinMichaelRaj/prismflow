import { Lock, MessageSquare, Paperclip, Reply, Send, X, HelpCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { EmptyState, ErrorState, Skeleton, Spinner } from '../../components/ui/Feedback';
import { Avatar, Tabs } from '../../components/ui/Misc';
import { Banner } from '../../components/ui/Feedback';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useAsync } from '../../hooks/useAsync';
import { toApiError } from '../../services/api';
import { ticketApi } from '../../services/endpoints';
import type { AttachmentInfo, CommentItem, TicketDetail } from '../../types';
import { cx, fmtBytes, fmtDateTime, ROLE_LABEL, saveBlob, timeAgo } from '../../utils/format';

function Attached({ items }: { items: CommentItem['attachments'] }) {
  const toast = useToast();
  const files = items.filter((a): a is AttachmentInfo => 'name' in a);
  if (!files.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {files.map((f) => (
        <button key={f.id} className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface-2 px-2 py-1 text-[11px] hover:border-brand/50"
          onClick={async () => { try { saveBlob(await ticketApi.download(f.id), f.name); } catch (e) { toast.fail(e, 'Download failed'); } }}>
          <Paperclip className="h-3 w-3 text-muted" />{f.name}<span className="text-faint">{fmtBytes(f.size)}</span>
        </button>
      ))}
    </div>
  );
}

function Thread({ items, onReply, internal }: { items: CommentItem[]; onReply: (c: CommentItem) => void; internal: boolean }) {
  const byId = new Map(items.map((c) => [c.id, c]));
  return (
    <ul className="space-y-4">
      {items.map((c) => {
        const parent = c.replyTo ? byId.get(c.replyTo) : null;
        return (
          <li key={c.id} className="flex gap-3">
            <Avatar name={c.author.name} color={c.author.avatarColor} size={32} />
            <div className={cx('min-w-0 flex-1 rounded-xl border px-3.5 py-2.5', internal ? 'border-warn/25 bg-warn/[0.06]' : 'border-line bg-surface-2/60', c.unread && 'ring-2 ring-brand/25')}>
              <div className="flex flex-wrap items-center gap-x-2 text-xs">
                <span className="text-[13px] font-semibold">{c.author.name}</span>
                <span className="rounded bg-surface px-1.5 py-px text-[10px] text-muted">{ROLE_LABEL[c.author.role as keyof typeof ROLE_LABEL] ?? c.author.role}</span>
                {c.kind && c.kind !== 'NOTE' && <span className="badge" data-tone="info">{c.kind === 'TECHNICAL' ? 'Technical' : 'Test'}</span>}
                {c.infoRequest && <span className="badge" data-tone="warn"><HelpCircle className="h-3 w-3" />Info request</span>}
                {c.unread && <span className="badge" data-tone="info">New</span>}
                <time className="text-faint" title={fmtDateTime(c.createdAt)}>{timeAgo(c.createdAt)}</time>
              </div>
              {parent && <p className="mt-1.5 truncate border-l-2 border-line pl-2 text-[11px] text-muted">↳ {parent.author.name}: {parent.body}</p>}
              <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed">{c.body}</p>
              <Attached items={c.attachments} />
              <button className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-muted hover:text-brand" onClick={() => onReply(c)}><Reply className="h-3 w-3" />Reply</button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Composer({ ticket, internal, replyTo, clearReply, onPosted }: { ticket: TicketDetail; internal: boolean; replyTo: CommentItem | null; clearReply: () => void; onPosted: () => void }) {
  const toast = useToast();
  const { user } = useAuth();
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [info, setInfo] = useState(false);
  const [kind, setKind] = useState<'NOTE' | 'TECHNICAL' | 'TEST'>('NOTE');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const team = user?.role !== 'USER';

  const send = async () => {
    if (!body.trim()) return setErr('Write something first');
    setBusy(true); setErr(null);
    try {
      let attachmentIds: string[] | undefined;
      if (files.length) attachmentIds = (await ticketApi.upload(ticket.ticketId, files, { internal })).map((a) => a.id);
      if (internal) await ticketApi.addNote(ticket.ticketId, { body: body.trim(), kind, attachmentIds, replyTo: replyTo?.id });
      else await ticketApi.addComment(ticket.ticketId, { body: body.trim(), attachmentIds, replyTo: replyTo?.id, infoRequest: info || undefined });
      setBody(''); setFiles([]); setInfo(false); clearReply(); onPosted();
    } catch (e) { setErr(toApiError(e).message); toast.fail(e, 'Could not post'); }
    setBusy(false);
  };

  return (
    <div className="mt-5 rounded-xl border border-line bg-surface p-3">
      {replyTo && <div className="mb-2 flex items-center gap-2 rounded-lg bg-surface-2 px-2.5 py-1.5 text-xs text-muted"><Reply className="h-3 w-3" /><span className="min-w-0 flex-1 truncate">Replying to {replyTo.author.name}: {replyTo.body}</span><button onClick={clearReply} aria-label="Cancel reply"><X className="h-3.5 w-3.5" /></button></div>}
      <textarea className="input min-h-[84px] border-0 bg-transparent px-1 focus:ring-0" placeholder={internal ? 'Write an internal note — only staff, testers and admins can see this…' : 'Write a comment visible to the requester and the team…'} value={body} onChange={(e) => setBody(e.target.value)} aria-label={internal ? 'Internal note' : 'Comment'} maxLength={5000} />
      {files.length > 0 && <div className="mb-2 flex flex-wrap gap-1.5">{files.map((f, i) => <span key={i} className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-1 text-[11px]"><Paperclip className="h-3 w-3" />{f.name}<button onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}><X className="h-3 w-3" /></button></span>)}</div>}
      {err && <p role="alert" className="mb-2 text-xs text-bad">{err}</p>}
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2.5">
        <input ref={fileRef} type="file" multiple hidden onChange={(e) => { setFiles((f) => [...f, ...Array.from(e.target.files ?? [])].slice(0, 5)); e.target.value = ''; }} />
        <button className="btn btn-ghost btn-sm" onClick={() => fileRef.current?.click()}><Paperclip className="h-3.5 w-3.5" />Attach</button>
        {internal && (
          <select className="input h-8 w-auto py-0 text-xs" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label="Note type">
            <option value="NOTE">General note</option><option value="TECHNICAL">Technical note</option><option value="TEST">Test note</option>
          </select>
        )}
        {!internal && team && <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted"><input type="checkbox" checked={info} onChange={(e) => setInfo(e.target.checked)} />Request more information</label>}
        <button className="btn btn-primary btn-sm ml-auto" disabled={busy || !body.trim()} onClick={send}>{busy ? <Spinner /> : <Send className="h-3.5 w-3.5" />}{internal ? 'Post note' : 'Post comment'}</button>
      </div>
    </div>
  );
}

export function Discussion({ ticket }: { ticket: TicketDetail }) {
  const { user } = useAuth();
  const team = user?.role !== 'USER';
  const [tab, setTab] = useState<'public' | 'internal'>('public');
  const [reply, setReply] = useState<CommentItem | null>(null);
  const pub = useAsync(() => ticketApi.comments(ticket.ticketId), [ticket.ticketId], { live: true });
  const notes = useAsync(() => (team ? ticketApi.notes(ticket.ticketId) : Promise.resolve([] as CommentItem[])), [ticket.ticketId, team], { live: true });
  const unreadPub = (pub.data ?? []).filter((c) => c.unread).length;
  const unreadNotes = (notes.data ?? []).filter((c) => c.unread).length;

  // opening a tab marks its items read (after a short delay so the "New" markers are visible first)
  useEffect(() => {
    const t = setTimeout(async () => {
      if (tab === 'public' && unreadPub) { await ticketApi.readComments(ticket.ticketId).catch(() => undefined); }
      if (tab === 'internal' && unreadNotes) { await ticketApi.readNotes(ticket.ticketId).catch(() => undefined); }
    }, 2500);
    return () => clearTimeout(t);
  }, [tab, unreadPub, unreadNotes, ticket.ticketId]);

  const cur = tab === 'public' ? pub : notes;
  const items = cur.data ?? [];
  const blocked = !ticket.flags.canComment;
  return (
    <div>
      {team && <Tabs value={tab} onChange={(t) => { setTab(t); setReply(null); }} className="mb-4"
        tabs={[{ id: 'public', label: 'Public comments', count: pub.data?.length, dot: unreadPub > 0 }, { id: 'internal', label: 'Internal notes', count: notes.data?.length, dot: unreadNotes > 0 }]} />}
      {tab === 'internal' ? (
        <Banner tone="warn" className="mb-4 flex items-center gap-2"><Lock className="h-3.5 w-3.5 shrink-0" />Internal notes are never sent to the requester — not in the interface and not in API responses.</Banner>
      ) : team ? (
        <Banner tone="info" className="mb-4">Public comments are visible to <b>{ticket.creator.name}</b> and the team.</Banner>
      ) : null}
      {cur.loading && !cur.data ? <div className="space-y-3"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
        : cur.error ? <ErrorState error={cur.error} onRetry={cur.reload} />
        : items.length === 0 ? <EmptyState icon={<MessageSquare className="h-5 w-5" />} title={tab === 'internal' ? 'No internal notes yet' : 'No comments yet'} message={tab === 'public' ? 'Start the conversation — comments notify the people on this ticket.' : 'Capture findings, repro steps and handover details for the team.'} />
        : <Thread items={items} onReply={setReply} internal={tab === 'internal'} />}
      {(tab === 'internal' ? ticket.flags.canNote : !blocked) ? (
        <Composer key={tab} ticket={ticket} internal={tab === 'internal'} replyTo={reply} clearReply={() => setReply(null)} onPosted={() => { cur.reload(); }} />
      ) : <p className="mt-4 text-center text-xs text-muted">Comments are closed on this ticket.</p>}
    </div>
  );
}
