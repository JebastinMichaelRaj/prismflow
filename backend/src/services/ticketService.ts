import mongoose, { ClientSession, FilterQuery, Types } from 'mongoose';
import {
  AssignmentKind,
  HistoryEvent,
  OPEN_STATUSES,
  Priority,
  Status,
} from '../config/constants';
import { withTransaction } from '../config/db';
import { Assignment } from '../models/Assignment';
import { Category, Counter } from '../models/Config';
import { Comment, InternalNote } from '../models/Comment';
import { ISkill } from '../models/StaffProfile';
import { ITicket, Ticket } from '../models/Ticket';
import { User } from '../models/User';
import { ApiError } from '../utils/ApiError';
import { Viewer, findVisibleTicket, relation, visibilityFilter } from './access';
import { Actor, recordHistory } from './historyService';
import { notify, NotifyInput, pushTicketUpdate } from './notificationService';
import { recommend } from './recommendationService';
import { computeResponseDue, computeSlaDue, priorityRank, slaFilter } from './slaService';
import { assertTransition } from './workflow';

type Sess = ClientSession | undefined;
const sj = (s: Sess) => s ?? null;

/** Side effects (notifications, socket pushes) run only after the transaction has committed. */
interface Effects {
  notices: Array<{ to: Array<unknown>; input: NotifyInput; exclude?: string }>;
  push: Array<unknown>;
}
const newEffects = (): Effects => ({ notices: [], push: [] });

async function runEffects(t: { _id: Types.ObjectId; ticketId: string; status: string }, fx: Effects) {
  for (const n of fx.notices) {
    await notify(n.to, { ...n.input, ticket: n.input.ticket ?? t }, n.exclude);
  }
  pushTicketUpdate(fx.push, t.ticketId, t.status);
}

export const actorOf = (v: Viewer): Actor => ({ id: v.id, name: v.name, role: v.role });

async function adminIds(): Promise<string[]> {
  const admins = await User.find({ role: 'ADMIN', isActive: true }).select('_id').lean();
  return admins.map((a) => String(a._id));
}

const POPULATE = [
  { path: 'creator', select: 'name email title avatarColor role' },
  { path: 'assignee', select: 'name email title avatarColor role' },
  { path: 'tester', select: 'name email title avatarColor role' },
];

export async function loadFull(id: Types.ObjectId | string) {
  return Ticket.findById(id).populate(POPULATE).lean();
}

/* ------------------------------------------------------------------ create / update */

export interface CreateTicketInput {
  title: string;
  description: string;
  category: string;
  priority: Priority;
  requiredSkills?: ISkill[];
}

export async function createTicket(v: Viewer, input: CreateTicketInput) {
  const category = await Category.findOne({ name: input.category, isActive: true }).lean();
  if (!category) throw ApiError.badRequest('Unknown category', { category: 'Choose a valid category' });
  // Only admins may hand-pick required skills; for everyone else they derive from the category.
  const requiredSkills =
    v.role === 'ADMIN' && input.requiredSkills?.length ? input.requiredSkills : category.defaultSkills.map((s) => ({ name: s.name, level: s.level }));
  // Only admins may set a priority above MEDIUM on creation; end users submit a requested priority which admin reviews.
  const priority = input.priority;
  const rank = await priorityRank(priority);
  const now = new Date();
  const slaDueAt = await computeSlaDue(priority, input.category, now);
  const responseDueAt = await computeResponseDue(priority, input.category, now);

  const ticket = await withTransaction(async (session) => {
    const counter = await Counter.findOneAndUpdate(
      { _id: 'ticket' },
      { $inc: { seq: 1 } },
      { new: true, upsert: true, session },
    );
    const ticketId = `PRISM-${String(counter.seq).padStart(4, '0')}`;
    const [t] = await Ticket.create(
      [
        {
          ticketId,
          title: input.title,
          description: input.description,
          category: input.category,
          priority,
          priorityRank: rank,
          requiredSkills,
          creator: v.id,
          status: 'NEW',
          slaDueAt,
          responseDueAt,
          createdAt: now,
          lastUpdateAt: now,
          lastUpdateNote: 'Ticket submitted',
        },
      ],
      { session },
    );
    await recordHistory(t, {
      eventType: 'TICKET_CREATED',
      description: `Ticket created in ${input.category} with ${priority} priority`,
      newValue: { status: 'NEW', priority, category: input.category },
      actor: actorOf(v),
    }, session);
    return t;
  });

  const admins = await adminIds();
  await notify([v.id], { type: 'TICKET_CREATED', title: 'Ticket submitted', message: `${ticket.ticketId} was created and is awaiting review.`, ticket }, undefined);
  await notify(admins, { type: 'TICKET_CREATED', title: 'New ticket', message: `${v.name} created ${ticket.ticketId}: ${ticket.title}`, ticket }, v.id);
  pushTicketUpdate([v.id, ...admins], ticket.ticketId, ticket.status);
  return ticket;
}

export interface UpdateTicketInput {
  title?: string;
  description?: string;
  category?: string;
  priority?: Priority;
  requiredSkills?: ISkill[];
  dueDate?: Date | null;
  expectedCompletion?: Date | null;
}

