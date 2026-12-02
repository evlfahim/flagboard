import { parse as parseYaml } from 'yaml';
import type { Flag, FlagFormat, FlagStatus, ParseError, ParseResult } from './types.js';

const VALID_STATUSES: FlagStatus[] = ['active', 'archived', 'removed'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(s: unknown): s is string {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function normalizeStatus(s: unknown): FlagStatus | null {
  if (typeof s !== 'string') return null;
  const v = s.trim().toLowerCase();
  return (VALID_STATUSES as string[]).includes(v) ? (v as FlagStatus) : null;
}

function validateOne(raw: unknown, index: number, errors: ParseError[]): Flag | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push({ index, message: 'flag entry must be an object' });
    return null;
  }
  const o = raw as Record<string, unknown>;
  const errs: ParseError[] = [];

  const name = typeof o.name === 'string' ? o.name.trim() : '';
  if (!name) errs.push({ index, field: 'name', message: 'name is required' });

  const owner = typeof o.owner === 'string' ? o.owner.trim() : '';
  if (!owner) errs.push({ index, field: 'owner', message: 'owner is required' });

  const status = normalizeStatus(o.status);
  if (!status) errs.push({ index, field: 'status', message: `status must be one of ${VALID_STATUSES.join(', ')}` });

  const createdAt = typeof o.createdAt === 'string' ? o.createdAt.trim() : '';
  if (!isValidDate(createdAt)) errs.push({ index, field: 'createdAt', message: 'createdAt must be a valid YYYY-MM-DD date' });

  let expiresAt: string | undefined;
  if (o.expiresAt !== undefined && o.expiresAt !== null && o.expiresAt !== '') {
    const e = String(o.expiresAt).trim();
    if (!isValidDate(e)) errs.push({ index, field: 'expiresAt', message: 'expiresAt must be a valid YYYY-MM-DD date' });
    else expiresAt = e;
  }

  let reason: string | undefined;
  if (typeof o.reason === 'string' && o.reason.trim()) reason = o.reason.trim();

  if (errs.length) {
    errors.push(...errs);
    return null;
  }
  const flag: Flag = { name, owner, status: status!, createdAt };
  if (expiresAt) flag.expiresAt = expiresAt;
  if (reason) flag.reason = reason;
  return flag;
}

function parseCsv(content: string): unknown[] {
  const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  const split = (line: string): string[] => {
    const out: string[] = [];
    let cur = '', inQ = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (inQ) {
        if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (c === '"') inQ = false;
        else cur += c;
      } else if (c === '"') inQ = true;
      else if (c === ',') { out.push(cur); cur = ''; }
      else cur += c;
    }
    out.push(cur);
    return out.map((s) => s.trim());
  };
  const header = split(lines[0]).map((h) => h.toLowerCase());
  return lines.slice(1).map((line) => {
    const cells = split(line);
    const obj: Record<string, string> = {};
    header.forEach((h, i) => { obj[h] = cells[i] ?? ''; });
    // normalize header names
    const norm: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      const key = k.replace(/[-_]/g, '').toLowerCase();
      const mapped = key === 'createdat' ? 'createdAt' : key === 'expiresat' ? 'expiresAt' : key;
      norm[mapped] = v;
    }
    return norm;
  });
}

function parseEnv(content: string): unknown[] {
  const flags: unknown[] = [];
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();
    const parts = val.split('|').map((s) => s.trim());
    const [owner, status, createdAt, expiresAt, reason] = parts;
    flags.push({ name: key, owner, status, createdAt, expiresAt: expiresAt || undefined, reason: reason || undefined });
  }
  return flags;
}

export function detectFormat(filename: string): FlagFormat {
  const ext = filename.toLowerCase().split('.').pop() ?? '';
  if (ext === 'json') return 'json';
  if (ext === 'csv') return 'csv';
  if (ext === 'env' || ext === 'flags') return 'env';
  return 'yaml';
}

export function parseFlags(content: string, format: FlagFormat = 'yaml'): ParseResult {
  const errors: ParseError[] = [];
  let rawList: unknown[] = [];

  try {
    if (format === 'json') {
      const data = JSON.parse(content);
      rawList = Array.isArray(data) ? data : Array.isArray(data?.flags) ? data.flags : [];
    } else if (format === 'yaml') {
      const data = parseYaml(content);
      rawList = Array.isArray(data) ? data : Array.isArray(data?.flags) ? data.flags : [];
    } else if (format === 'csv') {
      rawList = parseCsv(content);
    } else {
      rawList = parseEnv(content);
    }
  } catch (e) {
    return { flags: [], errors: [{ index: -1, message: `parse error: ${(e as Error).message}` }] };
  }

  const flags: Flag[] = [];
  rawList.forEach((raw, i) => {
    const f = validateOne(raw, i, errors);
    if (f) flags.push(f);
  });
  return { flags, errors };
}
