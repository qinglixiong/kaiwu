#!/usr/bin/env node
/**
 * 层内结构门禁（R-CN-08..10）：给 83 个层做逐层体检，输出每一层的状态。
 *
 *   R-CN-08 层卡合规：每层 README 必须存在，且八项字段齐全（目录/环位/放什么/不放什么/
 *            允许依赖/完成检查/行业参考/详则），「目录」必须与实际路径一致。
 *   R-CN-09 未建即标注：层内只有 Markdown（无代码/契约/生成物）即判为「未建」，
 *            不算错误，但必须在验收台上显示为未建，不许混进已验收。
 *   R-CN-10 建层必有看守：出现产物类文件（.mjs/.js/.ts/.json/.css/.html/.svg）即判为
 *            「已建」，必须在统一检查入口声明该层的门禁；未声明只报警告，不拦构建。
 *
 * 用法：
 *   node 检查层结构.mjs           人读输出
 *   node 检查层结构.mjs --json    机器读输出（给 J10 验收台与 检查全部 --status 用）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLayerMeta } from '../../../quality/J06_scripts/脚本/lib/layer-meta.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../../..'); // platform/
const asJson = process.argv.includes('--json');
const errors = [];
const warnings = [];

const meta = loadLayerMeta(root, { fresh: true });
const rows = meta.rows.map((r) => ({ code: r.code, name: r.name, relPath: r.relPath }));
if (!rows.length) {
  console.error('层表解析失败：governance/J02_docs/历史归档/分层标准-旧版-15-System-83-Layer.md §三');
  process.exit(2);
}

const ARTIFACT_EXT = new Set(['.mjs', '.js', '.ts', '.json', '.css', '.html', '.svg', '.yml', '.yaml', '.sh', '.toml']);
const FIELDS = ['目录：', '六边形环位：', '放什么：', '不放什么：', '允许依赖：', '完成检查：', '行业参考：', '详则：'];

/* 统一检查入口里声明了哪些层（'A01' 形式出现在 steps 的第三列） */
const runner = fs.readFileSync(path.join(root, 'quality/J06_scripts/脚本/检查全部.mjs'), 'utf8');
const declared = new Set([...runner.matchAll(/,\s*'([A-J]\d{2})'\]/g)].map((m) => m[1]));

/* A05/J05 层内门禁声明：脚本与本文件同目录，主代理接入 检查全部.mjs 后两处声明并轨 */
const LAYER_GATES = { A05: '检查A05层内.mjs', J05: '检查J05层内.mjs' };
for (const [code, gate] of Object.entries(LAYER_GATES)) {
  if (!fs.existsSync(path.join(here, gate))) errors.push(`${code} 层内门禁脚本缺失：${gate}`);
  else declared.add(code);
}

function walkFiles(dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'absorbed') continue; /* 保真存档区不进本层规则（分层标准·absorbed），不算本层产物 */
      walkFiles(abs, acc);
    }
    else acc.push(abs);
  }
  return acc;
}

const layers = {};
let built = 0;
let todo = 0;

for (const { code, name, relPath } of rows) {
  const rel = relPath;
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) {
    errors.push(`${code} 层目录不存在：${rel}`);
    continue;
  }
  const issues = [];

  /* R-CN-08 层卡 */
  const readme = path.join(abs, 'README.md');
  if (!fs.existsSync(readme)) {
    issues.push('缺 README.md 层卡');
  } else {
    const txt = fs.readFileSync(readme, 'utf8');
    /* J02/J03/J04 为人工维护的当前导航入口（layer-card: curated），不要求旧 8 项层卡字段。 */
    if (!txt.startsWith('<!-- layer-card: curated -->')) {
      const missing = FIELDS.filter((f) => !txt.includes(f));
      if (missing.length) issues.push('层卡缺字段：' + missing.join(''));
      const m = txt.match(/- 目录：`([^`]+)`/);
      if (m && m[1] !== rel + '/') issues.push(`层卡目录字段与实际不一致：${m[1]} ≠ ${rel}/`);
    }
  }

  /* R-CN-09 / R-CN-10 建层判定 */
  const files = walkFiles(abs);
  const artifacts = files.filter((f) => ARTIFACT_EXT.has(path.extname(f).toLowerCase()));
  const state = artifacts.length ? 'built' : 'todo';
  if (state === 'built') {
    built++;
    if (!declared.has(code)) warnings.push(`${code} ${name} 已有 ${artifacts.length} 个产物类文件，但统一检查未声明该层门禁`);
  } else {
    todo++;
  }

  const ok = issues.length === 0;
  if (!ok) errors.push(`${code} ${name}：${issues.join('；')}`);
  layers[code] = { name, dir: rel, state, ok, artifacts: artifacts.length, issues };
}

const summary = { total: rows.length, built, todo, errors: errors.length, warnings: warnings.length };

if (asJson) {
  process.stdout.write(JSON.stringify({ schema: 'layer-structure/1', summary, layers, errors, warnings }, null, 2) + '\n');
} else {
  console.log(`层结构：共 ${summary.total} 层 · 已建 ${built} · 未建 ${todo} · 错误 ${summary.errors} · 警告 ${summary.warnings}`);
  for (const [code, L] of Object.entries(layers)) {
    if (L.ok) continue;
    console.log(`  ✗ ${code} ${L.name}：${L.issues.join('；')}`);
  }
  for (const w of warnings) console.log(`  ! ${w}`);
}

if (errors.length) process.exit(1);
