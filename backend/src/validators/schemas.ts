import { z } from 'zod';
import { AVAILABILITY, PRIORITIES, ROLES, STATUSES, PERMISSIONS } from '../config/constants';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);
const emptyToUndef = <T extends z.ZodTypeAny>(s: T) => z.preprocess((v) => (v === '' || v === null ? undefined : v), s.optional());
const dateish = z.coerce.date();
const csv = z.preprocess((v) => (typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : v), z.array(z.string()).optional());

export const password = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(128)
  .refine((p) => /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p), 'Include upper-case, lower-case and a number');

export const skill = z.object({ name: trimmed(1, 60), level: z.coerce.number().int().min(1).max(100) });
const skills = z.array(skill).max(30).refine((a) => new Set(a.map((s) => s.name.toLowerCase())).size === a.length, 'Duplicate skills');

/* ---------- auth ---------- */
export const registerSchema = z.object({
  name: trimmed(2, 80),
  email: z.string().trim().toLowerCase().email().max(160),
  password,
  department: emptyToUndef(trimmed(1, 80)),
});
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
  portal: z.enum(ROLES).optional(),
});
export const forgotSchema = z.object({ email: z.string().trim().toLowerCase().email() });
export const resetSchema = z.object({ token: z.string().min(20).max(200), password });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1), newPassword: password });

