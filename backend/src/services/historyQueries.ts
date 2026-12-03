import { FilterQuery } from 'mongoose';
import { HISTORY_GROUPS } from '../config/constants';
import { IHistory, TicketHistory } from '../models/TicketHistory';
import { Viewer, findVisibleTicket } from './access';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface HistoryQuery {
  group?: string;
  eventType?: string;
  q?: string;
  from?: Date;
  to?: Date;
  page: number;
  limit: number;
  order?: 'asc' | 'desc';
}

function buildFilter(base: FilterQuery<IHistory>, q: HistoryQuery, v: Viewer) {
  const f: FilterQuery<IHistory> = { ...base };
  if (v.role === 'USER') f.visibility = 'PUBLIC';
  if (q.group && q.group !== 'all' && HISTORY_GROUPS[q.group]) f.eventType = { $in: HISTORY_GROUPS[q.group] };
  if (q.eventType) f.eventType = q.eventType as any;
  if (q.q?.trim()) {
    const re = new RegExp(esc(q.q.trim()), 'i');
    f.$or = [{ description: re }, { performerName: re }, { eventType: re as any }];
  }
  if (q.from || q.to) f.createdAt = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) };
  return f;
}

export async function listTicketHistory(idKey: string, v: Viewer, q: HistoryQuery) {
  const t = await findVisibleTicket(idKey, v);
  const filter = buildFilter({ ticket: t._id }, q, v);
  const [total, items] = await Promise.all([
    TicketHistory.countDocuments(filter),
    TicketHistory.find(filter).populate('performer', 'avatarColor').sort({ seq: q.order === 'desc' ? -1 : 1 }).skip((q.page - 1) * q.limit).limit(q.limit),
  ]);
  return { total, items, ticket: t };
}

/** Admin-wide audit trail across all tickets. */
export async function listAudit(v: Viewer, q: HistoryQuery & { ticketId?: string; performer?: string }) {
  const base: FilterQuery<IHistory> = {};
  if (q.ticketId) base.ticketId = q.ticketId.toUpperCase();
  if (q.performer) base.performer = q.performer as any;
  const filter = buildFilter(base, q, v);
  const [total, items] = await Promise.all([
    TicketHistory.countDocuments(filter),
    TicketHistory.find(filter).populate('performer', 'avatarColor').sort({ createdAt: -1, seq: -1 }).skip((q.page - 1) * q.limit).limit(q.limit),
  ]);
  return { total, items };
}
