import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseFlags, detectFormat } from '../src/parser.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (n: string) => readFileSync(join(here, 'fixtures', n), 'utf8');

describe('parseFlags', () => {
  it('parses YAML', () => {
    const r = parseFlags(fixture('valid.yaml'), 'yaml');
    expect(r.errors).toHaveLength(0);
    expect(r.flags).toHaveLength(2);
    expect(r.flags[0]).toMatchObject({ name: 'new-checkout', owner: 'payments-team', status: 'active', createdAt: '2024-01-15', expiresAt: '2025-06-01' });
  });
  it('parses JSON', () => {
    const r = parseFlags(fixture('valid.json'), 'json');
    expect(r.errors).toHaveLength(0);
    expect(r.flags[0].name).toBe('a');
  });
  it('parses CSV', () => {
    const r = parseFlags(fixture('valid.csv'), 'csv');
    expect(r.errors).toHaveLength(0);
    expect(r.flags).toHaveLength(2);
    expect(r.flags[1].expiresAt).toBeUndefined();
  });
  it('parses env', () => {
    const r = parseFlags(fixture('valid.env'), 'env');
    expect(r.errors).toHaveLength(0);
    expect(r.flags).toHaveLength(2);
    expect(r.flags[0]).toMatchObject({ name: 'new-checkout', owner: 'payments-team', status: 'active' });
  });
  it('reports validation errors and keeps valid entries', () => {
    const r = parseFlags(fixture('invalid.yaml'), 'yaml');
    expect(r.flags).toHaveLength(1);
    expect(r.flags[0].name).toBe('ok-flag');
    expect(r.errors.length).toBeGreaterThanOrEqual(3);
  });
  it('returns parse error on malformed JSON', () => {
    const r = parseFlags('{not json', 'json');
    expect(r.flags).toHaveLength(0);
    expect(r.errors[0].message).toMatch(/parse error/);
  });
  it('detects format from filename', () => {
    expect(detectFormat('a.yaml')).toBe('yaml');
    expect(detectFormat('a.json')).toBe('json');
    expect(detectFormat('a.csv')).toBe('csv');
    expect(detectFormat('a.env')).toBe('env');
  });
});