/* ---------- users / staff ---------- */
export const createUserSchema = z.object({
  name: trimmed(2, 80),
  email: z.string().trim().toLowerCase().email().max(160),
  password,
  role: z.enum(ROLES),
  title: emptyToUndef(trimmed(1, 80)),
  department: emptyToUndef(trimmed(1, 80)),
  skills: skills.optional(),
  maxCapacity: z.coerce.number().int().min(1).max(50).optional(),
  specialties: z.array(trimmed(1, 60)).max(20).optional(),
});
export const updateUserSchema = z.object({
  name: trimmed(2, 80).optional(),
  title: trimmed(0, 80).optional(),
  department: trimmed(0, 80).optional(),
  role: z.enum(ROLES).optional(),
  isActive: z.boolean().optional(),
  password: password.optional(),
});
export const userListQuery = z.object({
  q: z.string().trim().max(80).optional(),
  role: z.enum(ROLES).optional(),
  active: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export const profileSchema = z.object({
  skills: skills.optional(),
  maxCapacity: z.coerce.number().int().min(1).max(50).optional(),
  availability: z.enum(AVAILABILITY).optional(),
  specialties: z.array(trimmed(1, 60)).max(20).optional(),
  headline: trimmed(0, 120).optional(),
});
export const ownAvailabilitySchema = z.object({ availability: z.enum(AVAILABILITY) });
export const rolePermissionsSchema = z.object({ permissions: z.array(z.enum(PERMISSIONS)).max(PERMISSIONS.length) });

/* ---------- config ---------- */
export const categorySchema = z.object({
  name: trimmed(2, 60),
  description: trimmed(0, 300).optional(),
  defaultSkills: skills.optional(),
  isActive: z.boolean().optional(),
});
export const slaSchema = z.object({
  priority: z.enum(PRIORITIES),
  category: trimmed(1, 60).default('*'),
  responseHours: z.coerce.number().min(0.25).max(2000),
  resolutionHours: z.coerce.number().min(0.5).max(5000),
}).refine((s) => s.resolutionHours >= s.responseHours, { message: 'Resolution time must not be shorter than response time', path: ['resolutionHours'] });
export const priorityLevelSchema = z.object({
  label: trimmed(2, 30).optional(),
  slaHours: z.coerce.number().min(0.5).max(5000).optional(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
});

/* ---------- tickets ---------- */
export const createTicketSchema = z.object({
  title: trimmed(5, 160),
  description: trimmed(10, 10000),
  category: trimmed(2, 60),
  priority: z.enum(PRIORITIES).default('MEDIUM'),
  requiredSkills: skills.optional(),
});
export const updateTicketSchema = z.object({
  title: trimmed(5, 160).optional(),
  description: trimmed(10, 10000).optional(),
  category: trimmed(2, 60).optional(),
  priority: z.enum(PRIORITIES).optional(),
  requiredSkills: skills.optional(),
  dueDate: z.union([dateish, z.null()]).optional(),
  expectedCompletion: z.union([dateish, z.null()]).optional(),
}).refine((o) => Object.values(o).some((v) => v !== undefined), { message: 'Nothing to update' });

export const listTicketsQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: csv.refine((a) => !a || a.every((s) => (STATUSES as readonly string[]).includes(s)), 'Unknown status'),
  priority: csv.refine((a) => !a || a.every((s) => (PRIORITIES as readonly string[]).includes(s)), 'Unknown priority'),
  category: z.string().trim().max(60).optional(),
  assignee: z.string().max(30).optional(),
  tester: z.string().max(30).optional(),
  creator: z.string().max(30).optional(),
  sla: z.enum(['ON_TRACK', 'AT_RISK', 'OVERDUE', 'MET', 'BREACHED']).optional(),
  scope: z.enum(['unassigned']).optional(),
  from: dateish.optional(),
  to: dateish.optional(),
  sort: z.enum(['createdAt', 'updatedAt', 'priority', 'status', 'sla', 'ticketId', 'title']).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(15),
});

export const statusSchema = z.object({ status: z.enum(STATUSES), reason: trimmed(3, 1000).optional() });
export const reasonSchema = z.object({ reason: trimmed(3, 1000) });
export const optionalNote = z.object({ note: trimmed(1, 1000).optional() });

const future = (d: Date) => d.getTime() > Date.now() - 60_000;
export const assignSchema = z.object({
  assigneeId: objectId,
  instructions: trimmed(1, 2000).optional(),
  deadline: dateish.refine(future, 'Deadline must be in the future').optional(),
  expectedCompletion: dateish.refine(future, 'Expected completion must be in the future').optional(),
  override: z.boolean().optional(),
  overrideReason: trimmed(5, 500).optional(),
  confirmReassign: z.boolean().optional(),
  reassignReason: trimmed(3, 500).optional(),
}).refine((o) => !(o.deadline && o.expectedCompletion && o.expectedCompletion > o.deadline), { message: 'Expected completion must not be after the deadline', path: ['expectedCompletion'] });
export const bulkAssignSchema = assignSchema.and(z.object({ tickets: z.array(z.string().min(1)).min(1).max(50) }));
export const recommendQuery = z.object({ kind: z.enum(['DEV', 'TEST']).default('DEV') });
export const respondSchema = z.object({ accept: z.boolean(), reason: trimmed(3, 1000).optional() });
export const progressSchema = z.object({ progress: z.coerce.number().int().min(0).max(100), note: trimmed(3, 500) });
export const reviewSubmitSchema = z.object({ summary: trimmed(10, 2000), details: trimmed(0, 10000).optional() });
export const qaResultSchema = z.object({
  result: z.enum(['PASSED', 'FAILED']),
  comments: trimmed(3, 3000),
  testCases: z.array(z.object({ name: trimmed(1, 200), passed: z.boolean(), notes: trimmed(0, 1000).optional() })).max(100).optional(),
});
export const feedbackSchema = z.object({ rating: z.coerce.number().int().min(1).max(5), comment: trimmed(0, 2000).optional() });

/* ---------- communication ---------- */
export const commentSchema = z.object({
  body: trimmed(1, 5000),
  replyTo: objectId.optional(),
  attachmentIds: z.array(objectId).max(10).optional(),
  infoRequest: z.boolean().optional(),
});
export const noteSchema = z.object({
  body: trimmed(1, 5000),
  kind: z.enum(['NOTE', 'TECHNICAL', 'TEST']).optional(),
  replyTo: objectId.optional(),
  attachmentIds: z.array(objectId).max(10).optional(),
});
export const historyQuery = z.object({
  group: z.enum(['all', 'assignments', 'status', 'comments', 'testing', 'resolution']).optional(),
  eventType: z.string().max(40).optional(),
  q: z.string().trim().max(100).optional(),
  from: dateish.optional(),
  to: dateish.optional(),
  order: z.enum(['asc', 'desc']).default('asc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export const auditQuery = historyQuery.extend({
  ticketId: z.string().trim().max(20).optional(),
  performer: objectId.optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
  limit: z.coerce.number().int().min(1).max(200).default(30),
});
export const notificationQuery = z.object({
  unread: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export const reportQuery = z.object({
  from: dateish.optional(),
  to: dateish.optional(),
  format: z.enum(['json', 'xlsx', 'pdf', 'csv']).default('json'),
});
export const idParam = z.object({ id: z.string().min(1).max(40) });
