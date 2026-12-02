#!/usr/bin/env node
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import {
  FlagStore,
  parseFlags,
  detectFormat,
  evaluateFlags,
  buildCleanupReport,
  cleanupReportMarkdown,
  cleanupReportHtml,
  type Flag,
  type FlagEvaluation,
} from '@flagboard/core';

const DEFAULT_STORE = path.join('.flagboard', 'flags.json');

interface Args {
  _: string[];
  flags: Record<string, string | boolean>;
}

function parseArgs(argv: string[]): Args {
  const _: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) { flags[key] = next; i++; }
      else flags[key] = true;
    } else _.push(a);
  }
  return { _, flags };
}

function usage(): string {
  return [
    'Usage: flagboard <command> [options]',
    '',
    'Commands:',
    '  list                List flags (optionally from a file)',
    '  stale               List stale/expired flags (--fail-on-expired exits 1 if any expired)',
    '  export              Export report (--format md|html)',
    '  cleanup             Cleanup report (--format md|html)',
    '  archive <name>      Mark a flag for removal (--reason "...")',
    '  restore <name>      Restore an archived flag',
    '  import <file>       Import flags from YAML/JSON/CSV/env into the store',
    '',
    'Options:',
    '  --file <path>       Read flags from a file instead of the store',
    '  --store <path>      Store path (default: .flagboard/flags.json)',
    '  --format <fmt>      Export format: md (default) or html',
    '  --output <path>     Write export to file instead of stdout',
    '  --replace           Replace store contents on import',
    '  --fail-on-expired   With `stale`, exit 1 if any expired flags exist',
    '  --help              Show this help',
  ].join('\n');
}

async function loadFlags(args: Args): Promise<{ flags: Flag[]; source: string }> {
  const file = args.flags.file as string | undefined;
  if (file) {
    const content = await fs.readFile(file, 'utf8');
    const fmt = detectFormat(file);
    const result = parseFlags(content, fmt);
    if (result.errors.length) {
      for (const e of result.errors) console.error(`warning: ${e.message} (index ${e.index}${e.field ? `, field ${e.field}` : ''})`);
    }
    return { flags: result.flags, source: file };
  }
  const storePath = (args.flags.store as string | undefined) ?? DEFAULT_STORE;
  const store = new FlagStore({ filePath: storePath });
  const flags = await store.list();
  if (flags.length === 0) {
    console.error(`No flags in store at ${storePath}. Import one first: flagboard import <file>`);
    process.exit(2);
  }
  return { flags, source: storePath };
}

function fmtDate(d: string | undefined): string { return d ?? '-'; }

function printTable(evals: FlagEvaluation[]): void {
  const header = ['NAME', 'OWNER', 'STATE', 'AGE', 'EXPIRES', 'DTE', 'REASON'];
  const rows = evals.map((e) => [
    e.flag.name,
    e.flag.owner,
    e.state.toUpperCase(),
    `${e.ageDays}d`,
    fmtDate(e.flag.expiresAt),
    e.daysToExpiry === null ? '-' : `${e.daysToExpiry}d`,
    e.state === 'archived' ? (e.flag.reason ?? '') : '',
  ]);
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (cells: string[]) => cells.map((c, i) => c.padEnd(widths[i])).join('  ').trimEnd();
  console.log(line(header));
  console.log(widths.map((w) => '-'.repeat(w)).join('  '));
  for (const r of rows) console.log(line(r));
  console.log(`\n${evals.length} flag(s)`);
}

function mdReport(evals: FlagEvaluation[], source: string): string {
  const lines: string[] = ['# FlagBoard Report', '', `Source: ${source}`, `Generated: ${new Date().toISOString()}`, ''];
  const total = evals.length;
  const expired = evals.filter((e) => e.state === 'expired').length;
  const stale = evals.filter((e) => e.state === 'stale').length;
  const active = evals.filter((e) => e.state === 'active').length;
  const archived = evals.filter((e) => e.state === 'archived').length;
  lines.push(`- Total: ${total}`, `- Active: ${active}`, `- Stale: ${stale}`, `- Expired: ${expired}`, `- Archived: ${archived}`, '');
  lines.push('| Name | Owner | State | Age | Expires | Days to expiry |', '| --- | --- | --- | --- | --- | --- |');
  for (const e of evals) {
    lines.push(`| ${e.flag.name} | ${e.flag.owner} | ${e.state} | ${e.ageDays}d | ${e.flag.expiresAt ?? '-'} | ${e.daysToExpiry === null ? '-' : e.daysToExpiry} |`);
  }
  lines.push('');
  return lines.join('\n');
}

