import { Request } from 'express';
import { FilterQuery } from 'mongoose';
import { withTransaction } from '../config/db';
import { Category, PriorityLevel, SLAConfig } from '../models/Config';
import { PermissionModel, RoleModel } from '../models/Role';
import { SecurityEvent } from '../models/SecurityEvent';
import { StaffProfile } from '../models/StaffProfile';
import { Ticket } from '../models/Ticket';
import { IUser, User } from '../models/User';
import { invalidatePermissionCache } from '../services/permissionService';
import { workloadBoard } from '../services/dashboardService';
import { logSecurity } from '../services/securityLog';
import { hashPassword, revokeAllForUser } from '../services/tokenService';
import { ApiError } from '../utils/ApiError';
import { asyncHandler } from '../utils/asyncHandler';
import { created, ok, pageMeta } from '../utils/response';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const view = (u: any, profile?: any) => ({
  id: String(u._id), name: u.name, email: u.email, role: u.role, title: u.title ?? null, department: u.department ?? null,
  avatarColor: u.avatarColor, isActive: u.isActive, lastLoginAt: u.lastLoginAt, createdAt: u.createdAt,
  profile: profile ? { skills: profile.skills, maxCapacity: profile.maxCapacity, availability: profile.availability, specialties: profile.specialties, headline: profile.headline } : null,
});

export const listUsers = asyncHandler(async (req, res) => {
  const q = req.query as any;
  const f: FilterQuery<IUser> = {};
  if (q.role) f.role = q.role;
  if (q.active) f.isActive = q.active === 'true';
  if (q.q) f.$or = [{ name: new RegExp(esc(q.q), 'i') }, { email: new RegExp(esc(q.q), 'i') }];
  const [total, users] = await Promise.all([
    User.countDocuments(f),
    User.find(f).sort({ role: 1, name: 1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(),
  ]);
  const profiles = await StaffProfile.find({ user: { $in: users.map((u) => u._id) } }).lean();
  const map = new Map(profiles.map((p) => [String(p.user), p]));
  ok(res, users.map((u) => view(u, map.get(String(u._id)))), pageMeta(q.page, q.limit, total));
});

export const createUser = asyncHandler(async (req, res) => {
  const b = req.body;
  if (await User.exists({ email: b.email })) throw ApiError.conflict('An account with this email already exists');
  const user = await withTransaction(async (session) => {
    const [u] = await User.create([{ name: b.name, email: b.email, role: b.role, title: b.title, department: b.department, passwordHash: await hashPassword(b.password) }], { session });
    if (b.role === 'STAFF' || b.role === 'TESTER') {
      await StaffProfile.create([{ user: u._id, kind: b.role === 'STAFF' ? 'DEV' : 'TEST', skills: b.skills ?? [], maxCapacity: b.maxCapacity ?? (b.role === 'STAFF' ? 4 : 5), specialties: b.specialties ?? [] }], { session });
    }
    return u;
  });
  await logSecurity(req, 'USER_CREATED', { user: req.user!.id, detail: { created: String(user._id), role: user.role } });
  const profile = await StaffProfile.findOne({ user: user._id }).lean();
  created(res, view(user, profile));
});

export const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found');
  const b = req.body;
  const self = String(user._id) === req.user!.id;
  if (self && (b.isActive === false || (b.role && b.role !== user.role))) throw ApiError.badRequest('You cannot deactivate or change the role of your own account');
  if (b.role && b.role !== user.role) {
    const open = await Ticket.countDocuments({
      status: { $in: ['ASSIGNED', 'IN_PROGRESS', 'CODE_REVIEW', 'QA_PENDING', 'TESTING', 'ON_HOLD', 'REOPENED'] },
      $or: [{ assignee: user._id }, { tester: user._id }],
    });
    if (open) throw ApiError.conflict(`Reassign ${open} active ticket(s) before changing this user's role`);
    await logSecurity(req, 'ROLE_CHANGED', { user: req.user!.id, detail: { target: String(user._id), from: user.role, to: b.role } });
    user.role = b.role;
    if (b.role === 'STAFF' || b.role === 'TESTER') {
      await StaffProfile.updateOne({ user: user._id }, { $setOnInsert: { kind: b.role === 'STAFF' ? 'DEV' : 'TEST', maxCapacity: 4 }, $set: { kind: b.role === 'STAFF' ? 'DEV' : 'TEST' } }, { upsert: true });
    }
  }
  if (b.isActive === false && user.isActive) {
    const open = await Ticket.countDocuments({
      status: { $in: ['ASSIGNED', 'IN_PROGRESS', 'CODE_REVIEW', 'QA_PENDING', 'TESTING', 'ON_HOLD', 'REOPENED'] },
      $or: [{ assignee: user._id }, { tester: user._id }],
    });
    if (open) throw ApiError.conflict(`Reassign ${open} active ticket(s) before deactivating this user`);
    await revokeAllForUser(user._id);
    await logSecurity(req, 'USER_DEACTIVATED', { user: req.user!.id, detail: { target: String(user._id) } });
  }
  for (const k of ['name', 'title', 'department', 'isActive'] as const) if (b[k] !== undefined) (user as any)[k] = b[k];
  if (b.password) {
    user.passwordHash = await hashPassword(b.password);
    await revokeAllForUser(user._id);
    await logSecurity(req, 'PASSWORD_SET_BY_ADMIN', { user: req.user!.id, detail: { target: String(user._id) } });
  }
  await user.save();
  const profile = await StaffProfile.findOne({ user: user._id }).lean();
  ok(res, view(user, profile));
});