export async function updateTicket(idKey: string, v: Viewer, patch: UpdateTicketInput) {
  const visible = await findVisibleTicket(idKey, v);
  const rel = relation(visible, v);
  const isAdmin = v.role === 'ADMIN';
  if (!isAdmin) {
    if (!(rel.isCreator && visible.status === 'NEW')) throw ApiError.forbidden('Tickets can only be edited by an admin, or by their creator before review');
    const forbidden = Object.keys(patch).filter((k) => !['title', 'description'].includes(k) && (patch as any)[k] !== undefined);
    if (forbidden.length) throw ApiError.forbidden(`You cannot change: ${forbidden.join(', ')}`);
  }
  if (['CLOSED', 'CANCELLED', 'REJECTED'].includes(visible.status)) throw ApiError.unprocessable(`A ${visible.status} ticket cannot be edited`);
  if (patch.category) {
    const cat = await Category.findOne({ name: patch.category, isActive: true }).lean();
    if (!cat) throw ApiError.badRequest('Unknown category', { category: 'Choose a valid category' });
    if (!patch.requiredSkills) patch.requiredSkills = cat.defaultSkills.map((s) => ({ name: s.name, level: s.level }));
  }
  const fx = newEffects();
  const admins = await adminIds();

  await withTransaction(async (session) => {
    const t = await Ticket.findById(visible._id).session(sj(session));
    if (!t) throw ApiError.notFound();
    const actor = actorOf(v);
    const changed: string[] = [];

    if (patch.title !== undefined && patch.title !== t.title) { t.title = patch.title; changed.push('title'); }
    if (patch.description !== undefined && patch.description !== t.description) { t.description = patch.description; changed.push('description'); }
    if (patch.dueDate !== undefined) { t.dueDate = patch.dueDate ?? undefined; changed.push('due date'); }
    if (patch.expectedCompletion !== undefined) { t.expectedCompletion = patch.expectedCompletion ?? undefined; changed.push('expected completion'); }
    if (patch.requiredSkills) { t.requiredSkills = patch.requiredSkills; changed.push('required skills'); }

    if (patch.category && patch.category !== t.category) {
      const prev = t.category;
      t.category = patch.category;
      await recordHistory(t, { eventType: 'CATEGORY_CHANGED', description: `Category changed from ${prev} to ${patch.category}`, previousValue: prev, newValue: patch.category, actor }, session);
    }
    if (patch.priority && patch.priority !== t.priority) {
      const prev = t.priority;
      t.priority = patch.priority;
      t.priorityRank = await priorityRank(patch.priority);
      t.slaDueAt = await computeSlaDue(patch.priority, t.category, t.createdAt);
      t.responseDueAt = await computeResponseDue(patch.priority, t.category, t.createdAt);
      await recordHistory(t, { eventType: 'PRIORITY_CHANGED', description: `Priority changed from ${prev} to ${patch.priority}`, previousValue: prev, newValue: patch.priority, actor }, session);
      fx.notices.push({ to: [t.creator, t.assignee], input: { type: 'PRIORITY_CHANGED', title: 'Priority changed', message: `${t.ticketId} priority is now ${patch.priority}.` }, exclude: v.id });
    }
    if (changed.length) {
      await recordHistory(t, { eventType: 'TICKET_EDITED', description: `Updated ${changed.join(', ')}`, newValue: { fields: changed }, actor }, session);
    }
    t.lastUpdateAt = new Date();
    t.lastUpdateNote = changed.length ? `Updated ${changed.join(', ')}` : t.lastUpdateNote;
    await t.save({ session });
    fx.push.push(t.creator, t.assignee, t.tester, ...admins);
  });
  const t = await loadFull(visible._id);
  await runEffects(t as any, fx);
  return t!;
}

/* ------------------------------------------------------------------ transitions */

const EVENT_FOR_STATUS: Partial<Record<Status, HistoryEvent>> = {
  ON_HOLD: 'ON_HOLD',
  CLOSED: 'CLOSED',
  RESOLVED: 'RESOLVED',
  REOPENED: 'REOPENED',
  CODE_REVIEW: 'SENT_TO_CODE_REVIEW',
  QA_PENDING: 'SENT_TO_QA',
  TESTING: 'TESTING_STARTED',
};

interface TransitionOpts {
  reason?: string;
  eventType?: HistoryEvent;
  description?: string;
  manualOnly?: boolean;
  silentHistory?: boolean;
}

/** The single gate through which every status change passes. Must be called inside a transaction. */
async function applyTransition(t: any, to: Status, v: Viewer, opts: TransitionOpts, session: Sess) {
  const from = t.status as Status;
  const rel = relation(t, v);
  const transition = assertTransition({ from, to, role: v.role, ...rel, reason: opts.reason, manualOnly: opts.manualOnly });

  // business guards
  if (from === 'ON_HOLD' && t.holdPreviousStatus && to !== 'CANCELLED' && to !== t.holdPreviousStatus) {
    throw ApiError.unprocessable(`A ticket on hold can only resume to ${t.holdPreviousStatus} or be cancelled`);
  }
  if (from === 'ASSIGNED' && to === 'IN_PROGRESS') {
    const a = await Assignment.findOne({ ticket: t._id, kind: 'DEV', assignee: t.assignee, status: { $in: ['PENDING', 'ACCEPTED'] } }).sort({ createdAt: -1 }).session(sj(session));
    if (!a || a.status !== 'ACCEPTED') throw ApiError.unprocessable('Accept the assignment before starting work');
  }
  if ((to === 'CODE_REVIEW' || to === 'QA_PENDING') && !t.resolution?.summary) {
    throw ApiError.unprocessable('Submit resolution details before sending the ticket onward', { field: 'resolution' });
  }
  if (to === 'TESTING' && !t.tester) throw ApiError.unprocessable('No tester is assigned to this ticket');

  const now = new Date();
  if (to === 'ON_HOLD') t.holdPreviousStatus = from;
  if (from === 'ON_HOLD') t.holdPreviousStatus = undefined;
  if (to === 'RESOLVED') t.resolvedAt = now;
  if (to === 'CLOSED') t.closedAt = now;
  if (to === 'REOPENED') {
    t.reopenCount += 1;
    t.resolvedAt = undefined;
    t.closedAt = undefined;
    t.qaFeedback = undefined;
    t.progress = 0;
    t.slaDueAt = await computeSlaDue(t.priority, t.category, now);
  }
  if (from === 'NEW' && !t.firstResponseAt) t.firstResponseAt = now; // the service desk has picked it up
  t.status = to;
  t.lastUpdateAt = now;
  t.lastUpdateNote = opts.description ?? `Status changed to ${to.replace('_', ' ')}`;
  await t.save({ session });

  if (!opts.silentHistory) {
    const eventType = opts.eventType ?? (from === 'ON_HOLD' ? 'RESUMED' : EVENT_FOR_STATUS[to]) ?? 'STATUS_CHANGED';
    await recordHistory(t, {
      eventType,
      description: opts.description ?? `${transition.label}: ${from} → ${to}${opts.reason ? ` — ${opts.reason}` : ''}`,
      previousValue: from,
      newValue: to,
      actor: actorOf(v),
    }, session);
  }
  return { from, to, transition };
}

