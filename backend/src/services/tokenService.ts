import bcrypt from 'bcrypt';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { env } from '../config/env';
import { Role } from '../config/constants';
import { RefreshToken } from '../models/RefreshToken';
import { User } from '../models/User';
import { ApiError } from '../utils/ApiError';

export const hashPassword = (pw: string) => bcrypt.hash(pw, env.BCRYPT_ROUNDS);
export const verifyPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);
export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export interface AccessPayload {
  sub: string;
  role: Role;
  iat?: number;
}

export function signAccessToken(userId: string, role: Role) {
  return jwt.sign({ sub: userId, role } satisfies AccessPayload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.ACCESS_TOKEN_TTL as jwt.SignOptions['expiresIn'],
    issuer: 'prismflow',
  });
}

export function verifyAccessToken(token: string): AccessPayload {
  try {
    return jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer: 'prismflow' }) as AccessPayload;
  } catch {
    throw ApiError.unauthorized('Invalid or expired access token');
  }
}

/** Refresh tokens are opaque random strings (not JWTs) stored hashed, so they can be revoked and rotated. */
export async function issueRefreshToken(
  userId: Types.ObjectId | string,
  meta: { family?: string; ip?: string; userAgent?: string } = {},
) {
  const raw = crypto.randomBytes(48).toString('base64url');
  const family = meta.family ?? crypto.randomUUID();
  await RefreshToken.create({
    user: userId,
    tokenHash: sha256(raw),
    family,
    expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
    ip: meta.ip,
    userAgent: meta.userAgent?.slice(0, 200),
  });
  return { raw, family };
}

export type RotateResult =
  | { ok: true; userId: string; raw: string }
  | { ok: false; reason: 'invalid' | 'reuse'; userId?: string };

/** Rotation: the presented token is revoked and replaced. Presenting an already-revoked token means the
 * token was stolen or replayed, so the whole family is revoked. */
export async function rotateRefreshToken(
  presented: string,
  meta: { ip?: string; userAgent?: string },
): Promise<RotateResult> {
  const doc = await RefreshToken.findOne({ tokenHash: sha256(presented) });
  if (!doc) return { ok: false, reason: 'invalid' };
  if (doc.revokedAt) {
    await RefreshToken.updateMany({ family: doc.family, revokedAt: null }, { revokedAt: new Date() });
    return { ok: false, reason: 'reuse', userId: String(doc.user) };
  }
  if (doc.expiresAt < new Date()) return { ok: false, reason: 'invalid' };
  const next = await issueRefreshToken(doc.user, { family: doc.family, ...meta });
  doc.revokedAt = new Date();
  doc.replacedBy = sha256(next.raw);
  await doc.save();
  return { ok: true, userId: String(doc.user), raw: next.raw };
}

export async function revokeRefreshToken(raw: string) {
  await RefreshToken.updateOne({ tokenHash: sha256(raw), revokedAt: null }, { revokedAt: new Date() });
}

/** Signs the user out everywhere: refresh tokens are revoked and any access token issued so far stops working. */
export async function revokeAllForUser(userId: Types.ObjectId | string) {
  await RefreshToken.updateMany({ user: userId, revokedAt: null }, { revokedAt: new Date() });
  // whole-second precision to match the JWT `iat` claim
  await User.updateOne({ _id: userId }, { tokensValidAfter: new Date(Math.floor(Date.now() / 1000) * 1000) });
}
