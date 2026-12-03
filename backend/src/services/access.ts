import mongoose, { FilterQuery, Types } from 'mongoose';
import { Role } from '../config/constants';
import { ITicket, Ticket } from '../models/Ticket';
import { ApiError } from '../utils/ApiError';

export interface Viewer {
  id: string;
  role: Role;
  name: string;
}

/**
 * Row-level visibility: which tickets a viewer may see at all.
 *  USER   - only tickets they created
 *  STAFF  - tickets assigned to them (current or past work)
 *  TESTER - tickets assigned to them for testing (current or past)
 *  ADMIN  - everything
 */
export function visibilityFilter(v: Viewer): FilterQuery<ITicket> {
  const id = new Types.ObjectId(v.id);
  switch (v.role) {
    case 'ADMIN':
      return {};
    case 'STAFF':
      return { $or: [{ assignee: id }, { participants: id }] };
    case 'TESTER':
      return { $or: [{ tester: id }, { participants: id }] };
    default:
      return { creator: id };
  }
}

export function relation(t: { creator: unknown; assignee?: unknown; tester?: unknown }, v: Viewer) {
  const eq = (a: unknown) => !!a && String((a as any)._id ?? a) === v.id;
  return { isCreator: eq(t.creator), isAssignee: eq(t.assignee), isTester: eq(t.tester) };
}

export async function findVisibleTicket(idOrKey: string, v: Viewer) {
  const byKey = /^PRISM-\d+$/i.test(idOrKey);
  if (!byKey && !mongoose.isValidObjectId(idOrKey)) throw ApiError.notFound('Ticket not found');
  const base: FilterQuery<ITicket> = byKey ? { ticketId: idOrKey.toUpperCase() } : { _id: idOrKey };
  // A ticket outside the viewer's scope is reported as "not found" so its existence is not leaked.
  const ticket = await Ticket.findOne({ $and: [base, visibilityFilter(v)] });
  if (!ticket) throw ApiError.notFound('Ticket not found');
  return ticket;
}

export const isTeam = (role: Role) => role !== 'USER';
