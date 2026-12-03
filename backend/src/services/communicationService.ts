import { Types } from 'mongoose';
import { withTransaction } from '../config/db';
import { Attachment } from '../models/Attachment';
import { Comment, InternalNote } from '../models/Comment';
import { Ticket } from '../models/Ticket';
import { ApiError } from '../utils/ApiError';
import { Viewer, findVisibleTicket } from './access';
import { recordHistory } from './historyService';
import { notify, pushTicketUpdate } from './notificationService';
import { actorOf } from './ticketService';
import { User } from '../models/User';

const AUTHOR = 'name title avatarColor role email';

async function resolveAttachments(ticketId: Types.ObjectId, ids: string[] | undefined, v: Viewer) {
  if (!ids?.length) return [];
  const found = await Attachment.find({ _id: { $in: ids }, ticket: ticketId });
  if (found.length !== new Set(ids).size) throw ApiError.badRequest('One or more attachments do not belong to this ticket');
  if (v.role === 'USER' && found.some((a) => a.visibility === 'INTERNAL')) throw ApiError.forbidden('You cannot reference internal attachments');
  return found.map((a) => a._id);
}

export async function listComments(idKey: string, v: Viewer) {
  const t = await findVisibleTicket(idKey, v);
  const rows = await Comment.find({ ticket: t._id }).populate('author', AUTHOR).populate('attachments').sort({ createdAt: 1 });
  if (v.role === 'USER') {
    for (const r of rows) (r as any).attachments = (r.attachments as any[]).filter((a) => a.visibility === 'PUBLIC');
  }
  return rows;
}

export async function addComment(idKey: string, v: Viewer, input: { body: string; replyTo?: string; attachmentIds?: string[]; infoRequest?: boolean }) {
  const t = await findVisibleTicket(idKey, v);
  if (['CANCELLED', 'REJECTED'].includes(t.status)) throw ApiError.unprocessable(`Comments are closed on a ${t.status} ticket`);
  if (input.infoRequest && v.role === 'USER') throw ApiError.forbidden('Only the team can request more information');
  if (input.replyTo) {
    const parent = await Comment.findOne({ _id: input.replyTo, ticket: t._id }).lean();
    if (!parent) throw ApiError.badRequest('The comment you are replying to does not exist on this ticket');
  }
  const attachments = await resolveAttachments(t._id, input.attachmentIds, v);
  const comment = await withTransaction(async (session) => {
    const [c] = await Comment.create([{ ticket: t._id, author: v.id, body: input.body, replyTo: input.replyTo ?? null, attachments, infoRequest: !!input.infoRequest, readBy: [v.id] }], { session });
    await recordHistory(t, { eventType: 'COMMENT_ADDED', description: input.infoRequest ? 'Requested more information' : 'Added a comment', actor: actorOf(v) }, session);
    await Ticket.updateOne({ _id: t._id }, { lastUpdateAt: new Date(), lastUpdateNote: input.infoRequest ? 'Waiting for more information' : 'New comment' }, { session });
    // the first public reply from the team counts as the first response
    if (v.role !== 'USER') await Ticket.updateOne({ _id: t._id, firstResponseAt: { $exists: false } }, { firstResponseAt: new Date() }, { session });
    return c;
  });
  const admins = (await User.find({ role: 'ADMIN', isActive: true }).select('_id').lean()).map((a) => a._id);
  if (input.infoRequest) {
    await notify([t.creator], { type: 'INFO_REQUESTED', title: 'More information needed', message: `${v.name} asked for details on ${t.ticketId}.`, ticket: t }, v.id);
  } else {
    await notify([t.creator, t.assignee, t.tester, ...(v.role === 'USER' ? admins : [])], { type: 'COMMENT_ADDED', title: 'New comment', message: `${v.name} commented on ${t.ticketId}.`, ticket: t }, v.id);
  }
  pushTicketUpdate([t.creator, t.assignee, t.tester], t.ticketId);
  return Comment.findById(comment._id).populate('author', AUTHOR).populate('attachments');
}

export async function markCommentsRead(idKey: string, v: Viewer) {
  const t = await findVisibleTicket(idKey, v);
  await Comment.updateMany({ ticket: t._id, readBy: { $ne: v.id } }, { $addToSet: { readBy: v.id } });
}

/* -------- internal notes: STAFF / TESTER / ADMIN only. Enforced here AND at the route layer. -------- */

function assertTeam(v: Viewer) {
  if (v.role === 'USER') throw ApiError.forbidden('Internal notes are not available to end users');
}

export async function listNotes(idKey: string, v: Viewer) {
  assertTeam(v);
  const t = await findVisibleTicket(idKey, v);
  return InternalNote.find({ ticket: t._id }).populate('author', AUTHOR).populate('attachments').sort({ createdAt: 1 });
}

export async function addNote(idKey: string, v: Viewer, input: { body: string; kind?: 'NOTE' | 'TECHNICAL' | 'TEST'; attachmentIds?: string[]; replyTo?: string }) {
  assertTeam(v);
  const t = await findVisibleTicket(idKey, v);
  const attachments = await resolveAttachments(t._id, input.attachmentIds, v);
  const note = await withTransaction(async (session) => {
    const [n] = await InternalNote.create([{ ticket: t._id, author: v.id, body: input.body, kind: input.kind ?? 'NOTE', attachments, replyTo: input.replyTo ?? null, readBy: [v.id] }], { session });
    await recordHistory(t, { eventType: 'INTERNAL_NOTE_ADDED', description: 'Added an internal note', actor: actorOf(v), visibility: 'INTERNAL' }, session);
    await Ticket.updateOne({ _id: t._id }, { lastUpdateAt: new Date() }, { session });
    return n;
  });
  const admins = (await User.find({ role: 'ADMIN', isActive: true }).select('_id').lean()).map((a) => a._id);
  await notify([t.assignee, t.tester, ...admins], { type: 'NOTE_ADDED', title: 'New internal note', message: `${v.name} added a note on ${t.ticketId}.`, ticket: t }, v.id);
  return InternalNote.findById(note._id).populate('author', AUTHOR).populate('attachments');
}

export async function markNotesRead(idKey: string, v: Viewer) {
  assertTeam(v);
  const t = await findVisibleTicket(idKey, v);
  await InternalNote.updateMany({ ticket: t._id, readBy: { $ne: v.id } }, { $addToSet: { readBy: v.id } });
}
