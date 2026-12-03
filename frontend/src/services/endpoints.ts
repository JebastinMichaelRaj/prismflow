import { http, unwrap, unwrapPage } from './api';
import type * as T from '../types';

type Params = Record<string, string | number | boolean | undefined | null | string[]>;
const clean = (p?: Params) => {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(p ?? {})) {
    if (v === undefined || v === null || v === '') continue;
    out[k] = Array.isArray(v) ? v.join(',') : v;
  }
  return out;
};

export const authApi = {
  login: (b: { email: string; password: string; portal?: T.Role }) => http.post('/auth/login', b).then(unwrap<{ accessToken: string; user: T.AuthUser }>),
  register: (b: { name: string; email: string; password: string; department?: string }) => http.post('/auth/register', b).then(unwrap<{ accessToken: string; user: T.AuthUser }>),
  me: () => http.get('/auth/me').then(unwrap<T.AuthUser>),
  logout: () => http.post('/auth/logout').then(unwrap),
  logoutAll: () => http.post('/auth/logout-all').then(unwrap),
  forgot: (email: string) => http.post('/auth/forgot-password', { email }).then(unwrap<{ message: string; devResetToken?: string }>),
  reset: (token: string, password: string) => http.post('/auth/reset-password', { token, password }).then(unwrap<{ message: string }>),
  changePassword: (currentPassword: string, newPassword: string) => http.post('/auth/change-password', { currentPassword, newPassword }).then(unwrap<{ message: string }>),
};

export const metaApi = { get: () => http.get('/meta').then(unwrap<T.Meta>) };

export interface TicketQuery extends Params {
  q?: string; status?: string[]; priority?: string[]; category?: string; assignee?: string; tester?: string; creator?: string; sla?: string;
  scope?: string; from?: string; to?: string; sort?: string; order?: string; page?: number; limit?: number;
}

export const ticketApi = {
  list: (q: TicketQuery) => http.get('/tickets', { params: clean(q) }).then(unwrapPage<T.Ticket>),
  get: (id: string) => http.get(`/tickets/${id}`).then(unwrap<T.TicketDetail>),
  create: (b: { title: string; description: string; category: string; priority: T.Priority }) => http.post('/tickets', b).then(unwrap<T.Ticket>),
  update: (id: string, b: Record<string, unknown>) => http.patch(`/tickets/${id}`, b).then(unwrap<T.Ticket>),
  setStatus: (id: string, status: T.Status, reason?: string) => http.post(`/tickets/${id}/status`, { status, reason }).then(unwrap<T.Ticket>),
  resume: (id: string) => http.post(`/tickets/${id}/resume`).then(unwrap<T.Ticket>),
  start: (id: string) => http.post(`/tickets/${id}/start`).then(unwrap<T.Ticket>),
  progress: (id: string, progress: number, note: string) => http.post(`/tickets/${id}/progress`, { progress, note }).then(unwrap<T.Ticket>),
  submitReview: (id: string, summary: string, details?: string) => http.post(`/tickets/${id}/submit-review`, { summary, details: details || undefined }).then(unwrap<T.Ticket>),
  completeReview: (id: string, note?: string) => http.post(`/tickets/${id}/complete-review`, { note: note || undefined }).then(unwrap<T.Ticket>),
  sendBack: (id: string, reason: string) => http.post(`/tickets/${id}/send-back`, { reason }).then(unwrap<T.Ticket>),
  close: (id: string) => http.post(`/tickets/${id}/close`).then(unwrap<T.Ticket>),
  reopen: (id: string, reason: string) => http.post(`/tickets/${id}/reopen`, { reason }).then(unwrap<T.Ticket>),
  feedback: (id: string, rating: number, comment?: string) => http.post(`/tickets/${id}/feedback`, { rating, comment: comment || undefined }).then(unwrap<T.Ticket>),
  respond: (id: string, accept: boolean, reason?: string) => http.post(`/tickets/${id}/assignment/respond`, { accept, reason }).then(unwrap<T.Ticket>),
  qaStart: (id: string) => http.post(`/tickets/${id}/qa/start`).then(unwrap<T.Ticket>),
  qaResult: (id: string, b: { result: 'PASSED' | 'FAILED'; comments: string; testCases?: Array<{ name: string; passed: boolean; notes?: string }> }) => http.post(`/tickets/${id}/qa/result`, b).then(unwrap<T.Ticket>),

  recommendations: (id: string, kind: 'DEV' | 'TEST') => http.get(`/tickets/${id}/recommendations`, { params: { kind } }).then(unwrap<{ ticket: { id: string; ticketId: string; category: string; priority: T.Priority; requiredSkills: T.Skill[]; assignee: string | null; tester: string | null }; recommendations: T.Recommendation[] }>),
  assign: (id: string, b: AssignBody) => http.post(`/tickets/${id}/assign`, b).then(unwrap<T.Ticket>),
  assignTester: (id: string, b: AssignBody) => http.post(`/tickets/${id}/assign-tester`, b).then(unwrap<T.Ticket>),
  assignBulk: (b: AssignBody & { tickets: string[] }) => http.post('/tickets/assign-bulk', b).then(unwrap<{ results: Array<{ ticket: string; ok: boolean; error?: string; code?: string }>; succeeded: number; failed: number }>),
  assignments: (id: string) => http.get(`/tickets/${id}/assignments`).then(unwrap<T.AssignmentRecord[]>),

  comments: (id: string) => http.get(`/tickets/${id}/comments`).then(unwrap<T.CommentItem[]>),
  addComment: (id: string, b: { body: string; replyTo?: string; attachmentIds?: string[]; infoRequest?: boolean }) => http.post(`/tickets/${id}/comments`, b).then(unwrap<T.CommentItem>),
  readComments: (id: string) => http.post(`/tickets/${id}/comments/read`).then(unwrap),
  notes: (id: string) => http.get(`/tickets/${id}/notes`).then(unwrap<T.CommentItem[]>),
  addNote: (id: string, b: { body: string; kind?: 'NOTE' | 'TECHNICAL' | 'TEST'; attachmentIds?: string[]; replyTo?: string }) => http.post(`/tickets/${id}/notes`, b).then(unwrap<T.CommentItem>),
  readNotes: (id: string) => http.post(`/tickets/${id}/notes/read`).then(unwrap),

  attachments: (id: string) => http.get(`/tickets/${id}/attachments`).then(unwrap<T.AttachmentInfo[]>),
  upload: (id: string, files: File[], opts: { internal?: boolean; testReport?: boolean } = {}) => {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    if (opts.internal) fd.append('internal', 'true');
    if (opts.testReport) fd.append('testReport', 'true');
    return http.post(`/tickets/${id}/attachments`, fd).then(unwrap<T.AttachmentInfo[]>);
  },
  download: (attId: string) => http.get(`/attachments/${attId}/download`, { responseType: 'blob' }).then((r) => r.data as Blob),

  history: (id: string, q: Params = {}) => http.get(`/tickets/${id}/history`, { params: clean({ limit: 200, ...q }) }).then(unwrapPage<T.HistoryEntry>),
  verifyHistory: (id: string) => http.get(`/tickets/${id}/history/verify`).then(unwrap<{ valid: boolean; checked: number; brokenAtSeq: number | null }>),
};

