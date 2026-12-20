#!/usr/bin/env node
/**
 * 验收台构建器：扫描仓库 → 树 + 内容 → 单文件壳。
 * 手写的只有 src/shell/{index.template.html,shell.css,shell.js}；
 * 结构、文档、契约、视图全部由本脚本从源头生成。
 * 用法：node build.mjs [--check]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { scanRepo } from './scan.mjs';
import { tokensPage } from './views/tokens-page.mjs';
import { iconsPage } from './views/icons-page.mjs';
import { contractsPage } from './views/contracts-page.mjs';
import { viewLayerPage } from './views/view-layer-page.mjs';
import { interactionPage } from './views/interaction-page.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const consoleDir = path.resolve(here, '..');
const skeleton = path.resolve(consoleDir, '../..');
const repoRoot = path.resolve(skeleton, '..');
const checkOnly = process.argv.includes('--check');
const noStatus = process.argv.includes('--no-status');

const read = (p) => fs.readFileSync(p, 'utf8');
const readJson = (p) => JSON.parse(read(p));
const a10 = path.join(skeleton, 'A_client/A10_design_system');
const a01 = path.join(skeleton, 'A_client/A01_view');
const a02 = path.join(skeleton, 'A_client/A02_interaction');

const fixtures = readJson(path.join(here, 'views/fixtures.json'));
const contracts = readJson(path.join(a01, 'contracts/components.json')).components;
const catalog = readJson(path.join(a10, 'registry/catalog.json'));

const { nodes, contents } = scanRepo(repoRoot);

/* 生成视图：挂到所属层目录下，路径用 ~ 前缀避免与真实文件重名 */
const VIEWS = [
  { p: 'skeleton/A_client/A10_design_system/~设计系统亮色', t: '设计系统 · 亮色', layer: 'A10', html: tokensPage({ repoRoot, dark: false, fixtures, contracts, catalog }) },
  { p: 'skeleton/A_client/A10_design_system/~设计系统暗色', t: '设计系统 · 暗色', layer: 'A10', html: tokensPage({ repoRoot, dark: true, fixtures, contracts, catalog }), dark: true },
  { p: 'skeleton/A_client/A10_design_system/~图标总览', t: '图标总览', layer: 'A10', html: iconsPage({ a10Dir: a10 }) },
  { p: 'skeleton/A_client/A10_design_system/~组件契约矩阵', t: '组件契约矩阵', layer: 'A10', html: contractsPage({ catalog, contracts }) },
  { p: 'skeleton/A_client/A01_view/~视图层外壳', t: '视图层 · 外壳', layer: 'A01', html: viewLayerPage({ a01Dir: a01 }) },
  { p: 'skeleton/A_client/A02_interaction/~交互契约矩阵', t: '交互契约矩阵', layer: 'A02', html: interactionPage({ a02Dir: a02 }) },
];

for (const v of VIEWS) {
  nodes.push({ p: v.p, t: v.t, d: 0, k: 'view', layer: v.layer });
  contents[v.p] = { needs: 'design', theme: v.dark ? 'dark' : undefined, html: v.html };
}

for (const [p, html] of Object.entries(contents)) {
  if (typeof html === 'string') contents[p] = { needs: 'base', html };
}

/* 样式：令牌与外观都来自 A10 生成物，壳自己只写布局 */
const tokensCss = read(path.join(a10, 'tokens/generated/tokens.css')) + '\n' + read(path.join(a10, 'tokens/generated/themes.css'));
const lookCss = fs
  .readdirSync(path.join(a10, 'components'))
  .flatMap((c) => {
    const dir = path.join(a10, 'components', c, 'default');
    return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.css')).map((f) => read(path.join(dir, f))) : [];
  })
  .join('\n');
const viewCss = read(path.join(here, 'shell/view.css'));

/* 构建戳取提交号，而非当前时间：同一提交重复构建必须逐字节一致 */
function commitStamp() {
  try {
    return execFileSync('git', ['log', '-1', '--format=%h'], { cwd: repoRoot, encoding: 'utf8' }).trim();
  } catch {
    return 'no-git';
  }
}

const data = {
  root: path.basename(repoRoot),
  stamp: commitStamp(),
  entry: 'skeleton/J_governance/J10_console/README.md',
  nodes,
  content: contents,
  css: { base: tokensCss + '\n' + viewCss, design: tokensCss + '\n' + lookCss + '\n' + viewCss },
};

/* 检查状态：由 检查全部.mjs --status 写出，属运行态、不入库；缺失时只显示结构信息 */
const statusFile = path.join(consoleDir, 'out/status.json');
let status = null;
if (!noStatus && fs.existsSync(statusFile)) {
  try {
    status = JSON.parse(read(statusFile));
  } catch {
    console.error('✗ out/status.json 不是合法 JSON，已忽略');
  }
}

function makeShell(st) {
  // 先替换样式与脚本，最后注入数据：避免数据里出现的同名字样被误替换
  return read(path.join(here, 'shell/index.template.html'))
    .replace('@@SHELL_CSS@@', () => read(path.join(here, 'shell/shell.css')))
    .replace('@@SHELL_JS@@', () => read(path.join(here, 'shell/shell.js')))
    .replace('@@CONSOLE_DATA@@', () => `window.__CONSOLE__=${JSON.stringify(data)};`)
    .replace(
      '@@CONSOLE_STATUS@@',
      () => `<script id="console-status" type="application/json">${st ? JSON.stringify(st) : 'null'}</script>`,
    );
}

const shell = makeShell(status);
const shellClean = makeShell(null);
/* 比对时剥离状态块：状态是运行态数据，不参与"产物可复现"的字节等价 */
const stripStatus = (html) => html.replace(/<script id="console-status"[\s\S]*?<\/script>/, '');

const outputs = [[path.join(consoleDir, 'out/index.html'), shell, shellClean]];

let bad = 0;
for (const [file, content, clean] of outputs) {
  const rel = path.relative(repoRoot, file);
  if (checkOnly) {
    const old = fs.existsSync(file) ? read(file) : null;
    if (old === null) { console.log(`✗ ${rel} 不存在`); bad++; }
    else if (stripStatus(old) !== stripStatus(clean)) { console.log(`✗ ${rel} 与生成结果不一致`); bad++; }
  } else {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    console.log(`✓ ${rel}  ${(content.length / 1024).toFixed(0)} KB`);
  }
}

const files = nodes.filter((n) => !n.d).length;
const views = nodes.filter((n) => n.k === 'view').length;
if (bad) {
  console.log('跑 node build.mjs 重新生成');
  process.exit(1);
}
console.log(checkOnly ? `✓ 验收台与源一致：${files} 个文件 / ${views} 个生成视图` : `验收台已生成：${files} 个文件 / ${views} 个生成视图${status ? '（已嵌入检查状态）' : ''}`);
