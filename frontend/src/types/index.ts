export type Role = 'ADMIN' | 'STAFF' | 'TESTER' | 'USER';

export const STATUSES = ['NEW', 'OPEN', 'ASSIGNED', 'IN_PROGRESS', 'CODE_REVIEW', 'QA_PENDING', 'TESTING', 'RESOLVED', 'CLOSED', 'ON_HOLD', 'REJECTED', 'REOPENED', 'CANCELLED'] as const;
export type Status = (typeof STATUSES)[number];
export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type Priority = (typeof PRIORITIES)[number];
export type Availability = 'AVAILABLE' | 'BUSY' | 'AWAY' | 'ON_LEAVE';
export type SlaState = 'ON_TRACK' | 'AT_RISK' | 'OVERDUE' | 'MET' | 'BREACHED' | 'NA';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  title: string | null;
  department: string | null;
  avatarColor: string;
  permissions: string[];
  profile?: StaffProfile | null;
}

export interface Skill { name: string; level: number }
export interface StaffProfile { skills: Skill[]; maxCapacity: number; availability: Availability; specialties: string[]; headline?: string }

export interface UserRef { id: string; name: string; title?: string | null; avatarColor?: string; role?: Role; email?: string }

export interface TicketAction { to: Status; label: string; reasonRequired: boolean; manual: boolean }

export interface AssignmentInfo {
  id: string; status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'REASSIGNED' | 'COMPLETED'; assignee: string;
  instructions?: string; deadline?: string; expectedCompletion?: string; skillMatch: number; score: number; isBestMatch: boolean;
  override: boolean; overrideReason?: string; rejectReason?: string; createdAt: string; respondedAt?: string;
}

export interface Ticket {
  id: string;
  ticketId: string;
  title: string;
  description: string;
  category: string;
  priority: Priority;
  status: Status;
  progress: number;
  creator: UserRef;
  assignee: UserRef | null;
  tester: UserRef | null;
  requiredSkills?: Skill[];
  qaRounds?: number;
  holdPreviousStatus?: Status;
  slaDueAt?: string;
  responseDueAt?: string;
  firstResponseAt?: string;
  dueDate?: string;
  expectedCompletion?: string;
  sla: SlaState;
  reopenCount: number;
  createdAt: string;
  updatedAt: string;
  lastUpdateAt: string;
  lastUpdateNote?: string;
  resolvedAt?: string;
  closedAt?: string;
  resolution: { summary: string; details?: string; submittedAt?: string } | null;
  qaFeedback?: { result: 'PASSED' | 'FAILED'; comments: string; at: string };
  feedback: { rating: number; comment?: string } | null;
  actions: TicketAction[];
  flags: {
    isCreator: boolean; isAssignee: boolean; isTester: boolean; canEdit: boolean; canAssign: boolean;
    canAssignTester: boolean; canComment: boolean; canNote: boolean; canGiveFeedback: boolean;
  };
}

export interface TicketDetail extends Ticket {
  assignment: { mine?: AssignmentInfo | null; dev?: AssignmentInfo | null; test?: AssignmentInfo | null } | null;
  pendingResponse: boolean;
}

export interface PageMeta { page: number; limit: number; total: number; pages: number; unread?: number }
export interface Page<T> { items: T[]; meta: PageMeta }

export interface HistoryEntry {
  id: string; ticketId: string; seq: number; eventType: string; description: string;
  previousValue?: unknown; newValue?: unknown;
  performer: { id: string | null; name: string; role: string; avatarColor?: string };
  attachment: string | null; visibility: 'PUBLIC' | 'INTERNAL'; createdAt: string; hash?: string; prevHash?: string;
}

export interface AttachmentInfo { id: string; name: string; mimeType: string; size: number; kind: string; visibility: 'PUBLIC' | 'INTERNAL'; uploadedBy: { id: string; name?: string }; createdAt: string }

export interface CommentItem {
  id: string; body: string; author: UserRef; replyTo: string | null; attachments: Array<AttachmentInfo | { id: string }>;
  infoRequest: boolean; kind?: string; unread: boolean; createdAt: string;
}

export interface Recommendation {
  userId: string; name: string; user: { id: string; name: string; title?: string; avatarColor: string; email?: string };
  skills: Skill[]; headline?: string; skillMatch: number | null; matchedSkills: string[]; missingSkills: string[]; score: number;
  breakdown: Record<string, number>; totalAssigned: number; activeCount: number; completedCount: number; maxCapacity: number;
  availableCapacity: number; workloadPercent: number; availability: Availability; eligible: boolean;
  blockers: Array<'UNAVAILABLE' | 'AT_CAPACITY'>; bestMatch: boolean; rank: number;
}

export interface AssignmentRecord {
  id: string; kind: 'DEV' | 'TEST'; status: string; assignee: UserRef | null; assignedBy: string; previousAssignee: string | null;
  instructions?: string; deadline?: string; expectedCompletion?: string; skillMatch: number; score: number; isBestMatch: boolean;
  override: boolean; overrideReason?: string; rejectReason?: string; reassignReason?: string; createdAt: string; respondedAt?: string; endedAt?: string;
}

export interface AppNotification { id: string; type: string; title: string; message: string; ticketId?: string | null; ticket?: string | null; read: boolean; createdAt: string }

export interface Meta {
  categories: Array<{ id: string; name: string; description?: string; defaultSkills?: Skill[] }>;
  priorities: Array<{ key: Priority; label: string; weight: number; slaHours: number; color: string }>;
  sla?: Array<{ _id: string; priority: Priority; category: string; responseHours: number; resolutionHours: number }>;
}

export interface WorkloadRow {
  userId: string; name: string; title?: string; avatarColor: string; skills: Skill[]; active: number; completed: number; total: number;
  maxCapacity: number; availableCapacity: number; workloadPercent: number; availability: Availability;
}

export interface ManagedUser {
  id: string; name: string; email: string; role: Role; title: string | null; department: string | null; avatarColor: string;
  isActive: boolean; lastLoginAt?: string; createdAt: string; profile: StaffProfile | null;
}

export interface ApiErrorShape { status: number; code: string; message: string; details?: Record<string, string> }
