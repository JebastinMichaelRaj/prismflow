import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { connectDB, disconnectDB } from '../config/db';
import { Counter } from '../models/Config';
import { Ticket } from '../models/Ticket';
import { TicketHistory } from '../models/TicketHistory';
import { Notification } from '../models/Notification';
import { seedDatabase } from '../scripts/seedData';
import * as svc from '../services/ticketService';
import { verifyChain } from '../services/historyService';

let ctx: Awaited<ReturnType<typeof seedDatabase>>['ctx'];

beforeAll(async () => {
  await connectDB();
  ctx = (await seedDatabase({ reset: true })).ctx;
});
afterAll(async () => {
  vi.restoreAllMocks();
  await disconnectDB();
});

const input = (n: number) => ({ title: `Concurrent ticket number ${n}`, description: 'Created concurrently to prove ids stay unique.', category: 'Backend', priority: 'LOW' as const });

describe('transactions and integrity', () => {
  it('hands out unique, gap-free ticket ids under concurrent creation', async () => {
    const before = await Ticket.countDocuments();
    const made = await Promise.all(Array.from({ length: 12 }, (_, i) => svc.createTicket(ctx.alex.viewer, input(i))));
    const ids = made.map((t) => t.ticketId);
    expect(new Set(ids).size).toBe(12);
    expect(await Ticket.countDocuments()).toBe(before + 12);
    const nums = ids.map((i) => Number(i.slice(6))).sort((a, b) => a - b);
    expect(nums[nums.length - 1] - nums[0]).toBe(11);
    for (const t of made) expect((await verifyChain(t._id)).valid).toBe(true);
  });

  it('rolls back the whole ticket update when its audit record cannot be written', async () => {
    const t = await Ticket.findOne({ ticketId: 'PRISM-0053' });
    const spy = vi.spyOn(TicketHistory, 'create').mockRejectedValueOnce(new Error('disk full'));
    await expect(svc.updateTicket('PRISM-0053', ctx.admin.viewer, { priority: 'CRITICAL', title: 'Changed but must not persist' })).rejects.toThrow(/disk full/);
    spy.mockRestore();
    const after = await Ticket.findById(t!._id).lean();
    expect(after!.priority).toBe(t!.priority);
    expect(after!.title).toBe(t!.title);
    expect((await verifyChain(t!._id)).valid).toBe(true);
  });

  it('does not create a ticket (or burn an id) when the creation audit write fails', async () => {
    const counterBefore = (await Counter.findById('ticket'))!.seq;
    const count = await Ticket.countDocuments();
    const spy = vi.spyOn(TicketHistory, 'create').mockRejectedValueOnce(new Error('boom'));
    await expect(svc.createTicket(ctx.alex.viewer, input(99))).rejects.toThrow(/boom/);
    spy.mockRestore();
    expect(await Ticket.countDocuments()).toBe(count);
    expect((await Counter.findById('ticket'))!.seq).toBe(counterBefore);
  });

  it('rolls back an assignment completely if any step fails, and sends no notifications', async () => {
    const before = await Ticket.findOne({ ticketId: 'PRISM-0052' }).lean();
    const notices = await Notification.countDocuments();
    const spy = vi.spyOn(TicketHistory, 'create').mockRejectedValueOnce(new Error('history down'));
    await expect(svc.assignDeveloper('PRISM-0052', ctx.admin.viewer, { assigneeId: ctx.sarah.id, override: true, overrideReason: 'testing rollback' })).rejects.toThrow();
    spy.mockRestore();
    const after = await Ticket.findOne({ ticketId: 'PRISM-0052' }).lean();
    expect(after!.assignee).toBeNull();
    expect(after!.status).toBe(before!.status);
    expect(await Notification.countDocuments()).toBe(notices);
    const { Assignment } = await import('../models/Assignment');
    expect(await Assignment.countDocuments({ ticket: before!._id })).toBe(0);
  });

  it('serialises two simultaneous assignments of the same ticket: exactly one wins cleanly', async () => {
    const [a, b] = await Promise.allSettled([
      svc.assignDeveloper('PRISM-0052', ctx.admin.viewer, { assigneeId: ctx.devon.id }),
      svc.assignDeveloper('PRISM-0052', ctx.admin.viewer, { assigneeId: ctx.sarah.id }),
    ]);
    const ok = [a, b].filter((r) => r.status === 'fulfilled').length;
    expect(ok).toBeGreaterThanOrEqual(1);
    const t = await Ticket.findOne({ ticketId: 'PRISM-0052' }).lean();
    const { Assignment } = await import('../models/Assignment');
    const live = await Assignment.countDocuments({ ticket: t!._id, kind: 'DEV', status: { $in: ['PENDING', 'ACCEPTED'] } });
    expect(live).toBe(1);
    expect((await verifyChain(t!._id)).valid).toBe(true);
  });
});
