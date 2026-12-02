import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { FlagStore } from '../src/store.js';
import type { Flag } from '../src/types.js';

let dir: string;
let file: string;

const sample: Flag = { name: 'new-checkout', owner: 'payments', status: 'active', createdAt: '2026-01-01', expiresAt: '2026-12-31' };

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'flagboard-store-'));
  file = path.join(dir, 'flags.json');
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('FlagStore', () => {
  it('returns empty data when file does not exist', async () => {
    const store = new FlagStore({ filePath: file });
    expect(await store.list()).toEqual([]);
  });

  it('round-trips flags through save/load', async () => {
    const store = new FlagStore({ filePath: file });
    await store.upsert(sample);
    const store2 = new FlagStore({ filePath: file });
    expect(await store2.list()).toEqual([sample]);
  });

  it('upsert updates existing flag by name', async () => {
    const store = new FlagStore({ filePath: file });
    await store.upsert(sample);
    await store.upsert({ ...sample, owner: 'growth' });
    const flags = await store.list();
    expect(flags).toHaveLength(1);
    expect(flags[0].owner).toBe('growth');
  });

  it('remove deletes by name and reports existence', async () => {
    const store = new FlagStore({ filePath: file });
    await store.upsert(sample);
    expect(await store.remove('new-checkout')).toBe(true);
    expect(await store.remove('new-checkout')).toBe(false);
    expect(await store.list()).toEqual([]);
  });

  it('importFlags adds new and updates existing', async () => {
    const store = new FlagStore({ filePath: file });
    await store.upsert(sample);
    const res = await store.importFlags([sample, { ...sample, name: 'beta-ui', owner: 'web', createdAt: '2026-02-01' }]);
    expect(res).toEqual({ added: 1, updated: 1 });
    expect((await store.list()).map((f) => f.name).sort()).toEqual(['beta-ui', 'new-checkout']);
  });

  it('importFlags with replace clears existing', async () => {
    const store = new FlagStore({ filePath: file });
    await store.upsert(sample);
    await store.importFlags([{ ...sample, name: 'other' }], { replace: true });
    expect((await store.list()).map((f) => f.name)).toEqual(['other']);
  });

  it('markForRemoval archives with reason', async () => {
    const store = new FlagStore({ filePath: file });
    await store.upsert(sample);
    const flag = await store.markForRemoval('new-checkout', 'shipped');
    expect(flag?.status).toBe('archived');
    expect(flag?.reason).toBe('shipped');
  });

  it('setStatus updates status and clears reason on active', async () => {
    const store = new FlagStore({ filePath: file });
    await store.upsert({ ...sample, status: 'archived', reason: 'done' });
    const flag = await store.setStatus('new-checkout', 'active');
    expect(flag?.status).toBe('active');
    expect(flag?.reason).toBeUndefined();
  });

  it('writes atomically (no leftover tmp files)', async () => {
    const store = new FlagStore({ filePath: file });
    await store.upsert(sample);
    const files = await fs.readdir(dir);
    expect(files).toEqual(['flags.json']);
  });
});
