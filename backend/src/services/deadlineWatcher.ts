import { OPEN_STATUSES } from '../config/constants';
import { Notification } from '../models/Notification';
import { Ticket } from '../models/Ticket';
import { notify } from './notificationService';
import { logger } from '../utils/logger';

/** Notifies the assignee (and tester) once when a deadline or SLA is within the next 4 hours. */
export async function checkApproachingDeadlines(now = new Date(), windowHours = 4) {
  const horizon = new Date(now.getTime() + windowHours * 3_600_000);
  const tickets = await Ticket.find({
    status: { $in: OPEN_STATUSES },
    assignee: { $ne: null },
    $or: [{ dueDate: { $gte: now, $lte: horizon } }, { slaDueAt: { $gte: now, $lte: horizon } }],
  }).limit(200);
  let sent = 0;
  for (const t of tickets) {
    const already = await Notification.exists({ ticket: t._id, type: 'DEADLINE_APPROACHING', user: t.assignee, createdAt: { $gte: new Date(now.getTime() - windowHours * 3_600_000) } });
    if (already) continue;
    const due = [t.dueDate, t.slaDueAt].filter((d): d is Date => !!d && d >= now).sort((a, b) => a.getTime() - b.getTime())[0];
    await notify([t.assignee, t.status === 'QA_PENDING' || t.status === 'TESTING' ? t.tester : null], {
      type: 'DEADLINE_APPROACHING',
      title: 'Deadline approaching',
      message: `${t.ticketId} is due ${due.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.`,
      ticket: t,
    });
    sent += 1;
  }
  return sent;
}

export function startDeadlineWatcher(everyMs = 10 * 60_000) {
  const run = () => checkApproachingDeadlines().catch((e) => logger.error('deadline watcher failed', { message: (e as Error).message }));
  setTimeout(run, 15_000).unref();
  const timer = setInterval(run, everyMs);
  timer.unref();
  return timer;
}