function htmlReport(evals: FlagEvaluation[], source: string): string {
  const rows = evals.map((e) => `<tr><td>${esc(e.flag.name)}</td><td>${esc(e.flag.owner)}</td><td>${e.state}</td><td>${e.ageDays}d</td><td>${esc(e.flag.expiresAt ?? '-')}</td><td>${e.daysToExpiry === null ? '-' : e.daysToExpiry}</td></tr>`).join('\n');
  return `<!doctype html><html><head><meta charset="utf-8"><title>FlagBoard Report</title><style>body{font-family:system-ui;max-width:1000px;margin:2rem auto}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ddd;padding:.4rem .6rem;text-align:left}th{background:#f5f5f5}</style></head><body><h1>FlagBoard Report</h1><p>Source: ${esc(source)} &middot; ${new Date().toISOString()}</p><table><thead><tr><th>Name</th><th>Owner</th><th>State</th><th>Age</th><th>Expires</th><th>DTE</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0];

  if (!cmd || args.flags.help || cmd === 'help') { console.log(usage()); return; }

  if (cmd === 'import') {
    const file = args._[1];
    if (!file) { console.error('import requires a file path'); process.exit(2); }
    const content = await fs.readFile(file, 'utf8');
    const result = parseFlags(content, detectFormat(file));
    for (const e of result.errors) console.error(`warning: ${e.message} (index ${e.index})`);
    const storePath = (args.flags.store as string | undefined) ?? DEFAULT_STORE;
    const store = new FlagStore({ filePath: storePath });
    const { added, updated } = await store.importFlags(result.flags, { replace: Boolean(args.flags.replace) });
    console.log(`Imported ${result.flags.length} flag(s) into ${storePath} (${added} added, ${updated} updated)`);
    return;
  }

  const { flags, source } = await loadFlags(args);
  const evals = evaluateFlags(flags);

  if (cmd === 'list') {
    printTable(evals);
    return;
  }
  if (cmd === 'stale') {
    const stale = evals.filter((e) => e.state === 'stale' || e.state === 'expired');
    if (stale.length === 0) { console.log('No stale or expired flags.'); return; }
    printTable(stale);
    if (args.flags['fail-on-expired']) {
      const expired = stale.filter((e) => e.state === 'expired');
      if (expired.length > 0) {
        console.error(`\n${expired.length} expired flag(s) found (--fail-on-expired)`);
        process.exit(1);
      }
    }
    return;
  }
  if (cmd === 'archive') {
    const name = args._[1];
    if (!name) { console.error('archive requires a flag name'); process.exit(2); }
    const storePath = (args.flags.store as string | undefined) ?? DEFAULT_STORE;
    const store = new FlagStore({ filePath: storePath });
    const reason = (args.flags.reason as string | undefined) ?? 'marked for removal';
    const flag = await store.markForRemoval(name, reason);
    if (!flag) { console.error(`flag '${name}' not found`); process.exit(1); }
    console.log(`Archived ${flag.name} (${reason})`);
    return;
  }
  if (cmd === 'restore') {
    const name = args._[1];
    if (!name) { console.error('restore requires a flag name'); process.exit(2); }
    const storePath = (args.flags.store as string | undefined) ?? DEFAULT_STORE;
    const store = new FlagStore({ filePath: storePath });
    const flag = await store.setStatus(name, 'active');
    if (!flag) { console.error(`flag '${name}' not found`); process.exit(1); }
    console.log(`Restored ${flag.name}`);
    return;
  }
  if (cmd === 'cleanup') {
    const report = buildCleanupReport(flags);
    const fmt = (args.flags.format as string | undefined) ?? 'md';
    const out = fmt === 'html' ? cleanupReportHtml(report, source) : cleanupReportMarkdown(report, source);
    const output = args.flags.output as string | undefined;
    if (output) { await fs.writeFile(output, out, 'utf8'); console.log(`Wrote ${fmt} cleanup report to ${output}`); }
    else console.log(out);
    return;
  }
  if (cmd === 'export') {
    const fmt = (args.flags.format as string | undefined) ?? 'md';
    const out = fmt === 'html' ? htmlReport(evals, source) : mdReport(evals, source);
    const output = args.flags.output as string | undefined;
    if (output) { await fs.writeFile(output, out, 'utf8'); console.log(`Wrote ${fmt} report to ${output}`); }
    else console.log(out);
    return;
  }

  console.error(`Unknown command: ${cmd}\n\n${usage()}`);
  process.exit(2);
}

main().catch((err) => { console.error(err.message ?? err); process.exit(1); });
