import { describe, expect, it } from 'vitest';
import { dueIn, emailProblem, fmtBytes, homeFor, initials, passwordProblem, timeAgo } from '../utils/format';

describe('format helpers', () => {
  it('mirrors the server password rule', () => {
    expect(passwordProblem('short')).toMatch(/10 characters/);
    expect(passwordProblem('alllowercase123')).toMatch(/upper-case/);
    expect(passwordProblem('NoDigitsHereAtAll')).toMatch(/number/);
    expect(passwordProblem('Str0ngPassw0rd')).toBeNull();
  });
  it('validates email addresses', () => {
    expect(emailProblem('nope')).toBeTruthy();
    expect(emailProblem('a@b')).toBeTruthy();
    expect(emailProblem(' a@b.co ')).toBeNull();
  });
  it('formats relative times and deadlines', () => {
    const now = Date.parse('2026-06-01T12:00:00Z');
    expect(timeAgo('2026-06-01T11:59:50Z', now)).toBe('just now');
    expect(timeAgo('2026-06-01T09:00:00Z', now)).toBe('3h ago');
    expect(dueIn('2026-06-01T15:00:00Z', now)).toBe('in 3h');
    expect(dueIn('2026-06-01T09:00:00Z', now)).toBe('3h overdue');
    expect(dueIn('2026-06-05T12:00:00Z', now)).toBe('in 4d');
    expect(dueIn(null)).toBe('—');
  });
  it('misc helpers', () => {
    expect(initials('Sarah Jenkins')).toBe('SJ');
    expect(fmtBytes(2048)).toBe('2.0 KB');
    expect(homeFor('TESTER')).toBe('/qa');
  });
});
