import { describe, it, expect } from 'vitest';
import { buildSummary, summarizeFlags } from '../src/summary.js';
import { evaluateFlags } from '../src/staleness.js';
import type { Flag } from '../src/types.js';

const NOW = '2026-12-02';
const flags: Flag[] = [
  { name: 'a', owner: 'team-a', status: 'active', createdAt: '2026-01-01', expiresAt: '2027-01-01' },
  { name: 'b', owner: 'team-a', status: 'active', createdAt: '2025-01-01' },
  { name: 'c', owner: 'team-b', status: 'active', createdAt: '2026-06-01', expiresAt: '2026-11-01' },
  { name: 'd', owner: 'team-b', status: 'archived', createdAt: '2025-01-01' },
  { name: 'e', owner: 'team-c', status: 'removed', createdAt: '2025-01-01' },
];

describe('buildSummary', () => {
  it('computes totals and per-state counts', () => {
    const s = buildSummary(evaluateFlags(flags, { now: NOW }));
    expect(s.total).toBe(5);
    expect(s.expired).toBe(1); // c
    expect(s.stale).toBe(2); // a and b (>90d)
    expect(s.active).toBe(0);
    expect(s.archived).toBe(1);
    expect(s.removed).toBe(1);
    expect(s.actionable).toBe(3);
  });

  it('computes per-owner counts and sorted owners', () => {
    const s = buildSummary(evaluateFlags(flags, { now: NOW }));
    expect(s.byOwner).toEqual({ 'team-a': 2, 'team-b': 2, 'team-c': 1 });
    expect(s.owners[0].owner).toBe('team-a');
    expect(s.owners.find(o => o.owner === 'team-b')?.expired).toBe(1);
  });

  it('computes averages excluding archived/removed for age', () => {
    const s = buildSummary(evaluateFlags(flags, { now: NOW }));
    expect(s.avgAgeDays).toBeGreaterThan(0);
    expect(s.avgDaysToExpiry).not.toBeNull();
  });

  it('handles empty input', () => {
    const s = buildSummary([]);
    expect(s.total).toBe(0);
    expect(s.avgAgeDays).toBe(0);
    expect(s.avgDaysToExpiry).toBeNull();
    expect(s.owners).toEqual([]);
  });
});

describe('summarizeFlags', () => {
  it('matches buildSummary over evaluated flags', () => {
    const s = summarizeFlags(flags, { now: NOW });
    expect(s.total).toBe(5);
    expect(s.actionable).toBe(3);
  });
});
