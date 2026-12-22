import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { renderRecipes, renderOverviewTable, renderRecipeSection, buildAll } from '../build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const genRoot = path.resolve(here, '..');
const platformRoot = path.resolve(genRoot, '../../../..');
const recipesFile = path.join(platformRoot, 'governance/J05_assets/recipes/recipes.json');
const recipes = JSON.parse(fs.readFileSync(recipesFile, 'utf8'));

test('渲染：README 含生成头、用法命令、三条配方与总表关键列', () => {
  const md = renderRecipes(recipes);
  assert.match(md, /自动生成：recipes 生成器产出/);
  assert.ok(md.includes('黄金路径配方'));
  assert.ok(md.includes('node platform/quality/J06_scripts/脚本/新建项目.mjs --id <id> --title "<标题>" --recipe <配方id>'));
  assert.ok(md.includes('勿手改'));
  for (const r of recipes.recipes) {
    assert.ok(md.includes(r.id), `缺配方 ${r.id}`);
    assert.ok(md.includes(r.title));
    assert.ok(md.includes(r.scaffold.runtime));
    assert.ok(md.includes(r.scaffold.shell));
    assert.ok(md.includes(r.scaffold.appearance));
    for (const s of [...r.requiredSystems, ...r.optionalSystems]) assert.ok(md.includes(`\`${s}\``), `缺系统 ${s}`);
    for (const [k, v] of Object.entries(r.versions)) assert.ok(md.includes(`${k} ${v}`));
    for (const ex of r.examples) assert.ok(md.includes(ex));
  }
});

test('渲染：总表每行含必选/可选/版本/装配/场景/示例，详情小节含适用场景与版本表', () => {
  const table = renderOverviewTable(recipes.recipes);
  assert.match(table, /^\| 配方 \| 标题 \| 适用场景 \| 必选系统 \| 可选系统 \| 版本范围 \| 默认装配 \| 示例 \|/m);
  assert.equal(table.split('\n').length, recipes.recipes.length + 2);
  for (const line of table.split('\n')) {
    assert.match(line, /^\|.*\|$/, `总表行必须首尾带竖线：${line}`);
    assert.equal(line.split('|').length, 10, `总表行必须有 8 列：${line}`);
  }
  const section = renderRecipeSection(recipes.recipes[0]);
  assert.ok(section.includes('适用场景'));
  assert.ok(section.includes('版本范围'));
  assert.ok(section.includes('默认装配'));
  assert.ok(section.includes('示例项目'));
});

test('buildAll：输出 Map 指向 governance/J05_assets/recipes/README.md 且内容等于渲染结果', () => {
  const files = buildAll();
  const want = path.join(platformRoot, 'governance/J05_assets/recipes/README.md');
  assert.ok(files.has(want));
  assert.equal(files.get(want), renderRecipes(recipes));
});

test('生成物与正本一致（--check 通过）', () => {
  const r = spawnSync(process.execPath, [path.join(genRoot, 'build.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr || r.stdout);
});