function statusNotice(t: any, to: Status, v: Viewer): NotifyInput {
  return { type: to === 'RESOLVED' ? 'RESOLVED' : to === 'REOPENED' ? 'REOPENED' : 'STATUS_CHANGED', title: 'Status updated', message: `${t.ticketId} is now ${to.replace('_', ' ')}.` , ticket: t };
}

/** Runs `fn` against a freshly loaded, in-transaction copy of the ticket, then fires effects after commit. */
async function mutate(
  idKey: string,
  v: Viewer,
  fn: (t: any, session: Sess, fx: Effects, admins: string[]) => Promise<void>,
) {
  const visible = await findVisibleTicket(idKey, v);
  const admins = await adminIds();
  const fx = newEffects();
  await withTransaction(async (session) => {
    const t = await Ticket.findById(visible._id).session(sj(session));
    if (!t) throw ApiError.notFound('Ticket not found');
    await fn(t, session, fx, admins);
  });
  const full = await loadFull(visible._id);
  await runEffects(full as any, fx);
  return full!;
}

const everyone = (t: any, admins: string[]) => [t.creator, t.assignee, t.tester, ...admins];

export async function changeStatus(idKey: string, v: Viewer, to: Status, reason?: string) {
  return mutate(idKey, v, async (t, session, fx, admins) => {
    const { from } = await applyTransition(t, to, v, { reason, manualOnly: true }, session);
    fx.notices.push({ to: [t.creator, t.assignee, t.tester, ...(v.role === 'USER' ? admins : [])], input: statusNotice(t, to, v), exclude: v.id });
    fx.push.push(...everyone(t, admins));
    void from;
  });
}

export async function startWork(idKey: string, v: Viewer) {
  return mutate(idKey, v, async (t, session, fx, admins) => {
    await applyTransition(t, 'IN_PROGRESS', v, { description: 'Work started' }, session);
    fx.notices.push({ to: [t.creator, ...admins], input: { type: 'STATUS_CHANGED', title: 'Work started', message: `${v.name} started working on ${t.ticketId}.`, ticket: t }, exclude: v.id });
    fx.push.push(...everyone(t, admins));
  });
}

export async function updateProgress(idKey: string, v: Viewer, progress: number, note: string) {
  return mutate(idKey, v, async (t, session, fx, admins) => {
    const rel = relation(t, v);
    if (!(v.role === 'STAFF' && rel.isAssignee) && v.role !== 'ADMIN') throw ApiError.forbidden('Only the assigned developer can post progress updates');
    if (t.status !== 'IN_PROGRESS') throw ApiError.unprocessable('Progress can only be updated while the ticket is IN_PROGRESS');
    const prev = t.progress;
    t.progress = progress;
    t.lastUpdateAt = new Date();
    t.lastUpdateNote = note;
    await t.save({ session });
    await recordHistory(t, { eventType: 'PROGRESS_UPDATED', description: `Progress ${prev}% → ${progress}%: ${note}`, previousValue: prev, newValue: progress, actor: actorOf(v) }, session);
    fx.notices.push({ to: [t.creator, ...admins], input: { type: 'PROGRESS_UPDATED', title: 'Progress update', message: `${t.ticketId}: ${note}`, ticket: t }, exclude: v.id });
    fx.push.push(...everyone(t, admins));
  });
}

export async function submitForReview(idKey: string, v: Viewer, input: { summary: string; details?: string }) {
  return mutate(idKey, v, async (t, session, fx, admins) => {
    if (t.status !== 'IN_PROGRESS') throw ApiError.unprocessable('Only an IN_PROGRESS ticket can be submitted for code review');
    t.resolution = { summary: input.summary, details: input.details, submittedBy: new Types.ObjectId(v.id), submittedAt: new Date() };
    t.progress = 100;
    await applyTransition(t, 'CODE_REVIEW', v, { description: 'Development completed — submitted for code review' }, session);
    await recordHistory(t, { eventType: 'DEVELOPMENT_COMPLETED', description: 'Development completed', newValue: { summary: input.summary }, actor: actorOf(v) }, session);
    fx.notices.push({ to: [...admins], input: { type: 'STATUS_CHANGED', title: 'Ready for code review', message: `${t.ticketId} was submitted for code review by ${v.name}.`, ticket: t }, exclude: v.id });
    fx.push.push(...everyone(t, admins));
  });
}

