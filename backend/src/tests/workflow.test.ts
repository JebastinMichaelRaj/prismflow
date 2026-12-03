import { describe, expect, it } from 'vitest';
import { STATUSES } from '../config/constants';
import { TRANSITIONS, assertTransition, availableTransitions } from '../services/workflow';

const base = { isAssignee: false, isTester: false, isCreator: false };

describe('workflow state machine', () => {
  it('only references known statuses', () => {
    for (const t of TRANSITIONS) {
      expect(STATUSES).toContain(t.from);
      expect(STATUSES).toContain(t.to);
    }
  });

  it('has no duplicate transitions', () => {
    const keys = TRANSITIONS.map((t) => `${t.from}>${t.to}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('REJECTED and CANCELLED are terminal', () => {
    expect(TRANSITIONS.filter((t) => t.from === 'REJECTED' || t.from === 'CANCELLED')).toHaveLength(0);
  });

  it('rejects skipping stages', () => {
    expect(() => assertTransition({ ...base, from: 'NEW', to: 'RESOLVED', role: 'ADMIN' })).toThrow(/Invalid status transition/);
    expect(() => assertTransition({ ...base, from: 'IN_PROGRESS', to: 'RESOLVED', role: 'ADMIN' })).toThrow(/Invalid/);
    expect(() => assertTransition({ ...base, from: 'ASSIGNED', to: 'QA_PENDING', role: 'ADMIN' })).toThrow(/Invalid/);
  });

  it('only the assignee can start work', () => {
    expect(() => assertTransition({ ...base, from: 'ASSIGNED', to: 'IN_PROGRESS', role: 'STAFF' })).toThrow(/cannot move/);
    expect(() => assertTransition({ ...base, from: 'ASSIGNED', to: 'IN_PROGRESS', role: 'ADMIN' })).toThrow(/cannot move/);
    expect(assertTransition({ ...base, isAssignee: true, from: 'ASSIGNED', to: 'IN_PROGRESS', role: 'STAFF' }).to).toBe('IN_PROGRESS');
  });

  it('only the assigned tester can pass or fail', () => {
    expect(() => assertTransition({ ...base, from: 'TESTING', to: 'RESOLVED', role: 'TESTER' })).toThrow(/cannot move/);
    expect(() => assertTransition({ ...base, isAssignee: true, from: 'TESTING', to: 'RESOLVED', role: 'STAFF' })).toThrow(/cannot move/);
    expect(assertTransition({ ...base, isTester: true, from: 'TESTING', to: 'RESOLVED', role: 'TESTER' })).toBeTruthy();
  });

  it('requires a reason where the table says so', () => {
    expect(() => assertTransition({ ...base, from: 'NEW', to: 'REJECTED', role: 'ADMIN' })).toThrow(/reason/i);
    expect(() => assertTransition({ ...base, from: 'NEW', to: 'REJECTED', role: 'ADMIN', reason: 'ok' })).toThrow(/reason/i);
    expect(assertTransition({ ...base, from: 'NEW', to: 'REJECTED', role: 'ADMIN', reason: 'Out of scope' })).toBeTruthy();
  });

  it('end users can cancel their own new ticket and reopen resolved ones, nothing else', () => {
    const c = { ...base, isCreator: true, role: 'USER' as const };
    expect(assertTransition({ ...c, from: 'NEW', to: 'CANCELLED', reason: 'duplicate ticket' })).toBeTruthy();
    expect(assertTransition({ ...c, from: 'RESOLVED', to: 'REOPENED', reason: 'still broken' })).toBeTruthy();
    expect(() => assertTransition({ ...c, from: 'NEW', to: 'OPEN' })).toThrow(/cannot move/);
    expect(() => assertTransition({ ...c, isCreator: false, from: 'RESOLVED', to: 'CLOSED' })).toThrow(/cannot move/);
  });

  it('manual-only mode blocks transitions that need a dedicated action', () => {
    expect(() => assertTransition({ ...base, from: 'TESTING', to: 'RESOLVED', role: 'ADMIN', manualOnly: true })).toThrow();
    expect(() => assertTransition({ ...base, from: 'CODE_REVIEW', to: 'QA_PENDING', role: 'ADMIN', manualOnly: true })).toThrow(/dedicated/);
  });

  it('lists the actions available to a viewer', () => {
    const actions = availableTransitions({ ...base, isAssignee: true, from: 'IN_PROGRESS', role: 'STAFF' }).map((a) => a.to);
    expect(actions).toEqual(expect.arrayContaining(['CODE_REVIEW', 'ON_HOLD']));
    expect(actions).not.toContain('RESOLVED');
  });
});
