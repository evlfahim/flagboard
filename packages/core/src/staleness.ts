export interface StalenessOptions {
  now?: Date | string;
  staleThresholdDays?: number; // default 90
}

export type FlagState = 'active' | 'stale' | 'expired' | 'archived' | 'removed';

export interface FlagEvaluation {
  flag: import('./types.js').Flag;
  ageDays: number;
  daysToExpiry: number | null; // null when no expiry
  state: FlagState;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function toDate(d: Date | string): Date {
  if (d instanceof Date) return d;
  return new Date(d + (d.length === 10 ? 'T00:00:00Z' : ''));
}

function todayUtc(now: Date | string): Date {
  const d = toDate(now);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function ageDays(createdAt: string, now: Date | string = new Date()): number {
  const a = new Date(createdAt + 'T00:00:00Z');
  const b = todayUtc(now);
  return Math.floor((b.getTime() - a.getTime()) / DAY_MS);
}

export function daysToExpiry(expiresAt: string | undefined, now: Date | string = new Date()): number | null {
  if (!expiresAt) return null;
  const a = new Date(expiresAt + 'T00:00:00Z');
  const b = todayUtc(now);
  return Math.floor((a.getTime() - b.getTime()) / DAY_MS);
}

export function evaluateFlag(
  flag: import('./types.js').Flag,
  opts: StalenessOptions = {},
): FlagEvaluation {
  const now = opts.now ?? new Date();
  const threshold = opts.staleThresholdDays ?? 90;
  const age = ageDays(flag.createdAt, now);
  const dte = daysToExpiry(flag.expiresAt, now);

  let state: FlagState;
  if (flag.status === 'archived') state = 'archived';
  else if (flag.status === 'removed') state = 'removed';
  else if (dte !== null && dte <= 0) state = 'expired';
  else if (age >= threshold) state = 'stale';
  else state = 'active';

  return { flag, ageDays: age, daysToExpiry: dte, state };
}

export function evaluateFlags(
  flags: import('./types.js').Flag[],
  opts: StalenessOptions = {},
): FlagEvaluation[] {
  return flags.map((f) => evaluateFlag(f, opts));
}

export function isStale(flag: import('./types.js').Flag, opts: StalenessOptions = {}): boolean {
  const s = evaluateFlag(flag, opts).state;
  return s === 'stale' || s === 'expired';
}
