import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');

function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(abs));
    else out.push(abs);
  }
  return out;
}

test('project-gate 卸载测试：拷贝-删除后不留残留', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-project-gate-uninstall-'));
  const target = path.join(tmp, 'assets', 'project-gate');
  try {
    for (const abs of listFiles(PKG)) {
      if (path.basename(abs) === '.provenance.json') continue;
      const dest = path.join(target, path.relative(PKG, abs));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(abs, dest);
    }
    assert.ok(listFiles(target).length > 0);
    fs.rmSync(target, { recursive: true, force: true });
    assert.equal(fs.existsSync(target), false);
    assert.deepEqual(fs.readdirSync(path.join(tmp, 'assets')), []);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('project-gate 声明与版本一致', () => {
  const desc = JSON.parse(fs.readFileSync(path.join(PKG, '.capability.json'), 'utf8'));
  const version = JSON.parse(fs.readFileSync(path.join(PKG, 'version.json'), 'utf8'));
  const manifest = JSON.parse(fs.readFileSync(path.join(PKG, 'manifest.json'), 'utf8'));
  assert.equal(desc.source, 'platform/public/test-suites/project-gate');
  assert.equal(desc.version, version.version);
  assert.equal(desc.version, manifest.version);
  assert.equal(desc.contractSurface, true);
  assert.equal(desc.removable, true);
});