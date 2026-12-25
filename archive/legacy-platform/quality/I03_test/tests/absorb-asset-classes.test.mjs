// 内化资产类目（R-CN-30）契约测试：分区、九节操作卡、设计层领域边界与项目配置口径
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url)); // platform/
const REPO = join(ROOT, '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const exists = (p) => existsSync(join(ROOT, p)) || existsSync(join(REPO, p));
const registry = JSON.parse(read('governance/J02_docs/内化资产类目.json'));

test('资产类目登记 schema 与 AC01–AC10 完整', () => {
  assert.equal(registry.schema, 'absorb-asset-classes/1');
  assert.deepEqual(registry.classes.map((c) => c.id), ['AC01', 'AC02', 'AC03', 'AC04', 'AC05', 'AC06', 'AC07', 'AC08', 'AC09', 'AC10']);
});

test('AC02–AC10 对 83 层不重不漏', () => {
  const reuse = JSON.parse(read('governance/J02_docs/复用类别.json'));
  const all = Object.keys(reuse.cats);
  assert.equal(all.length, 83);
  const seen = new Map();
  for (const c of registry.classes) {
    for (const layer of c.layers || []) {
      assert.ok(!seen.has(layer), `${layer} 同时归 ${seen.get(layer)} 与 ${c.id}`);
      seen.set(layer, c.id);
    }
  }
  assert.deepEqual([...seen.keys()].sort(), [...all].sort());
});

test('设计层领域互斥·全域唯一源在 AC02 登记在位', () => {
  const ac02 = registry.classes.find((c) => c.id === 'AC02');
  const b = ac02.design_domain_boundary;
  assert.equal(b.principle, '领域互斥·全域唯一源');
  const theme = b.domains.theme.owns.join('|');
  for (const w of ['色', '字体', '字号', '行高', '圆角', '阴影']) assert.ok(theme.includes(w));
  assert.ok(b.domains.theme.forbids.join('|').includes('布局'));
  const shell = b.domains.shell.owns.join('|');
  for (const w of ['区域结构', '槽位', '壳几何', '交互能力', '响应式', '壳级动效行为', '能力声明']) assert.ok(shell.includes(w));
  assert.ok(b.domains.shell.forbids.join('|').includes('按主题名分支'));
  assert.ok(b.domains.shell.forbids.join('|').includes('自带默认主题'));
  assert.ok(b.domains.motion.owns.join('|').includes('减少动效规范'));
  assert.ok(ac02.compat_matrix.includes('不设壳×主题兼容矩阵'));
  assert.ok(registry.shared.design_domain_rule.includes('领域互斥'));
});

test('项目配置只留 shell 与 theme，取消 appearance，缺省取 shell.config.mjs', () => {
  const ac02 = registry.classes.find((c) => c.id === 'AC02');
  const pc = ac02.design_domain_boundary.project_config;
  assert.deepEqual(pc.allowed_fields, ['shell', 'theme']);
  assert.ok(pc.removed_fields.includes('appearance'));
  assert.ok(pc.defaults_from.join('|').includes('shell.config.mjs design.shell'));
  assert.ok(pc.defaults_from.join('|').includes('shell.config.mjs design.theme'));
  const rules = pc.rules.join('|');
  for (const kw of ['不设壳×主题兼容矩阵', '任意壳×任意主题', '验收台默认壳保留原样', '驾驶舱五区']) assert.ok(rules.includes(kw));
  const cfg = readFileSync(join(REPO, 'shell.config.mjs'), 'utf8');
  assert.match(cfg, /design\s*:\s*\{[\s\S]*?\bshell\s*:/);
  assert.match(cfg, /design\s*:\s*\{[\s\S]*?\btheme\s*:/);
});

test('每类操作卡九节齐全且示例路径真实存在', () => {
  const sections = registry.shared.card_sections;
  for (const c of registry.classes) {
    assert.ok(exists(c.card), `${c.id} 操作卡不存在：${c.card}`);
    const txt = read(c.card);
    for (const h of sections) assert.ok(txt.includes(h), `${c.id} 缺章节 ${h}`);
    for (const ex of c.example_paths) assert.ok(exists(ex), `${c.id} 示例路径不存在：${ex}`);
  }
});

test('内化登记 active 条目声明合法 asset_classes 且 kernel_layers 属对应类目', () => {
  const reg = JSON.parse(read('governance/J02_docs/内化登记.json'));
  const byId = new Map(registry.classes.map((c) => [c.id, new Set(c.layers)]));
  for (const e of reg.entries.filter((x) => x.status === 'active')) {
    assert.ok(Array.isArray(e.asset_classes) && e.asset_classes.length, `${e.name} 缺 asset_classes`);
    for (const a of e.asset_classes) assert.ok(byId.has(a), `${e.name} 类目未登记：${a}`);
    const allowed = new Set(e.asset_classes.flatMap((a) => [...byId.get(a)]));
    for (const l of e.isolation?.kernel_layers || []) assert.ok(allowed.has(l), `${e.name} kernel_layers ${l} 不在类目层码内`);
  }
});

test('R-CN-30 门禁脚本实跑通过', () => {
  const r = spawnSync(process.execPath, ['platform/quality/J06_scripts/脚本/检查内化与教学.mjs'], { cwd: REPO, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.match(r.stdout, /内化与(教学|资产登记)门禁绿/);
});