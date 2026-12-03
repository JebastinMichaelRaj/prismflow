import { Types } from 'mongoose';
import { NotificationType } from '../config/constants';
import { Notification } from '../models/Notification';
import { emitToUser } from '../sockets/io';

export interface NotifyInput {
  type: NotificationType;
  title: string;
  message: string;
  ticket?: { _id: Types.ObjectId; ticketId: string };
}

/** Creates a persistent notification for each distinct recipient and pushes it over Socket.IO. */
export async function notify(recipients: Array<unknown | null | undefined>, input: NotifyInput, exclude?: string) {
  const ids = [...new Set(recipients.filter(Boolean).map(String))].filter((id) => id !== exclude);
  if (!ids.length) return;
  const docs = await Notification.insertMany(
    ids.map((user) => ({
      user,
      type: input.type,
      title: input.title,
      message: input.message,
      ticket: input.ticket?._id,
      ticketId: input.ticket?.ticketId,
    })),
  );
  for (const d of docs) {
    emitToUser(d.user, 'notification', {
      id: String(d._id),
      type: d.type,
      title: d.title,
      message: d.message,
      ticketId: d.ticketId,
      ticket: d.ticket ? String(d.ticket) : undefined,
      read: false,
      createdAt: d.createdAt,
    });
  }
}

export function pushTicketUpdate(recipients: Array<unknown | null | undefined>, ticketId: string, status?: string) {
  for (const id of new Set(recipients.filter(Boolean).map(String))) {
    emitToUser(id, 'ticket:updated', { ticketId, status });
  }
}
