import { Response } from 'express';

export const ok = (res: Response, data: unknown, meta?: object, status = 200) =>
  res.status(status).json({ success: true, data, ...(meta ? { meta } : {}) });

export const created = (res: Response, data: unknown) => ok(res, data, undefined, 201);

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  pages: number;
}
export const pageMeta = (page: number, limit: number, total: number): PageMeta => ({
  page,
  limit,
  total,
  pages: Math.max(1, Math.ceil(total / limit)),
});
