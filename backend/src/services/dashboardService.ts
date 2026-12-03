import { Types } from 'mongoose';
import { ACTIVE_DEV_STATUSES, ACTIVE_QA_STATUSES, OPEN_STATUSES, PRIORITIES } from '../config/constants';
import { Assignment } from '../models/Assignment';
import { StaffProfile } from '../models/StaffProfile';
import { Ticket } from '../models/Ticket';
import { TicketHistory } from '../models/TicketHistory';
import { User } from '../models/User';
import { Viewer } from './access';
import { serializeHistory, serializeTicket } from './serializers';

const POP = [
  { path: 'creator', select: 'name email title avatarColor role' },
  { path: 'assignee', select: 'name email title avatarColor role' },
  { path: 'tester', select: 'name email title avatarColor role' },
];
const cardList = (v: Viewer, rows: any[]) => rows.map((r) => serializeTicket(r, v));

async function countBy(match: Record<string, unknown>) {
  const rows = await Ticket.aggregate<{ _id: string; n: number }>([{ $match: match }, { $group: { _id: '$status', n: { $sum: 1 } } }]);
  const map: Record<string, number> = {};
  for (const r of rows) map[r._id] = r.n;
  return map;
}
const sum = (m: Record<string, number>, keys: string[]) => keys.reduce((s, k) => s + (m[k] ?? 0), 0);

export async function workloadBoard(kind: 'DEV' | 'TEST') {
  const profiles = await StaffProfile.find({ kind }).populate<{ user: any }>('user', 'name title avatarColor isActive').lean();
  const live = profiles.filter((p) => p.user?.isActive);
  const field = kind === 'DEV' ? 'assignee' : 'tester';
  const active = kind === 'DEV' ? ACTIVE_DEV_STATUSES : ACTIVE_QA_STATUSES;
  const ids = live.map((p) => p.user._id);
  const grouped = await Ticket.aggregate<{ _id: { u: Types.ObjectId; s: string }; n: number }>([
    { $match: { [field]: { $in: ids } } },
    { $group: { _id: { u: `$${field}`, s: '$status' }, n: { $sum: 1 } } },
  ]);
  return live
    .map((p) => {
      const mine = grouped.filter((g) => String(g._id.u) === String(p.user._id));
      const act = mine.filter((g) => (active as string[]).includes(g._id.s)).reduce((s, g) => s + g.n, 0);
      const done = mine.filter((g) => ['RESOLVED', 'CLOSED'].includes(g._id.s)).reduce((s, g) => s + g.n, 0);
      return {
        userId: String(p.user._id),
        name: p.user.name,
        title: p.user.title,
        avatarColor: p.user.avatarColor,
        skills: p.skills,
        active: act,
        completed: done,
        total: mine.reduce((s, g) => s + g.n, 0),
        maxCapacity: p.maxCapacity,
        availableCapacity: Math.max(0, p.maxCapacity - act),
        workloadPercent: Math.round((act / p.maxCapacity) * 100),
        availability: p.availability,
      };
    })
    .sort((a, b) => b.workloadPercent - a.workloadPercent);
}

