import { Request } from 'express';
import { SecurityEvent } from '../models/SecurityEvent';

export async function logSecurity(
  req: Request | undefined,
  type: string,
  opts: { user?: unknown; email?: string; success?: boolean; detail?: unknown } = {},
) {
  try {
    await SecurityEvent.create({
      type,
      user: opts.user,
      email: opts.email,
      success: opts.success ?? true,
      detail: opts.detail,
      ip: req?.ip,
      userAgent: req?.headers['user-agent']?.slice(0, 200),
    });
  } catch {
    /* never let security logging break a request */
  }
}
