import { Request } from 'express';
import fs from 'fs';
import { Types } from 'mongoose';
import { Assignment } from '../models/Assignment';
import { Notification } from '../models/Notification';
import { Viewer } from '../services/access';
import { getAttachmentForDownload, listAttachments, saveUploads } from '../services/attachmentService';
import { addComment, addNote, listComments, listNotes, markCommentsRead, markNotesRead } from '../services/communicationService';
import { dashboardFor } from '../services/dashboardService';
import { listAudit, listTicketHistory } from '../services/historyQueries';
import { verifyChain } from '../services/historyService';
import { buildReport, reportToCsv, reportToPdf, reportToXlsx } from '../services/reportService';
import { serializeAttachment, serializeComment, serializeHistory, serializeTicket } from '../services/serializers';
import * as svc from '../services/ticketService';
import { asyncHandler } from '../utils/asyncHandler';
import { created, ok, pageMeta } from '../utils/response';
import { ApiError } from '../utils/ApiError';

export const viewer = (req: Request): Viewer => ({ id: req.user!.id, role: req.user!.role, name: req.user!.name });
const param = (req: Request) => String(req.params.id);
const out = (req: Request, t: any) => serializeTicket(t, viewer(req));

const slimAssignment = (a: any) =>
  a && {
    id: String(a._id), status: a.status, assignee: String(a.assignee), instructions: a.instructions, deadline: a.deadline,
    expectedCompletion: a.expectedCompletion, skillMatch: a.skillMatch, score: a.score, isBestMatch: a.isBestMatch,
    override: a.override, overrideReason: a.overrideReason, rejectReason: a.rejectReason, createdAt: a.createdAt, respondedAt: a.respondedAt,
  };

/* ---- tickets ---- */
export const create = asyncHandler(async (req, res) => {
  const t = await svc.createTicket(viewer(req), req.body);
  created(res, out(req, await svc.loadFull(t._id)));
});

export const list = asyncHandler(async (req, res) => {
  const q = req.query as any;
  const { total, items } = await svc.listTickets(viewer(req), q);
  ok(res, items.map((t) => out(req, t)), pageMeta(q.page, q.limit, total));
});

export const detail = asyncHandler(async (req, res) => {
  const { full, assignment, pendingResponse } = await svc.getTicketDetail(param(req), viewer(req));
  const a = assignment && (assignment.mine !== undefined ? { mine: slimAssignment(assignment.mine) } : { dev: slimAssignment(assignment.dev), test: slimAssignment(assignment.test) });
  ok(res, { ...out(req, full), assignment: a ?? null, pendingResponse });
});

export const update = asyncHandler(async (req, res) => ok(res, out(req, await svc.updateTicket(param(req), viewer(req), req.body))));
export const setStatus = asyncHandler(async (req, res) => ok(res, out(req, await svc.changeStatus(param(req), viewer(req), req.body.status, req.body.reason))));
export const resume = asyncHandler(async (req, res) => ok(res, out(req, await svc.resumeTicket(param(req), viewer(req)))));
export const start = asyncHandler(async (req, res) => ok(res, out(req, await svc.startWork(param(req), viewer(req)))));
export const progress = asyncHandler(async (req, res) => ok(res, out(req, await svc.updateProgress(param(req), viewer(req), req.body.progress, req.body.note))));
export const submitReview = asyncHandler(async (req, res) => ok(res, out(req, await svc.submitForReview(param(req), viewer(req), req.body))));
export const completeReview = asyncHandler(async (req, res) => ok(res, out(req, await svc.completeReview(param(req), viewer(req), req.body.note))));
export const sendBack = asyncHandler(async (req, res) => ok(res, out(req, await svc.sendBackToDev(param(req), viewer(req), req.body.reason))));
export const close = asyncHandler(async (req, res) => ok(res, out(req, await svc.closeTicket(param(req), viewer(req)))));
export const reopen = asyncHandler(async (req, res) => ok(res, out(req, await svc.reopenTicket(param(req), viewer(req), req.body.reason))));
export const feedback = asyncHandler(async (req, res) => ok(res, out(req, await svc.submitFeedback(param(req), viewer(req), req.body))));

/* ---- assignment ---- */
export const recommendations = asyncHandler(async (req, res) => ok(res, await svc.recommendationsFor(param(req), viewer(req), (req.query as any).kind)));
export const assign = asyncHandler(async (req, res) => ok(res, out(req, await svc.assignDeveloper(param(req), viewer(req), req.body))));
export const assignTester = asyncHandler(async (req, res) => ok(res, out(req, await svc.assignTester(param(req), viewer(req), req.body))));
export const assignBulk = asyncHandler(async (req, res) => {
  const { tickets, ...input } = req.body;
  const results = await svc.assignBulk(viewer(req), tickets, input);
  ok(res, { results, succeeded: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length });
});
export const respond = asyncHandler(async (req, res) => ok(res, out(req, await svc.respondToAssignment(param(req), viewer(req), req.body))));
export const startTesting = asyncHandler(async (req, res) => ok(res, out(req, await svc.startTesting(param(req), viewer(req)))));
export const testResult = asyncHandler(async (req, res) => ok(res, out(req, await svc.submitTestResult(param(req), viewer(req), req.body))));
export const assignmentHistory = asyncHandler(async (req, res) => {
  const t = await svc.getTicketDetail(param(req), viewer(req));
  const rows = await Assignment.find({ ticket: t.full._id }).populate('assignee', 'name title avatarColor').populate('assignedBy', 'name').populate('previousAssignee', 'name').sort({ createdAt: -1 }).lean();
  ok(res, rows.map((a: any) => ({
    id: String(a._id), kind: a.kind, status: a.status,
    assignee: a.assignee && { id: String(a.assignee._id), name: a.assignee.name, title: a.assignee.title, avatarColor: a.assignee.avatarColor },
    assignedBy: a.assignedBy?.name, previousAssignee: a.previousAssignee?.name ?? null,
    instructions: a.instructions, deadline: a.deadline, expectedCompletion: a.expectedCompletion,
    skillMatch: a.skillMatch, score: a.score, isBestMatch: a.isBestMatch, override: a.override, overrideReason: a.overrideReason,
    rejectReason: a.rejectReason, reassignReason: a.reassignReason, createdAt: a.createdAt, respondedAt: a.respondedAt, endedAt: a.endedAt,
  })));
});

