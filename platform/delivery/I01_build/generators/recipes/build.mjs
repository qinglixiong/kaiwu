#!/usr/bin/env node
// recipes：把黄金路径配方正本 recipes.json（schema kaiwu.recipes/1）投影成 governance/J05_assets/recipes/README.md。
//   node build.mjs          重建 README.md（配方总表 + 每条配方详情）
//   node build.mjs --check 只比对：缺失或过期即退出 1
// 口径：recipes.json 是唯一正本，README.md 是投影、不手改；改配方先改 recipes.json，
//       再跑本生成器与门禁 检查配方.mjs（ADR-0048 / R-ARCH-13）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../../..');
const recipesDir = path.join(platformRoot, 'governance/J05_assets/recipes');
const recipesFile = path.join(recipesDir, 'recipes.json');
const readmeFile = path.join(recipesDir, 'README.md');
const check = process.argv.includes('--check');
const GENERATED_HEAD = '<!-- 自动生成：recipes 生成器产出，勿手改；源＝governance/J05_assets/recipes/recipes.json；重跑 node platform/delivery/I01_build/generators/recipes/build.mjs -->';

export const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').trim();
const systemList = (arr) => (Array.isArray(arr) && arr.length ? arr.map((s) => `\`${cell(s)}\``).join('、') : '—');
const versionList = (versions) => Object.entries(versions || {}).map(([k, v]) => `\`${cell(k)} ${cell(v)}\``).join('、');
const scaffoldText = (sc) => `runtime=\`${cell(sc?.runtime)}\` / shell=\`${cell(sc?.shell)}\` / appearance=\`${cell(sc?.appearance)}\``;
const exampleList = (arr) => (Array.isArray(arr) && arr.length ? arr.map((p) => `\`${cell(p)}\``).join('、') : '—');

export function renderOverviewTable(recipes) {
  const lines = [
    '| 配方 | 标题 | 适用场景 | 必选系统 | 可选系统 | 版本范围 | 默认装配 | 示例 |',
    '|---|---|---|---|---|---|---|---|',
  ];
  for (const r of recipes) {
    const when = (r.whenToUse || []).map(cell).join('；');
    lines.push('| ' + [
      `\`${cell(r.id)}\``,
      cell(r.title),
      when,
      systemList(r.requiredSystems),
      systemList(r.optionalSystems),
      versionList(r.versions),
      scaffoldText(r.scaffold),
      exampleList(r.examples),
    ].join(' | ') + ' |');
  }
  return lines.join('\n');
}

export function renderRecipeSection(r) {
  const lines = [`### \`${cell(r.id)}\` · ${cell(r.title)}`, ''];
  lines.push(cell(r.description), '');
  lines.push('**适用场景**');
  for (const w of r.whenToUse || []) lines.push(`- ${cell(w)}`);
  lines.push('', `**默认装配**：${scaffoldText(r.scaffold)}`, '');
  lines.push(`**必选系统**：${systemList(r.requiredSystems)}`);
  lines.push(`**可选系统**：${systemList(r.optionalSystems)}`, '');
  lines.push('**版本范围**');
  lines.push('');
  lines.push('| 系统 | 版本范围 |', '|---|---|');
  for (const [k, v] of Object.entries(r.versions || {})) lines.push(`| \`${cell(k)}\` | \`${cell(v)}\` |`);
  lines.push('', `**示例项目**：${exampleList(r.examples)}`, '');
  return lines.join('\n');
}

export function renderRecipes(data) {
  const recipes = Array.isArray(data?.recipes) ? data.recipes : [];
  const lines = [
    GENERATED_HEAD,
    '',
    '# 黄金路径配方（Golden Path Recipes）',
    '',
    '> 本文件由 recipes 生成器从 `governance/J05_assets/recipes/recipes.json` 投影，**勿手改**；改配方先改正本，再跑 `node platform/delivery/I01_build/generators/recipes/build.mjs` 与门禁 `node platform/governance/J03_rules/门禁/检查配方.mjs`（ADR-0048 / R-ARCH-13）。',
    '',
    '黄金路径配方是“想做哪类项目先按哪套标准起步”的可验证装配：每条配方写明默认装配（runtime / shell / appearance）、必选系统、可选系统、版本范围、适用场景与示例项目。',
    '',
    '## 用法',
    '',
    '```bash',
    'node platform/quality/J06_scripts/脚本/新建项目.mjs --id <id> --title "<标题>" --recipe <配方id>',
    '```',
    '',
    '- 必选系统由配方自动装配；`--systems` 仅可追加配方声明的可选系统，追加其他系统会被拒绝并列出允许项。',
    '- 生成的 `projects/<id>/project.json` 会写入 `"recipe": "<配方id>"` 记录来源；配方门禁校验声明 recipe 的项目与配方一致（runtime、systems 覆盖必选且不超出必选＋可选）。',
    '',
    '## 配方总表',
    '',
    renderOverviewTable(recipes),
    '',
    '## 配方详情',
    '',
  ];
  for (const r of recipes) lines.push(renderRecipeSection(r), '');
  lines.push('---', '');
  lines.push('配方正本：[`recipes.json`](./recipes.json)；门禁：`node platform/governance/J03_rules/门禁/检查配方.mjs`。');
  return lines.join('\n');
}

export function buildAll() {
  const data = JSON.parse(fs.readFileSync(recipesFile, 'utf8'));
  const files = new Map();
  files.set(readmeFile, renderRecipes(data));
  return files;
}

function main() {
  const files = buildAll();
  if (check) {
    const problems = [];
    for (const [f, want] of files) {
      if (!fs.existsSync(f)) problems.push(`缺生成物：${path.relative(platformRoot, f)}`);
      else if (fs.readFileSync(f, 'utf8') !== want) problems.push(`生成物过期：${path.relative(platformRoot, f)}`);
    }
    if (problems.length) {
      console.error(`✗ recipes 生成物不一致（${problems.length} 项）：\n- ${problems.join('\n- ')}`);
      process.exit(1);
    }
    console.log(`recipes 生成物一致：${files.size} 个文件`);
    return;
  }
  for (const [f, text] of files) {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  }
  console.log(`recipes 已重建：${files.size} 个文件（${path.relative(platformRoot, readmeFile)}）`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
