import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileP = promisify(execFile);
const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'index.js');

interface RunResult { code: number; stdout: string; stderr: string }

async function runCli(args: string[], cwd: string): Promise<RunResult> {
  try {
    const { stdout, stderr } = await execFileP('node', [CLI, ...args], { cwd });
    return { code: 0, stdout, stderr };
  } catch (err: any) {
    return { code: err.code ?? 1, stdout: err.stdout ?? '', stderr: err.stderr ?? '' };
  }
}

let tmp: string;
beforeEach(async () => { tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'flagboard-cli-')); });
afterEach(async () => { await fs.rm(tmp, { recursive: true, force: true }); });

async function writeFlags(content: string): Promise<string> {
  const file = path.join(tmp, 'flags.json');
  await fs.writeFile(file, content);
  return file;
}

const EXPIRED = JSON.stringify([
  { name: 'old-flag', owner: 'team-a', status: 'active', createdAt: '2024-01-01', expiresAt: '2024-06-01' },
]);
const ACTIVE = JSON.stringify([
  { name: 'new-flag', owner: 'team-a', status: 'active', createdAt: '2026-01-01', expiresAt: '2099-01-01' },
]);

describe('CLI e2e', () => {
  it('stale exits 1 when expired flags exist', async () => {
    const file = await writeFlags(EXPIRED);
    const r = await runCli(['stale', '--file', file], tmp);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/expired/i);
  });

  it('stale exits 0 when no stale/expired flags', async () => {
    const file = await writeFlags(ACTIVE);
    const r = await runCli(['stale', '--file', file], tmp);
    expect(r.code).toBe(0);
  });

  it('list exits 2 when store is missing/empty', async () => {
    const r = await runCli(['list', '--store', path.join(tmp, 'nope.json')], tmp);
    expect(r.code).toBe(2);
  });

  it('archive exits 1 for unknown flag', async () => {
    const file = await writeFlags(ACTIVE);
    const store = path.join(tmp, 'store.json');
    await runCli(['import', file, '--store', store], tmp);
    const r = await runCli(['archive', 'ghost', '--store', store], tmp);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/not found/i);
  });

  it('import then list round-trips through the store', { timeout: 15000 }, async () => {
    const file = await writeFlags(ACTIVE);
    const store = path.join(tmp, 'store.json');
    const imp = await runCli(['import', file, '--store', store], tmp);
    expect(imp.code).toBe(0);
    const r = await runCli(['list', '--store', store], tmp);
    expect(r.code).toBe(0);
    expect(r.stdout).toMatch(/new-flag/);
  });
});