export async function completeReview(idKey: string, v: Viewer, note?: string) {
  return mutate(idKey, v, async (t, session, fx, admins) => {
    await applyTransition(t, 'QA_PENDING', v, { description: `Code review passed — sent to QA${note ? `: ${note}` : ''}` }, session);
    const testerRecipients = t.tester ? [t.tester] : admins;
    fx.notices.push({ to: testerRecipients, input: { type: 'SENT_TO_QA', title: 'Ticket ready for QA', message: t.tester ? `${t.ticketId} was submitted to QA for you.` : `${t.ticketId} is waiting for a tester.`, ticket: t }, exclude: v.id });
    fx.notices.push({ to: [t.creator], input: { type: 'STATUS_CHANGED', title: 'Fix is being verified', message: `${t.ticketId} moved to quality assurance.`, ticket: t }, exclude: v.id });
    fx.push.push(...everyone(t, admins));
  });
}

export async function sendBackToDev(idKey: string, v: Viewer, reason: string) {
  return mutate(idKey, v, async (t, session, fx, admins) => {
    await applyTransition(t, 'IN_PROGRESS', v, { reason, description: `Sent back to developer — ${reason}` }, session);
    fx.notices.push({ to: [t.assignee], input: { type: 'STATUS_CHANGED', title: 'Returned to you', message: `${t.ticketId} was sent back: ${reason}`, ticket: t }, exclude: v.id });
    fx.push.push(...everyone(t, admins));
  });
}

export async function closeTicket(idKey: string, v: Viewer) {
  return mutate(idKey, v, async (t, session, fx, admins) => {
    await applyTransition(t, 'CLOSED', v, { description: `Ticket closed by ${v.name}` }, session);
    await Assignment.updateMany({ ticket: t._id, status: { $in: ['PENDING', 'ACCEPTED'] } }, { status: 'COMPLETED', endedAt: new Date() }, { session });
    fx.notices.push({ to: [t.creator, t.assignee, t.tester], input: statusNotice(t, 'CLOSED', v), exclude: v.id });
    fx.push.push(...everyone(t, admins));
  });
}

export async function reopenTicket(idKey: string, v: Viewer, reason: string) {
  return mutate(idKey, v, async (t, session, fx, admins) => {
    await applyTransition(t, 'REOPENED', v, { reason, description: `Ticket reopened — ${reason}` }, session);
    // Restore the work assignment so the developer is notified and can re-accept.
    const last = await Assignment.findOne({ ticket: t._id, kind: 'DEV', assignee: t.assignee }).sort({ createdAt: -1 }).session(sj(session));
    if (last && last.status === 'COMPLETED') {
      last.status = 'ACCEPTED';
      last.endedAt = undefined;
      await last.save({ session });
    }
    fx.notices.push({ to: [t.assignee, ...admins], input: { type: 'REOPENED', title: 'Ticket reopened', message: `${t.ticketId} was reopened: ${reason}`, ticket: t }, exclude: v.id });
    fx.push.push(...everyone(t, admins));
  });
}

export async function resumeTicket(idKey: string, v: Viewer) {
  return mutate(idKey, v, async (t, session, fx, admins) => {
    const target = t.holdPreviousStatus as Status | undefined;
    if (t.status !== 'ON_HOLD' || !target) throw ApiError.unprocessable('Ticket is not on hold');
    await applyTransition(t, target, v, { manualOnly: true, description: `Resumed to ${target}` }, session);
    fx.notices.push({ to: [t.creator, t.assignee, t.tester], input: statusNotice(t, target, v), exclude: v.id });
    fx.push.push(...everyone(t, admins));
  });
}

export async function submitFeedback(idKey: string, v: Viewer, input: { rating: number; comment?: string }) {
  return mutate(idKey, v, async (t, session, fx, admins) => {
    const rel = relation(t, v);
    if (!rel.isCreator) throw ApiError.forbidden('Only the ticket creator can submit feedback');
    if (!['RESOLVED', 'CLOSED'].includes(t.status)) throw ApiError.unprocessable('Feedback can be submitted after the ticket is resolved');
    if (t.feedback?.rating) throw ApiError.conflict('Feedback has already been submitted');
    t.feedback = { rating: input.rating, comment: input.comment, at: new Date() };
    await t.save({ session });
    await recordHistory(t, { eventType: 'FEEDBACK_SUBMITTED', description: `Feedback submitted: ${input.rating}/5`, newValue: input.rating, actor: actorOf(v), visibility: 'PUBLIC' }, session);
    fx.notices.push({ to: [...admins, t.assignee], input: { type: 'SYSTEM', title: 'Feedback received', message: `${t.ticketId} received ${input.rating}/5 from the requester.`, ticket: t }, exclude: v.id });
  });
}

/* ------------------------------------------------------------------ assignment */

export interface AssignInput {
  assigneeId: string;
  instructions?: string;
  deadline?: Date;
  expectedCompletion?: Date;
  override?: boolean;
  overrideReason?: string;
  confirmReassign?: boolean;
  reassignReason?: string;
}

export async function recommendationsFor(idKey: string, v: Viewer, kind: AssignmentKind) {
  const t = await findVisibleTicket(idKey, v);
  const list = await recommend(kind, { priority: t.priority, category: t.category, requiredSkills: t.requiredSkills });
  return { ticket: { id: String(t._id), ticketId: t.ticketId, category: t.category, priority: t.priority, requiredSkills: t.requiredSkills, assignee: t.assignee ? String(t.assignee) : null, tester: t.tester ? String(t.tester) : null }, recommendations: list };
}

