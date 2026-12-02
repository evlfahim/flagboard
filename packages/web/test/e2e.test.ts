import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'server.js');

let tmp: string;
let child: ChildProcess | null = null;
let port: number;

async function startServer(env: Record<string, string>): Promise<number> {
  port = 20000 + Math.floor(Math.random() * 20000);
  child = spawn('node', [SERVER], { env: { ...process.env, PORT: String(port), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('server start timeout')), 10000);
    child!.stdout!.on('data', (d) => { if (String(d).includes('flagboard web')) { clearTimeout(timer); resolve(); } });
    child!.on('exit', (code) => reject(new Error(`server exited early code=${code}`)));
  });
  return port;
}

async function stopServer(): Promise<void> {
  if (!child) return;
  child.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 200));
  child = null;
}

beforeEach(async () => { tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'flagboard-web-')); });
afterEach(async () => { await stopServer(); await fs.rm(tmp, { recursive: true, force: true }); });

async function get(p: string): Promise<{ status: number; body: any }> {
  const res = await fetch(`http://127.0.0.1:${port}${p}`);
  return { status: res.status, body: await res.json().catch(() => null) };
}

describe('web API e2e', () => {
  it('missing store returns 200 with empty flags', async () => {
    await startServer({ FLAGBOARD_STORE: path.join(tmp, 'missing.json') });
    const r = await get('/api/flags');
    expect(r.status).toBe(200);
    expect(r.body.flags).toEqual([]);
  });

  it('missing FLAGBOARD_FILE returns 404', async () => {
    await startServer({ FLAGBOARD_FILE: path.join(tmp, 'nope.json') });
    const r = await get('/api/flags');
    expect(r.status).toBe(404);
    expect(r.body.error).toMatch(/not found/i);
  });

  it('archive of unknown flag returns 404', async () => {
    await startServer({ FLAGBOARD_STORE: path.join(tmp, 'store.json') });
    const res = await fetch(`http://127.0.0.1:${port}/api/flags/ghost/archive`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    expect(res.status).toBe(404);
  });

  it('archive in file mode returns 400', async () => {
    const file = path.join(tmp, 'flags.json');
    await fs.writeFile(file, JSON.stringify([{ name: 'f', owner: 'o', status: 'active', createdAt: '2026-01-01' }]));
    await startServer({ FLAGBOARD_FILE: file });
    const res = await fetch(`http://127.0.0.1:${port}/api/flags/f/archive`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    expect(res.status).toBe(400);
  });

  it('unknown route returns 404', async () => {
    await startServer({ FLAGBOARD_STORE: path.join(tmp, 'store.json') });
    const res = await fetch(`http://127.0.0.1:${port}/nope.txt`);
    expect(res.status).toBe(404);
  });
});
