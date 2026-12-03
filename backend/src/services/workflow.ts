import { Role, Status } from '../config/constants';
import { ApiError } from '../utils/ApiError';

/**
 * Single source of truth for the ticket lifecycle.
 * `roles` lists who may perform the transition at all; ownership checks
 * (assignee / tester / creator) are layered on top via `owner`.
 *  - assignee: the current developer
 *  - tester: the current tester
 *  - creator: the ticket's creator (role USER)
 * A role listed in `roles` passes outright (ADMIN). An `owner` entry lets a non-admin pass only
 * when they hold that relationship to the ticket.
 */
export interface Transition {
  from: Status;
  to: Status;
  admin?: boolean;
  owner?: Array<'assignee' | 'tester' | 'creator'>;
  reason?: boolean;
  /** true when the generic POST /status endpoint may perform it */
  manual?: boolean;
  label: string;
}

export const TRANSITIONS: Transition[] = [
  // intake
  { from: 'NEW', to: 'OPEN', admin: true, manual: true, label: 'Review & open' },
  { from: 'NEW', to: 'ASSIGNED', admin: true, label: 'Assign' },
  { from: 'NEW', to: 'REJECTED', admin: true, reason: true, manual: true, label: 'Reject ticket' },
  { from: 'NEW', to: 'CANCELLED', admin: true, owner: ['creator'], reason: true, manual: true, label: 'Cancel ticket' },
  { from: 'OPEN', to: 'ASSIGNED', admin: true, label: 'Assign' },
  { from: 'OPEN', to: 'REJECTED', admin: true, reason: true, manual: true, label: 'Reject ticket' },
  { from: 'OPEN', to: 'CANCELLED', admin: true, owner: ['creator'], reason: true, manual: true, label: 'Cancel ticket' },
  { from: 'OPEN', to: 'ON_HOLD', admin: true, reason: true, manual: true, label: 'Put on hold' },
  // assignment & development
  { from: 'ASSIGNED', to: 'ASSIGNED', admin: true, label: 'Reassign' },
  { from: 'ASSIGNED', to: 'IN_PROGRESS', owner: ['assignee'], manual: true, label: 'Start work' },
  { from: 'ASSIGNED', to: 'OPEN', admin: true, owner: ['assignee'], reason: true, label: 'Return to queue' },
  { from: 'ASSIGNED', to: 'ON_HOLD', admin: true, owner: ['assignee'], reason: true, manual: true, label: 'Put on hold' },
  { from: 'ASSIGNED', to: 'CANCELLED', admin: true, reason: true, manual: true, label: 'Cancel ticket' },
  { from: 'IN_PROGRESS', to: 'ASSIGNED', admin: true, label: 'Reassign' },
  { from: 'IN_PROGRESS', to: 'CODE_REVIEW', admin: true, owner: ['assignee'], manual: true, label: 'Submit for code review' },
  { from: 'IN_PROGRESS', to: 'ON_HOLD', admin: true, owner: ['assignee'], reason: true, manual: true, label: 'Put on hold' },
  { from: 'CODE_REVIEW', to: 'ASSIGNED', admin: true, label: 'Reassign' },
  { from: 'CODE_REVIEW', to: 'IN_PROGRESS', admin: true, owner: ['assignee'], reason: true, manual: true, label: 'Request changes' },
  { from: 'CODE_REVIEW', to: 'QA_PENDING', admin: true, owner: ['assignee'], label: 'Send to QA' },
  { from: 'CODE_REVIEW', to: 'ON_HOLD', admin: true, owner: ['assignee'], reason: true, manual: true, label: 'Put on hold' },
  // QA
  { from: 'QA_PENDING', to: 'TESTING', owner: ['tester'], label: 'Start testing' },
  { from: 'QA_PENDING', to: 'IN_PROGRESS', admin: true, reason: true, label: 'Send back to developer' },
  { from: 'QA_PENDING', to: 'ON_HOLD', admin: true, reason: true, manual: true, label: 'Put on hold' },
  { from: 'TESTING', to: 'RESOLVED', owner: ['tester'], label: 'Approve (tests passed)' },
  { from: 'TESTING', to: 'IN_PROGRESS', owner: ['tester'], reason: true, label: 'Reject (tests failed)' },
  { from: 'TESTING', to: 'ON_HOLD', admin: true, owner: ['tester'], reason: true, manual: true, label: 'Put on hold' },
  // hold / resume (target is the stored previous status, validated separately)
  { from: 'ON_HOLD', to: 'OPEN', admin: true, manual: true, label: 'Resume' },
  { from: 'ON_HOLD', to: 'ASSIGNED', admin: true, owner: ['assignee'], manual: true, label: 'Resume' },
  { from: 'ON_HOLD', to: 'IN_PROGRESS', admin: true, owner: ['assignee'], manual: true, label: 'Resume' },
  { from: 'ON_HOLD', to: 'CODE_REVIEW', admin: true, owner: ['assignee'], manual: true, label: 'Resume' },
  { from: 'ON_HOLD', to: 'QA_PENDING', admin: true, owner: ['tester', 'assignee'], manual: true, label: 'Resume' },
  { from: 'ON_HOLD', to: 'TESTING', admin: true, owner: ['tester'], manual: true, label: 'Resume' },
  { from: 'ON_HOLD', to: 'CANCELLED', admin: true, reason: true, manual: true, label: 'Cancel ticket' },
  // completion
  { from: 'RESOLVED', to: 'CLOSED', admin: true, owner: ['creator'], manual: true, label: 'Close ticket' },
  { from: 'RESOLVED', to: 'REOPENED', admin: true, owner: ['creator'], reason: true, label: 'Reopen' },
  { from: 'CLOSED', to: 'REOPENED', admin: true, owner: ['creator'], reason: true, label: 'Reopen' },
  { from: 'REOPENED', to: 'ASSIGNED', admin: true, label: 'Assign' },
  { from: 'REOPENED', to: 'IN_PROGRESS', owner: ['assignee'], manual: true, label: 'Start work' },
];

