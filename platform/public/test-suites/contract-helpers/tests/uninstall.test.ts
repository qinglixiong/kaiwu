import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');
const ROOT = path.resolve(PKG, '../../../..');
const CAP = "contract-helpers";
const SOURCE = "platform/public/test-suites/contract-helpers";

function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(abs));
    else out.push(abs);
  }
  return out;
}

describe('contract-helpers 卸载测试', () => {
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

  it('删除本包后平台桶内其它能力包零引用', () => {
    const importRe = new RegExp('(?:from|import\\s*\\()\\s*[\x27"]\\.?[^\x27"]*' + CAP + '(?:/|\\.|\x27|")');
    const buckets = ['frontend', 'backend', 'public'];
    for (const bucket of buckets) {
      const dir = path.join(ROOT, 'platform', bucket);
      if (!fs.existsSync(dir)) continue;
      for (const abs of listFiles(dir)) {
        const rel = path.relative(ROOT, abs);
        if (rel.startsWith(SOURCE + '/')) continue;
        if (!/\.(ts|mjs|js|json)$/.test(abs)) continue;
        assert.equal(importRe.test(fs.readFileSync(abs, 'utf8')), false, '存在跨包引用：' + rel);
      }
    }
  });
});
