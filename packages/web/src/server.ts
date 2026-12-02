#!/usr/bin/env node
import { createServer } from 'node:http';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FlagStore,
  parseFlags,
  detectFormat,
  evaluateFlags,
  buildSummary,
  buildCleanupReport,
  type Flag,
} from '@flagboard/core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const PORT = Number(process.env.PORT || 4173);
const STORE_PATH = process.env.FLAGBOARD_STORE || path.join(process.cwd(), '.flagboard', 'flags.json');
const FILE_PATH = process.env.FLAGBOARD_FILE || '';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

class LoadError extends Error {
  constructor(message: string, readonly status: number = 500) { super(message); this.name = 'LoadError'; }
}

async function loadFlags(): Promise<{ flags: Flag[]; source: string }> {
  if (FILE_PATH) {
    let content: string;
    try {
      content = await fs.readFile(FILE_PATH, 'utf8');
    } catch (err: any) {
      if (err?.code === 'ENOENT') throw new LoadError(`Flag file not found: ${FILE_PATH}`, 404);
      throw new LoadError(`Cannot read flag file ${FILE_PATH}: ${err?.message ?? err}`, 500);
    }
    const result = parseFlags(content, detectFormat(FILE_PATH));
    return { flags: result.flags, source: FILE_PATH };
  }
  const store = new FlagStore({ filePath: STORE_PATH });
  try {
    const flags = await store.list();
    return { flags, source: STORE_PATH };
  } catch (err: any) {
    if (err?.code === 'ENOENT') return { flags: [], source: STORE_PATH };
    throw new LoadError(`Cannot load store at ${STORE_PATH}: ${err?.message ?? err}`, 500);
  }
}

function sendJson(res: import('node:http').ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(payload);
}

async function readBody(req: import('node:http').IncomingMessage): Promise<string> {
  let data = '';
  for await (const chunk of req) data += chunk;
  return data;
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const p = url.pathname;

    if (req.method === 'GET' && p === '/api/flags') {
      const { flags, source } = await loadFlags();
      const evaluated = evaluateFlags(flags);
      const summary = buildSummary(evaluated);
      return sendJson(res, 200, { source, flags: evaluated, summary });
    }

    if (req.method === 'GET' && p === '/api/cleanup') {
      const { flags, source } = await loadFlags();
      const report = buildCleanupReport(flags);
      return sendJson(res, 200, { source, report });
    }

    if (req.method === 'POST' && p.startsWith('/api/flags/') && p.endsWith('/archive')) {
      const name = decodeURIComponent(p.slice('/api/flags/'.length, -'/archive'.length));
      const body = await readBody(req);
      let reason = '';
      try { reason = (JSON.parse(body || '{}') as { reason?: string }).reason ?? ''; } catch { reason = ''; }
      if (FILE_PATH) return sendJson(res, 400, { error: 'Cannot mutate flags loaded from a file; use the store' });
      const store = new FlagStore({ filePath: STORE_PATH });
      const flag = await store.markForRemoval(name, reason || 'marked for removal');
      if (!flag) return sendJson(res, 404, { error: `flag '${name}' not found` });
      return sendJson(res, 200, { flag });
    }

    if (req.method === 'POST' && p.startsWith('/api/flags/') && p.endsWith('/restore')) {
      const name = decodeURIComponent(p.slice('/api/flags/'.length, -'/restore'.length));
      if (FILE_PATH) return sendJson(res, 400, { error: 'Cannot mutate flags loaded from a file; use the store' });
      const store = new FlagStore({ filePath: STORE_PATH });
      const flag = await store.setStatus(name, 'active');
      if (!flag) return sendJson(res, 404, { error: `flag '${name}' not found` });
      return sendJson(res, 200, { flag });
    }

    if (req.method === 'GET' && p === '/') {
      const html = await fs.readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(html);
    }

    if (req.method === 'GET') {
      const rel = p === '/' ? 'index.html' : p.replace(/^\/+/, '');
      const file = path.join(PUBLIC_DIR, rel);
      if (!file.startsWith(PUBLIC_DIR)) return sendJson(res, 403, { error: 'forbidden' });
      try {
        const data = await fs.readFile(file);
        const ext = path.extname(file);
        res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
        return res.end(data);
      } catch {
        return sendJson(res, 404, { error: 'not found' });
      }
    }

    sendJson(res, 405, { error: 'method not allowed' });
  } catch (err: any) {
    if (err instanceof LoadError) return sendJson(res, err.status, { error: err.message });
    sendJson(res, 500, { error: err?.message ?? 'internal error' });
  }
});

server.on('error', (err: any) => {
  if (err?.code === 'EADDRINUSE') {
    console.error(`flagboard web: port ${PORT} is already in use.`);
    console.error(`Set PORT to a different port (e.g. PORT=4174) or stop the process using it.`);
    process.exit(1);
  }
  console.error(`flagboard web: failed to start: ${err?.message ?? err}`);
  process.exit(1);
});

server.listen(PORT, () => {
  console.log(`flagboard web → http://localhost:${PORT}`);
  console.log(`source: ${FILE_PATH || STORE_PATH}`);
});
