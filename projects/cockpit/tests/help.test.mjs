/**
 * 帮助中心一致性测试（R-HELP-01）
 * 运行：node --test projects/cockpit/tests/help.test.mjs
 * 零依赖：仅 node:test / node:assert / node:fs / node:path / node:child_process。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const helpDataFile = path.join(repoRoot, 'projects/cockpit/shared/data/help-topics.json');
const helpViewFile = path.join(repoRoot, 'projects/cockpit/shared/ui/help-view.mjs');
const helpPagesDir = path.join(repoRoot, 'projects/cockpit/modules/business/help/pages');
const gateFile = path.join(repoRoot, 'platform/governance/J03_rules/门禁/检查帮助.mjs');

const data = JSON.parse(fs.readFileSync(helpDataFile, 'utf8'));
const scopes = Array.isArray(data) ? data : [];

function walkStrings(value, visit) {
  if (typeof value === 'string') visit(value);
  else if (Array.isArray(value)) value.forEach((v) => walkStrings(v, visit));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => walkStrings(v, visit));
}

/* 与门禁 R-HELP-01a 同口径的仓库路径 token 提取（项目测试不越出项目根 import 治理脚本） */
const PATH_PREFIXES = ['projects', 'platform', 'AGENTS', 'example', 'foundation', 'shared', 'tests', 'assets', 'modules', 'kernel', 'frontends', 'backends', 'deploys', 'tools', 'docs', 'output', 'apps', 'verify', 'pages', 'ui', 'entry', 'shell', 'remote', 'kv', 'domain'];
const PREFIX_RE = new RegExp(`(?<![\\w./-])(?:\\./)?(?:${PATH_PREFIXES.join('|')})(?:/[A-Za-z0-9_.\\-]+)+/?`, 'g');
function findRepoPathTokens(text) {
  if (typeof text !== 'string') return [];
  const out = new Set();
  for (const m of text.matchAll(PREFIX_RE)) {
    const tok = m[0].replace(/^\.\//, '');
    if (/[<>{}$#?*…]|\.\.\./.test(tok)) continue;
    if (/^\d{4}\/\d{1,2}\/\d{1,2}$/.test(tok)) continue;
    const after = text[m.index + m[0].length] || '';
    if (/[<*{}$#?]/.test(after)) continue;
    out.add(tok);
  }
  return [...out];
}

test('help-topics.json 中所有仓库路径 token 都指向真实存在的文件/目录', () => {
  const missing = [];
  walkStrings(data, (text) => {
    for (const token of findRepoPathTokens(text)) {
      if (!fs.existsSync(path.join(repoRoot, token))) missing.push(token);
    }
  });
  assert.deepEqual([...new Set(missing)], [], `存在不可解析的仓库路径：${[...new Set(missing)].join(', ')}`);
});

test('三个 scope 的 topics.atomId 与 help page.json children.id 双向一致', () => {
  for (const scopeName of ['architecture', 'development', 'operations']) {
    const scope = scopes.find((s) => s.scope === scopeName);
    assert.ok(scope, `缺少 scope：${scopeName}`);
    const pageFile = path.join(helpPagesDir, scopeName, 'page.json');
    assert.ok(fs.existsSync(pageFile), `缺少帮助页面配置：${path.relative(repoRoot, pageFile)}`);
    const page = JSON.parse(fs.readFileSync(pageFile, 'utf8'));
    const pageIds = new Set((page.children || []).map((c) => String(c.id)));
    const topicIds = new Set((scope.topics || []).map((t) => String(t.atomId)));
    const onlyInPage = [...pageIds].filter((id) => !topicIds.has(id));
    const onlyInTopics = [...topicIds].filter((id) => !pageIds.has(id));
    assert.deepEqual(onlyInPage, [], `${scopeName} page.json 多出无对应 topic 的 id：${onlyInPage.join(', ')}`);
    assert.deepEqual(onlyInTopics, [], `${scopeName} page.json 缺少 topic：${onlyInTopics.join(', ')}`);
  }
});

test('help-view.mjs 无硬编码日期，且渲染引用数据字段 updatedAt', () => {
  const src = fs.readFileSync(helpViewFile, 'utf8');
  assert.equal(/\d{4}\/\d{1,2}\/\d{1,2}/.test(src), false, 'help-view.mjs 不得出现 yyyy/mm/dd 硬编码日期');
  assert.match(src, /updatedAt/, 'help-view.mjs 必须引用 updatedAt 数据字段');
  assert.match(src, /toText\([^)]*updatedAt/, 'updatedAt 必须经 toText() 投影渲染');
  assert.match(src, /record\.updatedAt\s*\?/, '历史持久化数据缺少 updatedAt 时须隐藏更新时间，不得渲染“更新于 undefined”');
  for (const scope of scopes) {
    assert.match(String(scope.updatedAt || ''), /^\d{4}-\d{2}-\d{2}$/, `${scope.scope} 缺少合法 updatedAt（YYYY-MM-DD）`);
  }
});

test('门禁 检查帮助.mjs 默认模式退出码 0（报告模式），--strict 干净时也为 0', () => {
  const def = spawnSync(process.execPath, [gateFile], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(def.status, 0, `默认模式应 exit 0，实际 ${def.status}\n${def.stdout}\n${def.stderr}`);
  const strict = spawnSync(process.execPath, [gateFile, '--strict'], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(strict.status, 0, `--strict 干净时应 exit 0，实际 ${strict.status}\n${strict.stdout}\n${strict.stderr}`);
});

test('门禁 --strict 模式无违规（含路径、page↔atom、日期三合一）', () => {
  const r = spawnSync(process.execPath, [gateFile, '--strict'], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(r.status, 0, `--strict 应 exit 0，实际 ${r.status}\n${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /帮助一致性检查通过/);
});
