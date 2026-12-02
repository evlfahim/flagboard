import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import type { Flag } from './types.js';

export interface StoreData {
  version: 1;
  flags: Flag[];
}

export interface FlagStoreOptions {
  filePath: string;
}

const EMPTY: StoreData = { version: 1, flags: [] };

export class FlagStore {
  private readonly filePath: string;

  constructor(opts: FlagStoreOptions) {
    this.filePath = opts.filePath;
  }

  get path(): string {
    return this.filePath;
  }

  async load(): Promise<StoreData> {
    let raw: string;
    try {
      raw = await fs.readFile(this.filePath, 'utf8');
    } catch (err: any) {
      if (err && err.code === 'ENOENT') return { ...EMPTY, flags: [] };
      throw err;
    }
    if (!raw.trim()) return { ...EMPTY, flags: [] };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.flags)) {
      throw new Error(`Invalid store file at ${this.filePath}: expected { version, flags: [] }`);
    }
    return { version: 1, flags: parsed.flags as Flag[] };
  }

  async save(data: StoreData): Promise<void> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    const tmp = path.join(dir, `.${path.basename(this.filePath)}.${process.pid}.${Date.now()}.tmp`);
    const payload = JSON.stringify({ version: 1, flags: data.flags }, null, 2);
    await fs.writeFile(tmp, payload, 'utf8');
    await fs.rename(tmp, this.filePath);
  }

  async list(): Promise<Flag[]> {
    return (await this.load()).flags;
  }

  async get(name: string): Promise<Flag | undefined> {
    return (await this.load()).flags.find((f) => f.name === name);
  }

  async upsert(flag: Flag): Promise<Flag> {
    const data = await this.load();
    const idx = data.flags.findIndex((f) => f.name === flag.name);
    if (idx >= 0) data.flags[idx] = flag;
    else data.flags.push(flag);
    await this.save(data);
    return flag;
  }

  async remove(name: string): Promise<boolean> {
    const data = await this.load();
    const before = data.flags.length;
    data.flags = data.flags.filter((f) => f.name !== name);
    if (data.flags.length === before) return false;
    await this.save(data);
    return true;
  }

  async importFlags(flags: Flag[], opts: { replace?: boolean } = {}): Promise<{ added: number; updated: number }> {
    const data = await this.load();
    if (opts.replace) data.flags = [];
    let added = 0, updated = 0;
    for (const flag of flags) {
      const idx = data.flags.findIndex((f) => f.name === flag.name);
      if (idx >= 0) { data.flags[idx] = flag; updated++; }
      else { data.flags.push(flag); added++; }
    }
    await this.save(data);
    return { added, updated };
  }

  async markForRemoval(name: string, reason: string): Promise<Flag | undefined> {
    const data = await this.load();
    const idx = data.flags.findIndex((f) => f.name === name);
    if (idx < 0) return undefined;
    const flag = { ...data.flags[idx], status: 'archived' as const, reason };
    data.flags[idx] = flag;
    await this.save(data);
    return flag;
  }

  async setStatus(name: string, status: Flag['status'], reason?: string): Promise<Flag | undefined> {
    const data = await this.load();
    const idx = data.flags.findIndex((f) => f.name === name);
    if (idx < 0) return undefined;
    const flag = { ...data.flags[idx], status };
    if (reason !== undefined) flag.reason = reason;
    else if (status === 'active') delete flag.reason;
    data.flags[idx] = flag;
    await this.save(data);
    return flag;
  }
}
