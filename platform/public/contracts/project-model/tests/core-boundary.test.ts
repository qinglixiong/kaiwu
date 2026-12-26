import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_CORE_DIR,
  GATE_SCHEMA,
  isForbiddenSpecifier,
  scanCoreDirectory,
  scanSourceForForbiddenImports,
} from '../scripts/check-core-imports.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(HERE, '..');
const GATE = path.join(PACKAGE_ROOT, 'scripts/check-core-imports.ts');

test('current project-model core subpath has zero node:* or Node builtin imports', () => {
  const report = scanCoreDirectory(DEFAULT_CORE_DIR);
  assert.equal(report.schema, GATE_SCHEMA);
  assert.equal(report.ok, true, JSON.stringify(report.violations));
  assert.equal(report.violations.length, 0);
  assert.ok(report.scannedFiles >= 10, 'core should contain the pure semantic/validation modules');
});

test('gate rejects injected static, re-export, dynamic and require Node imports', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'kaiwu-core-gate-'));
  try {
    const core = path.join(root, 'core');
    mkdirSync(core, { recursive: true });
    writeFileSync(path.join(core, 'clean.ts'), "import { parseProjectManifest } from './parse.ts';\nexport const ok = typeof parseProjectManifest;\n");
    writeFileSync(path.join(core, 'bad.ts'), [
      "import fs from 'node:fs';",
      "import { join } from 'path';",
      "export { readFile } from 'node:fs/promises';",
      "export const load = () => import('node:os');",
      "export const crypto = require('crypto');",
      "export const dynamicBare = () => import('child_process');",
    ].join('\n'));

    const report = scanCoreDirectory(core);
    assert.equal(report.ok, false);
    assert.equal(report.scannedFiles, 2);
    const specifiers = report.violations.map((item) => item.specifier).sort();
    assert.deepEqual(specifiers, ['child_process', 'crypto', 'node:fs', 'node:fs/promises', 'node:os', 'path']);
    assert.ok(report.violations.every((item) => item.file === 'bad.ts'));
    assert.ok(report.violations.every((item) => item.line >= 1 && item.line <= 6));
    assert.ok(report.violations.some((item) => item.kind === 'dynamic'));
    assert.ok(report.violations.some((item) => item.kind === 'require'));
    assert.ok(report.violations.some((item) => item.kind === 'static'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('forbidden specifier classification covers node: prefix and bare builtins only', () => {
  assert.equal(isForbiddenSpecifier('node:fs'), true);
  assert.equal(isForbiddenSpecifier('fs/promises'), true);
  assert.equal(isForbiddenSpecifier('path'), true);
  assert.equal(isForbiddenSpecifier('./core/parse.ts'), false);
  assert.equal(isForbiddenSpecifier('ajv'), false);
  assert.equal(isForbiddenSpecifier('../../shared/types/index.js'), false);
});

test('gate CLI reports clean core with exit 0 and rejects an injected bad root with exit 1', () => {
  const clean = spawnSync(process.execPath, [GATE, '--json'], { encoding: 'utf8' });
  assert.equal(clean.status, 0, clean.stderr);
  const cleanReport = JSON.parse(clean.stdout) as { ok: boolean; violations: unknown[] };
  assert.equal(cleanReport.ok, true);
  assert.equal(cleanReport.violations.length, 0);

  const root = mkdtempSync(path.join(tmpdir(), 'kaiwu-core-gate-cli-'));
  try {
    writeFileSync(path.join(root, 'bad.ts'), "import fs from 'node:fs';\n");
    const bad = spawnSync(process.execPath, [GATE, '--root', root, '--json'], { encoding: 'utf8' });
    assert.equal(bad.status, 1, bad.stderr);
    const badReport = JSON.parse(bad.stdout) as { ok: boolean; violations: Array<{ specifier: string }> };
    assert.equal(badReport.ok, false);
    assert.equal(badReport.violations[0]?.specifier, 'node:fs');

    const missing = spawnSync(process.execPath, [GATE, '--root', path.join(root, 'missing')], { encoding: 'utf8' });
    assert.equal(missing.status, 2);
    const usage = spawnSync(process.execPath, [GATE, '--unknown-flag'], { encoding: 'utf8' });
    assert.equal(usage.status, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('public entry exports core and Node APIs while core entry stays runtime-neutral', async () => {
  const publicEntry = await import('../src/index.ts');
  const core = await import('../src/core/index.ts');

  for (const name of ['parseProjectManifest', 'validateProjectManifest', 'analyzeProjectManifest']) {
    assert.equal(typeof (publicEntry as Record<string, unknown>)[name], 'function', 'public export ' + name);
    assert.equal((publicEntry as Record<string, unknown>)[name], (core as Record<string, unknown>)[name], 'public entry reuses core ' + name);
  }
  assert.equal(typeof publicEntry.loadProjectManifest, 'function');
  assert.equal(typeof publicEntry.resolveProjectLocations, 'function');
  assert.equal(typeof publicEntry.resolveWorkspace, 'function');
  assert.equal('loadProjectManifest' in core, false, 'Node loader must not leak into core');
  assert.equal('resolveProjectLocations' in core, false, 'Node location resolver must not leak into core');
  assert.equal('resolveWorkspace' in core, false, 'Node workspace resolver must not leak into core');

  // No compatibility layer: pure modules live only under src/core/, never as root-level re-export shims.
  for (const removed of ['analyze.ts', 'budget.ts', 'capability-links.ts', 'graph.ts', 'location-glob.ts', 'parse.ts', 'projection.ts', 'semantic.ts', 'validate.ts', 'workspace-graph.ts', 'workspace-manifest.ts']) {
    assert.equal(existsSync(path.join(PACKAGE_ROOT, 'src', removed)), false, 'compatibility shim must not exist: ' + removed);
  }
});
