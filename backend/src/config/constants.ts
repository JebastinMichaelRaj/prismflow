export const ROLES = ['ADMIN', 'STAFF', 'TESTER', 'USER'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Admin',
  STAFF: 'Staff / Developer',
  TESTER: 'Tester / QA',
  USER: 'User',
};

export const PERMISSIONS = [
  'ticket:create',
  'ticket:read:own',
  'ticket:read:assigned',
  'ticket:read:all',
  'ticket:update',
  'ticket:assign',
  'ticket:status',
  'ticket:work',
  'ticket:qa',
  'ticket:close',
  'ticket:reopen',
  'ticket:feedback',
  'comment:create',
  'note:read',
  'note:create',
  'attachment:upload',
  'user:manage',
  'staff:manage',
  'staff:read',
  'role:manage',
  'config:manage',
  'report:view',
  'audit:view',
  'dashboard:view',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const DEFAULT_ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  ADMIN: [...PERMISSIONS],
  STAFF: [
    'ticket:read:assigned',
    'ticket:work',
    'ticket:status',
    'comment:create',
    'note:read',
    'note:create',
    'attachment:upload',
    'dashboard:view',
  ],
  TESTER: [
    'ticket:read:assigned',
    'ticket:qa',
    'comment:create',
    'note:read',
    'note:create',
    'attachment:upload',
    'dashboard:view',
  ],
  USER: [
    'ticket:create',
    'ticket:read:own',
    'ticket:reopen',
    'ticket:close',
    'ticket:feedback',
    'comment:create',
    'attachment:upload',
    'dashboard:view',
  ],
};

export const STATUSES = [
  'NEW',
  'OPEN',
  'ASSIGNED',
  'IN_PROGRESS',
  'CODE_REVIEW',
  'QA_PENDING',
  'TESTING',
  'RESOLVED',
  'CLOSED',
  'ON_HOLD',
  'REJECTED',
  'REOPENED',
  'CANCELLED',
] as const;
export type Status = (typeof STATUSES)[number];

/** Statuses that count as "active work" for capacity calculations. */
export const ACTIVE_DEV_STATUSES: Status[] = ['ASSIGNED', 'IN_PROGRESS', 'CODE_REVIEW', 'ON_HOLD', 'REOPENED'];
export const ACTIVE_QA_STATUSES: Status[] = ['QA_PENDING', 'TESTING'];
export const OPEN_STATUSES: Status[] = [
  'NEW',
  'OPEN',
  'ASSIGNED',
  'IN_PROGRESS',
  'CODE_REVIEW',
  'QA_PENDING',
  'TESTING',
  'ON_HOLD',
  'REOPENED',
];
export const DONE_STATUSES: Status[] = ['RESOLVED', 'CLOSED'];
export const TERMINAL_STATUSES: Status[] = ['REJECTED', 'CANCELLED'];

export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const DEFAULT_PRIORITY_LEVELS: Array<{
  key: Priority;
  label: string;
  weight: number;
  slaHours: number;
  color: string;
}> = [
  { key: 'LOW', label: 'Low', weight: 1, slaHours: 120, color: '#64748b' },
  { key: 'MEDIUM', label: 'Medium', weight: 2, slaHours: 48, color: '#d97706' },
  { key: 'HIGH', label: 'High', weight: 3, slaHours: 24, color: '#ea580c' },
  { key: 'CRITICAL', label: 'Critical', weight: 4, slaHours: 4, color: '#dc2626' },
];

export const DEFAULT_CATEGORIES: Array<{ name: string; defaultSkills: Array<{ name: string; level: number }> }> = [
  { name: 'Frontend', defaultSkills: [{ name: 'React', level: 80 }, { name: 'CSS', level: 60 }] },
  { name: 'Backend', defaultSkills: [{ name: 'Node.js', level: 80 }, { name: 'API', level: 70 }] },
  { name: 'Database/SQL', defaultSkills: [{ name: 'Database/SQL', level: 85 }, { name: 'API', level: 50 }] },
  { name: 'Infrastructure', defaultSkills: [{ name: 'Infrastructure', level: 80 }, { name: 'Security', level: 50 }] },
  { name: 'Security & Auth', defaultSkills: [{ name: 'Security', level: 85 }, { name: 'Auth', level: 75 }] },
  { name: 'Performance', defaultSkills: [{ name: 'Performance', level: 80 }, { name: 'Database/SQL', level: 50 }] },
  { name: 'General Support', defaultSkills: [] },
];