export interface TransitionContext {
  from: Status;
  to: Status;
  role: Role;
  isAssignee: boolean;
  isTester: boolean;
  isCreator: boolean;
  reason?: string;
  /** require the transition to be flagged manual (generic status endpoint) */
  manualOnly?: boolean;
}

export function findTransition(from: Status, to: Status) {
  return TRANSITIONS.find((t) => t.from === from && t.to === to);
}

export function allowedTargets(from: Status): Transition[] {
  return TRANSITIONS.filter((t) => t.from === from);
}

/** Returns the transitions this actor could take right now (used to render action buttons). */
export function availableTransitions(ctx: Omit<TransitionContext, 'to'>): Transition[] {
  return allowedTargets(ctx.from).filter((t) => isPermitted(t, { ...ctx, to: t.to }));
}

function isPermitted(t: Transition, ctx: TransitionContext): boolean {
  if (ctx.role === 'ADMIN' && t.admin) return true;
  if (!t.owner) return false;
  if (t.owner.includes('assignee') && ctx.role === 'STAFF' && ctx.isAssignee) return true;
  if (t.owner.includes('tester') && ctx.role === 'TESTER' && ctx.isTester) return true;
  if (t.owner.includes('creator') && ctx.role === 'USER' && ctx.isCreator) return true;
  return false;
}

export function assertTransition(ctx: TransitionContext): Transition {
  const t = findTransition(ctx.from, ctx.to);
  if (!t) {
    throw ApiError.unprocessable(`Invalid status transition: ${ctx.from} → ${ctx.to}`, {
      from: ctx.from,
      to: ctx.to,
      allowed: allowedTargets(ctx.from).map((x) => x.to),
    });
  }
  if (ctx.manualOnly && !t.manual) {
    throw ApiError.unprocessable(
      `${ctx.from} → ${ctx.to} cannot be set directly; use the dedicated workflow action.`,
    );
  }
  if (!isPermitted(t, ctx)) {
    throw ApiError.forbidden(`Your role cannot move a ticket from ${ctx.from} to ${ctx.to}`);
  }
  if (t.reason && !(ctx.reason && ctx.reason.trim().length >= 3)) {
    throw ApiError.badRequest('A reason is required for this transition', { field: 'reason' });
  }
  return t;
}
