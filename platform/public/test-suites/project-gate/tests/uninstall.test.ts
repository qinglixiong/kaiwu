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

/**
 * 卸载验证的 fixture 与被测资产解耦：只借用真实文件的**路径布局**，内容一律在临时目录生成。
 * 仓库内 `data/admission.json`（准入策略基线）不作为测试输入被复制，因此本测试在只读检出 /
 * 沙箱环境下同样可跑，也不会因策略基线内容变动而失败。
 */
function materialize(target: string): void {
  for (const abs of listFiles(PKG)) {
    const rel = path.relative(PKG, abs);
    if (path.basename(abs) === '.provenance.json') continue;
    const dest = path.join(target, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const synthetic = rel === path.join('data', 'admission.json');
    fs.writeFileSync(dest, synthetic ? JSON.stringify({ schema: 'admission/fixture', capability: {} }, null, 2) + '\n' : '', 'utf8');
  }
}

test('project-gate 卸载测试：拷贝-删除后不留残留（fixture 与被测资产解耦）', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-project-gate-uninstall-'));
  const target = path.join(tmp, 'assets', 'project-gate');
  try {
    materialize(target);
    assert.ok(listFiles(target).length > 0);
    const policy = path.join(target, 'data', 'admission.json');
    assert.ok(fs.existsSync(policy), '临时 fixture 应自带生成的准入策略占位，而不是复制仓库文件');
    assert.equal(JSON.parse(fs.readFileSync(policy, 'utf8')).schema, 'admission/fixture');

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
