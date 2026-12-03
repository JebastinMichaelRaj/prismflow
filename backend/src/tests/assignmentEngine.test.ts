import { describe, expect, it } from 'vitest';
import { Candidate, rankCandidates, scoreCandidate, skillMatchPercent } from '../services/assignmentEngine';

const cand = (o: Partial<Candidate> & { userId: string }): Candidate => ({
  name: o.userId, skills: [], specialties: [], maxCapacity: 4, activeCount: 0, completedCount: 0, totalAssigned: 0,
  availability: 'AVAILABLE', categoryCompleted: 0, ...o,
});

describe('skillMatchPercent', () => {
  const req = [{ name: 'React', level: 90 }, { name: 'Node.js', level: 80 }, { name: 'MongoDB', level: 70 }];

  it('is 100% when every required level is met or exceeded', () => {
    expect(skillMatchPercent(req, [{ name: 'react', level: 95 }, { name: 'NODE.JS', level: 80 }, { name: 'MongoDB', level: 100 }])).toBe(100);
  });

  it('is 0% with no overlap', () => {
    expect(skillMatchPercent(req, [{ name: 'Go', level: 99 }])).toBe(0);
  });

  it('computes a level-weighted partial match from real numbers', () => {
    // React 45/90 = 0.5, Node 80/80 = 1, MongoDB missing = 0 -> (0.5*90 + 1*80 + 0*70) / 240 = 52.08
    expect(skillMatchPercent(req, [{ name: 'React', level: 45 }, { name: 'Node.js', level: 80 }])).toBeCloseTo(52.1, 1);
  });

  it('returns null when there is nothing to compare against', () => {
    expect(skillMatchPercent([], [{ name: 'React', level: 90 }])).toBeNull();
  });

  it('differs between people (never a constant)', () => {
    const a = skillMatchPercent(req, [{ name: 'React', level: 90 }]);
    const b = skillMatchPercent(req, [{ name: 'React', level: 90 }, { name: 'Node.js', level: 80 }]);
    expect(b).toBeGreaterThan(a!);
  });
});

describe('rankCandidates', () => {
  const needs = { priority: 'MEDIUM' as const, category: 'Frontend', requiredSkills: [{ name: 'React', level: 80 }, { name: 'CSS', level: 60 }] };

  it('labels the best eligible candidate BEST MATCH', () => {
    const ranked = rankCandidates(needs, [
      cand({ userId: 'weak', skills: [{ name: 'React', level: 30 }] }),
      cand({ userId: 'strong', skills: [{ name: 'React', level: 90 }, { name: 'CSS', level: 70 }], specialties: ['Frontend'] }),
    ]);
    expect(ranked[0].userId).toBe('strong');
    expect(ranked[0].bestMatch).toBe(true);
    expect(ranked.filter((r) => r.bestMatch)).toHaveLength(1);
    expect(ranked[0].skillMatch).toBe(100);
  });

  it('prefers the less loaded person when skills tie', () => {
    const skills = [{ name: 'React', level: 90 }, { name: 'CSS', level: 70 }];
    const ranked = rankCandidates(needs, [cand({ userId: 'busy', skills, activeCount: 3 }), cand({ userId: 'free', skills, activeCount: 0 })]);
    expect(ranked[0].userId).toBe('free');
  });

  it('blocks unavailable staff and staff at capacity, and never makes them BEST MATCH', () => {
    const skills = [{ name: 'React', level: 99 }, { name: 'CSS', level: 99 }];
    const ranked = rankCandidates(needs, [
      cand({ userId: 'leave', skills, availability: 'ON_LEAVE' }),
      cand({ userId: 'full', skills, activeCount: 4, maxCapacity: 4 }),
      cand({ userId: 'ok', skills: [{ name: 'React', level: 40 }] }),
    ]);
    expect(ranked[0].userId).toBe('ok');
    const leave = ranked.find((r) => r.userId === 'leave')!;
    const full = ranked.find((r) => r.userId === 'full')!;
    expect(leave.eligible).toBe(false);
    expect(leave.blockers).toContain('UNAVAILABLE');
    expect(full.blockers).toContain('AT_CAPACITY');
    expect(full.availableCapacity).toBe(0);
    expect(full.workloadPercent).toBe(100);
    expect(leave.bestMatch || full.bestMatch).toBe(false);
  });

  it('reports workload metrics', () => {
    const [r] = rankCandidates(needs, [cand({ userId: 'x', activeCount: 1, maxCapacity: 4, completedCount: 7, totalAssigned: 9 })]);
    expect(r).toMatchObject({ activeCount: 1, maxCapacity: 4, availableCapacity: 3, workloadPercent: 25, completedCount: 7, totalAssigned: 9 });
  });

  it('rewards category experience', () => {
    const skills = [{ name: 'React', level: 90 }, { name: 'CSS', level: 70 }];
    const a = scoreCandidate(needs, cand({ userId: 'a', skills, categoryCompleted: 5 }));
    const b = scoreCandidate(needs, cand({ userId: 'b', skills, categoryCompleted: 0 }));
    expect(a.score).toBeGreaterThan(b.score);
  });

  it('weights availability more heavily for urgent tickets', () => {
    const skills = [{ name: 'React', level: 90 }, { name: 'CSS', level: 70 }];
    const gap = (priority: 'LOW' | 'CRITICAL') =>
      scoreCandidate({ ...needs, priority }, cand({ userId: 'a', skills })).score - scoreCandidate({ ...needs, priority }, cand({ userId: 'b', skills, availability: 'BUSY' })).score;
    expect(gap('CRITICAL')).toBeGreaterThan(gap('LOW'));
  });

  it('still scores when the ticket lists no required skills (weight is redistributed)', () => {
    const [r] = rankCandidates({ priority: 'LOW', category: 'General Support', requiredSkills: [] }, [cand({ userId: 'x' })]);
    expect(r.skillMatch).toBeNull();
    expect(r.score).toBeGreaterThan(0);
  });
});
