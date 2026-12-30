import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');
const ROOT = path.resolve(PKG, '../../../..');
const CAP = 'checkbox';
const SOURCE = 'platform/frontend/components/checkbox';

function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(abs));
    else out.push(abs);
  }
  return out;
}

describe(CAP + ' 卸载测试', () => {
  it('出处路径与版本声明一致', () => {
    const desc = JSON.parse(fs.readFileSync(path.join(PKG, '.capability.json'), 'utf8'));
    const ver = JSON.parse(fs.readFileSync(path.join(PKG, 'version.json'), 'utf8'));
    assert.equal(desc.source, SOURCE);
    assert.equal(desc.version, ver.version);
    assert.equal(desc.contractSurface, true);
    assert.equal(desc.removable, true);
  });

  it('临时目录拷贝-删除后不留残留', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-uninstall-'));
    const target = path.join(tmp, 'assets', CAP);
    try {
      fs.mkdirSync(target, { recursive: true });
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
});
