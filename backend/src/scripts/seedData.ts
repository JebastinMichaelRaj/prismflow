import mongoose, { Types } from 'mongoose';
import { env } from '../config/env';
import { Assignment } from '../models/Assignment';
import { Attachment } from '../models/Attachment';
import { Comment, InternalNote } from '../models/Comment';
import { Category, Counter, PriorityLevel, SLAConfig } from '../models/Config';
import { Notification } from '../models/Notification';
import { PermissionModel, RoleModel } from '../models/Role';
import { RefreshToken } from '../models/RefreshToken';
import { SecurityEvent } from '../models/SecurityEvent';
import { StaffProfile } from '../models/StaffProfile';
import { Ticket } from '../models/Ticket';
import { TicketHistory } from '../models/TicketHistory';
import { User } from '../models/User';
import { Viewer } from '../services/access';
import { saveUploads } from '../services/attachmentService';
import { addComment, addNote } from '../services/communicationService';
import { bootstrapReferenceData } from '../services/bootstrap';
import { computeHash } from '../services/historyService';
import { hashPassword } from '../services/tokenService';
import * as svc from '../services/ticketService';

const H = 3_600_000;
const D = 24 * H;

export const DEMO_ACCOUNTS = [
  { key: 'admin', name: 'Morgan Hale', email: 'admin@prismflow.test', role: 'ADMIN', title: 'Service Desk Lead' },
  { key: 'sarah', name: 'Sarah Jenkins', email: 'sarah.jenkins@prismflow.test', role: 'STAFF', title: 'Sr. Backend & SQL Engineer' },
  { key: 'devon', name: 'Devon Vance', email: 'devon.vance@prismflow.test', role: 'STAFF', title: 'Lead Cloud Infrastructure' },
  { key: 'elena', name: 'Elena Rostova', email: 'elena.rostova@prismflow.test', role: 'STAFF', title: 'UI/UX & Frontend Architect' },
  { key: 'marcus', name: 'Marcus Chen', email: 'marcus.chen@prismflow.test', role: 'STAFF', title: 'Security & Auth Specialist' },
  { key: 'nadia', name: 'Nadia Okafor', email: 'nadia.okafor@prismflow.test', role: 'TESTER', title: 'QA Lead' },
  { key: 'tomas', name: 'Tomas Berg', email: 'tomas.berg@prismflow.test', role: 'TESTER', title: 'QA Automation Engineer' },
  { key: 'alex', name: 'Alex Rivera', email: 'alex.rivera@prismflow.test', role: 'USER', title: 'Finance Analyst', department: 'Finance Dept' },
  { key: 'jordan', name: 'Jordan Lee', email: 'jordan.lee@prismflow.test', role: 'USER', title: 'Operations Manager', department: 'Operations' },
  { key: 'sam', name: 'Sam Patel', email: 'sam.patel@prismflow.test', role: 'USER', title: 'HR Partner', department: 'People' },
] as const;

const PROFILES: Record<string, { skills: Array<[string, number]>; max: number; specialties: string[]; availability?: 'AVAILABLE' | 'BUSY'; headline: string }> = {
  sarah: { skills: [['Database/SQL', 95], ['Node.js', 85], ['API', 80], ['Performance', 80], ['Infrastructure', 60]], max: 4, specialties: ['Database/SQL', 'Backend', 'Performance'], headline: 'Query tuning, stored procedures and API design' },
  devon: { skills: [['Infrastructure', 95], ['Security', 70], ['API', 65], ['Node.js', 60], ['Performance', 70]], max: 5, specialties: ['Infrastructure'], availability: 'BUSY', headline: 'Cloud platform, clusters and deploy pipelines' },
  elena: { skills: [['React', 95], ['CSS', 90], ['Performance', 75], ['API', 55]], max: 4, specialties: ['Frontend'], headline: 'Design systems and accessible interfaces' },
  marcus: { skills: [['Security', 95], ['Auth', 95], ['API', 80], ['Node.js', 70], ['Infrastructure', 50]], max: 3, specialties: ['Security & Auth'], headline: 'OAuth, SSO and application security' },
  nadia: { skills: [['Security', 70], ['API', 85], ['React', 60], ['Database/SQL', 65], ['Performance', 60]], max: 5, specialties: ['Backend', 'Security & Auth'], headline: 'Test strategy and regression suites' },
  tomas: { skills: [['React', 85], ['CSS', 70], ['Node.js', 65], ['Infrastructure', 55], ['Performance', 75]], max: 5, specialties: ['Frontend', 'Performance'], headline: 'Automation, browser compatibility and load tests' },
};