export async function assignDeveloper(idKey: string, v: Viewer, input: AssignInput) {
  const visible = await findVisibleTicket(idKey, v);
  const target = await User.findById(input.assigneeId).lean();
  if (!target || !target.isActive || target.role !== 'STAFF') throw ApiError.badRequest('Assignee must be an active Staff/Developer', { assigneeId: 'Choose an active developer' });
  if (visible.status === 'ON_HOLD') throw ApiError.unprocessable('Resume the ticket before reassigning it');

  const recs = await recommend('DEV', { priority: visible.priority, category: visible.category, requiredSkills: visible.requiredSkills });
  const rec = recs.find((r) => r.userId === input.assigneeId);
  if (!rec) throw ApiError.badRequest('That developer has no staff profile', { assigneeId: 'Create a staff profile first' });
  const isReassign = !!visible.assignee;
  if (isReassign && String(visible.assignee) === input.assigneeId) throw ApiError.conflict('Ticket is already assigned to this developer');
  if (isReassign && !input.confirmReassign) {
    throw new ApiError(409, 'Reassignment must be confirmed', 'CONFIRMATION_REQUIRED', { requires: 'confirmReassign' });
  }
  let overridden = false;
  if (!rec.eligible) {
    if (!input.override) {
      throw new ApiError(409, `${rec.name} cannot take this ticket: ${rec.blockers.join(', ').toLowerCase().replace('_', ' ')}`, 'ASSIGNMENT_BLOCKED', { blockers: rec.blockers });
    }
    if (!input.overrideReason || input.overrideReason.trim().length < 5) throw ApiError.badRequest('An override reason is required', { overrideReason: 'Explain why you are overriding the limit' });
    overridden = true;
  }
  const best = recs.find((r) => r.bestMatch);

  return mutate(idKey, v, async (t, session, fx, admins) => {
    const prevAssignee = t.assignee ? String(t.assignee) : null;
    const prevUser = prevAssignee ? await User.findById(prevAssignee).select('name').lean() : null;
    const fromStatus = t.status as Status;
    const actor = actorOf(v);

    // status first (validates the transition for the current state)
    const needsStatusChange = true;
    t.assignee = new Types.ObjectId(input.assigneeId);
    if (!t.participants.some((p: any) => String(p) === input.assigneeId)) t.participants.push(new Types.ObjectId(input.assigneeId));
    if (input.deadline) t.dueDate = input.deadline;
    if (input.expectedCompletion) t.expectedCompletion = input.expectedCompletion;
    t.progress = 0;
    if (needsStatusChange) {
      await applyTransition(t, 'ASSIGNED', v, { eventType: 'STATUS_CHANGED', description: `Status changed ${fromStatus} → ASSIGNED` }, session);
    }

    if (prevAssignee) {
      await Assignment.updateMany(
        { ticket: t._id, kind: 'DEV', status: { $in: ['PENDING', 'ACCEPTED'] } },
        { status: 'REASSIGNED', endedAt: new Date(), reassignReason: input.reassignReason },
        { session },
      );
    }
    const [assignment] = await Assignment.create(
      [
        {
          ticket: t._id,
          kind: 'DEV',
          assignee: input.assigneeId,
          assignedBy: v.id,
          previousAssignee: prevAssignee,
          status: 'PENDING',
          instructions: input.instructions,
          deadline: input.deadline,
          expectedCompletion: input.expectedCompletion,
          skillMatch: rec.skillMatch ?? 0,
          score: rec.score,
          isBestMatch: best?.userId === input.assigneeId,
          override: overridden,
          overrideReason: overridden ? input.overrideReason : undefined,
          reassignReason: input.reassignReason,
        },
      ],
      { session },
    );
    await recordHistory(t, {
      eventType: prevAssignee ? 'REASSIGNED' : 'ASSIGNMENT_CREATED',
      description: prevAssignee ? `Reassigned from ${prevUser?.name ?? 'previous developer'} to ${target.name}` : `Assigned to ${target.name}`,
      previousValue: prevUser?.name ?? null,
      newValue: target.name,
      actor,
    }, session);
    if (overridden) {
      await recordHistory(t, {
        eventType: 'ASSIGNMENT_OVERRIDE',
        description: `Override applied for ${target.name} (${rec.blockers.join(', ')}): ${input.overrideReason}`,
        newValue: { blockers: rec.blockers, reason: input.overrideReason, assignment: String(assignment._id) },
        actor,
        visibility: 'INTERNAL',
      }, session);
    }
    fx.notices.push({ to: [target._id], input: { type: prevAssignee ? 'REASSIGNED' : 'ASSIGNED', title: prevAssignee ? 'Ticket reassigned to you' : 'New assignment', message: `${t.ticketId} (${t.priority}): ${t.title}`, ticket: t }, exclude: v.id });
    if (prevAssignee) fx.notices.push({ to: [prevAssignee], input: { type: 'REASSIGNED', title: 'Ticket reassigned', message: `${t.ticketId} was reassigned to ${target.name}.`, ticket: t }, exclude: v.id });
    fx.notices.push({ to: [t.creator], input: { type: prevAssignee ? 'REASSIGNED' : 'ASSIGNED', title: 'Developer assigned', message: `${target.name} is now assigned to ${t.ticketId}.`, ticket: t } });
    fx.push.push(...everyone(t, admins), prevAssignee);
  });
}

export async function assignBulk(v: Viewer, ticketKeys: string[], input: AssignInput) {
  const results: Array<{ ticket: string; ok: boolean; error?: string; code?: string }> = [];
  for (const key of ticketKeys) {
    try {
      await assignDeveloper(key, v, input);
      results.push({ ticket: key, ok: true });
    } catch (e) {
      const err = e as ApiError;
      results.push({ ticket: key, ok: false, error: err.message, code: err.code });
    }
  }
  return results;
}

