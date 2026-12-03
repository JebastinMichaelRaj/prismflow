import { Types } from 'mongoose';
import { Role } from '../config/constants';
import { IUser } from '../models/User';
import { availableTransitions } from './workflow';
import { Viewer, relation } from './access';
import { slaState } from './slaService';

type UserLike = Partial<IUser> & { _id: Types.ObjectId };

export function userView(u: UserLike | Types.ObjectId | null | undefined, viewerRole: Role) {
  if (!u || u instanceof Types.ObjectId || !(u as UserLike).name) return u ? { id: String(u) } : null;
  const x = u as UserLike;
  return {
    id: String(x._id),
    name: x.name,
    title: x.title ?? null,
    avatarColor: x.avatarColor,
    role: x.role,
    // contact details are never shown to end users
    ...(viewerRole !== 'USER' ? { email: x.email } : {}),
  };
}

export function serializeTicket(t: any, v: Viewer) {
  const o = typeof t.toObject === 'function' ? t.toObject() : t;
  const isUser = v.role === 'USER';
  const rel = relation(o, v);
  const done = o.status === 'RESOLVED' || o.status === 'CLOSED';
  const actions = availableTransitions({ from: o.status, role: v.role, ...rel }).map((a) => ({
    to: a.to,
    label: a.label,
    reasonRequired: !!a.reason,
    manual: !!a.manual,
  }));
  return {
    id: String(o._id),
    ticketId: o.ticketId,
    title: o.title,
    description: o.description,
    category: o.category,
    priority: o.priority,
    status: o.status,
    progress: o.progress,
    creator: userView(o.creator, v.role),
    assignee: userView(o.assignee, v.role),
    tester: isUser ? null : userView(o.tester, v.role),
    ...(isUser ? {} : { requiredSkills: o.requiredSkills, qaRounds: o.qaRounds, holdPreviousStatus: o.holdPreviousStatus }),
    slaDueAt: o.slaDueAt,
    ...(isUser ? {} : { responseDueAt: o.responseDueAt, firstResponseAt: o.firstResponseAt }),
    dueDate: o.dueDate,
    expectedCompletion: o.expectedCompletion,
    sla: slaState(o),
    reopenCount: o.reopenCount,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
    lastUpdateAt: o.lastUpdateAt,
    lastUpdateNote: o.lastUpdateNote,
    resolvedAt: o.resolvedAt,
    closedAt: o.closedAt,
    resolution: o.resolution?.summary
      ? isUser
        ? done
          ? { summary: o.resolution.summary, submittedAt: o.resolution.submittedAt }
          : null
        : o.resolution
      : null,
    qaFeedback: isUser ? undefined : o.qaFeedback,
    feedback: o.feedback?.rating ? o.feedback : null,
    actions,
    flags: {
      isCreator: rel.isCreator,
      isAssignee: rel.isAssignee,
      isTester: rel.isTester,
      canEdit: v.role === 'ADMIN' || (rel.isCreator && o.status === 'NEW'),
      canAssign: v.role === 'ADMIN' && ['NEW', 'OPEN', 'ASSIGNED', 'IN_PROGRESS', 'CODE_REVIEW', 'REOPENED'].includes(o.status),
      canAssignTester: v.role === 'ADMIN' && ['ASSIGNED', 'IN_PROGRESS', 'CODE_REVIEW', 'QA_PENDING', 'REOPENED'].includes(o.status),
      canComment: !['CANCELLED', 'REJECTED'].includes(o.status),
      canNote: !isUser,
      canGiveFeedback: rel.isCreator && done && !o.feedback?.rating,
    },
  };
}

const QA_DETAIL_EVENTS = new Set(['TESTING_PASSED', 'TESTING_FAILED']);

export function serializeHistory(h: any, v: Viewer) {
  const o = typeof h.toObject === 'function' ? h.toObject() : h;
  const isUser = v.role === 'USER';
  const scrub = (val: unknown) => (isUser && val && typeof val === 'object' ? undefined : val);
  return {
    id: String(o._id),
    ticketId: o.ticketId,
    seq: o.seq,
    eventType: o.eventType,
    description: o.description,
    previousValue: QA_DETAIL_EVENTS.has(o.eventType) && isUser ? undefined : scrub(o.previousValue),
    newValue: QA_DETAIL_EVENTS.has(o.eventType) && isUser ? undefined : scrub(o.newValue),
    performer: o.performer
      ? {
          id: String((o.performer as any)._id ?? o.performer),
          name: o.performerName,
          role: o.performerRole,
          avatarColor: (o.performer as any)?.avatarColor,
        }
      : { id: null, name: o.performerName, role: o.performerRole },
    attachment: o.attachment ? String((o.attachment as any)._id ?? o.attachment) : null,
    visibility: o.visibility,
    createdAt: o.createdAt,
    ...(v.role === 'ADMIN' ? { hash: o.hash, prevHash: o.prevHash } : {}),
  };
}

export function serializeComment(c: any, v: Viewer) {
  const o = typeof c.toObject === 'function' ? c.toObject() : c;
  return {
    id: String(o._id),
    body: o.body,
    author: userView(o.author, v.role),
    replyTo: o.replyTo ? String(o.replyTo) : null,
    attachments: (o.attachments ?? []).map((a: any) => (a?.originalName ? serializeAttachment(a) : { id: String(a) })),
    infoRequest: !!o.infoRequest,
    kind: o.kind,
    unread: !(o.readBy ?? []).some((r: any) => String(r) === v.id) && String((o.author as any)?._id ?? o.author) !== v.id,
    createdAt: o.createdAt,
  };
}

export function serializeAttachment(a: any) {
  const o = typeof a.toObject === 'function' ? a.toObject() : a;
  return {
    id: String(o._id),
    name: o.originalName,
    mimeType: o.mimeType,
    size: o.size,
    kind: o.kind,
    visibility: o.visibility,
    uploadedBy: o.uploadedBy?.name ? { id: String(o.uploadedBy._id), name: o.uploadedBy.name } : { id: String(o.uploadedBy) },
    createdAt: o.createdAt,
  };
}
