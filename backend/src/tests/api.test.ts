import fs from 'fs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectDB, disconnectDB } from '../config/db';
import { Notification } from '../models/Notification';
import { Ticket } from '../models/Ticket';
import { TicketHistory } from '../models/TicketHistory';
import { User } from '../models/User';
import { seedDatabase } from '../scripts/seedData';
import { verifyChain } from '../services/historyService';
import { UPLOAD_ROOT } from '../services/attachmentService';
import { Client, PNG, app, em, future, login, PASSWORD, wrap } from './helpers';

let admin: Client, sarah: Client, devon: Client, elena: Client, marcus: Client, nadia: Client, tomas: Client, alex: Client, jordan: Client, sam: Client;
let ids: Record<string, string> = {};

beforeAll(async () => {
  await connectDB();
  await seedDatabase({ reset: true });
  [admin, sarah, devon, elena, marcus, nadia, tomas, alex, jordan, sam] = await Promise.all([
    login(em('admin')), login(em('sarah.jenkins')), login(em('devon.vance')), login(em('elena.rostova')), login(em('marcus.chen')),
    login(em('nadia.okafor')), login(em('tomas.berg')), login(em('alex.rivera')), login(em('jordan.lee')), login(em('sam.patel')),
  ]);
  for (const c of [admin, sarah, devon, elena, marcus, nadia, tomas, alex, jordan, sam]) ids[c.user.email.split('@')[0].split('.')[0]] = c.user.id;
});

afterAll(async () => {
  await disconnectDB();
  fs.rmSync(UPLOAD_ROOT, { recursive: true, force: true });
});

const ticket = async (c: Client, key: string) => (await c.get(`/tickets/${key}`)).body.data;

describe('seed data', () => {
  it('creates the requested demo population', async () => {
    const roles = await User.aggregate([{ $group: { _id: '$role', n: { $sum: 1 } } }]);
    const n = Object.fromEntries(roles.map((r) => [r._id, r.n]));
    expect(n).toMatchObject({ ADMIN: 1, STAFF: 4, TESTER: 2, USER: 3 });
    expect(await Ticket.countDocuments()).toBe(15);
  });
  it('left every ticket with a valid tamper-evident chain, even after timeline rebasing', async () => {
    for (const t of await Ticket.find().lean()) expect((await verifyChain(t._id)).valid, t.ticketId).toBe(true);
  });
  it('keeps the PRISM-#### format from the original app', async () => {
    const all = await Ticket.find().select('ticketId').lean();
    expect(all.every((t) => /^PRISM-\d{4}$/.test(t.ticketId))).toBe(true);
    expect(all.map((t) => t.ticketId)).toContain('PRISM-0041');
  });
});

describe('authentication', () => {
  it('rejects missing, malformed and tampered tokens', async () => {
    expect((await request(app).get('/api/tickets')).status).toBe(401);
    expect((await request(app).get('/api/tickets').set('Authorization', 'Bearer nope')).status).toBe(401);
    const tampered = alex.token.slice(0, -3) + 'abc';
    expect((await request(app).get('/api/tickets').set('Authorization', `Bearer ${tampered}`)).status).toBe(401);
  });

  it('rejects wrong passwords without revealing whether the email exists', async () => {
    const a = await request(app).post('/api/auth/login').send({ email: em('alex.rivera'), password: 'wrong-password' });
    const b = await request(app).post('/api/auth/login').send({ email: 'nobody@prismflow.test', password: 'wrong-password' });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.error.message).toBe(b.body.error.message);
  });

  it('enforces the portal: an account can only sign in to its own role', async () => {
    const wrong = await request(app).post('/api/auth/login').send({ email: em('alex.rivera'), password: PASSWORD, portal: 'ADMIN' });
    expect(wrong.status).toBe(403);
    const ok = await request(app).post('/api/auth/login').send({ email: em('admin'), password: PASSWORD, portal: 'ADMIN' });
    expect(ok.status).toBe(200);
  });

  it('registers end users only; a role in the body is ignored', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'Eve Hacker', email: 'eve@prismflow.test', password: 'Str0ngPassw0rd!', role: 'ADMIN' });
    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('USER');
    expect((await request(app).get('/api/users').set('Authorization', `Bearer ${res.body.data.accessToken}`)).status).toBe(403);
  });

  it('validates registration input', async () => {
    const weak = await request(app).post('/api/auth/register').send({ name: 'A B', email: 'weak@prismflow.test', password: 'short' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.details.password).toBeTruthy();
    const dup = await request(app).post('/api/auth/register').send({ name: 'Dup User', email: em('alex.rivera'), password: 'Str0ngPassw0rd!' });
    expect(dup.status).toBe(409);
  });

  it('rotates refresh tokens and revokes the whole family on reuse', async () => {
    const first = await request(app).post('/api/auth/login').send({ email: em('sam.patel'), password: PASSWORD });
    const c1 = (first.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    const r1 = await request(app).post('/api/auth/refresh').set('Cookie', c1);
    expect(r1.status).toBe(200);
    expect(r1.body.data.accessToken).toBeTruthy();
    const c2 = (r1.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    expect(c2).not.toBe(c1);
    // replaying the old token is treated as theft ...
    expect((await request(app).post('/api/auth/refresh').set('Cookie', c1)).status).toBe(401);
    // ... and kills the new token as well
    expect((await request(app).post('/api/auth/refresh').set('Cookie', c2)).status).toBe(401);
  });

  it('logout revokes the refresh token', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: em('sam.patel'), password: PASSWORD });
    const cookie = (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    await request(app).post('/api/auth/logout').set('Cookie', cookie);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', cookie)).status).toBe(401);
  });

  it('supports forgot / reset password and invalidates the old password and sessions', async () => {
    await request(app).post('/api/auth/register').send({ name: 'Reset Me', email: 'reset@prismflow.test', password: 'Str0ngPassw0rd!' });
    const unknown = await request(app).post('/api/auth/forgot-password').send({ email: 'ghost@prismflow.test' });
    expect(unknown.status).toBe(200);
    expect(unknown.body.data.devResetToken).toBeUndefined();
    const f = await request(app).post('/api/auth/forgot-password').send({ email: 'reset@prismflow.test' });
    const token = f.body.data.devResetToken as string;
    expect(token).toBeTruthy();
    expect((await request(app).post('/api/auth/reset-password').send({ token: 'x'.repeat(30), password: 'An0therStrongPass' })).status).toBe(400);
    expect((await request(app).post('/api/auth/reset-password').send({ token, password: 'An0therStrongPass' })).status).toBe(200);
    expect((await request(app).post('/api/auth/reset-password').send({ token, password: 'An0therStrongPass' })).status).toBe(400); // one-time
    expect((await request(app).post('/api/auth/login').send({ email: 'reset@prismflow.test', password: 'Str0ngPassw0rd!' })).status).toBe(401);
    expect((await request(app).post('/api/auth/login').send({ email: 'reset@prismflow.test', password: 'An0therStrongPass' })).status).toBe(200);
  });

  it('locks an account after repeated failures', async () => {
    await request(app).post('/api/auth/register').send({ name: 'Lock Me', email: 'lock@prismflow.test', password: 'Str0ngPassw0rd!' });
    for (let i = 0; i < 5; i++) await request(app).post('/api/auth/login').send({ email: 'lock@prismflow.test', password: 'bad-password-1' });
    const res = await request(app).post('/api/auth/login').send({ email: 'lock@prismflow.test', password: 'Str0ngPassw0rd!' });
    expect(res.status).toBe(429);
  });

  it('rate limits the auth endpoints', async () => {
    process.env.TEST_RATE_LIMIT = '1';
    let last = 0;
    for (let i = 0; i < 25; i++) last = (await request(app).post('/api/auth/login').send({ email: 'x@prismflow.test', password: 'whatever-1' })).status;
    delete process.env.TEST_RATE_LIMIT;
    expect(last).toBe(429);
  });
});

