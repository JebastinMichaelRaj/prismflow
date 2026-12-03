import { NextFunction, Request, Response } from 'express';
import { Permission, Role } from '../config/constants';
import { User } from '../models/User';
import { getPermissions } from '../services/permissionService';
import { verifyAccessToken } from '../services/tokenService';
import { ApiError } from '../utils/ApiError';

/**
 * Identity comes only from the verified JWT. The role used for authorisation is re-read from the
 * database on every request, so a demoted or deactivated user loses access immediately and nothing
 * the client sends (body, query, headers) can change who they are.
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw ApiError.unauthorized();
    const payload = verifyAccessToken(header.slice(7));
    const user = await User.findById(payload.sub).lean();
    if (!user || !user.isActive) throw ApiError.unauthorized('Account is inactive or no longer exists');
    if (user.tokensValidAfter && (payload.iat ?? 0) * 1000 < user.tokensValidAfter.getTime()) {
      throw ApiError.unauthorized('Session was ended. Please sign in again.');
    }
    req.user = {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      permissions: await getPermissions(user.role),
    };
    next();
  } catch (e) {
    next(e);
  }
}

export const requirePermission =
  (...perms: Permission[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(ApiError.unauthorized());
    const missing = perms.filter((p) => !req.user!.permissions.includes(p));
    if (missing.length) return next(ApiError.forbidden(`Missing permission: ${missing.join(', ')}`));
    next();
  };

export const requireAnyPermission =
  (...perms: Permission[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!perms.some((p) => req.user!.permissions.includes(p))) return next(ApiError.forbidden());
    next();
  };

export const requireRole =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) return next(ApiError.forbidden());
    next();
  };