type Key = (typeof DEMO_ACCOUNTS)[number]['key'];
type Ctx = Record<Key, { id: string; viewer: Viewer }>;

export async function wipeDatabase() {
  await Promise.all([
    Assignment, Attachment, Comment, InternalNote, Category, Counter, PriorityLevel, SLAConfig, Notification, PermissionModel, RoleModel,
    RefreshToken, SecurityEvent, StaffProfile, Ticket, User,
  ].map((m: any) => m.deleteMany({})));
  // history is append-only at the model layer; the seed resets it through the raw driver collection
  await TicketHistory.collection.deleteMany({});
}

const future = (hours: number) => new Date(Date.now() + hours * H);

/** Re-times a seeded ticket so reports and timelines look like real activity over several days.
 * SEED-ONLY: it rewrites timestamps through the raw driver and re-computes the hash chain so the
 * ticket's audit trail still verifies. The application itself can never do this. */
async function rebase(ticketId: Types.ObjectId, daysAgo: number, index: number, fast = false) {
  const t = await Ticket.findById(ticketId).lean();
  if (!t) return;
  const now = Date.now();
  const target = now - daysAgo * D - (index % 5) * 47 * 60_000 - 20 * 60_000;
  const hist = await TicketHistory.find({ ticket: ticketId }).sort({ seq: 1 }).lean();
  const span = Math.max(15 * 60_000, Math.min(now - target - 5 * 60_000, daysAgo * D * 0.85 || 90 * 60_000));
  // `fast` tickets were handled quickly (within SLA); the rest are spread out so they end near today
  const rawStep = hist.length > 1 ? span / (hist.length - 1) : 0;
  const step = fast ? Math.min(rawStep, 50 * 60_000) : rawStep;
  const at = (i: number) => new Date(target + Math.round(step * i));
  let prev = 'GENESIS';
  const times: Record<string, Date> = {};
  for (let i = 0; i < hist.length; i++) {
    const h = hist[i];
    const createdAt = at(i);
    const hash = computeHash(prev, {
      ticketId: h.ticketId, seq: h.seq, eventType: h.eventType, previousValue: h.previousValue, newValue: h.newValue,
      description: h.description, performer: h.performer ? String(h.performer) : '', performerRole: h.performerRole,
      attachment: h.attachment ? String(h.attachment) : '', createdAt,
    });
    await TicketHistory.collection.updateOne({ _id: h._id }, { $set: { createdAt, prevHash: prev, hash } });
    prev = hash;
    times[h.eventType] = createdAt; // last occurrence wins
  }
  const created = new Date(target);
  const shift = (d?: Date | null, ref = t.createdAt) => (d ? new Date(created.getTime() + (d.getTime() - ref.getTime())) : undefined);
  const set: Record<string, unknown> = {
    createdAt: created,
    updatedAt: hist.length ? at(hist.length - 1) : created,
    lastUpdateAt: hist.length ? at(hist.length - 1) : created,
    slaDueAt: shift(t.slaDueAt),
    ...(t.responseDueAt ? { responseDueAt: shift(t.responseDueAt) } : {}),
  };
  if (t.dueDate) set.dueDate = shift(t.dueDate);
  if (t.expectedCompletion) set.expectedCompletion = shift(t.expectedCompletion);
  if (t.resolvedAt) set.resolvedAt = times.RESOLVED ?? at(hist.length - 1);
  if (t.closedAt) set.closedAt = times.CLOSED ?? at(hist.length - 1);
  if (t.firstResponseAt) set.firstResponseAt = shift(t.firstResponseAt);
  if (t.resolution?.submittedAt) set['resolution.submittedAt'] = times.DEVELOPMENT_COMPLETED ?? created;
  if (t.qaFeedback?.at) set['qaFeedback.at'] = times.TESTING_PASSED ?? times.TESTING_FAILED ?? created;
  if (t.feedback?.at) set['feedback.at'] = at(hist.length - 1);
  await Ticket.collection.updateOne({ _id: ticketId }, { $set: set });

  // assignments follow their history events
  const assignEvents = hist.filter((h) => ['ASSIGNMENT_CREATED', 'REASSIGNED', 'TESTER_ASSIGNED'].includes(h.eventType)).map((h) => at(hist.indexOf(h)));
  const assignments = await Assignment.find({ ticket: ticketId }).sort({ createdAt: 1 }).lean();
  for (let i = 0; i < assignments.length; i++) {
    const created2 = assignEvents[i] ?? created;
    const a = assignments[i];
    await Assignment.collection.updateOne({ _id: a._id }, { $set: { createdAt: created2, updatedAt: created2, ...(a.respondedAt ? { respondedAt: new Date(created2.getTime() + 25 * 60_000) } : {}), ...(a.endedAt ? { endedAt: new Date(created2.getTime() + 2 * H) } : {}), ...(a.deadline ? { deadline: shift(a.deadline) } : {}), ...(a.expectedCompletion ? { expectedCompletion: shift(a.expectedCompletion) } : {}) } });
  }
  for (const model of [Comment, InternalNote] as any[]) {
    const rows = await model.find({ ticket: ticketId }).sort({ createdAt: 1 }).lean();
    for (let i = 0; i < rows.length; i++) {
      const when = new Date(Math.min(now - 60_000, target + Math.round(span * (0.3 + (0.6 * (i + 1)) / (rows.length + 1)))));
      await model.collection.updateOne({ _id: rows[i]._id }, { $set: { createdAt: when, updatedAt: when } });
    }
  }
}

