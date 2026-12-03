import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { withTransaction } from '../config/db';
import { Attachment } from '../models/Attachment';
import { Ticket } from '../models/Ticket';
import { ApiError } from '../utils/ApiError';
import { Viewer, findVisibleTicket } from './access';
import { recordHistory } from './historyService';
import { notify, pushTicketUpdate } from './notificationService';
import { actorOf } from './ticketService';

export const UPLOAD_ROOT = path.resolve(env.UPLOAD_DIR);

interface TypeRule {
  mime: string;
  check: (b: Buffer) => boolean;
  kind: 'SCREENSHOT' | 'DOCUMENT';
}
const startsWith = (b: Buffer, sig: number[], offset = 0) => sig.every((v, i) => b[offset + i] === v);
const looksLikeText = (b: Buffer) => {
  if (b.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(b);
    return true;
  } catch {
    return false;
  }
};

/** Allow-list keyed by extension. The file's *content* must match its extension (magic-byte check);
 * the client-supplied Content-Type is ignored. */
const RULES: Record<string, TypeRule> = {
  png: { mime: 'image/png', kind: 'SCREENSHOT', check: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47]) },
  jpg: { mime: 'image/jpeg', kind: 'SCREENSHOT', check: (b) => startsWith(b, [0xff, 0xd8, 0xff]) },
  jpeg: { mime: 'image/jpeg', kind: 'SCREENSHOT', check: (b) => startsWith(b, [0xff, 0xd8, 0xff]) },
  gif: { mime: 'image/gif', kind: 'SCREENSHOT', check: (b) => startsWith(b, [0x47, 0x49, 0x46, 0x38]) },
  webp: { mime: 'image/webp', kind: 'SCREENSHOT', check: (b) => startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8) },
  pdf: { mime: 'application/pdf', kind: 'DOCUMENT', check: (b) => startsWith(b, [0x25, 0x50, 0x44, 0x46, 0x2d]) },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', kind: 'DOCUMENT', check: (b) => startsWith(b, [0x50, 0x4b, 0x03, 0x04]) },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', kind: 'DOCUMENT', check: (b) => startsWith(b, [0x50, 0x4b, 0x03, 0x04]) },
  txt: { mime: 'text/plain', kind: 'DOCUMENT', check: looksLikeText },
  log: { mime: 'text/plain', kind: 'DOCUMENT', check: looksLikeText },
  csv: { mime: 'text/csv', kind: 'DOCUMENT', check: looksLikeText },
  json: { mime: 'application/json', kind: 'DOCUMENT', check: looksLikeText },
  md: { mime: 'text/markdown', kind: 'DOCUMENT', check: looksLikeText },
};

export const ALLOWED_EXTENSIONS = Object.keys(RULES);

export function safeName(name: string) {
  const base = path.basename(name).replace(/[^\w.\- ()]/g, '_').replace(/\.{2,}/g, '.').trim();
  return base.slice(0, 120) || 'file';
}

export function validateFile(file: { originalname: string; buffer: Buffer; size: number }) {
  const ext = path.extname(file.originalname).slice(1).toLowerCase();
  const rule = RULES[ext];
  if (!rule) throw ApiError.badRequest(`File type .${ext || '?'} is not allowed. Allowed: ${ALLOWED_EXTENSIONS.join(', ')}`);
  if (file.size === 0) throw ApiError.badRequest(`${file.originalname} is empty`);
  if (!rule.check(file.buffer)) throw ApiError.badRequest(`${file.originalname} does not look like a valid .${ext} file`);
  return { ext, rule };
}

export async function saveUploads(
  idKey: string,
  v: Viewer,
  files: Array<{ originalname: string; buffer: Buffer; size: number }>,
  opts: { internal?: boolean; testReport?: boolean },
) {
  if (!files.length) throw ApiError.badRequest('No files were uploaded');
  const visible = await findVisibleTicket(idKey, v);
  if (['CLOSED', 'CANCELLED', 'REJECTED'].includes(visible.status)) throw ApiError.unprocessable(`Attachments cannot be added to a ${visible.status} ticket`);
  // End users can only upload public files; internal visibility and test reports are team features.
  const internal = v.role === 'USER' ? false : !!opts.internal;
  const testReport = v.role === 'TESTER' || v.role === 'ADMIN' ? !!opts.testReport : false;

  const checked = files.map((f) => ({ f, ...validateFile(f) }));
  await fs.promises.mkdir(UPLOAD_ROOT, { recursive: true });
  const written: string[] = [];
  try {
    const saved = await withTransaction(async (session) => {
      const docs = [];
      for (const { f, ext, rule } of checked) {
        const storedName = `${crypto.randomUUID()}.${ext}`;
        const target = path.join(UPLOAD_ROOT, storedName);
        await fs.promises.writeFile(target, f.buffer, { mode: 0o640 });
        written.push(target);
        const [doc] = await Attachment.create(
          [{
            ticket: visible._id,
            uploadedBy: v.id,
            originalName: safeName(f.originalname),
            storedName,
            mimeType: rule.mime,
            size: f.size,
            sha256: crypto.createHash('sha256').update(f.buffer).digest('hex'),
            kind: testReport ? 'TEST_REPORT' : rule.kind,
            visibility: internal ? 'INTERNAL' : 'PUBLIC',
          }],
          { session },
        );
        await recordHistory(visible, {
          eventType: 'ATTACHMENT_UPLOADED',
          description: `Uploaded ${doc.originalName}${testReport ? ' (test report)' : ''}`,
          newValue: { name: doc.originalName, size: doc.size },
          actor: actorOf(v),
          attachment: doc._id,
          visibility: internal ? 'INTERNAL' : 'PUBLIC',
        }, session);
        docs.push(doc);
      }
      await Ticket.updateOne({ _id: visible._id }, { lastUpdateAt: new Date(), lastUpdateNote: `${docs.length} file(s) uploaded` }, { session });
      return docs;
    });
    const recipients = [visible.assignee, visible.tester, ...(internal ? [] : [visible.creator])];
    await notify(recipients, { type: 'COMMENT_ADDED', title: 'New attachment', message: `${v.name} uploaded ${saved.length} file(s) to ${visible.ticketId}.`, ticket: visible }, v.id);
    pushTicketUpdate([visible.creator, visible.assignee, visible.tester], visible.ticketId);
    return saved;
  } catch (e) {
    await Promise.all(written.map((p) => fs.promises.unlink(p).catch(() => undefined)));
    throw e;
  }
}

export async function listAttachments(idKey: string, v: Viewer) {
  const t = await findVisibleTicket(idKey, v);
  const filter: any = { ticket: t._id };
  if (v.role === 'USER') filter.visibility = 'PUBLIC';
  return Attachment.find(filter).populate('uploadedBy', 'name').sort({ createdAt: -1 });
}

export async function getAttachmentForDownload(id: string, v: Viewer) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.notFound('Attachment not found');
  const att = await Attachment.findById(id);
  if (!att) throw ApiError.notFound('Attachment not found');
  await findVisibleTicket(String(att.ticket), v); // ticket-level authorisation
  if (att.visibility === 'INTERNAL' && v.role === 'USER') throw ApiError.notFound('Attachment not found');
  const file = path.join(UPLOAD_ROOT, att.storedName);
  if (!file.startsWith(UPLOAD_ROOT + path.sep)) throw ApiError.notFound('Attachment not found');
  if (!fs.existsSync(file)) throw ApiError.notFound('File is missing from storage');
  return { att, file };
}
