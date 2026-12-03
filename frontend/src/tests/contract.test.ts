// @vitest-environment node
/**
 * Contract test: drives the REAL frontend service layer (src/services/endpoints.ts) against a running
 * backend seeded with `npm run seed`. If a button's API call drifts from the server, this fails.
 * Run via the repo script `scripts/verify-contract.sh`, or:
 *   VITE_API_URL=http://localhost:4010/api npm run test:contract
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { setAccessToken, toApiError } from '../services/api';
import { adminApi, authApi, dashboardApi, metaApi, notificationApi, reportApi, ticketApi } from '../services/endpoints';

const PW = 'PrismFlow#2026';
const as = async (email: string) => { setAccessToken(null); const r = await authApi.login({ email, password: PW }); setAccessToken(r.accessToken); return r.user; };
const fail = async (p: Promise<unknown>) => { try { await p; } catch (e) { return toApiError(e); } throw new Error('expected the request to fail'); };
const future = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

let ids: Record<string, string> = {};
beforeAll(async () => {
  for (const k of ['admin', 'sarah.jenkins', 'devon.vance', 'elena.rostova', 'marcus.chen', 'nadia.okafor', 'tomas.berg', 'alex.rivera', 'jordan.lee', 'sam.patel']) ids[k.split('.')[0]] = (await as(`${k}@prismflow.test`)).id;
});

describe('auth service', () => {
  it('logs in, loads the profile and enforces the portal', async () => {
    const u = await as('admin@prismflow.test');
    expect(u.role).toBe('ADMIN');
    expect(u.permissions).toContain('ticket:assign');
    expect((await authApi.me()).email).toBe('admin@prismflow.test');
    expect((await fail(authApi.login({ email: 'alex.rivera@prismflow.test', password: PW, portal: 'ADMIN' }))).status).toBe(403);
    expect((await fail(authApi.login({ email: 'alex.rivera@prismflow.test', password: 'nope-nope-nope' }))).status).toBe(401);
  });
  it('registers, resets and changes passwords', async () => {
    const reg = await authApi.register({ name: 'Contract Tester', email: `contract${Date.now()}@prismflow.test`, password: 'Str0ngPassw0rd!' });
    expect(reg.user.role).toBe('USER');
    const f = await authApi.forgot(reg.user.email);
    expect(f.devResetToken).toBeTruthy();
    expect((await authApi.reset(f.devResetToken!, 'An0therStrongPass')).message).toMatch(/updated/i);
    const again = await authApi.login({ email: reg.user.email, password: 'An0therStrongPass' });
    setAccessToken(again.accessToken);
    await new Promise((r) => setTimeout(r, 1100)); // JWT iat has one-second precision
    expect((await authApi.changePassword('An0therStrongPass', 'Th1rdStrongPass!')).message).toMatch(/changed/i);
    expect((await fail(authApi.me())).status).toBe(401);
  });
});

describe('admin services', () => {
  it('loads meta, dashboard, users, workload', async () => {
    await as('admin@prismflow.test');
    const meta = await metaApi.get();
    expect(meta.categories.length).toBeGreaterThan(5);
    expect(meta.priorities).toHaveLength(4);
    expect(meta.sla!.length).toBeGreaterThan(3);
    const d = await dashboardApi.get();
    expect(d.role).toBe('ADMIN');
    expect(d.stats.total).toBeGreaterThanOrEqual(15);
    expect(d.board).toHaveLength(4);
    const users = await adminApi.users({ role: 'STAFF', limit: 10 });
    expect(users.items.length).toBe(4);
    expect((await adminApi.workload('DEV')).length).toBe(4);
    expect((await adminApi.workload('TEST')).length).toBe(2);
  });
  it('creates and edits a user and profile', async () => {
    const created = await adminApi.createUser({ name: 'Contract Dev', email: `dev${Date.now()}@prismflow.test`, password: 'Str0ngPassw0rd!', role: 'STAFF', skills: [{ name: 'React', level: 60 }], maxCapacity: 3 });
    expect(created.profile?.maxCapacity).toBe(3);
    const up = await adminApi.updateProfile(created.id, { skills: [{ name: 'React', level: 80 }, { name: 'CSS', level: 50 }], maxCapacity: 5, availability: 'BUSY', specialties: ['Frontend'] });
    expect(up.profile?.skills).toHaveLength(2);
    expect(up.profile?.availability).toBe('BUSY');
    expect((await adminApi.updateUser(created.id, { title: 'Contractor', isActive: true })).title).toBe('Contractor');
  });
  it('manages categories, SLA rules, priorities and roles', async () => {
    const name = `Cat ${Date.now()}`;
    await adminApi.createCategory({ name, defaultSkills: [{ name: 'API', level: 40 }] });
    const cats = await adminApi.categories();
    const mine = cats.find((c) => c.name === name)!;
    await adminApi.updateCategory(mine._id, { description: 'edited', isActive: false });
    expect((await adminApi.categories()).find((c) => c._id === mine._id)!.isActive).toBe(false);
    await adminApi.upsertSla({ priority: 'HIGH', category: 'Backend', responseHours: 2, resolutionHours: 10 });
    const rule = (await metaApi.get()).sla!.find((s) => s.category === 'Backend' && s.priority === 'HIGH')!;
    await adminApi.deleteSla(rule._id);
    expect((await fail(adminApi.deleteSla((await metaApi.get()).sla!.find((s) => s.category === '*')!._id))).status).toBe(400);
    const roles = await adminApi.roles();
    expect(roles.roles.map((r) => r.name).sort()).toEqual(['ADMIN', 'STAFF', 'TESTER', 'USER']);
    expect(roles.permissions.length).toBeGreaterThan(15);
    const staff = roles.roles.find((r) => r.name === 'STAFF')!;
    await adminApi.setPermissions('STAFF', staff.permissions);
  });
  it('reads audit, security events and reports (JSON + exports)', async () => {
    expect((await adminApi.audit({ limit: 10 })).items.length).toBe(10);
    expect((await adminApi.audit({ group: 'testing', limit: 50 })).items.every((h) => h.eventType.startsWith('TESTING'))).toBe(true);
    expect((await adminApi.securityEvents()).items.length).toBeGreaterThan(0);
    const r = await reportApi.get({ from: new Date(Date.now() - 30 * 864e5).toISOString(), to: new Date().toISOString() });
    expect(r.totals.created).toBeGreaterThan(5);
    for (const fmt of ['xlsx', 'pdf', 'csv'] as const) {
      const blob = await reportApi.export(fmt, {});
      const size = (blob as unknown as { size?: number; byteLength?: number; length?: number }).size ?? (blob as unknown as ArrayBuffer).byteLength ?? (blob as unknown as { length: number }).length;
      expect(size, fmt).toBeGreaterThan(200);
    }
  });
});

describe('full ticket journey through the service layer', () => {
  let key = '';
  it('requester creates a ticket with an attachment', async () => {
    await as('alex.rivera@prismflow.test');
    const t = await ticketApi.create({ title: 'Contract journey: export fails', description: 'Exporting the monthly file fails with a timeout error.', category: 'Backend', priority: 'HIGH' });
    key = t.ticketId;
    expect(t.status).toBe('NEW');
    const files = await ticketApi.upload(key, [new File(['error log line 1\nerror log line 2\n'], 'log.txt', { type: 'text/plain' })]);
    expect(files[0].name).toBe('log.txt');
    expect((await ticketApi.attachments(key))).toHaveLength(1);
    expect((await ticketApi.download(files[0].id))).toBeTruthy();
    await ticketApi.addComment(key, { body: 'It started after Monday’s release.' });
    expect((await ticketApi.comments(key)).length).toBe(1);
    expect((await fail(ticketApi.notes(key))).status).toBe(403);
    const detail = await ticketApi.get(key);
    expect(detail.actions.map((a) => a.to)).toContain('CANCELLED');
    expect((await ticketApi.list({ q: 'Contract journey', limit: 5 })).items[0].ticketId).toBe(key);
    expect((await ticketApi.update(key, { title: 'Contract journey: export fails badly' })).title).toMatch(/badly/);
    expect((await dashboardApi.get()).role).toBe('USER');
  });
  it('admin reviews, edits, gets recommendations and assigns', async () => {
    await as('admin@prismflow.test');
    expect((await ticketApi.setStatus(key, 'OPEN')).status).toBe('OPEN');
    expect((await ticketApi.update(key, { priority: 'CRITICAL', category: 'Backend' })).priority).toBe('CRITICAL');
    const rec = await ticketApi.recommendations(key, 'DEV');
    expect(rec.recommendations[0].bestMatch).toBe(true);
    expect(rec.recommendations.every((r) => typeof r.skillMatch === 'number')).toBe(true);
    const t = await ticketApi.assign(key, { assigneeId: ids.sarah, instructions: 'Check the export queue first.', deadline: future(24), expectedCompletion: future(20) });
    expect(t.status).toBe('ASSIGNED');
    expect((await fail(ticketApi.assign(key, { assigneeId: ids.elena }))).code).toBe('CONFIRMATION_REQUIRED');
    expect((await ticketApi.assign(key, { assigneeId: ids.elena, confirmReassign: true, reassignReason: 'Frontend export dialog suspected' })).assignee?.name).toBe('Elena Rostova');
    await ticketApi.assign(key, { assigneeId: ids.sarah, confirmReassign: true });
    expect((await ticketApi.assignments(key)).length).toBe(3);
  });
  it('developer accepts, works, submits and passes review', async () => {
    await as('sarah.jenkins@prismflow.test');
    const d = await ticketApi.get(key);
    expect(d.pendingResponse).toBe(true);
    expect(d.assignment?.mine?.instructions).toBeUndefined(); // the last reassignment carried no instructions
    await ticketApi.respond(key, true);
    expect((await ticketApi.start(key)).status).toBe('IN_PROGRESS');
    expect((await ticketApi.progress(key, 50, 'Queue worker identified')).progress).toBe(50);
    await ticketApi.addNote(key, { body: 'Worker pool size is 1 in prod config.', kind: 'TECHNICAL' });
    expect((await ticketApi.notes(key)).length).toBe(1);
    await ticketApi.upload(key, [new File(['config diff\n'], 'diff.txt')], { internal: true });
    expect((await ticketApi.submitReview(key, 'Raised the worker pool and added a retry.', 'Config + retry wrapper')).status).toBe('CODE_REVIEW');
    expect((await dashboardApi.get()).role).toBe('STAFF');
  });
  it('admin assigns a tester; tester accepts and fails, then passes', async () => {
    await as('admin@prismflow.test');
    expect((await ticketApi.recommendations(key, 'TEST')).recommendations).toHaveLength(2);
    await ticketApi.assignTester(key, { assigneeId: ids.nadia, instructions: 'Use the 2 GB export.' });
    await as('sarah.jenkins@prismflow.test');
    expect((await ticketApi.completeReview(key, 'Reviewed')).status).toBe('QA_PENDING');
    await as('nadia.okafor@prismflow.test');
    await ticketApi.respond(key, true);
    expect((await ticketApi.qaStart(key)).status).toBe('TESTING');
    const failed = await ticketApi.qaResult(key, { result: 'FAILED', comments: 'Large export still times out', testCases: [{ name: '2 GB export', passed: false, notes: 'times out at 90s' }] });
    expect(failed.status).toBe('IN_PROGRESS');
    await ticketApi.upload(key, [new File(['fail report\n'], 'report.txt')], { internal: true, testReport: true });
    await as('sarah.jenkins@prismflow.test');
    await ticketApi.submitReview(key, 'Streamed the export instead of buffering it.');
    await ticketApi.completeReview(key);
    await as('nadia.okafor@prismflow.test');
    await ticketApi.qaStart(key);
    expect((await ticketApi.qaResult(key, { result: 'PASSED', comments: 'Large export completes in 40s', testCases: [{ name: '2 GB export', passed: true }] })).status).toBe('RESOLVED');
    expect((await dashboardApi.get()).role).toBe('TESTER');
  });
  it('requester gives feedback, closes, reopens', async () => {
    await as('alex.rivera@prismflow.test');
    const d = await ticketApi.get(key);
    expect(d.resolution?.summary).toMatch(/Streamed/);
    expect(d.flags.canGiveFeedback).toBe(true);
    expect((await ticketApi.feedback(key, 5, 'Great')).feedback?.rating).toBe(5);
    expect((await ticketApi.close(key)).status).toBe('CLOSED');
    expect((await ticketApi.reopen(key, 'It broke again on the weekend run')).status).toBe('REOPENED');
    await ticketApi.readComments(key);
  });
  it('history is complete and verifiable; hold/resume, send-back and bulk assign work', async () => {
    await as('admin@prismflow.test');
    const h = await ticketApi.history(key, { limit: 200 });
    const types = new Set(h.items.map((e) => e.eventType));
    for (const e of ['TICKET_CREATED', 'REASSIGNED', 'TESTING_FAILED', 'TESTING_PASSED', 'CLOSED', 'REOPENED', 'ATTACHMENT_UPLOADED']) expect(types.has(e), e).toBe(true);
    expect((await ticketApi.verifyHistory(key)).valid).toBe(true);
    // hold + resume
    await as('sarah.jenkins@prismflow.test');
    await ticketApi.start(key);
    await ticketApi.setStatus(key, 'ON_HOLD', 'Waiting for the vendor');
    expect((await ticketApi.get(key)).holdPreviousStatus).toBe('IN_PROGRESS');
    expect((await ticketApi.resume(key)).status).toBe('IN_PROGRESS');
    // send back from QA
    await ticketApi.submitReview(key, 'Second fix attempt for the weekend run.');
    await ticketApi.completeReview(key);
    await as('admin@prismflow.test');
    expect((await ticketApi.sendBack(key, 'Sent to QA by mistake')).status).toBe('IN_PROGRESS');
    // bulk
    await as('jordan.lee@prismflow.test');
    const a = await ticketApi.create({ title: 'Contract bulk A ticket', description: 'First bulk contract ticket for assignment.', category: 'Frontend', priority: 'LOW' });
    const b = await ticketApi.create({ title: 'Contract bulk B ticket', description: 'Second bulk contract ticket for assignment.', category: 'Frontend', priority: 'LOW' });
    await as('admin@prismflow.test');
    const r = await ticketApi.assignBulk({ tickets: [a.ticketId, b.ticketId], assigneeId: ids.elena });
    expect(r.succeeded).toBe(2);
    expect((await ticketApi.list({ assignee: ids.elena, status: ['ASSIGNED'], limit: 50 })).items.length).toBeGreaterThanOrEqual(2);
    expect((await ticketApi.list({ scope: 'unassigned', sort: 'priority' })).items.every((t) => !t.assignee)).toBe(true);
  });
  it('reject, cancel and reject-with-reason flows', async () => {
    await as('sam.patel@prismflow.test');
    const t = await ticketApi.create({ title: 'Contract reject flow ticket', description: 'Ticket used to exercise the rejection flow.', category: 'Backend', priority: 'LOW' });
    await as('admin@prismflow.test');
    await ticketApi.assign(t.ticketId, { assigneeId: ids.marcus });
    await as('marcus.chen@prismflow.test');
    expect((await ticketApi.respond(t.ticketId, false, 'Out of my area')).status).toBe('OPEN');
    await as('admin@prismflow.test');
    expect((await ticketApi.setStatus(t.ticketId, 'REJECTED', 'Duplicate of PRISM-0040')).status).toBe('REJECTED');
    await as('sam.patel@prismflow.test');
    const c = await ticketApi.create({ title: 'Contract cancel flow ticket', description: 'Ticket used to exercise the cancel flow.', category: 'Backend', priority: 'LOW' });
    expect((await ticketApi.setStatus(c.ticketId, 'CANCELLED', 'No longer needed')).status).toBe('CANCELLED');
  });
});

describe('notifications service', () => {
  it('lists, marks one and all read', async () => {
    await as('sarah.jenkins@prismflow.test');
    const page = await notificationApi.list({ limit: 5 });
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.meta.unread).toBeGreaterThan(0);
    await notificationApi.read(page.items[0].id);
    const after = await notificationApi.list({ unread: 'true' });
    expect(after.meta.unread).toBe(page.meta.unread! - 1);
    await notificationApi.readAll();
    expect((await notificationApi.list({})).meta.unread).toBe(0);
    await adminApi.setMyAvailability('BUSY');
    await adminApi.setMyAvailability('AVAILABLE');
  });
});
