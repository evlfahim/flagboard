import { describe, it, expect } from 'vitest';
import { buildCleanupReport, cleanupReportMarkdown, cleanupReportHtml } from '../src/cleanup.js';
import type { Flag } from '../src/types.js';

const NOW = '2026-12-02';
const flags: Flag[] = [
  { name: 'stale-1', owner: 'team-a', status: 'active', createdAt: '2025-01-01' },
  { name: 'expired-1', owner: 'team-b', status: 'active', createdAt: '2026-06-01', expiresAt: '2026-11-01' },
  { name: 'active-1', owner: 'team-a', status: 'active', createdAt: '2026-11-01' },
  { name: 'arch-1', owner: 'team-b', status: 'archived', createdAt: '2025-06-01', reason: 'no longer needed' },
];

describe('buildCleanupReport', () => {
  it('splits actionable and archived', () => {
    const r = buildCleanupReport(flags, { now: NOW });
    expect(r.actionable.map(i => i.flag.name).sort()).toEqual(['expired-1', 'stale-1']);
    expect(r.archived.map(i => i.flag.name)).toEqual(['arch-1']);
    expect(r.total).toBe(3);
  });
  it('sorts actionable by age desc', () => {
    const r = buildCleanupReport(flags, { now: NOW });
    expect(r.actionable[0].flag.name).toBe('stale-1');
  });
  it('renders markdown with sections', () => {
    const md = cleanupReportMarkdown(buildCleanupReport(flags, { now: NOW }), 'test');
    expect(md).toContain('# FlagBoard Cleanup Report');
    expect(md).toContain('## Actionable');
    expect(md).toContain('## Archived');
    expect(md).toContain('no longer needed');
  });
  it('renders html', () => {
    const html = cleanupReportHtml(buildCleanupReport(flags, { now: NOW }), 'test');
    expect(html).toContain('<table>');
    expect(html).toContain('arch-1');
  });
});