export async function assignTester(idKey: string, v: Viewer, input: AssignInput) {
  const visible = await findVisibleTicket(idKey, v);
  if (!['ASSIGNED', 'IN_PROGRESS', 'CODE_REVIEW', 'QA_PENDING', 'REOPENED'].includes(visible.status)) {
    throw ApiError.unprocessable(`A tester cannot be assigned while the ticket is ${visible.status}`);
  }
  const target = await User.findById(input.assigneeId).lean();
  if (!target || !target.isActive || target.role !== 'TESTER') throw ApiError.badRequest('Assignee must be an active Tester', { assigneeId: 'Choose an active tester' });
  const recs = await recommend('TEST', { priority: visible.priority, category: visible.category, requiredSkills: visible.requiredSkills });
  const rec = recs.find((r) => r.userId === input.assigneeId);
  if (!rec) throw ApiError.badRequest('That tester has no profile', { assigneeId: 'Create a tester profile first' });
  const isReassign = !!visible.tester;
  if (isReassign && String(visible.tester) === input.assigneeId) throw ApiError.conflict('Ticket is already assigned to this tester');
  if (isReassign && !input.confirmReassign) throw new ApiError(409, 'Reassignment must be confirmed', 'CONFIRMATION_REQUIRED', { requires: 'confirmReassign' });
  let overridden = false;
  if (!rec.eligible) {
    if (!input.override) throw new ApiError(409, `${rec.name} cannot take this ticket: ${rec.blockers.join(', ').toLowerCase().replace('_', ' ')}`, 'ASSIGNMENT_BLOCKED', { blockers: rec.blockers });
    if (!input.overrideReason || input.overrideReason.trim().length < 5) throw ApiError.badRequest('An override reason is required', { overrideReason: 'Explain why you are overriding the limit' });
    overridden = true;
  }
  const best = recs.find((r) => r.bestMatch);

  return mutate(idKey, v, async (t, session, fx, admins) => {
    if (t.status === 'TESTING') throw ApiError.unprocessable('Testing is already in progress');
    const prev = t.tester ? String(t.tester) : null;
    const prevUser = prev ? await User.findById(prev).select('name').lean() : null;
    t.tester = new Types.ObjectId(input.assigneeId);
    if (!t.participants.some((p: any) => String(p) === input.assigneeId)) t.participants.push(new Types.ObjectId(input.assigneeId));
    t.lastUpdateAt = new Date();
    t.lastUpdateNote = `Tester assigned: ${target.name}`;
    await t.save({ session });
    if (prev) {
      await Assignment.updateMany({ ticket: t._id, kind: 'TEST', status: { $in: ['PENDING', 'ACCEPTED'] } }, { status: 'REASSIGNED', endedAt: new Date(), reassignReason: input.reassignReason }, { session });
    }
    const [assignment] = await Assignment.create([{
      ticket: t._id, kind: 'TEST', assignee: input.assigneeId, assignedBy: v.id, previousAssignee: prev, status: 'PENDING',
      instructions: input.instructions, deadline: input.deadline, expectedCompletion: input.expectedCompletion,
      skillMatch: rec.skillMatch ?? 0, score: rec.score, isBestMatch: best?.userId === input.assigneeId,
      override: overridden, overrideReason: overridden ? input.overrideReason : undefined, reassignReason: input.reassignReason,
    }], { session });
    await recordHistory(t, {
      eventType: 'TESTER_ASSIGNED',
      description: prev ? `Tester changed from ${prevUser?.name ?? 'previous tester'} to ${target.name}` : `Tester assigned: ${target.name}`,
      previousValue: prevUser?.name ?? null, newValue: target.name, actor: actorOf(v), visibility: 'INTERNAL',
    }, session);
    if (overridden) {
      await recordHistory(t, { eventType: 'ASSIGNMENT_OVERRIDE', description: `Override applied for tester ${target.name} (${rec.blockers.join(', ')}): ${input.overrideReason}`, newValue: { blockers: rec.blockers, reason: input.overrideReason, assignment: String(assignment._id) }, actor: actorOf(v), visibility: 'INTERNAL' }, session);
    }
    fx.notices.push({ to: [target._id], input: { type: t.status === 'QA_PENDING' ? 'SENT_TO_QA' : 'ASSIGNED', title: 'New testing assignment', message: `${t.ticketId}: ${t.title}`, ticket: t }, exclude: v.id });
    fx.push.push(...everyone(t, admins), prev);
  });
}