export async function seedDatabase(opts: { reset?: boolean } = { reset: true }) {
  if (opts.reset !== false) await wipeDatabase();
  await bootstrapReferenceData();
  const passwordHash = await hashPassword(env.SEED_PASSWORD);

  const ctx = {} as Ctx;
  for (const a of DEMO_ACCOUNTS) {
    const u = await User.create({ name: a.name, email: a.email, role: a.role, title: a.title, department: (a as any).department, passwordHash });
    ctx[a.key] = { id: String(u._id), viewer: { id: String(u._id), role: a.role, name: a.name } };
    const p = PROFILES[a.key];
    if (p) {
      await StaffProfile.create({
        user: u._id, kind: a.role === 'STAFF' ? 'DEV' : 'TEST',
        skills: p.skills.map(([name, level]) => ({ name, level })), maxCapacity: p.max,
        specialties: p.specialties, availability: p.availability ?? 'AVAILABLE', headline: p.headline,
      });
    }
  }
  const { admin, sarah, devon, elena, marcus, nadia, tomas, alex, jordan, sam } = ctx;

  // the first seeded ticket is PRISM-0039 so the screenshot's ticket numbers line up
  await Counter.updateOne({ _id: 'ticket' }, { $set: { seq: 38 } }, { upsert: true });

  const made: Array<{ _id: Types.ObjectId; daysAgo: number; fast?: boolean }> = [];
  const mk = async (u: Ctx[Key], daysAgo: number, input: Parameters<typeof svc.createTicket>[1], fast = false) => {
    const t = await svc.createTicket(u.viewer, input);
    made.push({ _id: t._id, daysAgo, fast });
    return t.ticketId;
  };
  const assign = (id: string, dev: Ctx[Key], extra: Record<string, unknown> = {}) =>
    svc.assignDeveloper(id, admin.viewer, { assigneeId: dev.id, instructions: 'Please confirm scope with the requester before changing any production configuration.', deadline: future(72), ...extra } as any);
  const accept = (id: string, who: Ctx[Key]) => svc.respondToAssignment(id, who.viewer, { accept: true });
  const toQA = async (id: string, dev: Ctx[Key], summary: string) => {
    await svc.startWork(id, dev.viewer);
    await svc.updateProgress(id, dev.viewer, 60, 'Root cause confirmed, fix in progress');
    await svc.submitForReview(id, dev.viewer, { summary, details: 'See linked commits and test notes.' });
    await svc.completeReview(id, dev.viewer, 'Self-review checklist complete');
  };
  const assignQA = (id: string, tester: Ctx[Key]) => svc.assignTester(id, admin.viewer, { assigneeId: tester.id, instructions: 'Regression-test the neighbouring features too.' } as any);

  // 0039 Redis — full lifecycle, closed
  let id = await mk(alex, 12, { title: 'Redis Cluster Replication Failover Latency Spike', description: 'During node failover our Redis cluster stalls for up to 9 seconds, which times out the session service. This repeated three times last week.', category: 'Infrastructure', priority: 'HIGH' }, true);
  await svc.changeStatus(id, admin.viewer, 'OPEN');
  await assign(id, devon); await accept(id, devon);
  await assignQA(id, nadia);
  await toQA(id, devon, 'Upgraded cluster buffer allocation to 2GB and configured asynchronous write buffer tuning.');
  await svc.startTesting(id, nadia.viewer);
  await svc.submitTestResult(id, nadia.viewer, { result: 'PASSED', comments: 'Failover now recovers in under 700 ms across 20 forced failovers.', testCases: [{ name: 'Forced failover x20', passed: true }, { name: 'Session service latency', passed: true }] });
  await svc.submitFeedback(id, alex.viewer, { rating: 5, comment: 'Fast fix, thank you.' });
  await svc.closeTicket(id, alex.viewer);

  // 0040 — resolved, waiting for the requester
  id = await mk(sam, 10, { title: 'Password reset emails arrive 20 minutes late', description: 'Employees report that password reset emails take up to twenty minutes to arrive, so the link has often expired.', category: 'Backend', priority: 'MEDIUM' });
  await assign(id, sarah); await accept(id, sarah); await assignQA(id, tomas);
  await toQA(id, sarah, 'Moved the mail queue to a dedicated worker and removed a blocking DNS lookup.');
  await svc.startTesting(id, tomas.viewer);
  await svc.submitTestResult(id, tomas.viewer, { result: 'PASSED', comments: 'Delivery within 8 seconds in 50/50 trials.' });

  // 0041 — in progress (matches the screenshot)
  id = await mk(alex, 1, { title: 'SQL Stored Procedure Timeout on ACA 1095-C Generation', description: 'Quarterly tax generation query fails after 120s with execution lock timeout on tbl_EmployeeBenefits_Archive table.', category: 'Database/SQL', priority: 'CRITICAL' });
  await svc.changeStatus(id, admin.viewer, 'OPEN');
  await assign(id, sarah, { deadline: future(6) }); await accept(id, sarah);
  await svc.startWork(id, sarah.viewer);
  await svc.updateProgress(id, sarah.viewer, 40, 'Missing composite index identified; preparing migration script');
  await addNote(id, sarah.viewer, { body: 'Identified missing composite index on (tenant_id, tax_year). Preparing migration script.', kind: 'TECHNICAL' });
  await addComment(id, alex.viewer, { body: 'Finance closes the quarter on Friday, so any fix before then is a big help.' });
  await addComment(id, sarah.viewer, { body: 'Understood. I am testing the index on a copy of the archive table first.' });

  // 0042 — assigned, waiting for acceptance
  id = await mk(sam, 2, { title: 'OAuth Token Silent Expiration Fail on REST Microservice', description: 'Access tokens for the benefits microservice expire without a refresh attempt, so users see blank screens after about one hour.', category: 'Security & Auth', priority: 'HIGH' });
  await assign(id, marcus, { deadline: future(30) });

  // 0043 — brand new
  await mk(jordan, 0, { title: 'Smart Theme Dropdown Z-Index Clipping in Safari 17+', description: 'The theme picker dropdown is clipped behind the sticky header in Safari 17 and later. It works in Chrome and Firefox.', category: 'Frontend', priority: 'MEDIUM' });

  // 0044 — in code review, tester pre-assigned
  id = await mk(jordan, 5, { title: 'Dashboard charts render blank on Firefox ESR', description: 'The utilisation charts on the operations dashboard stay blank on Firefox ESR 115. Console shows a canvas context error.', category: 'Frontend', priority: 'HIGH' });
  await assign(id, elena); await accept(id, elena); await assignQA(id, tomas);
  await svc.startWork(id, elena.viewer);
  await svc.submitForReview(id, elena.viewer, { summary: 'Replaced the unsupported offscreen canvas call with a feature-detected fallback.' });

  // 0045 — waiting for a tester to start
  id = await mk(alex, 6, { title: 'CSV export truncates names with accents', description: 'Exported CSV files cut names such as "Zoë Müller" after the first accented character.', category: 'Backend', priority: 'MEDIUM' });
  await assign(id, sarah); await accept(id, sarah); await assignQA(id, nadia);
  await toQA(id, sarah, 'Export stream now writes UTF-8 with a BOM and escapes quotes consistently.');

  // 0046 — testing in progress
  id = await mk(sam, 4, { title: 'Session timeout logs users out in the middle of a form', description: 'Users lose half-completed benefit forms because the session expires without warning after 15 minutes of reading time.', category: 'Security & Auth', priority: 'MEDIUM' });
  await assign(id, marcus); await accept(id, marcus); await assignQA(id, nadia);
  await toQA(id, marcus, 'Added a two-minute expiry warning and silent refresh while a form is dirty.');
  await svc.startTesting(id, nadia.viewer);
  await addNote(id, nadia.viewer, { body: 'Warning banner works. Checking the refresh path on slow connections next.', kind: 'TEST' });

  // 0047 — on hold
  id = await mk(jordan, 8, { title: 'Nightly backup job exceeds the maintenance window', description: 'The nightly backup now runs about 50 minutes past the maintenance window and slows the morning shift handover.', category: 'Infrastructure', priority: 'LOW' });
  await assign(id, devon); await accept(id, devon);
  await svc.startWork(id, devon.viewer);
  await svc.changeStatus(id, devon.viewer, 'ON_HOLD', 'Waiting for the storage vendor to confirm the new throughput tier');

  // 0048 — resolved, then reopened by the requester
  id = await mk(alex, 14, { title: 'Search ignores diacritics in employee names', description: 'Searching for "Jose" does not find "José". The directory search should be accent-insensitive.', category: 'Backend', priority: 'LOW' });
  await assign(id, sarah); await accept(id, sarah); await assignQA(id, tomas);
  await toQA(id, sarah, 'Added a normalised search column with a collation-aware index.');
  await svc.startTesting(id, tomas.viewer);
  await svc.submitTestResult(id, tomas.viewer, { result: 'PASSED', comments: 'Accent-insensitive search works for all test names.' });
  await svc.reopenTicket(id, alex.viewer, 'Still fails for names containing the letter ñ');
  await accept(id, sarah).catch(() => undefined);

  // 0049 — rejected
  id = await mk(sam, 3, { title: 'Bulk import of vendor records from spreadsheets', description: 'Please build a feature to import our vendor spreadsheets into the system every month.', category: 'General Support', priority: 'LOW' });
  await svc.changeStatus(id, admin.viewer, 'REJECTED', 'Out of scope for the service desk; routed to the procurement systems roadmap');

  // 0050 — cancelled by requester
  id = await mk(jordan, 3, { title: 'Typo on login page footer', description: 'The footer on the login page says "Privicy Policy" instead of "Privacy Policy".', category: 'General Support', priority: 'LOW' });
  await svc.changeStatus(id, jordan.viewer, 'CANCELLED', 'Duplicate of an existing ticket');

  // 0051 — failed QA once, back with the developer
  id = await mk(alex, 3, { title: 'Month-end report generation is very slow', description: 'The month-end utilisation report takes over 12 minutes and sometimes times out in the browser.', category: 'Performance', priority: 'HIGH' });
  await assign(id, sarah); await accept(id, sarah); await assignQA(id, nadia);
  await toQA(id, sarah, 'Added pagination to the aggregate query and a covering index on the report table.');
  await svc.startTesting(id, nadia.viewer);
  await svc.submitTestResult(id, nadia.viewer, { result: 'FAILED', comments: 'Report is faster (3 min) but the totals row is wrong when a filter is applied.', testCases: [{ name: 'Unfiltered report', passed: true }, { name: 'Filtered totals', passed: false, notes: 'Total is 4% lower than the row sum.' }] });

  // 0052 — critical, reviewed, still unassigned (overdue SLA)
  id = await mk(jordan, 3, { title: 'Production API returns 502 during deploys', description: 'Every deploy produces two to three minutes of 502 responses from the public API gateway. Customers have noticed.', category: 'Infrastructure', priority: 'CRITICAL' });
  await svc.changeStatus(id, admin.viewer, 'OPEN');

  // 0053 — reviewed, unassigned
  id = await mk(sam, 2, { title: 'Keyboard navigation is missing on the ticket form', description: 'The ticket form cannot be completed with the keyboard alone: the category picker does not receive focus.', category: 'Frontend', priority: 'LOW' });
  await svc.changeStatus(id, admin.viewer, 'OPEN');

  // one real, validated attachment so the file flow is demonstrable
  const some = await Ticket.findOne({ ticketId: 'PRISM-0041' }).lean();
  if (some) {
    await saveUploads('PRISM-0041', sarah.viewer, [{ originalname: 'explain-plan.txt', size: 164, buffer: Buffer.from('Seq Scan on tbl_EmployeeBenefits_Archive (cost=0.00..91820.14 rows=2214000)\nFilter: tenant_id = $1 AND tax_year = $2\nPlanning: composite index (tenant_id, tax_year) recommended\n') }], { internal: true });
  }

  // spread the activity across the last two weeks so reports and timelines look lived-in
  for (let i = 0; i < made.length; i++) await rebase(made[i]._id, made[i].daysAgo, i, made[i].fast);

  // drop the burst of notifications produced while seeding the past, then keep a handful unread
  await Notification.updateMany({}, { $set: { createdAt: new Date(Date.now() - 2 * H) } });

  return { ctx, tickets: made.length };
}

export { mongoose };
