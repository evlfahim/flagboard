import { describe, it, expect } from 'vitest';
import { ageDays, daysToExpiry, evaluateFlag, evaluateFlags, isStale } from '../src/staleness.js';
import type { Flag } from '../src/types.js';

const NOW = '2026-12-02';
const base: Flag = { name: 'f', owner: 'team', status: 'active', createdAt: '2026-01-01' };

describe('ageDays', () => {
  it('computes whole days', () => {
    expect(ageDays('2026-01-01', NOW)).toBe(335);
    expect(ageDays(NOW, NOW)).toBe(0);
  });
  it('is negative for future dates', () => {
    expect(ageDays('2027-01-01', NOW)).toBeLessThan(0);
  });
});

describe('daysToExpiry', () => {
  it('returns null without expiry', () => {
    expect(daysToExpiry(undefined, NOW)).toBeNull();
  });
  it('computes days to expiry', () => {
    expect(daysToExpiry('2026-12-02', NOW)).toBe(0);
    expect(daysToExpiry('2026-12-10', NOW)).toBe(8);
    expect(daysToExpiry('2026-11-30', NOW)).toBe(-2);
  });
});

describe('evaluateFlag', () => {
  it('marks active flag', () => {
    const f: Flag = { ...base, createdAt: '2026-11-20' };
    expect(evaluateFlag(f, { now: NOW }).state).toBe('active');
  });
  it('marks stale at threshold boundary', () => {
    const f: Flag = { ...base, createdAt: '2026-03-04' }; // 273 days? compute: use threshold 90
    const r = evaluateFlag(f, { now: NOW, staleThresholdDays: 90 });
    expect(r.ageDays).toBeGreaterThanOrEqual(90);
    expect(r.state).toBe('stale');
  });
  it('marks expired when expiry is today or past', () => {
    expect(evaluateFlag({ ...base, expiresAt: NOW }, { now: NOW }).state).toBe('expired');
    expect(evaluateFlag({ ...base, expiresAt: '2026-01-01' }, { now: NOW }).state).toBe('expired');
  });
  it('expired beats stale', () => {
    const f: Flag = { ...base, createdAt: '2020-01-01', expiresAt: '2020-06-01' };
    expect(evaluateFlag(f, { now: NOW }).state).toBe('expired');
  });
  it('archived/removed override everything', () => {
    expect(evaluateFlag({ ...base, status: 'archived', expiresAt: '2020-01-01' }, { now: NOW }).state).toBe('archived');
    expect(evaluateFlag({ ...base, status: 'removed' }, { now: NOW }).state).toBe('removed');
  });
  it('active flag with future expiry is active', () => {
    const f: Flag = { ...base, createdAt: '2026-11-25', expiresAt: '2027-01-01' };
    expect(evaluateFlag(f, { now: NOW }).state).toBe('active');
  });
});

describe('evaluateFlags / isStale', () => {
  it('evaluates a list', () => {
    const flags: Flag[] = [
      { ...base, name: 'a', createdAt: '2026-11-25' },
      { ...base, name: 'b', createdAt: '2020-01-01' },
      { ...base, name: 'c', createdAt: '2026-11-25', expiresAt: '2026-01-01' },
    ];
    const res = evaluateFlags(flags, { now: NOW });
    expect(res.map((r) => r.state)).toEqual(['active', 'stale', 'expired']);
  });
  it('isStale true for stale and expired only', () => {
    expect(isStale({ ...base, createdAt: '2020-01-01' }, { now: NOW })).toBe(true);
    expect(isStale({ ...base, createdAt: '2026-11-25', expiresAt: '2026-01-01' }, { now: NOW })).toBe(true);
    expect(isStale({ ...base, createdAt: '2026-11-25' }, { now: NOW })).toBe(false);
    expect(isStale({ ...base, status: 'archived', createdAt: '2020-01-01' }, { now: NOW })).toBe(false);
  });
});