export async function respondToAssignment(idKey: string, v: Viewer, input: { accept: boolean; reason?: string }) {
  return mutate(idKey, v, async (t, session, fx, admins) => {
    const kind: AssignmentKind = v.role === 'TESTER' ? 'TEST' : 'DEV';
    if (v.role !== 'STAFF' && v.role !== 'TESTER') throw ApiError.forbidden('Only developers and testers respond to assignments');
    const rel = relation(t, v);
    if (kind === 'DEV' ? !rel.isAssignee : !rel.isTester) throw ApiError.forbidden('This ticket is not assigned to you');
    const a = await Assignment.findOne({ ticket: t._id, kind, assignee: v.id, status: 'PENDING' }).sort({ createdAt: -1 }).session(sj(session));
    if (!a) throw ApiError.conflict('There is no pending assignment to respond to');
    if (kind === 'DEV' && t.status !== 'ASSIGNED') throw ApiError.unprocessable('The ticket is no longer awaiting acceptance');
    const actor = actorOf(v);
    const now = new Date();
    if (input.accept) {
      a.status = 'ACCEPTED';
      a.respondedAt = now;
      await a.save({ session });
      if (!t.firstResponseAt) t.firstResponseAt = now;
      t.lastUpdateAt = now;
      t.lastUpdateNote = `${v.name} accepted the ${kind === 'DEV' ? 'assignment' : 'testing assignment'}`;
      await t.save({ session });
      await recordHistory(t, { eventType: 'ASSIGNMENT_ACCEPTED', description: `${v.name} accepted the ${kind === 'DEV' ? 'assignment' : 'testing assignment'}`, actor, visibility: kind === 'DEV' ? 'PUBLIC' : 'INTERNAL' }, session);
      fx.notices.push({ to: [...admins, ...(kind === 'DEV' ? [t.creator] : [])], input: { type: 'ASSIGNMENT_ACCEPTED', title: 'Assignment accepted', message: `${v.name} accepted ${t.ticketId}.`, ticket: t }, exclude: v.id });
    } else {
      if (!input.reason || input.reason.trim().length < 3) throw ApiError.badRequest('A reason is required to reject an assignment', { reason: 'Tell the admin why' });
      a.status = 'REJECTED';
      a.rejectReason = input.reason;
      a.respondedAt = now;
      a.endedAt = now;
      await a.save({ session });
      if (kind === 'DEV') {
        // validate + apply the transition while the actor is still the assignee, then detach them
        await applyTransition(t, 'OPEN', v, { reason: input.reason, eventType: 'STATUS_CHANGED', description: `Returned to the queue: ${input.reason}` }, session);
        t.assignee = null;
        t.dueDate = undefined;
        await t.save({ session });
      } else {
        t.tester = null;
        t.lastUpdateAt = now;
        await t.save({ session });
      }
      await recordHistory(t, { eventType: 'ASSIGNMENT_REJECTED', description: `${v.name} rejected the ${kind === 'DEV' ? 'assignment' : 'testing assignment'}: ${input.reason}`, newValue: input.reason, actor, visibility: kind === 'DEV' ? 'PUBLIC' : 'INTERNAL' }, session);
      fx.notices.push({ to: admins, input: { type: 'ASSIGNMENT_REJECTED', title: 'Assignment rejected', message: `${v.name} rejected ${t.ticketId}: ${input.reason}`, ticket: t } });
    }
    fx.push.push(...everyone(t, admins), v.id);
  });
}

/* ------------------------------------------------------------------ QA */

export async function acceptTesting(idKey: string, v: Viewer) {
  return respondToAssignment(idKey, v, { accept: true });
}

export async function startTesting(idKey: string, v: Viewer) {
  return mutate(idKey, v, async (t, session, fx, admins) => {
    const rel = relation(t, v);
    if (!(v.role === 'TESTER' && rel.isTester)) throw ApiError.forbidden('Only the assigned tester can start testing');
    const a = await Assignment.findOne({ ticket: t._id, kind: 'TEST', assignee: v.id, status: { $in: ['PENDING', 'ACCEPTED'] } }).sort({ createdAt: -1 }).session(sj(session));
    if (!a) throw ApiError.conflict('No active testing assignment');
    if (a.status === 'PENDING') {
      a.status = 'ACCEPTED';
      a.respondedAt = new Date();
      await a.save({ session });
      await recordHistory(t, { eventType: 'ASSIGNMENT_ACCEPTED', description: `${v.name} accepted the testing assignment`, actor: actorOf(v), visibility: 'INTERNAL' }, session);
    }
    await applyTransition(t, 'TESTING', v, { description: 'Testing started' }, session);
    fx.notices.push({ to: [t.creator, t.assignee, ...admins], input: { type: 'TESTING_STARTED', title: 'Testing started', message: `${v.name} started testing ${t.ticketId}.`, ticket: t }, exclude: v.id });
    fx.push.push(...everyone(t, admins));
  });
}

export interface QaResultInput {
  result: 'PASSED' | 'FAILED';
  comments: string;
  testCases?: Array<{ name: string; passed: boolean; notes?: string }>;
}

export async function submitTestResult(idKey: string, v: Viewer, input: QaResultInput) {
  return mutate(idKey, v, async (t, session, fx, admins) => {
    const rel = relation(t, v);
    if (!(v.role === 'TESTER' && rel.isTester)) throw ApiError.forbidden('Only the assigned tester can record test results');
    if (t.status !== 'TESTING') throw ApiError.unprocessable('Testing has not started for this ticket');
    if (input.result === 'PASSED' && input.testCases?.some((c) => !c.passed)) throw ApiError.unprocessable('A ticket cannot PASS while any test case failed');
    const now = new Date();
    const payload = { result: input.result, comments: input.comments, testCases: input.testCases ?? [] };
    t.qaFeedback = { result: input.result, comments: input.comments, by: new Types.ObjectId(v.id), at: now };
    if (input.result === 'PASSED') {
      await applyTransition(t, 'RESOLVED', v, { eventType: 'RESOLVED', description: 'Testing passed — ticket resolved' }, session);
      await Assignment.updateMany({ ticket: t._id, status: { $in: ['PENDING', 'ACCEPTED'] } }, { status: 'COMPLETED', endedAt: now }, { session });
      await recordHistory(t, { eventType: 'TESTING_PASSED', description: `Testing passed: ${input.comments}`, newValue: payload, actor: actorOf(v) }, session);
      fx.notices.push({ to: [t.creator], input: { type: 'RESOLVED', title: 'Your ticket is resolved', message: `${t.ticketId} passed testing and is resolved. Please review the fix.`, ticket: t } });
      fx.notices.push({ to: [t.assignee, ...admins], input: { type: 'TESTING_PASSED', title: 'Testing passed', message: `${t.ticketId} passed QA.`, ticket: t }, exclude: v.id });
    } else {
      t.qaRounds += 1;
      t.progress = 60;
      await applyTransition(t, 'IN_PROGRESS', v, { reason: input.comments, description: `Testing failed — returned to developer: ${input.comments}` }, session);
      await recordHistory(t, { eventType: 'TESTING_FAILED', description: `Testing failed: ${input.comments}`, newValue: payload, actor: actorOf(v) }, session);
      fx.notices.push({ to: [t.assignee], input: { type: 'TESTING_FAILED', title: 'Testing failed', message: `${t.ticketId} failed QA: ${input.comments}`, ticket: t } });
      fx.notices.push({ to: [t.creator, ...admins], input: { type: 'TESTING_FAILED', title: 'Testing failed', message: `${t.ticketId} failed testing and was returned to the developer.`, ticket: t }, exclude: v.id });
    }
    fx.push.push(...everyone(t, admins));
  });
}

