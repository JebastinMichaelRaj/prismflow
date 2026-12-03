import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { CookieOptions, Request, Response } from 'express';
import { env, isProd } from '../config/env';
import { StaffProfile } from '../models/StaffProfile';
import { IUser, User } from '../models/User';
import { getPermissions } from '../services/permissionService';
import { logSecurity } from '../services/securityLog';
import { hashPassword, issueRefreshToken, revokeAllForUser, revokeRefreshToken, rotateRefreshToken, sha256, signAccessToken, verifyPassword } from '../services/tokenService';
import { ApiError } from '../utils/ApiError';
import { asyncHandler } from '../utils/asyncHandler';
import { created, ok } from '../utils/response';
import { logger } from '../utils/logger';

const COOKIE = 'pf_refresh';
const cookieOpts = (): CookieOptions => ({
  httpOnly: true,
  secure: env.COOKIE_SECURE || isProd,
  sameSite: env.COOKIE_SAMESITE,
  path: '/api/auth',
  maxAge: env.REFRESH_TOKEN_TTL_DAYS * 86_400_000,
});

const MAX_FAILS = 5;
const LOCK_MS = 15 * 60_000;
// Compared against when the email is unknown, so response time does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(8).toString('hex'), env.BCRYPT_ROUNDS);

export async function publicUser(u: IUser & { _id: unknown }) {
  return {
    id: String(u._id),
    name: u.name,
    email: u.email,
    role: u.role,
    title: u.title ?? null,
    department: u.department ?? null,
    avatarColor: u.avatarColor,
    permissions: await getPermissions(u.role),
  };
}

async function startSession(req: Request, res: Response, user: IUser & { _id: any }) {
  const access = signAccessToken(String(user._id), user.role);
  const { raw } = await issueRefreshToken(user._id, { ip: req.ip, userAgent: req.headers['user-agent'] });
  res.cookie(COOKIE, raw, cookieOpts());
  return { accessToken: access, user: await publicUser(user) };
}

export const register = asyncHandler(async (req, res) => {
  const { name, email, password, department } = req.body;
  if (await User.exists({ email })) throw ApiError.conflict('An account with this email already exists');
  // Self-registration always creates an end user. Elevated roles are created by admins only.
  const user = await User.create({ name, email, department, role: 'USER', passwordHash: await hashPassword(password) });
  await logSecurity(req, 'REGISTER', { user: user._id, email });
  created(res, await startSession(req, res, user));
});

export const login = asyncHandler(async (req, res) => {
  const { email, password, portal } = req.body;
  const user = await User.findOne({ email }).select('+passwordHash');
  if (user?.lockedUntil && user.lockedUntil > new Date()) {
    await logSecurity(req, 'LOGIN_LOCKED', { user: user._id, email, success: false });
    throw new ApiError(429, 'Too many failed attempts. Try again in a few minutes.', 'ACCOUNT_LOCKED');
  }
  const valid = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid || !user.isActive) {
    if (user && !valid) {
      user.failedLogins += 1;
      if (user.failedLogins >= MAX_FAILS) {
        user.lockedUntil = new Date(Date.now() + LOCK_MS);
        user.failedLogins = 0;
      }
      await user.save();
    }
    await logSecurity(req, 'LOGIN_FAILED', { user: user?._id, email, success: false });
    throw ApiError.unauthorized('Invalid email or password');
  }
  // Each portal only admits its own role; this is a real server-side check, not a UI toggle.
  if (portal && portal !== user.role) {
    await logSecurity(req, 'LOGIN_WRONG_PORTAL', { user: user._id, email, success: false, detail: { portal, role: user.role } });
    throw ApiError.forbidden('This account does not have access to this portal');
  }
  user.failedLogins = 0;
  user.lockedUntil = undefined;
  user.lastLoginAt = new Date();
  await user.save();
  await logSecurity(req, 'LOGIN', { user: user._id, email });
  ok(res, await startSession(req, res, user));
});

