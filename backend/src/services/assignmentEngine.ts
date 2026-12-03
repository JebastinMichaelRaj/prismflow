import { Availability, Priority } from '../config/constants';

/** Pure, deterministic scoring logic (no I/O) so it is unit-testable. */
export interface Skill {
  name: string;
  level: number;
}

export interface Candidate {
  userId: string;
  name: string;
  skills: Skill[];
  specialties: string[];
  maxCapacity: number;
  activeCount: number;
  completedCount: number;
  totalAssigned: number;
  availability: Availability;
  /** tickets this person already completed in the ticket's category */
  categoryCompleted: number;
}

export interface TicketNeeds {
  priority: Priority;
  category: string;
  requiredSkills: Skill[];
}

export interface Weights {
  skill: number;
  specialty: number;
  experience: number;
  workload: number;
  activeLoad: number;
  availability: number;
}

const norm = (s: string) => s.trim().toLowerCase();

export const BASE_WEIGHTS: Weights = {
  skill: 0.4,
  specialty: 0.05,
  experience: 0.12,
  workload: 0.23,
  activeLoad: 0.08,
  availability: 0.12,
};
/** Urgent tickets favour people who can start immediately. */
export const URGENT_WEIGHTS: Weights = {
  skill: 0.34,
  specialty: 0.04,
  experience: 0.1,
  workload: 0.26,
  activeLoad: 0.1,
  availability: 0.16,
};

export const AVAILABILITY_SCORE: Record<Availability, number> = {
  AVAILABLE: 1,
  BUSY: 0.5,
  AWAY: 0,
  ON_LEAVE: 0,
};

/**
 * Skill match % — for each required skill, coverage = min(staffLevel / requiredLevel, 1);
 * the result is the coverage averaged with the required level as weight. Returns null when the
 * ticket lists no required skills (nothing to compare against).
 */
export function skillMatchPercent(required: Skill[], skills: Skill[]): number | null {
  if (!required.length) return null;
  const have = new Map(skills.map((s) => [norm(s.name), s.level]));
  let num = 0;
  let den = 0;
  for (const r of required) {
    const lvl = have.get(norm(r.name)) ?? 0;
    const need = Math.max(1, r.level);
    num += Math.min(lvl / need, 1) * need;
    den += need;
  }
  return Math.round((num / den) * 1000) / 10;
}

export interface Recommendation {
  userId: string;
  name: string;
  skillMatch: number | null;
  matchedSkills: string[];
  missingSkills: string[];
  score: number;
  breakdown: Record<keyof Weights, number>;
  totalAssigned: number;
  activeCount: number;
  completedCount: number;
  maxCapacity: number;
  availableCapacity: number;
  workloadPercent: number;
  availability: Availability;
  eligible: boolean;
  blockers: Array<'UNAVAILABLE' | 'AT_CAPACITY'>;
  bestMatch: boolean;
  rank: number;
}

export function scoreCandidate(needs: TicketNeeds, c: Candidate): Omit<Recommendation, 'bestMatch' | 'rank'> {
  const urgent = needs.priority === 'HIGH' || needs.priority === 'CRITICAL';
  const w = urgent ? URGENT_WEIGHTS : BASE_WEIGHTS;
  const skillMatch = skillMatchPercent(needs.requiredSkills, c.skills);
  const have = new Map(c.skills.map((s) => [norm(s.name), s.level]));
  const matchedSkills = needs.requiredSkills.filter((r) => (have.get(norm(r.name)) ?? 0) >= r.level).map((r) => r.name);
  const missingSkills = needs.requiredSkills.filter((r) => (have.get(norm(r.name)) ?? 0) < r.level).map((r) => r.name);

  const util = Math.min(c.activeCount / Math.max(1, c.maxCapacity), 1);
  const comp = {
    skill: skillMatch === null ? 0 : skillMatch / 100,
    specialty: c.specialties.some((s) => norm(s) === norm(needs.category)) ? 1 : 0,
    experience: Math.min(c.categoryCompleted, 5) / 5,
    workload: 1 - util,
    activeLoad: 1 / (1 + c.activeCount),
    availability: AVAILABILITY_SCORE[c.availability],
  };
  // When the ticket has no required skills, the skill weight is redistributed proportionally.
  const active = (Object.keys(w) as Array<keyof Weights>).filter((k) => !(k === 'skill' && skillMatch === null));
  const total = active.reduce((s, k) => s + w[k], 0);
  const breakdown = {} as Record<keyof Weights, number>;
  let score = 0;
  for (const k of Object.keys(w) as Array<keyof Weights>) {
    const contribution = active.includes(k) ? (comp[k] * w[k]) / total : 0;
    breakdown[k] = Math.round(contribution * 1000) / 10;
    score += contribution;
  }

  const blockers: Array<'UNAVAILABLE' | 'AT_CAPACITY'> = [];
  if (c.availability === 'AWAY' || c.availability === 'ON_LEAVE') blockers.push('UNAVAILABLE');
  if (c.activeCount >= c.maxCapacity) blockers.push('AT_CAPACITY');

  return {
    userId: c.userId,
    name: c.name,
    skillMatch,
    matchedSkills,
    missingSkills,
    score: Math.round(score * 1000) / 10,
    breakdown,
    totalAssigned: c.totalAssigned,
    activeCount: c.activeCount,
    completedCount: c.completedCount,
    maxCapacity: c.maxCapacity,
    availableCapacity: Math.max(0, c.maxCapacity - c.activeCount),
    workloadPercent: Math.round(util * 100),
    availability: c.availability,
    eligible: blockers.length === 0,
    blockers,
  };
}

/** Ranks eligible candidates first (by score), then ineligible ones. The top eligible candidate is BEST MATCH. */
export function rankCandidates(needs: TicketNeeds, candidates: Candidate[]): Recommendation[] {
  const scored = candidates.map((c) => scoreCandidate(needs, c));
  scored.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    if (b.score !== a.score) return b.score - a.score;
    if ((b.skillMatch ?? 0) !== (a.skillMatch ?? 0)) return (b.skillMatch ?? 0) - (a.skillMatch ?? 0);
    return a.activeCount - b.activeCount;
  });
  return scored.map((s, i) => ({ ...s, rank: i + 1, bestMatch: i === 0 && s.eligible && s.score > 0 }));
}