/* ---- staff & workload ---- */
export const staffBoard = asyncHandler(async (req, res) => {
  const kind = req.query.kind === 'TEST' ? 'TEST' : 'DEV';
  ok(res, await workloadBoard(kind));
});

export const updateProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.params.id).lean();
  if (!user || !['STAFF', 'TESTER'].includes(user.role)) throw ApiError.notFound('Staff member not found');
  const profile = await StaffProfile.findOneAndUpdate({ user: user._id }, { $set: req.body, $setOnInsert: { kind: user.role === 'STAFF' ? 'DEV' : 'TEST' } }, { new: true, upsert: true, runValidators: true });
  ok(res, view(user, profile));
});

export const updateOwnAvailability = asyncHandler(async (req, res) => {
  const profile = await StaffProfile.findOneAndUpdate({ user: req.user!.id }, { availability: req.body.availability }, { new: true });
  if (!profile) throw ApiError.notFound('No staff profile');
  ok(res, { availability: profile.availability });
});

/* ---- roles & permissions ---- */
export const listRoles = asyncHandler(async (_req, res) => {
  const [roles, perms] = await Promise.all([RoleModel.find().sort({ name: 1 }).lean(), PermissionModel.find().sort({ group: 1, key: 1 }).lean()]);
  ok(res, { roles, permissions: perms });
});

export const updateRolePermissions = asyncHandler(async (req, res) => {
  const name = req.params.name;
  if (name === 'ADMIN') throw ApiError.badRequest('The ADMIN role always holds every permission');
  const role = await RoleModel.findOne({ name });
  if (!role) throw ApiError.notFound('Role not found');
  const next = req.body.permissions as string[];
  // Safety net: management permissions can never be delegated away from the admin tier.
  const adminOnly = ['user:manage', 'staff:manage', 'role:manage', 'config:manage', 'ticket:assign', 'audit:view', 'report:view', 'ticket:read:all', 'ticket:update'];
  const bad = next.filter((p) => adminOnly.includes(p));
  if (bad.length) throw ApiError.badRequest(`These permissions are reserved for admins: ${bad.join(', ')}`);
  role.permissions = next as any;
  await role.save();
  invalidatePermissionCache();
  await logSecurity(req, 'ROLE_PERMISSIONS_CHANGED', { user: req.user!.id, detail: { role: name, permissions: next } });
  ok(res, role);
});

/* ---- categories / priorities / SLA ---- */
export const getMeta = asyncHandler(async (req, res) => {
  const [categories, priorities, sla] = await Promise.all([
    Category.find({ isActive: true }).sort({ name: 1 }).lean(),
    PriorityLevel.find().sort({ weight: 1 }).lean(),
    SLAConfig.find().lean(),
  ]);
  const isUser = req.user!.role === 'USER';
  ok(res, {
    categories: categories.map((c) => ({ id: String(c._id), name: c.name, description: c.description, ...(isUser ? {} : { defaultSkills: c.defaultSkills }) })),
    priorities: priorities.map((p) => ({ key: p.key, label: p.label, weight: p.weight, slaHours: p.slaHours, color: p.color })),
    ...(isUser ? {} : { sla }),
  });
});

export const listCategoriesAdmin = asyncHandler(async (_req, res) => ok(res, await Category.find().sort({ name: 1 }).lean()));
export const createCategory = asyncHandler(async (req, res) => created(res, await Category.create(req.body)));
export const updateCategory = asyncHandler(async (req, res) => {
  const c = await Category.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!c) throw ApiError.notFound('Category not found');
  ok(res, c);
});
export const upsertSla = asyncHandler(async (req, res) => {
  const b = req.body;
  const doc = await SLAConfig.findOneAndUpdate({ priority: b.priority, category: b.category }, b, { new: true, upsert: true, runValidators: true });
  ok(res, doc);
});
export const deleteSla = asyncHandler(async (req, res) => {
  const doc = await SLAConfig.findById(req.params.id);
  if (!doc) throw ApiError.notFound('SLA rule not found');
  if (doc.category === '*') throw ApiError.badRequest('Default SLA rules cannot be deleted; edit them instead');
  await doc.deleteOne();
  ok(res, { deleted: true });
});
export const updatePriorityLevel = asyncHandler(async (req, res) => {
  const p = await PriorityLevel.findOneAndUpdate({ key: req.params.key }, req.body, { new: true });
  if (!p) throw ApiError.notFound('Priority not found');
  ok(res, p);
});

export const securityEvents = asyncHandler(async (req: Request, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = 40;
  const [total, rows] = await Promise.all([
    SecurityEvent.countDocuments(),
    SecurityEvent.find().sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
  ]);
  ok(res, rows, pageMeta(page, limit, total));
});

