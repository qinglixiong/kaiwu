import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 平台内漂移守护（只在 Kaiwu 平台仓库内生效，产品侧自动跳过）：
 * 1. AGENTS.snippet.md 已写入所有产品模板 AGENTS.md.tpl；
 * 2. templates/standalone/assets/ai-dev-control-plane 快照与平台源逐文件一致（忽略 .provenance.json）。
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSET_ROOT = path.resolve(HERE, '..');
const REPO_ROOT = path.resolve(ASSET_ROOT, '../../../..');
const SNAPSHOT_ROOT = path.join(REPO_ROOT, 'templates/standalone/assets/ai-dev-control-plane');

function listFiles(dir: string, prefix = ''): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? prefix + '/' + entry.name : entry.name;
    if (entry.isDirectory()) out.push(...listFiles(path.join(dir, entry.name), rel));
    else if (entry.isFile()) out.push(rel);
  }
  return out.sort();
}

test('AGENTS.snippet.md 已写入全部产品模板 AGENTS.md.tpl', (t) => {
  const profilesDir = path.join(REPO_ROOT, 'templates/profiles');
  if (!fs.existsSync(profilesDir)) {
    t.skip('不在平台仓库内，跳过 AGENTS 模板比对');
    return;
  }
  const snippet = fs.readFileSync(path.join(ASSET_ROOT, 'AGENTS.snippet.md'), 'utf8').trim();
  const templates = [
    ...fs.readdirSync(profilesDir).sort().map((name) => path.join(profilesDir, name, 'AGENTS.md.tpl')),
    path.join(REPO_ROOT, 'templates/standalone/AGENTS.md.tpl'),
  ];
  for (const file of templates) {
    assert.ok(fs.existsSync(file), `缺少产品模板：${path.relative(REPO_ROOT, file)}`);
    assert.ok(fs.readFileSync(file, 'utf8').includes(snippet), `${path.relative(REPO_ROOT, file)} 未包含 AGENTS.snippet.md 段落`);
  }
});

test('模板快照与平台资产源逐文件一致（忽略 .provenance.json）', (t) => {
  if (!fs.existsSync(SNAPSHOT_ROOT)) {
    t.skip('快照目录不存在（产品侧副本），跳过快照比对');
    return;
  }
  const sourceFiles = listFiles(ASSET_ROOT).filter((rel) => rel !== '.provenance.json');
  const snapshotFiles = listFiles(SNAPSHOT_ROOT).filter((rel) => rel !== '.provenance.json');
  assert.deepEqual(snapshotFiles, sourceFiles, '模板快照文件集合与平台资产源不一致');
  for (const rel of sourceFiles) {
    assert.equal(
      fs.readFileSync(path.join(ASSET_ROOT, rel)).equals(fs.readFileSync(path.join(SNAPSHOT_ROOT, rel))),
      true,
      `模板快照漂移：templates/standalone/assets/ai-dev-control-plane/${rel} 与平台资产源不一致`,
    );
  }
});
