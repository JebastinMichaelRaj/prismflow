import { Types } from 'mongoose';
import { ACTIVE_DEV_STATUSES, ACTIVE_QA_STATUSES, DONE_STATUSES, AssignmentKind } from '../config/constants';
import { Assignment } from '../models/Assignment';
import { StaffProfile } from '../models/StaffProfile';
import { Ticket } from '../models/Ticket';
import { IUser } from '../models/User';
import { Candidate, Recommendation, TicketNeeds, rankCandidates } from './assignmentEngine';

export interface CandidateWithUser extends Candidate {
  user: Pick<IUser, 'name' | 'email' | 'title' | 'avatarColor'> & { id: string };
  headline?: string;
}

/** Loads real workload / experience numbers from the database for every active person of `kind`. */
export async function loadCandidates(kind: AssignmentKind, category: string): Promise<CandidateWithUser[]> {
  const profiles = await StaffProfile.find({ kind: kind === 'DEV' ? 'DEV' : 'TEST' })
    .populate<{ user: IUser }>('user', 'name email title avatarColor isActive role')
    .lean();
  const live = profiles.filter((p) => p.user && (p.user as IUser).isActive);
  const ids = live.map((p) => (p.user as IUser)._id as Types.ObjectId);
  const field = kind === 'DEV' ? 'assignee' : 'tester';
  const activeStatuses = kind === 'DEV' ? ACTIVE_DEV_STATUSES : ACTIVE_QA_STATUSES;

  const [grouped, totals] = await Promise.all([
    Ticket.aggregate<{ _id: { u: Types.ObjectId; s: string; c: string }; n: number }>([
      { $match: { [field]: { $in: ids } } },
      { $group: { _id: { u: `$${field}`, s: '$status', c: '$category' }, n: { $sum: 1 } } },
    ]),
    Assignment.aggregate<{ _id: Types.ObjectId; n: number }>([
      { $match: { assignee: { $in: ids }, kind } },
      { $group: { _id: '$assignee', n: { $sum: 1 } } },
    ]),
  ]);
  const totalMap = new Map(totals.map((t) => [String(t._id), t.n]));

  return live.map((p) => {
    const u = p.user as IUser;
    const uid = String(u._id);
    let active = 0;
    let completed = 0;
    let catCompleted = 0;
    for (const g of grouped) {
      if (String(g._id.u) !== uid) continue;
      if ((activeStatuses as string[]).includes(g._id.s)) active += g.n;
      if ((DONE_STATUSES as string[]).includes(g._id.s)) {
        completed += g.n;
        if (g._id.c === category) catCompleted += g.n;
      }
    }
    return {
      userId: uid,
      name: u.name,
      skills: p.skills,
      specialties: p.specialties,
      maxCapacity: p.maxCapacity,
      activeCount: active,
      completedCount: completed,
      totalAssigned: totalMap.get(uid) ?? 0,
      availability: p.availability,
      categoryCompleted: catCompleted,
      headline: p.headline,
      user: { id: uid, name: u.name, email: u.email, title: u.title, avatarColor: u.avatarColor },
    };
  });
}

export type EnrichedRecommendation = Recommendation & {
  user: CandidateWithUser['user'];
  skills: CandidateWithUser['skills'];
  headline?: string;
};

export async function recommend(kind: AssignmentKind, needs: TicketNeeds): Promise<EnrichedRecommendation[]> {
  const candidates = await loadCandidates(kind, needs.category);
  const ranked = rankCandidates(needs, candidates);
  const byId = new Map(candidates.map((c) => [c.userId, c]));
  return ranked.map((r) => ({ ...r, user: byId.get(r.userId)!.user, skills: byId.get(r.userId)!.skills, headline: byId.get(r.userId)!.headline }));
}
