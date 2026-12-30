import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 平台内漂移守护（只在 Kaiwu 平台仓库内生效，产品侧自动跳过）：
 * AGENTS.snippet.md 已写入所有产品模板 AGENTS.md.tpl。
 * 随包副本本身已取消：产品侧由生成器从本资产源注入，出处凭证在生成期按源现算。
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSET_ROOT = path.resolve(HERE, '..');
const REPO_ROOT = path.resolve(ASSET_ROOT, '../../../..');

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