export async function adminDashboard(v: Viewer) {
  const now = new Date();
  const [byStatus, byPriorityRows, overdue, devLoad, testLoad, recent, queue, board] = await Promise.all([
    countBy({}),
    Ticket.aggregate<{ _id: string; n: number }>([{ $match: { status: { $in: OPEN_STATUSES } } }, { $group: { _id: '$priority', n: { $sum: 1 } } }]),
    Ticket.countDocuments({ status: { $in: OPEN_STATUSES }, slaDueAt: { $lt: now } }),
    workloadBoard('DEV'),
    workloadBoard('TEST'),
    TicketHistory.find().populate('performer', 'avatarColor').sort({ createdAt: -1 }).limit(12),
    Ticket.countDocuments({ assignee: null, status: { $in: ['NEW', 'OPEN', 'REOPENED'] } }),
    Promise.all(
      [
        ['intake', ['NEW', 'OPEN']],
        ['dispatch', ['ASSIGNED']],
        ['execution', ['IN_PROGRESS', 'CODE_REVIEW', 'QA_PENDING', 'TESTING', 'ON_HOLD', 'REOPENED']],
        ['resolved', ['RESOLVED', 'CLOSED']],
      ].map(async ([key, statuses]) => {
        const [count, rows] = await Promise.all([
          Ticket.countDocuments({ status: { $in: statuses as string[] } }),
          Ticket.find({ status: { $in: statuses as string[] } }).populate(POP).sort({ priorityRank: -1, createdAt: -1 }).limit(4).lean(),
        ]);
        return { key, count, tickets: cardList(v, rows) };
      }),
    ),
  ]);
  const total = Object.values(byStatus).reduce((s, n) => s + n, 0);
  const pri = Object.fromEntries(PRIORITIES.map((p) => [p, byPriorityRows.find((r) => r._id === p)?.n ?? 0]));
  return {
    stats: {
      total,
      new: byStatus.NEW ?? 0,
      pending: sum(byStatus, ['NEW', 'OPEN']),
      unassigned: queue,
      assigned: byStatus.ASSIGNED ?? 0,
      inProgress: byStatus.IN_PROGRESS ?? 0,
      codeReview: byStatus.CODE_REVIEW ?? 0,
      pendingQA: sum(byStatus, ['QA_PENDING', 'TESTING']),
      resolved: sum(byStatus, ['RESOLVED', 'CLOSED']),
      onHold: byStatus.ON_HOLD ?? 0,
      reopened: byStatus.REOPENED ?? 0,
      overdue,
    },
    byStatus,
    byPriority: pri,
    staffWorkload: devLoad,
    testerWorkload: testLoad,
    recentActivity: recent.map((h) => serializeHistory(h, v)),
    board,
  };
}

export async function staffDashboard(v: Viewer) {
  const me = new Types.ObjectId(v.id);
  const [byStatus, profile, pending, rows, deadlines] = await Promise.all([
    countBy({ assignee: me }),
    StaffProfile.findOne({ user: me }).lean(),
    Assignment.countDocuments({ assignee: me, kind: 'DEV', status: 'PENDING' }),
    Ticket.find({ assignee: me }).populate(POP).sort({ lastUpdateAt: -1 }).limit(40).lean(),
    Ticket.find({ assignee: me, status: { $in: ACTIVE_DEV_STATUSES }, dueDate: { $ne: null } }).populate(POP).sort({ dueDate: 1 }).limit(5).lean(),
  ]);
  const active = sum(byStatus, ACTIVE_DEV_STATUSES);
  const max = profile?.maxCapacity ?? 4;
  const mapRows = (statuses: string[]) => cardList(v, rows.filter((r) => statuses.includes(r.status)));
  return {
    stats: {
      assigned: Object.values(byStatus).reduce((s, n) => s + n, 0),
      newAssignments: pending,
      inProgress: byStatus.IN_PROGRESS ?? 0,
      codeReview: byStatus.CODE_REVIEW ?? 0,
      pendingQA: sum(byStatus, ['QA_PENDING', 'TESTING']),
      completed: sum(byStatus, ['RESOLVED', 'CLOSED']),
      onHold: byStatus.ON_HOLD ?? 0,
      returnedByQA: rows.filter((r) => r.status === 'IN_PROGRESS' && r.qaFeedback?.result === 'FAILED').length,
    },
    workload: { active, max, percent: Math.round((active / max) * 100), available: Math.max(0, max - active), availability: profile?.availability ?? 'AVAILABLE', skills: profile?.skills ?? [] },
    lists: {
      newAssignments: mapRows(['ASSIGNED']),
      inProgress: mapRows(['IN_PROGRESS', 'REOPENED']),
      codeReview: mapRows(['CODE_REVIEW']),
      pendingQA: mapRows(['QA_PENDING', 'TESTING']),
      completed: mapRows(['RESOLVED', 'CLOSED']),
      onHold: mapRows(['ON_HOLD']),
    },
    deadlines: cardList(v, deadlines),
  };
}