export interface AssignBody {
  assigneeId: string; instructions?: string; deadline?: string; expectedCompletion?: string; override?: boolean; overrideReason?: string;
  confirmReassign?: boolean; reassignReason?: string;
}

export const dashboardApi = { get: () => http.get('/dashboard').then(unwrap<any>) };

export const notificationApi = {
  list: (q: Params = {}) => http.get('/notifications', { params: clean(q) }).then(unwrapPage<T.AppNotification>),
  read: (id: string) => http.patch(`/notifications/${id}/read`).then(unwrap),
  readAll: () => http.post('/notifications/read-all').then(unwrap),
};

export const adminApi = {
  users: (q: Params = {}) => http.get('/users', { params: clean(q) }).then(unwrapPage<T.ManagedUser>),
  createUser: (b: Record<string, unknown>) => http.post('/users', b).then(unwrap<T.ManagedUser>),
  updateUser: (id: string, b: Record<string, unknown>) => http.patch(`/users/${id}`, b).then(unwrap<T.ManagedUser>),
  workload: (kind: 'DEV' | 'TEST' = 'DEV') => http.get('/staff/workload', { params: { kind } }).then(unwrap<T.WorkloadRow[]>),
  updateProfile: (id: string, b: Record<string, unknown>) => http.patch(`/staff/${id}/profile`, b).then(unwrap<T.ManagedUser>),
  setMyAvailability: (availability: T.Availability) => http.patch('/staff/me/availability', { availability }).then(unwrap<{ availability: T.Availability }>),
  roles: () => http.get('/roles').then(unwrap<{ roles: Array<{ name: T.Role; label: string; permissions: string[] }>; permissions: Array<{ key: string; group: string }> }>),
  setPermissions: (role: T.Role, permissions: string[]) => http.put(`/roles/${role}/permissions`, { permissions }).then(unwrap),
  categories: () => http.get('/config/categories').then(unwrap<Array<{ _id: string; name: string; description?: string; defaultSkills: T.Skill[]; isActive: boolean }>>),
  createCategory: (b: Record<string, unknown>) => http.post('/config/categories', b).then(unwrap),
  updateCategory: (id: string, b: Record<string, unknown>) => http.patch(`/config/categories/${id}`, b).then(unwrap),
  upsertSla: (b: Record<string, unknown>) => http.put('/config/sla', b).then(unwrap),
  deleteSla: (id: string) => http.delete(`/config/sla/${id}`).then(unwrap),
  audit: (q: Params = {}) => http.get('/audit', { params: clean(q) }).then(unwrapPage<T.HistoryEntry>),
  securityEvents: (page = 1) => http.get('/audit/security', { params: { page } }).then(unwrapPage<{ _id: string; type: string; email?: string; ip?: string; success: boolean; createdAt: string }>),
};

export const reportApi = {
  get: (q: Params = {}) => http.get('/reports', { params: clean(q) }).then(unwrap<any>),
  export: (format: 'xlsx' | 'pdf' | 'csv', q: Params = {}) => http.get('/reports', { params: clean({ ...q, format }), responseType: 'blob' }).then((r) => r.data as Blob),
};