/* ------------------------------------------------------------------ detail + list */

export async function getTicketDetail(idKey: string, v: Viewer) {
  const visible = await findVisibleTicket(idKey, v);
  const full: any = await loadFull(visible._id);
  let assignment: any = null;
  let pendingResponse = false;
  if (v.role === 'ADMIN') {
    const [dev, test] = await Promise.all([
      Assignment.findOne({ ticket: visible._id, kind: 'DEV' }).sort({ createdAt: -1 }).lean(),
      Assignment.findOne({ ticket: visible._id, kind: 'TEST' }).sort({ createdAt: -1 }).lean(),
    ]);
    assignment = { dev, test };
  } else if (v.role === 'STAFF' || v.role === 'TESTER') {
    const kind = v.role === 'STAFF' ? 'DEV' : 'TEST';
    const mine = await Assignment.findOne({ ticket: visible._id, kind, assignee: v.id }).sort({ createdAt: -1 }).lean();
    assignment = { mine };
    pendingResponse = mine?.status === 'PENDING';
  }
  return { full, assignment, pendingResponse };
}

export interface ListQuery {
  q?: string;
  status?: string[];
  priority?: string[];
  category?: string;
  assignee?: string;
  tester?: string;
  creator?: string;
  sla?: string;
  from?: Date;
  to?: Date;
  sort: string;
  order: 'asc' | 'desc';
  page: number;
  limit: number;
  scope?: string;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function listTickets(v: Viewer, q: ListQuery) {
  const and: FilterQuery<ITicket>[] = [visibilityFilter(v)];
  if (q.status?.length) and.push({ status: { $in: q.status as Status[] } });
  if (q.priority?.length) and.push({ priority: { $in: q.priority as Priority[] } });
  if (q.category) and.push({ category: q.category });
  if (q.assignee) {
    if (q.assignee === 'unassigned') and.push({ assignee: null });
    else if (q.assignee === 'me') and.push({ assignee: v.id as any });
    else if (mongoose.isValidObjectId(q.assignee)) and.push({ assignee: q.assignee as any });
  }
  if (q.tester && v.role !== 'USER') {
    if (q.tester === 'unassigned') and.push({ tester: null });
    else if (q.tester === 'me') and.push({ tester: v.id as any });
    else if (mongoose.isValidObjectId(q.tester)) and.push({ tester: q.tester as any });
  }
  if (q.creator && v.role === 'ADMIN' && mongoose.isValidObjectId(q.creator)) and.push({ creator: q.creator as any });
  if (q.from || q.to) and.push({ createdAt: { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) } });
  if (q.sla) {
    const f = slaFilter(q.sla);
    if (f) and.push(f as any);
  }
  if (q.scope === 'unassigned') and.push({ assignee: null, status: { $in: ['NEW', 'OPEN', 'REOPENED'] } });
  if (q.q?.trim()) {
    const re = new RegExp(esc(q.q.trim()), 'i');
    const nameQuery: any = { name: re, isActive: true };
    if (v.role === 'USER') nameQuery.role = 'STAFF';
    const people = await User.find(nameQuery).select('_id role').limit(50).lean();
    const ids = (roles: string[]) => people.filter((p) => roles.includes(p.role)).map((p) => p._id);
    const or: FilterQuery<ITicket>[] = [
      { ticketId: re },
      { title: re },
      { category: re },
      { priority: new RegExp(esc(q.q.trim()), 'i') as any },
      { status: re as any },
      { assignee: { $in: ids(['STAFF']) } },
    ];
    if (v.role !== 'USER') {
      or.push({ creator: { $in: ids(['USER', 'ADMIN']) } }, { tester: { $in: ids(['TESTER']) } });
    }
    and.push({ $or: or });
  }
  const filter: FilterQuery<ITicket> = { $and: and };
  const sortField = ({ createdAt: 'createdAt', updatedAt: 'updatedAt', priority: 'priorityRank', status: 'status', sla: 'slaDueAt', ticketId: 'ticketId', title: 'title' } as Record<string, string>)[q.sort] ?? 'createdAt';
  const dir = q.order === 'asc' ? 1 : -1;
  const [total, items] = await Promise.all([
    Ticket.countDocuments(filter),
    Ticket.find(filter).populate(POPULATE).sort({ [sortField]: dir, _id: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
  ]);
  return { total, items };
}

export { OPEN_STATUSES };