export async function testerDashboard(v: Viewer) {
  const me = new Types.ObjectId(v.id);
  const [byStatus, profile, rows, results, pendingAssignments] = await Promise.all([
    countBy({ tester: me }),
    StaffProfile.findOne({ user: me }).lean(),
    Ticket.find({ tester: me }).populate(POP).sort({ lastUpdateAt: -1 }).limit(60).lean(),
    TicketHistory.find({ performer: me, eventType: { $in: ['TESTING_PASSED', 'TESTING_FAILED'] } }).sort({ createdAt: -1 }).limit(15),
    Assignment.countDocuments({ assignee: me, kind: 'TEST', status: 'PENDING' }),
  ]);
  const approved = rows.filter((r) => ['RESOLVED', 'CLOSED'].includes(r.status) && r.qaFeedback?.result === 'PASSED');
  const rejected = rows.filter((r) => r.qaFeedback?.result === 'FAILED' && !['RESOLVED', 'CLOSED'].includes(r.status));
  const active = sum(byStatus, ACTIVE_QA_STATUSES);
  const max = profile?.maxCapacity ?? 5;
  return {
    stats: {
      pendingTesting: byStatus.QA_PENDING ?? 0,
      newAssignments: pendingAssignments,
      testingInProgress: byStatus.TESTING ?? 0,
      approved: approved.length,
      rejected: rejected.length,
      totalTested: results.length,
    },
    workload: { active, max, percent: Math.round((active / max) * 100), available: Math.max(0, max - active), availability: profile?.availability ?? 'AVAILABLE', skills: profile?.skills ?? [] },
    lists: {
      pendingTesting: cardList(v, rows.filter((r) => r.status === 'QA_PENDING')),
      testingInProgress: cardList(v, rows.filter((r) => r.status === 'TESTING')),
      approved: cardList(v, approved.slice(0, 10)),
      rejected: cardList(v, rejected.slice(0, 10)),
    },
    results: results.map((h) => serializeHistory(h, v)),
  };
}

export async function userDashboard(v: Viewer) {
  const me = new Types.ObjectId(v.id);
  const [byStatus, rows, awaiting] = await Promise.all([
    countBy({ creator: me }),
    Ticket.find({ creator: me }).populate(POP).sort({ lastUpdateAt: -1 }).limit(8).lean(),
    Ticket.countDocuments({ creator: me, status: { $in: ['RESOLVED'] }, 'feedback.rating': { $exists: false } }),
  ]);
  const total = Object.values(byStatus).reduce((s, n) => s + n, 0);
  return {
    stats: {
      total,
      submitted: sum(byStatus, ['NEW', 'OPEN']),
      beingWorked: sum(byStatus, ['ASSIGNED', 'IN_PROGRESS', 'CODE_REVIEW', 'ON_HOLD', 'REOPENED']),
      inVerification: sum(byStatus, ['QA_PENDING', 'TESTING']),
      resolved: sum(byStatus, ['RESOLVED', 'CLOSED']),
      awaitingFeedback: awaiting,
    },
    recent: cardList(v, rows),
  };
}

export async function dashboardFor(v: Viewer) {
  switch (v.role) {
    case 'ADMIN':
      return { role: v.role, ...(await adminDashboard(v)) };
    case 'STAFF':
      return { role: v.role, ...(await staffDashboard(v)) };
    case 'TESTER':
      return { role: v.role, ...(await testerDashboard(v)) };
    default:
      return { role: v.role, ...(await userDashboard(v)) };
  }
}

export async function countUsersByRole() {
  return User.aggregate([{ $group: { _id: '$role', n: { $sum: 1 } } }]);
}