export const AVAILABILITY = ['AVAILABLE', 'BUSY', 'AWAY', 'ON_LEAVE'] as const;
export type Availability = (typeof AVAILABILITY)[number];

export const ASSIGNMENT_KINDS = ['DEV', 'TEST'] as const;
export type AssignmentKind = (typeof ASSIGNMENT_KINDS)[number];

export const ASSIGNMENT_STATUSES = ['PENDING', 'ACCEPTED', 'REJECTED', 'REASSIGNED', 'COMPLETED'] as const;
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

export const HISTORY_EVENTS = [
  'TICKET_CREATED',
  'TICKET_EDITED',
  'PRIORITY_CHANGED',
  'CATEGORY_CHANGED',
  'STATUS_CHANGED',
  'ASSIGNMENT_CREATED',
  'ASSIGNMENT_ACCEPTED',
  'ASSIGNMENT_REJECTED',
  'REASSIGNED',
  'ASSIGNMENT_OVERRIDE',
  'TESTER_ASSIGNED',
  'COMMENT_ADDED',
  'INTERNAL_NOTE_ADDED',
  'ATTACHMENT_UPLOADED',
  'PROGRESS_UPDATED',
  'DEVELOPMENT_COMPLETED',
  'SENT_TO_CODE_REVIEW',
  'SENT_TO_QA',
  'TESTING_STARTED',
  'TESTING_PASSED',
  'TESTING_FAILED',
  'REOPENED',
  'RESOLVED',
  'CLOSED',
  'ON_HOLD',
  'RESUMED',
  'FEEDBACK_SUBMITTED',
] as const;
export type HistoryEvent = (typeof HISTORY_EVENTS)[number];

/** Filter groups used by the timeline UI. */
export const HISTORY_GROUPS: Record<string, HistoryEvent[]> = {
  assignments: [
    'ASSIGNMENT_CREATED',
    'ASSIGNMENT_ACCEPTED',
    'ASSIGNMENT_REJECTED',
    'REASSIGNED',
    'ASSIGNMENT_OVERRIDE',
    'TESTER_ASSIGNED',
  ],
  status: [
    'STATUS_CHANGED',
    'ON_HOLD',
    'RESUMED',
    'SENT_TO_CODE_REVIEW',
    'SENT_TO_QA',
    'DEVELOPMENT_COMPLETED',
    'REOPENED',
    'CLOSED',
    'RESOLVED',
  ],
  comments: ['COMMENT_ADDED', 'INTERNAL_NOTE_ADDED', 'ATTACHMENT_UPLOADED', 'PROGRESS_UPDATED'],
  testing: ['TESTING_STARTED', 'TESTING_PASSED', 'TESTING_FAILED'],
  resolution: ['DEVELOPMENT_COMPLETED', 'RESOLVED', 'CLOSED', 'REOPENED', 'FEEDBACK_SUBMITTED'],
};

/** History events that regular users must never see. */
export const INTERNAL_ONLY_EVENTS: HistoryEvent[] = ['INTERNAL_NOTE_ADDED', 'ASSIGNMENT_OVERRIDE'];

export const NOTIFICATION_TYPES = [
  'TICKET_CREATED',
  'ASSIGNED',
  'REASSIGNED',
  'ASSIGNMENT_ACCEPTED',
  'ASSIGNMENT_REJECTED',
  'STATUS_CHANGED',
  'INFO_REQUESTED',
  'PRIORITY_CHANGED',
  'DEADLINE_APPROACHING',
  'TESTING_STARTED',
  'TESTING_PASSED',
  'TESTING_FAILED',
  'SENT_TO_QA',
  'PROGRESS_UPDATED',
  'RESOLVED',
  'REOPENED',
  'COMMENT_ADDED',
  'NOTE_ADDED',
  'SYSTEM',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
