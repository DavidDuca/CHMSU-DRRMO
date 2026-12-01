 
/**
 * Documentation drift guards. These fail when code and docs disagree, so the docs cannot silently go stale:
 *  - the generated collection reference must match the Mongoose models
 *  - every route must be documented in docs/API_DOCUMENTATION.md, and every documented route must exist
 *  - every server environment variable must appear in docs/ENVIRONMENT_VARIABLES.md and server/.env.example
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { renderSchemaDocs } from '../scripts/schemaDocs';

const root = join(__dirname, '../../..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

function liveRoutes(): string[] {
  const out: string[] = [];
  const stack = (createApp() as any)._router.stack as any[];
  for (const layer of stack) {
    if (layer.route) {
      for (const m of Object.keys(layer.route.methods)) out.push(`${m.toUpperCase()} ${layer.route.path}`);
    } else if (layer.name === 'router') {
      const mount = layer.regexp.source.replace('\\/?(?=\\/|$)', '').replace(/^\^/, '').replace(/\\\//g, '/');
      for (const l of layer.handle.stack) {
        if (!l.route) continue;
        for (const m of Object.keys(l.route.methods)) out.push(`${m.toUpperCase()} ${mount}${l.route.path === '/' ? '' : l.route.path}`);
      }
    }
  }
  return out.sort();
}

describe('documentation stays in sync with the code', () => {
  it('DATABASE_SCHEMA.md collection reference matches the Mongoose models (run: npm run docs:schema)', () => {
    const doc = read('docs/DATABASE_SCHEMA.md');
    const block = doc.slice(doc.indexOf('<!-- BEGIN GENERATED -->') + '<!-- BEGIN GENERATED -->'.length, doc.indexOf('<!-- END GENERATED -->')).trim();
    expect(block).toBe(renderSchemaDocs().trim());
  });

  it('API_DOCUMENTATION.md documents exactly the routes the server exposes', () => {
    const documented = [...read('docs/API_DOCUMENTATION.md').matchAll(/^### `(GET|POST|PUT|PATCH|DELETE) (\S+)`/gm)].map((m) => `${m[1]} ${m[2]}`).sort();
    const live = liveRoutes();
    expect(live.length).toBeGreaterThan(60);
    expect(live.filter((r) => !documented.includes(r)), 'routes missing from the docs').toEqual([]);
    expect(documented.filter((r) => !live.includes(r)), 'documented routes that do not exist').toEqual([]);
  });

  it('every server environment variable is documented and present in .env.example', () => {
    const schema = readFileSync(join(root, 'server/src/config/env.ts'), 'utf8');
    const keys = [...schema.matchAll(/^ {2}([A-Z][A-Z0-9_]+):/gm)].map((m) => m[1]);
    expect(keys.length).toBeGreaterThan(30);
    const doc = read('docs/ENVIRONMENT_VARIABLES.md');
    const example = read('server/.env.example');
    expect(keys.filter((k) => !doc.includes(`\`${k}\``)), 'missing from ENVIRONMENT_VARIABLES.md').toEqual([]);
    expect(keys.filter((k) => !new RegExp(`^#?\\s*${k}=`, 'm').test(example)), 'missing from server/.env.example').toEqual([]);
  });

  it('client environment variables are documented', () => {
    const doc = read('docs/ENVIRONMENT_VARIABLES.md');
    for (const k of ['VITE_API_URL', 'VITE_GOOGLE_CLIENT_ID']) expect(doc).toContain(`\`${k}\``);
  });
});
