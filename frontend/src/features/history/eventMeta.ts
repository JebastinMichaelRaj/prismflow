import { AlertOctagon, ArrowRightLeft, CheckCircle2, CircleDot, FilePlus2, FlaskConical, MessageSquare, Paperclip, PauseCircle, PenLine, PlayCircle, RotateCcw, ShieldAlert, Star, StickyNote, Tag, ThumbsDown, ThumbsUp, UserCheck, UserMinus, UserPlus, Wrench, XCircle, Send, TrendingUp, Flag, GitPullRequest } from 'lucide-react';
import type { ComponentType } from 'react';

export interface EventMeta { label: string; icon: ComponentType<{ className?: string }>; rgb: string }

const V = '139 92 246', I = '99 102 241', B = '59 130 246', C = '8 145 178', T = '13 148 136', G = '22 163 74', E = '5 150 105', A = '217 119 6', R = '220 38 38', O = '234 88 12', S = '100 116 139';

export const EVENT_META: Record<string, EventMeta> = {
  TICKET_CREATED: { label: 'Ticket created', icon: FilePlus2, rgb: V },
  TICKET_EDITED: { label: 'Ticket edited', icon: PenLine, rgb: S },
  PRIORITY_CHANGED: { label: 'Priority changed', icon: Flag, rgb: O },
  CATEGORY_CHANGED: { label: 'Category changed', icon: Tag, rgb: S },
  STATUS_CHANGED: { label: 'Status changed', icon: CircleDot, rgb: I },
  ASSIGNMENT_CREATED: { label: 'Assigned', icon: UserPlus, rgb: B },
  ASSIGNMENT_ACCEPTED: { label: 'Assignment accepted', icon: UserCheck, rgb: E },
  ASSIGNMENT_REJECTED: { label: 'Assignment rejected', icon: UserMinus, rgb: R },
  REASSIGNED: { label: 'Reassigned', icon: ArrowRightLeft, rgb: B },
  ASSIGNMENT_OVERRIDE: { label: 'Capacity override', icon: ShieldAlert, rgb: A },
  TESTER_ASSIGNED: { label: 'Tester assigned', icon: FlaskConical, rgb: G },
  COMMENT_ADDED: { label: 'Comment', icon: MessageSquare, rgb: C },
  INTERNAL_NOTE_ADDED: { label: 'Internal note', icon: StickyNote, rgb: A },
  ATTACHMENT_UPLOADED: { label: 'File uploaded', icon: Paperclip, rgb: S },
  PROGRESS_UPDATED: { label: 'Progress update', icon: TrendingUp, rgb: C },
  DEVELOPMENT_COMPLETED: { label: 'Development completed', icon: Wrench, rgb: T },
  SENT_TO_CODE_REVIEW: { label: 'Sent to code review', icon: GitPullRequest, rgb: T },
  SENT_TO_QA: { label: 'Sent to QA', icon: Send, rgb: G },
  TESTING_STARTED: { label: 'Testing started', icon: PlayCircle, rgb: '101 163 13' },
  TESTING_PASSED: { label: 'Testing passed', icon: ThumbsUp, rgb: E },
  TESTING_FAILED: { label: 'Testing failed', icon: ThumbsDown, rgb: R },
  REOPENED: { label: 'Reopened', icon: RotateCcw, rgb: O },
  RESOLVED: { label: 'Resolved', icon: CheckCircle2, rgb: E },
  CLOSED: { label: 'Closed', icon: XCircle, rgb: S },
  ON_HOLD: { label: 'Put on hold', icon: PauseCircle, rgb: A },
  RESUMED: { label: 'Resumed', icon: PlayCircle, rgb: C },
  FEEDBACK_SUBMITTED: { label: 'Feedback', icon: Star, rgb: A },
};
export const metaFor = (t: string): EventMeta => EVENT_META[t] ?? { label: t, icon: AlertOctagon, rgb: S };