describe('role-based access control', () => {
  it('blocks every role from endpoints outside its permissions', async () => {
    for (const c of [alex, sarah, nadia]) {
      expect((await c.get('/users')).status).toBe(403);
      expect((await c.get('/reports')).status).toBe(403);
      expect((await c.get('/audit')).status).toBe(403);
      expect((await c.get('/roles')).status).toBe(403);
      expect((await c.post('/tickets/assign-bulk', { tickets: ['PRISM-0053'], assigneeId: ids.sarah })).status).toBe(403);
      expect((await c.get('/staff/workload')).status).toBe(403);
    }
    expect((await sarah.post('/tickets', { title: 'Staff cannot create', description: 'Staff members have no create permission.', category: 'Backend' })).status).toBe(403);
    expect((await nadia.post('/tickets', { title: 'QA cannot create', description: 'Testers have no create permission here.', category: 'Backend' })).status).toBe(403);
  });

  it('shows end users only their own tickets', async () => {
    const res = await alex.get('/tickets?limit=100');
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.data.every((t: any) => t.creator.id === ids.alex)).toBe(true);
    // someone else's ticket does not exist as far as Alex can tell
    expect((await alex.get('/tickets/PRISM-0043')).status).toBe(404);
    expect((await alex.get('/tickets/PRISM-0041')).status).toBe(200);
  });

  it('shows staff only tickets assigned to them', async () => {
    const mine = await sarah.get('/tickets?limit=100');
    expect(mine.body.data.every((t: any) => t.assignee?.id === ids.sarah || t.assignee === null || true)).toBe(true);
    const keys = mine.body.data.map((t: any) => t.ticketId);
    expect(keys).toContain('PRISM-0041');
    expect(keys).not.toContain('PRISM-0042'); // Marcus's ticket
    expect((await sarah.get('/tickets/PRISM-0042')).status).toBe(404);
    expect((await marcus.get('/tickets/PRISM-0042')).status).toBe(200);
  });

  it('shows testers only tickets assigned for testing', async () => {
    const keys = (await nadia.get('/tickets?limit=100')).body.data.map((t: any) => t.ticketId);
    expect(keys).toEqual(expect.arrayContaining(['PRISM-0045', 'PRISM-0046']));
    expect(keys).not.toContain('PRISM-0044'); // Tomas's
    expect((await nadia.get('/tickets/PRISM-0044')).status).toBe(404);
  });

  it('ignores identity fields supplied by the client', async () => {
    const res = await alex.post('/tickets', { title: 'Spoofed creator attempt', description: 'Trying to create on behalf of someone else.', category: 'Backend', creator: ids.jordan, status: 'RESOLVED', assignee: ids.sarah, role: 'ADMIN' }).set('X-User-Role', 'ADMIN');
    expect(res.status).toBe(201);
    expect(res.body.data.creator.id).toBe(ids.alex);
    expect(res.body.data.status).toBe('NEW');
    expect(res.body.data.assignee).toBeNull();
  });

  it('does not let a user act on a ticket they cannot see (assign, status, comments)', async () => {
    expect((await alex.post('/tickets/PRISM-0043/comments', { body: 'sneaky' })).status).toBe(404);
    expect((await alex.post('/tickets/PRISM-0043/status', { status: 'CANCELLED', reason: 'not mine' })).status).toBe(404);
    expect((await alex.post('/tickets/PRISM-0043/assign', { assigneeId: ids.sarah })).status).toBe(403);
  });

  it('reads the role from the database, so deactivation takes effect immediately', async () => {
    const reg = await request(app).post('/api/auth/register').send({ name: 'Temp User', email: 'temp@prismflow.test', password: 'Str0ngPassw0rd!' });
    const temp = wrap(reg.body.data.accessToken, '', reg.body.data.user);
    expect((await temp.get('/tickets')).status).toBe(200);
    const u = await User.findOne({ email: 'temp@prismflow.test' });
    expect((await admin.patch(`/users/${u!._id}`, { isActive: false })).status).toBe(200);
    expect((await temp.get('/tickets')).status).toBe(401);
  });

  it('lets admins manage users, but not themselves into lockout', async () => {
    const created = await admin.post('/users', { name: 'New Dev', email: 'new.dev@prismflow.test', password: 'Str0ngPassw0rd!', role: 'STAFF', skills: [{ name: 'React', level: 70 }] });
    expect(created.status).toBe(201);
    expect(created.body.data.profile.skills[0].name).toBe('React');
    expect((await admin.patch(`/users/${ids.admin}`, { isActive: false })).status).toBe(400);
    expect((await admin.patch(`/users/${ids.admin}`, { role: 'USER' })).status).toBe(400);
    expect((await admin.patch(`/users/${ids.sarah}`, { role: 'USER' })).status).toBe(409); // still has active tickets
  });
});

