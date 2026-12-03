import crypto from 'crypto';
import { ClientSession, Types } from 'mongoose';
import { HistoryEvent, INTERNAL_ONLY_EVENTS, Role } from '../config/constants';
import { TicketHistory } from '../models/TicketHistory';

export interface Actor {
  id: string;
  name: string;
  role: Role | 'SYSTEM';
}
export const SYSTEM_ACTOR: Actor = { id: '', name: 'PrismFlow System', role: 'SYSTEM' };

export interface HistoryInput {
  eventType: HistoryEvent;
  description: string;
  previousValue?: unknown;
  newValue?: unknown;
  actor: Actor;
  attachment?: Types.ObjectId | string | null;
  visibility?: 'PUBLIC' | 'INTERNAL';
}

export function stable(value: unknown): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stable(obj[k])}`)
    .join(',')}}`;
}

interface HashFields {
  ticketId: string;
  seq: number;
  eventType: string;
  previousValue: unknown;
  newValue: unknown;
  description: string;
  performer: string;
  performerRole: string;
  attachment: string;
  createdAt: Date;
}

export function computeHash(prevHash: string, f: HashFields): string {
  const payload = [
    prevHash,
    f.ticketId,
    f.seq,
    f.eventType,
    stable(f.previousValue),
    stable(f.newValue),
    f.description,
    f.performer,
    f.performerRole,
    f.attachment,
    f.createdAt.toISOString(),
  ].join('|');
  return crypto.createHash('sha256').update(payload).digest('hex');
}

/** Appends a history record to the ticket's hash chain. Call inside the same transaction as the ticket update. */
export async function recordHistory(
  ticket: { _id: Types.ObjectId; ticketId: string },
  input: HistoryInput,
  session?: ClientSession,
) {
  const last = await TicketHistory.findOne({ ticket: ticket._id }).sort({ seq: -1 }).select('seq hash').session(session ?? null).lean();
  const seq = (last?.seq ?? 0) + 1;
  const prevHash = last?.hash ?? 'GENESIS';
  const createdAt = new Date();
  const performer = input.actor.role === 'SYSTEM' ? '' : input.actor.id;
  const attachment = input.attachment ? String(input.attachment) : '';
  const hash = computeHash(prevHash, {
    ticketId: ticket.ticketId,
    seq,
    eventType: input.eventType,
    previousValue: input.previousValue,
    newValue: input.newValue,
    description: input.description,
    performer,
    performerRole: input.actor.role,
    attachment,
    createdAt,
  });
  const [doc] = await TicketHistory.create(
    [
      {
        ticket: ticket._id,
        ticketId: ticket.ticketId,
        seq,
        eventType: input.eventType,
        previousValue: input.previousValue ?? null,
        newValue: input.newValue ?? null,
        description: input.description,
        performer: performer || null,
        performerName: input.actor.name,
        performerRole: input.actor.role,
        attachment: input.attachment || null,
        visibility: input.visibility ?? (INTERNAL_ONLY_EVENTS.includes(input.eventType) ? 'INTERNAL' : 'PUBLIC'),
        prevHash,
        hash,
        createdAt,
      },
    ],
    { session },
  );
  return doc;
}

export async function verifyChain(ticketObjectId: Types.ObjectId) {
  const rows = await TicketHistory.find({ ticket: ticketObjectId }).sort({ seq: 1 }).lean();
  let prev = 'GENESIS';
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const expected = computeHash(prev, {
      ticketId: r.ticketId,
      seq: r.seq,
      eventType: r.eventType,
      previousValue: r.previousValue,
      newValue: r.newValue,
      description: r.description,
      performer: r.performer ? String(r.performer) : '',
      performerRole: r.performerRole,
      attachment: r.attachment ? String(r.attachment) : '',
      createdAt: r.createdAt,
    });
    if (r.prevHash !== prev || r.hash !== expected || r.seq !== i + 1) {
      return { valid: false, checked: rows.length, brokenAtSeq: r.seq };
    }
    prev = r.hash;
  }
  return { valid: true, checked: rows.length, brokenAtSeq: null };
}
