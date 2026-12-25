#!/usr/bin/env node
// 起手模板门禁（P2）：templates/index.json 合法 + 每套模板可生成合规骨架并自测
//   - 注册表：A10 templates/index.json（id 唯一、字段齐全、builders 存在）
//   - 对每个模板：在 projects/.template-check-<id> 临时生成 → 校验 project.json / server.mjs /
//     modules/.../page.json+view.mjs / tests/*.test.mjs → 动态 import view 并调用（含 db 桩）→
//     断言页面模型 title/requiredSlots/content 合法 → 断言无原生控件残留 → 清理临时目录。
// 用法：node governance/J03_rules/门禁/检查起手模板.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadTemplateRegistry, listTemplates, scaffoldProjectFromTemplate } from '../../../design-system/A10_design_system/templates/scaffold.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../../../..');
const repoRoot = path.resolve(platformRoot, '..');
const errors = [];
const REQUIRED_META = ['id', 'title', 'description', 'runtime', 'module'];
const NATIVE_RE = /<select\b|<textarea\b|<dialog\b|type\s*=\s*["']?(?:date|datetime-local|number|file|checkbox|radio)\b/gi;

let reg = null;
try { reg = loadTemplateRegistry(); } catch (e) { errors.push(`templates/index.json 解析失败：${e.message}`); }
const templates = reg?.templates ?? [];
if (!Array.isArray(templates) || templates.length < 2) errors.push('templates/index.json 至少登记 landing 与 workbench 两套模板');
const ids = new Set();
for (const t of templates) {
  for (const k of REQUIRED_META) if (!t?.[k]) errors.push(`模板缺字段 ${k}：${JSON.stringify(t)}`);
  if (ids.has(t.id)) errors.push(`模板 id 重复：${t.id}`);
  ids.add(t.id);
}
for (const need of ['landing', 'workbench']) if (!ids.has(need)) errors.push(`缺少必需模板：${need}`);

for (const t of templates) {
  if (!t?.id) continue;
  const id = `tmpl-check-${t.id}-${process.pid}`;
  // 在仓库内 .local/（已忽略、不被项目扫描遍历）生成自检项目：既避免污染 projects/ 与并发门禁竞态，也可解析根 package.json 的 #层别名
  const tmpRoot = path.join(repoRoot, '.local', 'template-check', `${t.id}-${process.pid}`);
  fs.rmSync(tmpRoot, { recursive: true, force: true });
  fs.mkdirSync(tmpRoot, { recursive: true });
  const tmpDir = path.join(tmpRoot, 'projects', id);
  try {
    const out = scaffoldProjectFromTemplate({ rootDir: tmpRoot, id, title: `模板自检 ${t.title || t.id}`, template: t.id });
    const must = ['project.json', 'server.mjs', `modules/business/${t.module}/module.json`, `tests/${id}.test.mjs`];
    for (const f of must) if (!fs.existsSync(path.join(out.dir, f))) errors.push(`${t.id}: 生成物缺 ${f}`);
    const pj = JSON.parse(fs.readFileSync(path.join(out.dir, 'project.json'), 'utf8'));
    if (pj.id !== id) errors.push(`${t.id}: project.json id 不等于目录名`);
    if (pj.runtime !== t.runtime) errors.push(`${t.id}: runtime 应为 ${t.runtime}，实际 ${pj.runtime}`);
    if (t.runtime === 'standalone' && pj.entry !== `/${id}/`) errors.push(`${t.id}: standalone 模板 entry 应为 /${id}/`);
    // 页面模型自测（动态 import 生成 view）
    const modDir = path.join(out.dir, 'modules/business', t.module, 'pages');
    const pageDirs = fs.readdirSync(modDir).filter((n) => fs.existsSync(path.join(modDir, n, 'view.mjs')));
    if (!pageDirs.length) errors.push(`${t.id}: 未生成任何页面 view.mjs`);
    for (const pg of pageDirs) {
      const pageJson = JSON.parse(fs.readFileSync(path.join(modDir, pg, 'page.json'), 'utf8'));
      if (!pageJson.title) errors.push(`${t.id}/${pg}: page.json 缺 title`);
      const mod = await import(pathToFileURL(path.join(modDir, pg, 'view.mjs')).href + `?t=${Date.now()}-${pg}`);
      const view = mod.default;
      if (typeof view !== 'function') { errors.push(`${t.id}/${pg}: view.mjs 未默认导出函数`); continue; }
      const db = { list: () => [{ name: '示例' }] };
      const model = view({ page: { id: pg, icon: pageJson.icon || 'grid' }, db });
      if (!model || typeof model !== 'object') { errors.push(`${t.id}/${pg}: view 未返回页面模型`); continue; }
      if (!String(model.title ?? '').trim()) errors.push(`${t.id}/${pg}: 页面模型缺 title`);
      if (!Array.isArray(model.requiredSlots) || !model.requiredSlots.includes('main')) errors.push(`${t.id}/${pg}: 页面模型 requiredSlots 必须含 main`);
      if (!model.content) errors.push(`${t.id}/${pg}: 页面模型缺 content`);
    }
    // CLI 接入：统一入口 启动.mjs new <id> --template <id> 必须可用（真实仓库根之外用 --root 隔离）
    const cliRoot = path.join(tmpRoot, 'cli');
    fs.mkdirSync(cliRoot, { recursive: true });
    const cliId = `cli-${t.id}`;
    const cli = spawnSync(process.execPath, [path.join(repoRoot, '01_启动.mjs').replace('01_启动.mjs', '启动.mjs'), 'new', cliId, 'CLI 自检', '--template', t.id, '--root', cliRoot], { cwd: repoRoot, encoding: 'utf8' });
    if (cli.status !== 0) errors.push(`${t.id}: 启动.mjs new --template 失败：${(cli.stderr || cli.stdout || '').trim().split('\n')[0]}`);
    else if (!fs.existsSync(path.join(cliRoot, 'projects', cliId, 'project.json'))) errors.push(`${t.id}: CLI 未生成 projects/${cliId}/project.json`);
    // 原生控件残留（模板生成物必须 0）
    for (const f of out.files) {
      const abs = path.join(out.dir, f);
      if (!/\.(mjs|js|html|css)$/.test(f)) continue;
      const src = fs.readFileSync(abs, 'utf8');
      const hits = src.match(NATIVE_RE);
      if (hits) errors.push(`${t.id}: 生成物 ${f} 含原生控件标记（${[...new Set(hits)].join('、')}）`);
    }
  } catch (e) {
    errors.push(`${t.id}: 生成/自测异常：${e.message}`);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

if (errors.length) {
  console.error('✗ 起手模板门禁未通过：');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log(`✓ 起手模板：${templates.length} 套模板（${[...ids].join(' / ')}）生成物结构/页面模型/无原生控件自检通过`);