/* ---- communication ---- */
export const getComments = asyncHandler(async (req, res) => ok(res, (await listComments(param(req), viewer(req))).map((c) => serializeComment(c, viewer(req)))));
export const postComment = asyncHandler(async (req, res) => created(res, serializeComment(await addComment(param(req), viewer(req), req.body), viewer(req))));
export const readComments = asyncHandler(async (req, res) => { await markCommentsRead(param(req), viewer(req)); ok(res, { read: true }); });
export const getNotes = asyncHandler(async (req, res) => ok(res, (await listNotes(param(req), viewer(req))).map((c) => serializeComment(c, viewer(req)))));
export const postNote = asyncHandler(async (req, res) => created(res, serializeComment(await addNote(param(req), viewer(req), req.body), viewer(req))));
export const readNotes = asyncHandler(async (req, res) => { await markNotesRead(param(req), viewer(req)); ok(res, { read: true }); });

/* ---- attachments ---- */
export const upload = asyncHandler(async (req, res) => {
  const files = ((req.files as Express.Multer.File[]) ?? []).map((f) => ({ originalname: f.originalname, buffer: f.buffer, size: f.size }));
  const saved = await saveUploads(param(req), viewer(req), files, { internal: req.body.internal === 'true', testReport: req.body.testReport === 'true' });
  created(res, saved.map(serializeAttachment));
});
export const attachments = asyncHandler(async (req, res) => ok(res, (await listAttachments(param(req), viewer(req))).map(serializeAttachment)));
export const download = asyncHandler(async (req, res) => {
  const { att, file } = await getAttachmentForDownload(param(req), viewer(req));
  const inline = req.query.inline === '1' && att.mimeType.startsWith('image/');
  res.setHeader('Content-Type', att.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(att.originalName)}`);
  res.setHeader('Cache-Control', 'private, max-age=300');
  fs.createReadStream(file).pipe(res);
});

/* ---- history / audit ---- */
export const history = asyncHandler(async (req, res) => {
  const q = req.query as any;
  const { total, items } = await listTicketHistory(param(req), viewer(req), q);
  ok(res, items.map((h) => serializeHistory(h, viewer(req))), pageMeta(q.page, q.limit, total));
});
export const verifyHistory = asyncHandler(async (req, res) => {
  const { ticket } = await listTicketHistory(param(req), viewer(req), { page: 1, limit: 1 });
  ok(res, await verifyChain(ticket._id));
});
export const audit = asyncHandler(async (req, res) => {
  const q = req.query as any;
  const { total, items } = await listAudit(viewer(req), q);
  ok(res, items.map((h) => serializeHistory(h, viewer(req))), pageMeta(q.page, q.limit, total));
});

/* ---- notifications ---- */
export const notifications = asyncHandler(async (req, res) => {
  const q = req.query as any;
  const filter: any = { user: new Types.ObjectId(req.user!.id) };
  if (q.unread === 'true') filter.read = false;
  const [total, unread, items] = await Promise.all([
    Notification.countDocuments(filter),
    Notification.countDocuments({ user: filter.user, read: false }),
    Notification.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
  ]);
  ok(res, items.map((n) => ({ id: String(n._id), type: n.type, title: n.title, message: n.message, ticketId: n.ticketId, ticket: n.ticket ? String(n.ticket) : null, read: n.read, createdAt: n.createdAt })), { ...pageMeta(q.page, q.limit, total), unread });
});
export const markRead = asyncHandler(async (req, res) => {
  // scoped to the caller: a user can never mark someone else's notification
  const n = await Notification.findOneAndUpdate({ _id: req.params.id, user: req.user!.id }, { read: true, readAt: new Date() }, { new: true });
  if (!n) throw ApiError.notFound('Notification not found');
  ok(res, { id: String(n._id), read: true });
});
export const markAllRead = asyncHandler(async (req, res) => {
  const r = await Notification.updateMany({ user: req.user!.id, read: false }, { read: true, readAt: new Date() });
  ok(res, { updated: r.modifiedCount });
});

/* ---- dashboard / reports ---- */
export const dashboard = asyncHandler(async (req, res) => ok(res, await dashboardFor(viewer(req))));

export const report = asyncHandler(async (req, res) => {
  const q = req.query as any;
  const to = q.to ?? new Date();
  const from = q.from ?? new Date(to.getTime() - 30 * 86_400_000);
  if (from > to) throw ApiError.badRequest('"from" must be before "to"');
  const data = await buildReport({ from, to });
  const stamp = new Date().toISOString().slice(0, 10);
  if (q.format === 'xlsx') {
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="prismflow-report-${stamp}.xlsx"`);
    return void res.send(await reportToXlsx(data));
  }
  if (q.format === 'pdf') {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="prismflow-report-${stamp}.pdf"`);
    return void res.send(await reportToPdf(data));
  }
  if (q.format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="prismflow-tickets-${stamp}.csv"`);
    return void res.send(reportToCsv(data));
  }
  ok(res, data);
});
