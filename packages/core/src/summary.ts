import { evaluateFlags, type FlagEvaluation, type StalenessOptions } from './staleness.js';
import type { Flag } from './types.js';

export interface OwnerSummary {
  owner: string;
  total: number;
  active: number;
  stale: number;
  expired: number;
  archived: number;
  removed: number;
}

export interface Summary {
  total: number;
  active: number;
  stale: number;
  expired: number;
  archived: number;
  removed: number;
  /** stale + expired (actionable debt) */
  actionable: number;
  /** average age in days across non-archived/removed flags */
  avgAgeDays: number;
  /** average days-to-expiry across flags with an expiry */
  avgDaysToExpiry: number | null;
  byOwner: Record<string, number>;
  owners: OwnerSummary[];
}

export function buildSummary(evaluations: FlagEvaluation[]): Summary {
  const byOwner: Record<string, number> = {};
  const ownerMap = new Map<string, OwnerSummary>();
  let active = 0, stale = 0, expired = 0, archived = 0, removed = 0;
  let ageSum = 0, ageCount = 0;
  let dteSum = 0, dteCount = 0;

  for (const e of evaluations) {
    const owner = e.flag.owner;
    byOwner[owner] = (byOwner[owner] ?? 0) + 1;
    let os = ownerMap.get(owner);
    if (!os) {
      os = { owner, total: 0, active: 0, stale: 0, expired: 0, archived: 0, removed: 0 };
      ownerMap.set(owner, os);
    }
    os.total++;
    os[e.state]++;

    if (e.state === 'active') active++;
    else if (e.state === 'stale') stale++;
    else if (e.state === 'expired') expired++;
    else if (e.state === 'archived') archived++;
    else if (e.state === 'removed') removed++;

    if (e.state !== 'archived' && e.state !== 'removed') {
      ageSum += e.ageDays;
      ageCount++;
    }
    if (e.daysToExpiry !== null) {
      dteSum += e.daysToExpiry;
      dteCount++;
    }
  }

  const owners = [...ownerMap.values()].sort((a, b) => b.total - a.total || a.owner.localeCompare(b.owner));

  return {
    total: evaluations.length,
    active, stale, expired, archived, removed,
    actionable: stale + expired,
    avgAgeDays: ageCount ? Math.round((ageSum / ageCount) * 10) / 10 : 0,
    avgDaysToExpiry: dteCount ? Math.round((dteSum / dteCount) * 10) / 10 : null,
    byOwner,
    owners,
  };
}

export function summarizeFlags(flags: Flag[], opts: StalenessOptions = {}): Summary {
  return buildSummary(evaluateFlags(flags, opts));
}