export const refresh = asyncHandler(async (req, res) => {
  const presented = req.cookies?.[COOKIE] as string | undefined;
  if (!presented) throw ApiError.unauthorized('No session');
  const result = await rotateRefreshToken(presented, { ip: req.ip, userAgent: req.headers['user-agent'] });
  if (!result.ok) {
    res.clearCookie(COOKIE, { ...cookieOpts(), maxAge: undefined });
    if (result.reason === 'reuse') await logSecurity(req, 'REFRESH_TOKEN_REUSE', { user: result.userId, success: false });
    throw ApiError.unauthorized('Session expired. Please sign in again.');
  }
  const user = await User.findById(result.userId);
  if (!user || !user.isActive) {
    await revokeAllForUser(result.userId);
    throw ApiError.unauthorized('Account is inactive');
  }
  res.cookie(COOKIE, result.raw, cookieOpts());
  ok(res, { accessToken: signAccessToken(String(user._id), user.role), user: await publicUser(user) });
});

export const logout = asyncHandler(async (req, res) => {
  const presented = req.cookies?.[COOKIE] as string | undefined;
  if (presented) await revokeRefreshToken(presented);
  res.clearCookie(COOKIE, { ...cookieOpts(), maxAge: undefined });
  ok(res, { loggedOut: true });
});

export const logoutAll = asyncHandler(async (req, res) => {
  await revokeAllForUser(req.user!.id);
  res.clearCookie(COOKIE, { ...cookieOpts(), maxAge: undefined });
  await logSecurity(req, 'LOGOUT_ALL', { user: req.user!.id });
  ok(res, { loggedOut: true });
});

export const me = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user!.id);
  if (!user) throw ApiError.unauthorized();
  const profile = ['STAFF', 'TESTER'].includes(user.role) ? await StaffProfile.findOne({ user: user._id }).lean() : null;
  ok(res, { ...(await publicUser(user)), profile });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: req.body.email });
  let devToken: string | undefined;
  if (user && user.isActive) {
    const raw = crypto.randomBytes(32).toString('base64url');
    user.passwordResetHash = sha256(raw);
    user.passwordResetExpires = new Date(Date.now() + env.PASSWORD_RESET_TTL_MIN * 60_000);
    await user.save();
    await logSecurity(req, 'PASSWORD_RESET_REQUESTED', { user: user._id, email: user.email });
    // No mail transport is bundled. Plug one in here; in development the link is logged and returned.
    if (!isProd) {
      devToken = raw;
      logger.info(`Password reset link for ${user.email}: ${env.CLIENT_URL}/reset-password?token=${raw}`);
    }
  }
  // Same response whether or not the account exists (prevents account enumeration).
  ok(res, { message: 'If that email is registered, a reset link has been sent.', ...(devToken ? { devResetToken: devToken } : {}) });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const user = await User.findOne({ passwordResetHash: sha256(req.body.token), passwordResetExpires: { $gt: new Date() } }).select('+passwordResetHash +passwordResetExpires');
  if (!user) throw ApiError.badRequest('This reset link is invalid or has expired');
  user.passwordHash = await hashPassword(req.body.password);
  user.passwordResetHash = undefined;
  user.passwordResetExpires = undefined;
  user.failedLogins = 0;
  user.lockedUntil = undefined;
  await user.save();
  await revokeAllForUser(user._id);
  await logSecurity(req, 'PASSWORD_RESET', { user: user._id, email: user.email });
  ok(res, { message: 'Password updated. Sign in with your new password.' });
});

export const changePassword = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user!.id).select('+passwordHash');
  if (!user || !(await verifyPassword(req.body.currentPassword, user.passwordHash))) throw ApiError.badRequest('Current password is incorrect', { currentPassword: 'Incorrect password' });
  user.passwordHash = await hashPassword(req.body.newPassword);
  await user.save();
  await revokeAllForUser(user._id);
  res.clearCookie(COOKIE, { ...cookieOpts(), maxAge: undefined });
  await logSecurity(req, 'PASSWORD_CHANGED', { user: user._id });
  ok(res, { message: 'Password changed. Please sign in again.' });
});
