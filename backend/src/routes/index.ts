import { Router } from 'express';
import multer from 'multer';
import { env } from '../config/env';
import * as admin from '../controllers/adminController';
import * as auth from '../controllers/authController';
import * as t from '../controllers/ticketController';
import { authenticate, requireAnyPermission, requirePermission } from '../middleware/auth';
import { authLimiter } from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import * as s from '../validators/schemas';

const r = Router();
const id = validate(s.idParam, 'params');

/* ---------------- auth ---------------- */
r.post('/auth/register', authLimiter, validate(s.registerSchema), auth.register);
r.post('/auth/login', authLimiter, validate(s.loginSchema), auth.login);
r.post('/auth/refresh', authLimiter, auth.refresh);
r.post('/auth/logout', auth.logout);
r.post('/auth/forgot-password', authLimiter, validate(s.forgotSchema), auth.forgotPassword);
r.post('/auth/reset-password', authLimiter, validate(s.resetSchema), auth.resetPassword);
r.get('/auth/me', authenticate, auth.me);
r.post('/auth/logout-all', authenticate, auth.logoutAll);
r.post('/auth/change-password', authenticate, authLimiter, validate(s.changePasswordSchema), auth.changePassword);

/* everything below requires a valid access token */
r.use(authenticate);

/* ---------------- metadata ---------------- */
r.get('/meta', admin.getMeta);

/* ---------------- dashboard / notifications ---------------- */
r.get('/dashboard', requirePermission('dashboard:view'), t.dashboard);
r.get('/notifications', validate(s.notificationQuery, 'query'), t.notifications);
r.post('/notifications/read-all', t.markAllRead);
r.patch('/notifications/:id/read', validate(s.idParam, 'params'), t.markRead);

/* ---------------- tickets ---------------- */
r.get('/tickets', requireAnyPermission('ticket:read:own', 'ticket:read:assigned', 'ticket:read:all'), validate(s.listTicketsQuery, 'query'), t.list);
r.post('/tickets', requirePermission('ticket:create'), validate(s.createTicketSchema), t.create);
r.post('/tickets/assign-bulk', requirePermission('ticket:assign'), validate(s.bulkAssignSchema), t.assignBulk);
r.get('/tickets/:id', id, t.detail);
r.patch('/tickets/:id', id, validate(s.updateTicketSchema), t.update);

// workflow actions (the state machine in services/workflow.ts is the final judge of every transition)
r.post('/tickets/:id/status', id, validate(s.statusSchema), t.setStatus);
r.post('/tickets/:id/resume', id, t.resume);
r.post('/tickets/:id/start', id, requirePermission('ticket:work'), t.start);
r.post('/tickets/:id/progress', id, requirePermission('ticket:work'), validate(s.progressSchema), t.progress);
r.post('/tickets/:id/submit-review', id, requirePermission('ticket:work'), validate(s.reviewSubmitSchema), t.submitReview);
r.post('/tickets/:id/complete-review', id, requirePermission('ticket:work'), validate(s.optionalNote), t.completeReview);
r.post('/tickets/:id/send-back', id, requirePermission('ticket:assign'), validate(s.reasonSchema), t.sendBack);
r.post('/tickets/:id/close', id, requirePermission('ticket:close'), t.close);
r.post('/tickets/:id/reopen', id, requirePermission('ticket:reopen'), validate(s.reasonSchema), t.reopen);
r.post('/tickets/:id/feedback', id, requirePermission('ticket:feedback'), validate(s.feedbackSchema), t.feedback);

// assignment
r.get('/tickets/:id/recommendations', id, requirePermission('ticket:assign'), validate(s.recommendQuery, 'query'), t.recommendations);
r.post('/tickets/:id/assign', id, requirePermission('ticket:assign'), validate(s.assignSchema), t.assign);
r.post('/tickets/:id/assign-tester', id, requirePermission('ticket:assign'), validate(s.assignSchema), t.assignTester);
r.get('/tickets/:id/assignments', id, requirePermission('ticket:assign'), t.assignmentHistory);
r.post('/tickets/:id/assignment/respond', id, requireAnyPermission('ticket:work', 'ticket:qa'), validate(s.respondSchema), t.respond);

// QA
r.post('/tickets/:id/qa/start', id, requirePermission('ticket:qa'), t.startTesting);
r.post('/tickets/:id/qa/result', id, requirePermission('ticket:qa'), validate(s.qaResultSchema), t.testResult);

// communication (public comments vs. internal notes are separate resources with separate permissions)
r.get('/tickets/:id/comments', id, t.getComments);
r.post('/tickets/:id/comments', id, requirePermission('comment:create'), validate(s.commentSchema), t.postComment);
r.post('/tickets/:id/comments/read', id, t.readComments);
r.get('/tickets/:id/notes', id, requirePermission('note:read'), t.getNotes);
r.post('/tickets/:id/notes', id, requirePermission('note:create'), validate(s.noteSchema), t.postNote);
r.post('/tickets/:id/notes/read', id, requirePermission('note:read'), t.readNotes);

// attachments
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: env.MAX_FILES_PER_REQUEST, fields: 10 } });
r.get('/tickets/:id/attachments', id, t.attachments);
r.post('/tickets/:id/attachments', id, requirePermission('attachment:upload'), upload.array('files', env.MAX_FILES_PER_REQUEST), t.upload);
r.get('/attachments/:id/download', id, t.download);

// history (read-only by design: there is no write route for audit records)
r.get('/tickets/:id/history', id, validate(s.historyQuery, 'query'), t.history);
r.get('/tickets/:id/history/verify', id, requirePermission('audit:view'), t.verifyHistory);
r.get('/audit', requirePermission('audit:view'), validate(s.auditQuery, 'query'), t.audit);
r.get('/audit/security', requirePermission('audit:view'), admin.securityEvents);

/* ---------------- admin: users / staff / roles / config ---------------- */
r.get('/users', requirePermission('user:manage'), validate(s.userListQuery, 'query'), admin.listUsers);
r.post('/users', requirePermission('user:manage'), validate(s.createUserSchema), admin.createUser);
r.patch('/users/:id', id, requirePermission('user:manage'), validate(s.updateUserSchema), admin.updateUser);
r.get('/staff/workload', requirePermission('staff:read'), admin.staffBoard);
r.patch('/staff/me/availability', requireAnyPermission('ticket:work', 'ticket:qa'), validate(s.ownAvailabilitySchema), admin.updateOwnAvailability);
r.patch('/staff/:id/profile', id, requirePermission('staff:manage'), validate(s.profileSchema), admin.updateProfile);
r.get('/roles', requirePermission('role:manage'), admin.listRoles);
r.put('/roles/:name/permissions', requirePermission('role:manage'), validate(s.rolePermissionsSchema), admin.updateRolePermissions);
r.get('/config/categories', requirePermission('config:manage'), admin.listCategoriesAdmin);
r.post('/config/categories', requirePermission('config:manage'), validate(s.categorySchema), admin.createCategory);
r.patch('/config/categories/:id', id, requirePermission('config:manage'), validate(s.categorySchema.partial()), admin.updateCategory);
r.put('/config/sla', requirePermission('config:manage'), validate(s.slaSchema), admin.upsertSla);
r.delete('/config/sla/:id', id, requirePermission('config:manage'), admin.deleteSla);
r.patch('/config/priorities/:key', requirePermission('config:manage'), validate(s.priorityLevelSchema), admin.updatePriorityLevel);

/* ---------------- reports ---------------- */
r.get('/reports', requirePermission('report:view'), validate(s.reportQuery, 'query'), t.report);

export default r;