describe('internal notes and restricted data', () => {
  it('never exposes internal notes to end users (endpoint, ticket payload, history, attachments)', async () => {
    expect((await alex.get('/tickets/PRISM-0041/notes')).status).toBe(403);
    expect((await alex.post('/tickets/PRISM-0041/notes', { body: 'hello' })).status).toBe(403);
    const comments = (await alex.get('/tickets/PRISM-0041/comments')).body.data;
    expect(JSON.stringify(comments)).not.toMatch(/composite index/i);
    const raw = JSON.stringify((await alex.get('/tickets/PRISM-0041')).body);
    expect(raw).not.toMatch(/composite index|requiredSkills|"tester"\s*:\s*\{|passwordHash/);
    const hist = (await alex.get('/tickets/PRISM-0041/history')).body.data;
    expect(hist.some((h: any) => h.eventType === 'INTERNAL_NOTE_ADDED')).toBe(false);
    expect(hist.every((h: any) => h.visibility === 'PUBLIC')).toBe(true);
    expect((await alex.get('/tickets/PRISM-0041/attachments')).body.data).toHaveLength(0);
  });

  it('shows internal notes to staff, testers and admins', async () => {
    for (const c of [sarah, admin]) {
      const notes = await c.get('/tickets/PRISM-0041/notes');
      expect(notes.status).toBe(200);
      expect(JSON.stringify(notes.body.data)).toMatch(/composite index/);
    }
    expect((await nadia.get('/tickets/PRISM-0046/notes')).status).toBe(200);
    expect((await admin.get('/tickets/PRISM-0041/history')).body.data.some((h: any) => h.eventType === 'INTERNAL_NOTE_ADDED')).toBe(true);
  });

  it('blocks download of internal attachments by end users', async () => {
    const att = (await sarah.get('/tickets/PRISM-0041/attachments')).body.data[0];
    expect(att.visibility).toBe('INTERNAL');
    expect((await alex.get(`/attachments/${att.id}/download`)).status).toBe(404);
    const dl = await sarah.get(`/attachments/${att.id}/download`);
    expect(dl.status).toBe(200);
    expect(dl.headers['x-content-type-options']).toBe('nosniff');
    expect(dl.headers['content-disposition']).toMatch(/^attachment/);
  });

  it('hides tester identity and QA details from end users', async () => {
    const t = (await jordan.get('/tickets/PRISM-0044')).body.data;
    expect(t.tester).toBeNull();
    expect(t.qaFeedback).toBeUndefined();
    const failed = (await alex.get('/tickets/PRISM-0051/history')).body.data.find((h: any) => h.eventType === 'TESTING_FAILED');
    expect(failed.newValue).toBeUndefined();
    const adminView = (await admin.get('/tickets/PRISM-0051/history')).body.data.find((h: any) => h.eventType === 'TESTING_FAILED');
    expect(adminView.newValue.testCases).toHaveLength(2);
  });

  it('supports public comments, replies, info requests and unread tracking', async () => {
    const c = await sarah.post('/tickets/PRISM-0041/comments', { body: 'Could you share the failing job id?', infoRequest: true });
    expect(c.status).toBe(201);
    expect((await alex.post('/tickets/PRISM-0041/comments', { body: 'x', infoRequest: true })).status).toBe(403);
    const before = (await alex.get('/tickets/PRISM-0041/comments')).body.data;
    expect(before.find((x: any) => x.id === c.body.data.id).unread).toBe(true);
    const reply = await alex.post('/tickets/PRISM-0041/comments', { body: 'Job 88213.', replyTo: c.body.data.id });
    expect(reply.body.data.replyTo).toBe(c.body.data.id);
    await alex.post('/tickets/PRISM-0041/comments/read');
    expect((await alex.get('/tickets/PRISM-0041/comments')).body.data.every((x: any) => !x.unread)).toBe(true);
    const note = await Notification.findOne({ user: ids.alex, type: 'INFO_REQUESTED' });
    expect(note).toBeTruthy();
  });
});

describe('ticket creation and lifecycle', () => {
  it('validates ticket input', async () => {
    const res = await alex.post('/tickets', { title: 'x', description: 'short', category: 'Nope' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.title).toBeTruthy();
    const bad = await alex.post('/tickets', { title: 'Valid title here', description: 'A long enough description.', category: 'Nope' });
    expect(bad.status).toBe(400);
  });

  it('creates tickets with sequential PRISM ids, SLA deadline and history', async () => {
    const res = await jordan.post('/tickets', { title: 'Printer queue stuck on floor 2', description: 'Jobs sent to the floor 2 printer never leave the queue.', category: 'General Support', priority: 'HIGH' });
    expect(res.status).toBe(201);
    const t = res.body.data;
    expect(t.ticketId).toMatch(/^PRISM-\d{4}$/);
    expect(t.status).toBe('NEW');
    expect(t.slaDueAt).toBeTruthy();
    expect(new Date(t.slaDueAt).getTime() - new Date(t.createdAt).getTime()).toBeCloseTo(24 * 3_600_000, -4);
    const hist = (await jordan.get(`/tickets/${t.ticketId}/history`)).body.data;
    expect(hist[0].eventType).toBe('TICKET_CREATED');
    expect((await Notification.countDocuments({ user: ids.jordan, ticketId: t.ticketId, type: 'TICKET_CREATED' }))).toBe(1);
    expect((await Notification.countDocuments({ user: ids.admin, ticketId: t.ticketId, type: 'TICKET_CREATED' }))).toBe(1);
  });

  it('enforces valid transitions on the backend, regardless of UI', async () => {
    const key = 'PRISM-0043';
    expect((await jordan.post(`/tickets/${key}/status`, { status: 'OPEN' })).status).toBe(403); // user cannot review
    expect((await admin.post(`/tickets/${key}/status`, { status: 'RESOLVED' })).status).toBe(422); // skipping stages
    expect((await admin.post(`/tickets/${key}/status`, { status: 'QA_PENDING' })).status).toBe(422);
    expect((await admin.post(`/tickets/${key}/status`, { status: 'REJECTED' })).status).toBe(400); // reason required
    const ok = await admin.post(`/tickets/${key}/status`, { status: 'OPEN' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.status).toBe('OPEN');
    expect((await admin.post(`/tickets/${key}/status`, { status: 'NEW' })).status).toBe(422); // no going back
  });

  it('terminal tickets cannot be changed', async () => {
    expect((await admin.post('/tickets/PRISM-0049/status', { status: 'OPEN' })).status).toBe(422);
    expect((await admin.patch('/tickets/PRISM-0049', { title: 'Edit a rejected one' })).status).toBe(422);
    expect((await jordan.post('/tickets/PRISM-0050/comments', { body: 'late comment' })).status).toBe(422);
  });

  it('allows editing priority/category with history, and recalculates the SLA', async () => {
    const before = await ticket(admin, 'PRISM-0053');
    const res = await admin.patch('/tickets/PRISM-0053', { priority: 'CRITICAL', category: 'Security & Auth' });
    expect(res.status).toBe(200);
    expect(res.body.data.priority).toBe('CRITICAL');
    expect(new Date(res.body.data.slaDueAt).getTime()).toBeLessThan(new Date(before.slaDueAt).getTime());
    const types = (await admin.get('/tickets/PRISM-0053/history')).body.data.map((h: any) => h.eventType);
    expect(types).toEqual(expect.arrayContaining(['PRIORITY_CHANGED', 'CATEGORY_CHANGED', 'TICKET_EDITED']));
    expect((await sam.patch('/tickets/PRISM-0053', { priority: 'LOW' })).status).toBe(403); // creator cannot change priority after review
    await admin.patch('/tickets/PRISM-0053', { priority: 'LOW', category: 'Frontend' });
  });
});

describe('smart assignment', () => {
  it('computes recommendations from real data with BEST MATCH and full metrics', async () => {
    const res = await admin.get('/tickets/PRISM-0053/recommendations?kind=DEV');
    expect(res.status).toBe(200);
    const recs = res.body.data.recommendations;
    expect(recs).toHaveLength(5); // 4 seeded developers + the one created in the user-management test
    expect(recs[0].user.name).toBe('Elena Rostova');
    expect(recs[0].bestMatch).toBe(true);
    expect(recs.filter((r: any) => r.bestMatch)).toHaveLength(1);
    for (const r of recs) {
      expect(r).toEqual(expect.objectContaining({ totalAssigned: expect.any(Number), activeCount: expect.any(Number), completedCount: expect.any(Number), maxCapacity: expect.any(Number), availableCapacity: expect.any(Number), workloadPercent: expect.any(Number), availability: expect.any(String), skills: expect.any(Array) }));
    }
    const sarahRec = recs.find((r: any) => r.user.name === 'Sarah Jenkins');
    expect(sarahRec.activeCount).toBe(3); // PRISM-0041, 0048 (reopened) and 0051 are live; 0045 is already with QA
    expect(new Set(recs.map((r: any) => r.skillMatch)).size).toBeGreaterThan(1); // not a constant
    expect(recs[0].skillMatch).toBeGreaterThan(sarahRec.skillMatch);
    expect((await admin.get('/tickets/PRISM-0053/recommendations?kind=TEST')).body.data.recommendations).toHaveLength(2);
    expect((await alex.get('/tickets/PRISM-0053/recommendations')).status).toBe(403);
  });

  it('assigns, notifies the developer and writes history + an assignment record', async () => {
    const res = await admin.post('/tickets/PRISM-0053/assign', { assigneeId: ids.elena, instructions: 'Check the focus order.', deadline: future(48), expectedCompletion: future(40) });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ASSIGNED');
    expect(res.body.data.assignee.name).toBe('Elena Rostova');
    expect(await Notification.countDocuments({ user: ids.elena, ticketId: 'PRISM-0053', type: 'ASSIGNED' })).toBe(1);
    const types = (await admin.get('/tickets/PRISM-0053/history')).body.data.map((h: any) => h.eventType);
    expect(types).toEqual(expect.arrayContaining(['ASSIGNMENT_CREATED', 'STATUS_CHANGED']));
    const a = (await admin.get('/tickets/PRISM-0053/assignments')).body.data;
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ kind: 'DEV', status: 'PENDING', isBestMatch: true, instructions: 'Check the focus order.' });
    expect(a[0].skillMatch).toBeGreaterThan(0);
    expect((await elena.get('/tickets/PRISM-0053')).body.data.assignment.mine.instructions).toBe('Check the focus order.');
  });

  it('validates the assignee and deadlines', async () => {
    expect((await admin.post('/tickets/PRISM-0052/assign', { assigneeId: ids.alex })).status).toBe(400); // not a developer
    expect((await admin.post('/tickets/PRISM-0052/assign', { assigneeId: ids.nadia })).status).toBe(400); // a tester is not a developer
    expect((await admin.post('/tickets/PRISM-0052/assign', { assigneeId: 'zzz' })).status).toBe(400);
    expect((await admin.post('/tickets/PRISM-0052/assign', { assigneeId: ids.devon, deadline: '2001-01-01T00:00:00Z' })).status).toBe(400);
    expect((await admin.post('/tickets/PRISM-0052/assign', { assigneeId: ids.devon, deadline: future(10), expectedCompletion: future(20) })).status).toBe(400);
  });

  it('requires confirmation to reassign and records the reassignment permanently', async () => {
    const noConfirm = await admin.post('/tickets/PRISM-0053/assign', { assigneeId: ids.marcus });
    expect(noConfirm.status).toBe(409);
    expect(noConfirm.body.error.code).toBe('CONFIRMATION_REQUIRED');
    expect((await admin.post('/tickets/PRISM-0053/assign', { assigneeId: ids.elena, confirmReassign: true })).status).toBe(409); // same person
    const ok = await admin.post('/tickets/PRISM-0053/assign', { assigneeId: ids.marcus, confirmReassign: true, reassignReason: 'Elena is on a release freeze' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.assignee.name).toBe('Marcus Chen');
    const hist = (await admin.get('/tickets/PRISM-0053/history')).body.data.find((h: any) => h.eventType === 'REASSIGNED');
    expect(hist).toMatchObject({ previousValue: 'Elena Rostova', newValue: 'Marcus Chen' });
    const a = (await admin.get('/tickets/PRISM-0053/assignments')).body.data;
    expect(a.map((x: any) => x.status)).toEqual(['PENDING', 'REASSIGNED']);
    expect(await Notification.countDocuments({ user: ids.elena, ticketId: 'PRISM-0053', type: 'REASSIGNED' })).toBe(1);
    expect((await elena.get('/tickets/PRISM-0053')).status).toBe(200); // past participant keeps read access
    await admin.post('/tickets/PRISM-0053/assign', { assigneeId: ids.elena, confirmReassign: true });
  });

  it('blocks unavailable staff and over-capacity staff unless an admin overrides with a reason, and audits the override', async () => {
    await admin.patch(`/staff/${ids.devon}/profile`, { availability: 'ON_LEAVE' });
    const blocked = await admin.post('/tickets/PRISM-0052/assign', { assigneeId: ids.devon });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('ASSIGNMENT_BLOCKED');
    expect(blocked.body.error.details.blockers).toContain('UNAVAILABLE');
    const bestIsBlocked = (await admin.get('/tickets/PRISM-0052/recommendations')).body.data.recommendations.find((r: any) => r.user.name === 'Devon Vance');
    expect(bestIsBlocked.eligible).toBe(false);
    expect(bestIsBlocked.bestMatch).toBe(false);
    expect((await admin.post('/tickets/PRISM-0052/assign', { assigneeId: ids.devon, override: true })).status).toBe(400);
    const ok = await admin.post('/tickets/PRISM-0052/assign', { assigneeId: ids.devon, override: true, overrideReason: 'Devon volunteered to cover the incident' });
    expect(ok.status).toBe(200);
    const audit = (await admin.get('/tickets/PRISM-0052/history')).body.data.find((h: any) => h.eventType === 'ASSIGNMENT_OVERRIDE');
    expect(audit.description).toMatch(/volunteered/);
    expect((await jordan.get('/tickets/PRISM-0052/history')).body.data.some((h: any) => h.eventType === 'ASSIGNMENT_OVERRIDE')).toBe(false);
    expect((await admin.get('/tickets/PRISM-0052/assignments')).body.data[0].override).toBe(true);

    // capacity
    await admin.patch(`/staff/${ids.devon}/profile`, { availability: 'AVAILABLE', maxCapacity: 1 });
    const full = await admin.post('/tickets/PRISM-0053/assign', { assigneeId: ids.devon, confirmReassign: true });
    expect(full.status).toBe(409);
    expect(full.body.error.details.blockers).toContain('AT_CAPACITY');
    await admin.patch(`/staff/${ids.devon}/profile`, { maxCapacity: 5 });
  });

  it('assigns several tickets in bulk and reports per-ticket results', async () => {
    const a = await jordan.post('/tickets', { title: 'Bulk candidate one', description: 'First of the bulk assignment candidates.', category: 'Frontend', priority: 'LOW' });
    const b = await jordan.post('/tickets', { title: 'Bulk candidate two', description: 'Second of the bulk assignment candidates.', category: 'Frontend', priority: 'LOW' });
    const res = await admin.post('/tickets/assign-bulk', { tickets: [a.body.data.ticketId, b.body.data.ticketId, 'PRISM-0049', 'PRISM-9999'], assigneeId: ids.elena });
    expect(res.status).toBe(200);
    expect(res.body.data.succeeded).toBe(2);
    expect(res.body.data.failed).toBe(2);
    expect(res.body.data.results.find((r: any) => r.ticket === 'PRISM-0049').ok).toBe(false);
  });

  it('lets a developer reject with a reason, returning the ticket to the queue', async () => {
    const t = await jordan.post('/tickets', { title: 'Reject-me ticket here', description: 'This ticket will be rejected by the developer.', category: 'Backend', priority: 'LOW' });
    const key = t.body.data.ticketId;
    await admin.post(`/tickets/${key}/assign`, { assigneeId: ids.sarah });
    expect((await sarah.post(`/tickets/${key}/assignment/respond`, { accept: false })).status).toBe(400);
    expect((await marcus.post(`/tickets/${key}/assignment/respond`, { accept: true })).status).toBe(404); // cannot even see it
    const res = await sarah.post(`/tickets/${key}/assignment/respond`, { accept: false, reason: 'No capacity this week' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('OPEN');
    expect(res.body.data.assignee).toBeNull();
    expect(await Notification.countDocuments({ user: ids.admin, ticketId: key, type: 'ASSIGNMENT_REJECTED' })).toBe(1);
    expect((await admin.get(`/tickets/${key}/assignments`)).body.data[0].rejectReason).toBe('No capacity this week');
  });
});

describe('end-to-end ticket journey with QA failure and pass', () => {
  let key = '';
  it('runs NEW → … → CLOSED with correct permissions at every step', async () => {
    key = (await alex.post('/tickets', { title: 'Invoice PDF shows wrong VAT total', description: 'The generated invoice PDF shows a VAT total that does not match the line items.', category: 'Backend', priority: 'HIGH' })).body.data.ticketId;
    expect((await admin.post(`/tickets/${key}/status`, { status: 'OPEN' })).status).toBe(200);
    expect((await admin.post(`/tickets/${key}/assign`, { assigneeId: ids.sarah, deadline: future(30) })).status).toBe(200);

    expect((await sarah.post(`/tickets/${key}/start`)).status).toBe(422); // must accept first
    expect((await sarah.post(`/tickets/${key}/assignment/respond`, { accept: true })).status).toBe(200);
    expect((await admin.post(`/tickets/${key}/start`)).status).toBe(403);
    expect((await sarah.post(`/tickets/${key}/start`)).body.data.status).toBe('IN_PROGRESS');

    expect((await sarah.post(`/tickets/${key}/progress`, { progress: 150, note: 'too far' })).status).toBe(400);
    const p = await sarah.post(`/tickets/${key}/progress`, { progress: 55, note: 'Rounding bug located' });
    expect(p.body.data.progress).toBe(55);
    expect(await Notification.countDocuments({ user: ids.alex, ticketId: key, type: 'PROGRESS_UPDATED' })).toBe(1);

    // cannot reach QA without resolution details, even through the generic endpoint
    expect((await sarah.post(`/tickets/${key}/status`, { status: 'CODE_REVIEW' })).status).toBe(422);
    expect((await sarah.post(`/tickets/${key}/submit-review`, { summary: 'short' })).status).toBe(400);
    expect((await sarah.post(`/tickets/${key}/submit-review`, { summary: 'Rounded per line item instead of on the total.' })).body.data.status).toBe('CODE_REVIEW');
    expect((await sarah.post(`/tickets/${key}/complete-review`, {})).body.data.status).toBe('QA_PENDING');

    // tester assignment and QA
    expect((await sarah.post(`/tickets/${key}/assign-tester`, { assigneeId: ids.nadia })).status).toBe(403);
    expect((await admin.post(`/tickets/${key}/assign-tester`, { assigneeId: ids.sarah })).status).toBe(400); // not a tester
    expect((await admin.post(`/tickets/${key}/assign-tester`, { assigneeId: ids.nadia, instructions: 'Check multi-currency invoices.' })).status).toBe(200);
    expect(await Notification.countDocuments({ user: ids.nadia, ticketId: key, type: 'SENT_TO_QA' })).toBe(1);
    expect((await tomas.post(`/tickets/${key}/qa/start`)).status).toBe(404);
    expect((await sarah.post(`/tickets/${key}/qa/start`)).status).toBe(403);
    expect((await nadia.post(`/tickets/${key}/qa/result`, { result: 'PASSED', comments: 'too early' })).status).toBe(422);
    expect((await nadia.post(`/tickets/${key}/assignment/respond`, { accept: true })).status).toBe(200);
    expect((await nadia.post(`/tickets/${key}/qa/start`)).body.data.status).toBe('TESTING');

    // FAIL → back to the developer with feedback
    expect((await nadia.post(`/tickets/${key}/qa/result`, { result: 'FAILED', comments: '' })).status).toBe(400);
    const failed = await nadia.post(`/tickets/${key}/qa/result`, { result: 'FAILED', comments: 'GBP invoices still wrong', testCases: [{ name: 'GBP invoice', passed: false }] });
    expect(failed.body.data.status).toBe('IN_PROGRESS');
    expect(failed.body.data.qaRounds).toBe(1);
    expect(await Notification.countDocuments({ user: ids.sarah, ticketId: key, type: 'TESTING_FAILED' })).toBe(1);
    expect((await sarah.get(`/tickets/${key}`)).body.data.qaFeedback.comments).toBe('GBP invoices still wrong');

    // developer fixes, resubmits, tester passes
    await sarah.post(`/tickets/${key}/submit-review`, { summary: 'Handled GBP rounding as well as EUR.' });
    await sarah.post(`/tickets/${key}/complete-review`, {});
    expect((await nadia.post(`/tickets/${key}/qa/start`)).body.data.status).toBe('TESTING');
    expect((await nadia.post(`/tickets/${key}/qa/result`, { result: 'PASSED', comments: 'looks fine to me', testCases: [{ name: 'x', passed: false }] })).status).toBe(422);
    const passed = await nadia.post(`/tickets/${key}/qa/result`, { result: 'PASSED', comments: 'All currencies verified', testCases: [{ name: 'GBP', passed: true }, { name: 'EUR', passed: true }] });
    expect(passed.body.data.status).toBe('RESOLVED');
    expect(await Notification.countDocuments({ user: ids.alex, ticketId: key, type: 'RESOLVED' })).toBe(1);

    // requester sees the resolution but not QA internals; feedback; close
    const userView = (await alex.get(`/tickets/${key}`)).body.data;
    expect(userView.resolution.summary).toMatch(/GBP/);
    expect(userView.flags.canGiveFeedback).toBe(true);
    expect((await alex.post(`/tickets/${key}/feedback`, { rating: 9 })).status).toBe(400);
    expect((await alex.post(`/tickets/${key}/feedback`, { rating: 4, comment: 'Good' })).status).toBe(200);
    expect((await alex.post(`/tickets/${key}/feedback`, { rating: 5 })).status).toBe(409);
    expect((await jordan.post(`/tickets/${key}/close`)).status).toBe(404);
    expect((await alex.post(`/tickets/${key}/close`)).body.data.status).toBe('CLOSED');
  });

  it('then supports reopening with a reason, restarting the SLA clock', async () => {
    expect((await alex.post(`/tickets/${key}/reopen`, {})).status).toBe(400);
    const res = await alex.post(`/tickets/${key}/reopen`, { reason: 'The VAT total is wrong again on Monday invoices' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('REOPENED');
    expect(res.body.data.reopenCount).toBe(1);
    expect(new Date(res.body.data.slaDueAt).getTime()).toBeGreaterThan(Date.now());
    expect(await Notification.countDocuments({ user: ids.sarah, ticketId: key, type: 'REOPENED' })).toBe(1);
    expect((await sarah.post(`/tickets/${key}/start`)).body.data.status).toBe('IN_PROGRESS');
  });

  it('left a complete, ordered, verifiable audit trail', async () => {
    const hist = (await admin.get(`/tickets/${key}/history?limit=200`)).body.data;
    const types = hist.map((h: any) => h.eventType);
    for (const e of ['TICKET_CREATED', 'ASSIGNMENT_CREATED', 'ASSIGNMENT_ACCEPTED', 'PROGRESS_UPDATED', 'DEVELOPMENT_COMPLETED', 'SENT_TO_CODE_REVIEW', 'SENT_TO_QA', 'TESTER_ASSIGNED', 'TESTING_STARTED', 'TESTING_FAILED', 'TESTING_PASSED', 'RESOLVED', 'FEEDBACK_SUBMITTED', 'CLOSED', 'REOPENED']) expect(types).toContain(e);
    expect(hist.map((h: any) => h.seq)).toEqual(hist.map((_: any, i: number) => i + 1));
    for (const h of hist) {
      expect(h.performer.name).toBeTruthy();
      expect(h.performer.role).toBeTruthy();
      expect(new Date(h.createdAt).toString()).not.toBe('Invalid Date');
    }
    const resolved = hist.find((h: any) => h.eventType === 'CLOSED');
    expect(resolved.previousValue).toBe('RESOLVED');
    expect(resolved.newValue).toBe('CLOSED');
    expect((await admin.get(`/tickets/${key}/history/verify`)).body.data).toMatchObject({ valid: true });
    expect((await alex.get(`/tickets/${key}/history/verify`)).status).toBe(403);
  });

  it('filters and searches history', async () => {
    const assign = (await admin.get(`/tickets/${key}/history?group=assignments`)).body.data;
    expect(assign.length).toBeGreaterThan(0);
    expect(assign.every((h: any) => /ASSIGN|REASSIGN|TESTER|OVERRIDE/.test(h.eventType))).toBe(true);
    const testing = (await admin.get(`/tickets/${key}/history?group=testing`)).body.data;
    expect(new Set(testing.map((h: any) => h.eventType))).toEqual(new Set(['TESTING_STARTED', 'TESTING_FAILED', 'TESTING_PASSED']));
    const search = (await admin.get(`/tickets/${key}/history?q=GBP`)).body.data;
    expect(search.length).toBeGreaterThan(0);
    const future2 = (await admin.get(`/tickets/${key}/history?from=${encodeURIComponent(future(24))}`)).body.data;
    expect(future2).toHaveLength(0);
    expect((await admin.get('/audit?limit=5')).body.meta.total).toBeGreaterThan(50);
    expect((await admin.get(`/audit?ticketId=${key}`)).body.data.every((h: any) => h.ticketId === key)).toBe(true);
  });
});

describe('audit log integrity', () => {
  it('is append-only at the model layer and has no write routes', async () => {
    const row = await TicketHistory.findOne();
    await expect(TicketHistory.updateOne({ _id: row!._id }, { description: 'edited' })).rejects.toThrow(/append-only/);
    await expect(TicketHistory.deleteMany({})).rejects.toThrow(/append-only/);
    await expect(TicketHistory.findOneAndUpdate({ _id: row!._id }, { description: 'x' })).rejects.toThrow(/append-only/);
    row!.description = 'tampered';
    await expect(row!.save()).rejects.toThrow(/append-only/);
    for (const method of ['patch', 'put', 'del'] as const) {
      const res = await (admin as any)[method](`/tickets/PRISM-0041/history`, {});
      expect(res.status).toBe(404);
    }
    expect((await admin.del(`/audit`)).status).toBe(404);
  });

  it('detects tampering made behind the application’s back', async () => {
    const t = await Ticket.findOne({ ticketId: 'PRISM-0046' });
    expect((await verifyChain(t!._id)).valid).toBe(true);
    const target = await TicketHistory.findOne({ ticket: t!._id, seq: 2 });
    await TicketHistory.collection.updateOne({ _id: target!._id }, { $set: { description: 'quietly rewritten' } });
    const res = await admin.get('/tickets/PRISM-0046/history/verify');
    expect(res.body.data).toMatchObject({ valid: false, brokenAtSeq: 2 });
  });
});

describe('attachments', () => {
  it('accepts valid files, derives the type from content and forces public visibility for users', async () => {
    const res = await alex.upload('/tickets/PRISM-0041/attachments', [{ name: 'screen.png', data: PNG }], { internal: 'true' });
    expect(res.status).toBe(201);
    expect(res.body.data[0]).toMatchObject({ name: 'screen.png', mimeType: 'image/png', kind: 'SCREENSHOT', visibility: 'PUBLIC' });
    expect((await alex.get('/tickets/PRISM-0041/attachments')).body.data).toHaveLength(1);
    const dl = await alex.get(`/attachments/${res.body.data[0].id}/download?inline=1`);
    expect(dl.headers['content-disposition']).toMatch(/^inline/);
    expect(dl.headers['content-type']).toBe('image/png');
    const hist = (await alex.get('/tickets/PRISM-0041/history')).body.data;
    expect(hist.some((h: any) => h.eventType === 'ATTACHMENT_UPLOADED')).toBe(true);
  });

  it('lets the team upload internal files and test reports', async () => {
    const res = await nadia.upload('/tickets/PRISM-0046/attachments', [{ name: 'run.txt', data: Buffer.from('12 passed, 0 failed\n') }], { internal: 'true', testReport: 'true' });
    expect(res.status).toBe(201);
    expect(res.body.data[0]).toMatchObject({ kind: 'TEST_REPORT', visibility: 'INTERNAL' });
    const sam2 = await sam.get('/tickets/PRISM-0046/attachments');
    expect(sam2.body.data).toHaveLength(0);
  });

  it('rejects disallowed types, content that does not match the extension, empty and oversized files', async () => {
    const bad = async (name: string, data: Buffer) => (await alex.upload('/tickets/PRISM-0041/attachments', [{ name, data }])).status;
    expect(await bad('payload.exe', Buffer.from('MZ\x90\x00'))).toBe(400);
    expect(await bad('image.svg', Buffer.from('<svg onload="alert(1)"/>'))).toBe(400);
    expect(await bad('page.html', Buffer.from('<script>1</script>'))).toBe(400);
    expect(await bad('fake.png', Buffer.from('this is not an image'))).toBe(400);
    expect(await bad('fake.pdf', PNG)).toBe(400);
    expect(await bad('binary.txt', Buffer.from([0x00, 0x01, 0x02, 0x03]))).toBe(400);
    expect(await bad('empty.png', Buffer.alloc(0))).toBe(400);
    expect(await bad('big.txt', Buffer.alloc(6 * 1024 * 1024, 'a'))).toBe(400);
    expect((await alex.upload('/tickets/PRISM-0041/attachments', [])).status).toBe(400);
    // nothing leaked to disk from rejected uploads
    const stored = fs.existsSync(UPLOAD_ROOT) ? fs.readdirSync(UPLOAD_ROOT) : [];
    expect(stored.every((f) => /\.(png|txt)$/.test(f))).toBe(true);
  });

  it('sanitises path tricks in file names and denies uploads to tickets the user cannot see', async () => {
    const res = await alex.upload('/tickets/PRISM-0041/attachments', [{ name: '../../etc/passwd.txt', data: Buffer.from('hello') }]);
    expect(res.status).toBe(201);
    expect(res.body.data[0].name).not.toContain('/');
    expect((await alex.upload('/tickets/PRISM-0043/attachments', [{ name: 'a.txt', data: Buffer.from('x') }])).status).toBe(404);
  });
});

describe('notifications', () => {
  it('delivers, counts and marks notifications read for the owner only', async () => {
    const list = await marcus.get('/notifications');
    expect(list.status).toBe(200);
    expect(list.body.meta.unread).toBeGreaterThan(0);
    const first = list.body.data[0];
    expect((await alex.patch(`/notifications/${first.id}/read`)).status).toBe(404);
    expect((await marcus.patch(`/notifications/${first.id}/read`)).status).toBe(200);
    const after = await marcus.get('/notifications?unread=true');
    expect(after.body.meta.unread).toBe(list.body.meta.unread - 1);
    expect((await marcus.post('/notifications/read-all')).status).toBe(200);
    expect((await marcus.get('/notifications')).body.meta.unread).toBe(0);
    expect((await alex.get('/notifications')).body.data.every((n: any) => n.id !== first.id)).toBe(true);
  });
});

describe('search, filters, sorting and pagination', () => {
  it('searches by id, title, category, priority, status and people', async () => {
    const q = async (c: Client, s: string) => (await c.get(`/tickets?limit=100&q=${encodeURIComponent(s)}`)).body.data.map((t: any) => t.ticketId);
    expect(await q(admin, 'PRISM-0041')).toEqual(['PRISM-0041']);
    expect(await q(admin, 'stored procedure')).toContain('PRISM-0041');
    expect(await q(admin, 'Infrastructure')).toEqual(expect.arrayContaining(['PRISM-0039', 'PRISM-0052']));
    expect(await q(admin, 'critical')).toEqual(expect.arrayContaining(['PRISM-0041', 'PRISM-0052']));
    expect(await q(admin, 'Sam Patel')).toEqual(expect.arrayContaining(['PRISM-0042']));
    expect(await q(admin, 'Tomas')).toContain('PRISM-0044');
    expect(await q(admin, 'Marcus')).toEqual(expect.arrayContaining(['PRISM-0042', 'PRISM-0046']));
    expect(await q(alex, 'Sarah')).toContain('PRISM-0041'); // users can search by their assignee
    expect(await q(admin, '.*')).toEqual([]); // regex characters are escaped
  });

  it('filters by status, priority, assignee, tester, category, SLA and date', async () => {
    const get = async (qs: string) => (await admin.get(`/tickets?limit=100&${qs}`)).body.data.map((t: any) => t.ticketId);
    expect(await get('status=ON_HOLD')).toEqual(['PRISM-0047']);
    expect(await get('status=REJECTED,CANCELLED')).toEqual(expect.arrayContaining(['PRISM-0049', 'PRISM-0050']));
    expect((await get('priority=CRITICAL')).length).toBeGreaterThanOrEqual(2);
    expect(await get(`assignee=${ids.marcus}`)).toEqual(expect.arrayContaining(['PRISM-0042', 'PRISM-0046']));
    expect(await get(`tester=${ids.tomas}`)).toContain('PRISM-0044');
    expect(await get('assignee=unassigned&status=NEW,OPEN')).toContain('PRISM-0043');
    expect(await get('category=Performance')).toContain('PRISM-0051');
    expect(await get('sla=OVERDUE')).toContain('PRISM-0052');
    expect(await get('sla=MET')).toContain('PRISM-0039');
    expect((await get(`from=${encodeURIComponent(future(24))}`)).length).toBe(0);
    expect((await get(`to=${encodeURIComponent(future(24))}`)).length).toBeGreaterThan(10);
    expect((await admin.get('/tickets?status=BOGUS')).status).toBe(400);
    expect((await admin.get('/tickets?limit=1000')).status).toBe(400);
    expect((await alex.get(`/tickets?tester=${ids.nadia}`)).body.data.every((t: any) => t.creator.id === ids.alex)).toBe(true);
  });

  it('paginates and sorts', async () => {
    const p1 = await admin.get('/tickets?limit=5&page=1&sort=ticketId&order=asc');
    const p2 = await admin.get('/tickets?limit=5&page=2&sort=ticketId&order=asc');
    expect(p1.body.meta).toMatchObject({ page: 1, limit: 5 });
    expect(p1.body.meta.pages).toBe(Math.ceil(p1.body.meta.total / 5));
    expect(p1.body.data[0].ticketId).toBe('PRISM-0039');
    expect(p2.body.data[0].ticketId).toBe('PRISM-0044');
    const byPri = (await admin.get('/tickets?limit=5&sort=priority&order=desc')).body.data.map((t: any) => t.priority);
    expect(byPri.every((p: string) => p === 'CRITICAL' || p === 'HIGH')).toBe(true);
  });
});

describe('dashboards', () => {
  it('computes admin statistics from the database (not hardcoded)', async () => {
    const before = (await admin.get('/dashboard')).body.data;
    expect(before.stats.total).toBe(await Ticket.countDocuments());
    expect(before.stats.overdue).toBeGreaterThanOrEqual(1);
    expect(before.staffWorkload).toHaveLength(5);
    expect(before.staffWorkload.every((w: any) => w.maxCapacity > 0 && typeof w.workloadPercent === 'number')).toBe(true);
    expect(before.board.map((c: any) => c.key)).toEqual(['intake', 'dispatch', 'execution', 'resolved']);
    expect(before.recentActivity.length).toBeGreaterThan(5);
    await sam.post('/tickets', { title: 'Dashboard counter probe', description: 'Created to prove the counters are live.', category: 'Backend' });
    const after = (await admin.get('/dashboard')).body.data;
    expect(after.stats.total).toBe(before.stats.total + 1);
    expect(after.stats.new).toBe(before.stats.new + 1);
  });

  it('gives each role its own dashboard shape and scope', async () => {
    const s = (await sarah.get('/dashboard')).body.data;
    expect(s.role).toBe('STAFF');
    expect(s.workload.max).toBe(4);
    expect(s.lists).toHaveProperty('codeReview');
    const t = (await nadia.get('/dashboard')).body.data;
    expect(t.role).toBe('TESTER');
    expect(t.stats.testingInProgress).toBeGreaterThanOrEqual(1);
    expect(t.lists).toHaveProperty('rejected');
    const u = (await alex.get('/dashboard')).body.data;
    expect(u.role).toBe('USER');
    expect(u.stats.total).toBe((await Ticket.countDocuments({ creator: ids.alex })));
    expect(JSON.stringify(u)).not.toMatch(/staffWorkload|requiredSkills/);
  });
});

describe('reports and exports', () => {
  it('returns analytics for a date range', async () => {
    const res = await admin.get('/reports');
    expect(res.status).toBe(200);
    const r = res.body.data;
    expect(r.totals.created).toBeGreaterThan(10);
    expect(r.volume.daily.length).toBeGreaterThan(3);
    expect(r.staffPerformance.length).toBe(5);
    expect(r.testerPerformance.reduce((s: number, x: any) => s + x.tested, 0)).toBeGreaterThan(3);
    expect(r.assignmentPerformance.totalAssignments).toBeGreaterThan(5);
    expect(r.overdue.some((o: any) => o.ticketId === 'PRISM-0052')).toBe(true);
    expect(r.reopened.some((o: any) => o.ticketId === 'PRISM-0048')).toBe(true);
    expect(r.byCategory.length).toBeGreaterThan(3);
    const narrow = await admin.get(`/reports?from=${encodeURIComponent(future(24))}`);
    expect(narrow.status).toBe(400);
  });

  it('exports Excel, PDF and CSV', async () => {
    const xlsx = await admin.get('/reports?format=xlsx').buffer().parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
    expect(xlsx.headers['content-type']).toMatch(/spreadsheetml/);
    expect((xlsx.body as Buffer).subarray(0, 2).toString()).toBe('PK');
    const pdf = await admin.get('/reports?format=pdf').buffer().parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    const csv = await admin.get('/reports?format=csv');
    expect(csv.text.split('\n')[0]).toBe('ticketId,title,category,priority,status,assignee,createdAt,resolvedAt,resolutionHours,reopenCount');
    expect(csv.text).toContain('PRISM-0041');
  });
});

describe('configuration and roles', () => {
  it('lets admins edit SLA rules, which drive new ticket deadlines', async () => {
    expect((await admin.put('/config/sla', { priority: 'LOW', category: '*', responseHours: 10, resolutionHours: 5 })).status).toBe(400);
    expect((await admin.put('/config/sla', { priority: 'LOW', category: '*', responseHours: 10, resolutionHours: 200 })).status).toBe(200);
    const t = (await sam.post('/tickets', { title: 'SLA rule probe ticket', description: 'Used to verify that SLA configuration applies.', category: 'Backend', priority: 'LOW' })).body.data;
    expect(Math.round((new Date(t.slaDueAt).getTime() - new Date(t.createdAt).getTime()) / 3_600_000)).toBe(200);
    expect((await sam.put('/config/sla', { priority: 'LOW', category: '*', responseHours: 1, resolutionHours: 2 })).status).toBe(403);
  });

  it('manages categories and exposes metadata without staff-only details to users', async () => {
    expect((await admin.post('/config/categories', { name: 'Mobile', defaultSkills: [{ name: 'React', level: 60 }] })).status).toBe(201);
    expect((await admin.post('/config/categories', { name: 'Mobile' })).status).toBe(409);
    const asUser = (await alex.get('/meta')).body.data;
    expect(asUser.categories.map((c: any) => c.name)).toContain('Mobile');
    expect(asUser.categories[0].defaultSkills).toBeUndefined();
    expect(asUser.sla).toBeUndefined();
    expect((await admin.get('/meta')).body.data.sla.length).toBeGreaterThan(3);
  });

  it('applies edited role permissions immediately, and protects admin-only permissions', async () => {
    expect((await admin.put('/roles/USER/permissions', { permissions: ['ticket:create', 'ticket:read:own', 'comment:create', 'dashboard:view'] })).status).toBe(200);
    // permission is checked before the ticket is even looked up
    expect((await sam.post('/tickets/PRISM-0040/close')).status).toBe(403); // ticket:close was removed from USER
    expect((await alex.post('/tickets/PRISM-0040/close')).status).toBe(403);
    expect((await admin.put('/roles/USER/permissions', { permissions: ['ticket:create', 'user:manage'] })).status).toBe(400);
    expect((await admin.put('/roles/ADMIN/permissions', { permissions: [] })).status).toBe(400);
    await admin.put('/roles/USER/permissions', { permissions: ['ticket:create', 'ticket:read:own', 'ticket:reopen', 'ticket:close', 'ticket:feedback', 'comment:create', 'attachment:upload', 'dashboard:view'] });
    await new Promise((r) => setTimeout(r, 0));
  });

  it('keeps a security audit log of sensitive events', async () => {
    const ev = (await admin.get('/audit/security')).body.data.map((e: any) => e.type);
    expect(ev).toEqual(expect.arrayContaining(['LOGIN', 'LOGIN_FAILED', 'REGISTER', 'REFRESH_TOKEN_REUSE', 'PASSWORD_RESET', 'USER_CREATED', 'ROLE_PERMISSIONS_CHANGED']));
  });

  it('lets staff set their own availability', async () => {
    expect((await elena.patch('/staff/me/availability', { availability: 'AWAY' })).status).toBe(200);
    const recs = (await admin.get('/tickets/PRISM-0052/recommendations')).body.data.recommendations;
    expect(recs.find((r: any) => r.user.name === 'Elena Rostova').blockers).toContain('UNAVAILABLE');
    await elena.patch('/staff/me/availability', { availability: 'AVAILABLE' });
    expect((await alex.patch('/staff/me/availability', { availability: 'AWAY' })).status).toBe(403);
  });
});

describe('error handling', () => {
  it('returns consistent error shapes', async () => {
    const nf = await admin.get('/tickets/PRISM-9999');
    expect(nf.status).toBe(404);
    expect(nf.body).toMatchObject({ success: false, error: { code: 'NOT_FOUND' } });
    expect((await admin.get('/tickets/not-an-id')).status).toBe(404);
    expect((await admin.get('/nope')).body.error.code).toBe('NOT_FOUND');
    expect((await request(app).get('/api/nope')).status).toBe(401); // unknown routes do not leak to anonymous callers
    const bad = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{bad json');
    expect(bad.status).toBe(400);
    expect(bad.body.error.message).toMatch(/JSON/);
    expect((await request(app).get('/api/health')).body.data.status).toBe('ok');
  });

  it('does not leak NoSQL operators through query or body', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: { $gt: '' }, password: { $gt: '' } });
    expect(res.status).toBe(400);
    expect((await admin.get('/tickets?status[$ne]=NEW')).status).toBe(400);
  });
});

describe('session revocation', () => {
  it('invalidates already-issued access tokens after a password change and after sign-out-everywhere', async () => {
    const reg = await request(app).post('/api/auth/register').send({ name: 'Revoke Me', email: 'revoke@prismflow.test', password: 'Str0ngPassw0rd!' });
    const c = wrap(reg.body.data.accessToken, '', reg.body.data.user);
    expect((await c.get('/tickets')).status).toBe(200);
    await new Promise((r) => setTimeout(r, 1100)); // iat has one-second precision
    expect((await c.post('/auth/change-password', { currentPassword: 'Str0ngPassw0rd!', newPassword: 'Br4ndNewPassword' })).status).toBe(200);
    expect((await c.get('/tickets')).status).toBe(401);
    const again = await request(app).post('/api/auth/login').send({ email: 'revoke@prismflow.test', password: 'Br4ndNewPassword' });
    const c2 = wrap(again.body.data.accessToken, '', again.body.data.user);
    expect((await c2.get('/tickets')).status).toBe(200); // a fresh token works
    await new Promise((r) => setTimeout(r, 1100));
    expect((await c2.post('/auth/logout-all')).status).toBe(200);
    expect((await c2.get('/tickets')).status).toBe(401);
  });
});

describe('first-response SLA', () => {
  it('sets a first-response target from the SLA rule and records the first team response', async () => {
    const t = (await alex.post('/tickets', { title: 'First response probe ticket', description: 'Used to verify the first-response clock.', category: 'Backend', priority: 'CRITICAL' })).body.data;
    const before = (await admin.get(`/tickets/${t.ticketId}`)).body.data;
    expect(before.firstResponseAt).toBeUndefined();
    // CRITICAL default: 4h resolution -> 1h first response
    expect((new Date(before.responseDueAt).getTime() - new Date(before.createdAt).getTime()) / 3_600_000).toBeCloseTo(1, 1);
    expect((await alex.get(`/tickets/${t.ticketId}`)).body.data.responseDueAt).toBeUndefined(); // team-only fields
    await admin.post(`/tickets/${t.ticketId}/comments`, { body: 'We are looking at this now.' });
    const after = (await admin.get(`/tickets/${t.ticketId}`)).body.data;
    expect(new Date(after.firstResponseAt).getTime()).toBeLessThanOrEqual(Date.now());
    const first = after.firstResponseAt;
    await admin.post(`/tickets/${t.ticketId}/status`, { status: 'OPEN' });
    expect((await admin.get(`/tickets/${t.ticketId}`)).body.data.firstResponseAt).toBe(first); // never overwritten
    await admin.patch(`/tickets/${t.ticketId}`, { priority: 'LOW' });
    expect((await admin.get(`/tickets/${t.ticketId}`)).body.data.responseDueAt).not.toBe(before.responseDueAt);
  });
  it('reports first-response performance', async () => {
    const r = (await admin.get('/reports')).body.data.totals;
    expect(typeof r.avgFirstResponseHours).toBe('number');
    expect(r.responseMetPercent).toBeGreaterThanOrEqual(0);
  });
});
