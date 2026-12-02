import { evaluateFlags, type FlagEvaluation, type StalenessOptions } from './staleness.js';
import type { Flag } from './types.js';

export interface CleanupItem {
  flag: Flag;
  state: FlagEvaluation['state'];
  ageDays: number;
  daysToExpiry: number | null;
  reason?: string;
}

export interface CleanupReport {
  actionable: CleanupItem[]; // stale/expired, not yet archived
  archived: CleanupItem[];   // archived with reason (cleanup done)
  total: number;
}

export function buildCleanupReport(flags: Flag[], opts: StalenessOptions = {}): CleanupReport {
  const evals = evaluateFlags(flags, opts);
  const actionable: CleanupItem[] = [];
  const archived: CleanupItem[] = [];
  for (const e of evals) {
    const item: CleanupItem = { flag: e.flag, state: e.state, ageDays: e.ageDays, daysToExpiry: e.daysToExpiry, reason: e.flag.reason };
    if (e.state === 'stale' || e.state === 'expired') actionable.push(item);
    else if (e.state === 'archived') archived.push(item);
  }
  actionable.sort((a, b) => b.ageDays - a.ageDays);
  archived.sort((a, b) => b.ageDays - a.ageDays);
  return { actionable, archived, total: actionable.length + archived.length };
}

export function cleanupReportMarkdown(report: CleanupReport, source: string): string {
  const lines: string[] = ['# FlagBoard Cleanup Report', '', `Source: ${source}`, `Generated: ${new Date().toISOString()}`, ''];
  lines.push(`- Actionable (stale/expired): ${report.actionable.length}`, `- Archived (done): ${report.archived.length}`, '');
  lines.push('## Actionable', '', '| Name | Owner | State | Age | Expires | Reason |', '| --- | --- | --- | --- | --- | --- |');
  if (report.actionable.length === 0) lines.push('| _none_ | | | | | |');
  for (const i of report.actionable) {
    lines.push(`| ${i.flag.name} | ${i.flag.owner} | ${i.state} | ${i.ageDays}d | ${i.flag.expiresAt ?? '-'} | ${i.reason ?? ''} |`);
  }
  lines.push('', '## Archived', '', '| Name | Owner | Age | Reason |', '| --- | --- | --- | --- |');
  if (report.archived.length === 0) lines.push('| _none_ | | | |');
  for (const i of report.archived) {
    lines.push(`| ${i.flag.name} | ${i.flag.owner} | ${i.ageDays}d | ${i.reason ?? ''} |`);
  }
  lines.push('');
  return lines.join('\n');
}

export function cleanupReportHtml(report: CleanupReport, source: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const row = (i: CleanupItem) => `<tr><td>${esc(i.flag.name)}</td><td>${esc(i.flag.owner)}</td><td>${i.state}</td><td>${i.ageDays}d</td><td>${esc(i.flag.expiresAt ?? '-')}</td><td>${esc(i.reason ?? '')}</td></tr>`;
  const archRow = (i: CleanupItem) => `<tr><td>${esc(i.flag.name)}</td><td>${esc(i.flag.owner)}</td><td>${i.ageDays}d</td><td>${esc(i.reason ?? '')}</td></tr>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>FlagBoard Cleanup Report</title><style>body{font-family:system-ui;max-width:1000px;margin:2rem auto}table{border-collapse:collapse;width:100%;margin-bottom:2rem}td,th{border:1px solid #ddd;padding:.4rem .6rem;text-align:left}th{background:#f5f5f5}</style></head><body><h1>FlagBoard Cleanup Report</h1><p>Source: ${esc(source)} &middot; ${new Date().toISOString()}</p><p>Actionable: ${report.actionable.length} &middot; Archived: ${report.archived.length}</p><h2>Actionable</h2><table><thead><tr><th>Name</th><th>Owner</th><th>State</th><th>Age</th><th>Expires</th><th>Reason</th></tr></thead><tbody>${report.actionable.map(row).join('\n')}</tbody></table><h2>Archived</h2><table><thead><tr><th>Name</th><th>Owner</th><th>Age</th><th>Reason</th></tr></thead><tbody>${report.archived.map(archRow).join('\n')}</tbody></table></body></html>`;
}
