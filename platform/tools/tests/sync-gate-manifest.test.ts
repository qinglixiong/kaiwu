import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GATE_MANIFEST_REL, SOURCE_REL, checkGateManifest, syncGateManifest } from '../sync-gate-manifest.ts';

function fixture(): { root: string; cleanup: () => void } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-gate-manifest-'));
  for (const rel of [SOURCE_REL, GATE_MANIFEST_REL]) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  }
  fs.writeFileSync(path.join(root, SOURCE_REL), JSON.stringify({ schema: 'kaiwu.asset-version-manifest/1', entries: [{ asset: 'button', version: '0.5.0' }] }, null, 2) + '\n');
  return { root, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test('门禁随包清单由真源逐字节同步，重复同步无变更', () => {
  const f = fixture();
  try {
    assert.equal(syncGateManifest({ repoRoot: f.root }).changed, true);
    assert.equal(checkGateManifest({ repoRoot: f.root }).ok, true);
    assert.equal(syncGateManifest({ repoRoot: f.root }).changed, false);
    assert.equal(
      fs.readFileSync(path.join(f.root, GATE_MANIFEST_REL), 'utf8'),
      fs.readFileSync(path.join(f.root, SOURCE_REL), 'utf8'),
    );
  } finally { f.cleanup(); }
});

test('真源变更后校验失败并指出重新同步方式', () => {
  const f = fixture();
  try {
    syncGateManifest({ repoRoot: f.root });
    fs.writeFileSync(path.join(f.root, SOURCE_REL), JSON.stringify({ schema: 'kaiwu.asset-version-manifest/1', entries: [] }, null, 2) + '\n');
    const result = checkGateManifest({ repoRoot: f.root });
    assert.equal(result.ok, false);
    assert.match(result.detail, /sync-gate-manifest\.ts/);
  } finally { f.cleanup(); }
});

test('随包清单缺失时校验失败', () => {
  const f = fixture();
  try {
    const result = checkGateManifest({ repoRoot: f.root });
    assert.equal(result.ok, false);
    assert.match(result.detail, /缺失/);
  } finally { f.cleanup(); }
});
