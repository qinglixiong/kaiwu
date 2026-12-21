#!/usr/bin/env node
/**
 * 验收台构建器：扫描仓库 → 树 + 内容 → 同源壳 + 按需分片（out/chunks/）。
 * 手写的只有 src/shell/{index.template.html,shell.css,shell.js}；
 * 结构、文档、契约、视图全部由本脚本从源头生成。
 * 用法：node build.mjs [--check]
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { scanRepo } from './scan.mjs';
import { tokensPage } from './views/tokens-page.mjs';
import { iconsPage } from './views/icons-page.mjs';
import { contractsPage } from './views/contracts-page.mjs';
import { viewLayerPage } from './views/view-layer-page.mjs';
import { interactionPage } from './views/interaction-page.mjs';
import { chineseMapPage } from './views/chinese-map-page.mjs';
import { deliveryPage } from './views/delivery-page.mjs';
import { startupPage, legendPage } from './views/reuse-page.mjs';
import { layerStandardPage } from './views/layer-standard-page.mjs';
import { appMapPage } from './views/app-map-page.mjs';
import { dependencyGraphPage } from './views/dependency-graph-page.mjs';
import { loadLayerMap } from './core/layer-map.mjs';
import { renderWorkbenchViews } from '../../../I_delivery/I01_build/generators/component-workbench/render.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const consoleDir = path.resolve(here, '..');
const skeleton = path.resolve(consoleDir, '../..');
const repoRoot = path.resolve(skeleton, '..');
const checkOnly = process.argv.includes('--check');

const read = (p) => fs.readFileSync(p, 'utf8');
const readJson = (p) => JSON.parse(read(p));
const a10 = path.join(skeleton, 'A_client/A10_design_system');
const a01 = path.join(skeleton, 'A_client/A01_view');
const a02 = path.join(skeleton, 'A_client/A02_interaction');

const fixtures = readJson(path.join(here, 'views/fixtures.json'));
const contracts = readJson(path.join(a01, 'contracts/components.json')).components;
const catalog = readJson(path.join(a10, 'registry/catalog.json'));

const { nodes, contents } = scanRepo(repoRoot);

/* 目录树显示名：中文名来自层表，物理路径 p 一律不变。
   域显示"客户端域"这类，层显示"视图层"这类，层目录下的 README 显示"层卡"。 */
const layerMap = loadLayerMap({ stdFile: path.join(skeleton, 'J_governance/J02_docs/分层标准.md'), skeleton });
/* 复用类别唯一源（通用/可换/业务），视图只投影 */
const reuseCats = readJson(path.join(skeleton, 'J_governance/J02_docs/复用类别.json')).cats;
const cnByDir = new Map();
const codeByDir = new Map();
const enByDir = new Map();
for (const d of layerMap.domains) {
  cnByDir.set(d.dir, `${d.cn}域`);
  codeByDir.set(d.dir, d.letter);
  if (d.tail) enByDir.set(d.dir, d.tail);
  for (const l of d.layers) if (l.dirName) {
    cnByDir.set(l.dirName, l.name);
    codeByDir.set(l.dirName, l.code);
    if (l.tail) enByDir.set(l.dirName, l.tail);
  }
}
for (const n of nodes) {
  const base = n.p.split('/').pop();
  if (n.d === 1) {
    const cn = cnByDir.get(base) || layerMap.dict.get(base);
    if (cn) n.cn = cn;
    const code = codeByDir.get(base);
    if (code) { n.code = code; n.cat = reuseCats[code] || null; }
    const en = enByDir.get(base);
    if (en) n.en = en;
    /* 中文目录名视为自名：显示层直接用目录名 */
    if (!n.cn && /[\u4e00-\u9fa5]/.test(base)) n.cn = base;
  } else if (base === 'README.md') {
    const parent = n.p.slice(0, n.p.lastIndexOf('/')).split('/').pop();
    if (/^[A-J]\d{2}_/.test(parent)) n.cn = '层卡';
  }
}

/* 生成视图：挂到所属层目录下，路径用 ~ 前缀避免与真实文件重名 */
const VIEWS = [
  {
    p: 'skeleton/J_governance/J02_docs/~层内标准总览',
    t: '层内标准总览',
    layer: 'J02',
    html: layerStandardPage({ skeleton }),
  },
  {
    p: 'skeleton/J_governance/J02_docs/~中文架构地图',
    t: '中文架构地图',
    layer: 'J02',
    html: chineseMapPage({ skeleton, stdFile: path.join(skeleton, 'J_governance/J02_docs/分层标准.md') }),
  },
  {
    p: 'skeleton/I_delivery/I05_deploy/~交付与密钥',
    t: '交付与密钥',
    layer: 'I05',
    html: deliveryPage({ skeleton }),
  },
  { p: 'skeleton/A_client/A10_design_system/~设计系统亮色', t: '设计系统 · 亮色', layer: 'A10', html: tokensPage({ repoRoot, dark: false, fixtures, contracts, catalog }) },
  { p: 'skeleton/A_client/A10_design_system/~设计系统暗色', t: '设计系统 · 暗色', layer: 'A10', html: tokensPage({ repoRoot, dark: true, fixtures, contracts, catalog }), dark: true },
  { p: 'skeleton/A_client/A10_design_system/~图标总览', t: '图标总览', layer: 'A10', html: iconsPage({ a10Dir: a10 }) },
  { p: 'skeleton/A_client/A10_design_system/~组件契约矩阵', t: '组件契约矩阵', layer: 'A10', html: contractsPage({ catalog, contracts }) },
  { p: 'skeleton/A_client/A01_view/~视图层外壳', t: '视图层 · 外壳', layer: 'A01', html: viewLayerPage({ a01Dir: a01 }) },
  { p: 'skeleton/A_client/A02_interaction/~交互契约矩阵', t: '交互契约矩阵', layer: 'A02', html: interactionPage({ a02Dir: a02 }) },
  { p: 'skeleton/J_governance/J02_docs/~应用地图', t: '应用地图', layer: 'J02', html: await appMapPage({ repoRoot }) },
  { p: 'skeleton/J_governance/J02_docs/~新项目启动', t: '新项目启动', layer: 'J02', html: startupPage({ layerMap, cats: reuseCats }) },
  { p: 'skeleton/J_governance/J02_docs/~状态与类别解读', t: '状态与类别解读', layer: 'J02', html: legendPage() },
  {
    p: 'skeleton/J_governance/J02_docs/~依赖关系图',
    t: '依赖关系 · 实况图',
    layer: 'J02',
    html: dependencyGraphPage({ skeleton, stdFile: path.join(skeleton, 'J_governance/J02_docs/分层标准.md') }),
  },
];

/* S41 组件展台：直接复用 I01 组件展台生成器渲染内核（读 A10 清单 + A01/A08 源码，不读 dist） */
const workbench = await renderWorkbenchViews({ skeleton, linkMode: 'hash' });
VIEWS.push({ p: workbench.catalog.path, t: '组件展台', layer: 'A10', html: workbench.catalog.html });
for (const comp of workbench.components) {
  VIEWS.push({ p: comp.path, t: comp.title, layer: 'A10', html: comp.html });
}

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

/* 构建指纹：对源数据取哈希，而非时间或提交号——同源重复构建必须逐字节一致 */
/* S31 拆包：把体量大的内容/视图按 ~300KB 切到 out/chunks/*.js 按需加载，
   索引只保留树/元信息/分片映射，单文件不再逼近 4 MiB 上限；分片内容仍是受管内容的纯函数。 */
const CHUNK_MAX = 300 * 1024;
const chunkEntries = [];
const chunkFiles = new Map();
{
  const entries = Object.entries(contents);
  let cur = {}; let curSize = 0;
  const flush = () => {
    if (!Object.keys(cur).length) return;
    const json = JSON.stringify(cur);
    const id = 'c-' + createHash('sha256').update(json).digest('hex').slice(0, 10);
    const code = `window.__KAIWU_CHUNKS__=window.__KAIWU_CHUNKS__||{};window.__KAIWU_CHUNKS__[${JSON.stringify(id)}]=${json};`;
    chunkFiles.set(id, code);
    chunkEntries.push({ id, json });
    cur = {}; curSize = 0;
  };
  for (const [p, c] of entries) {
    const size = JSON.stringify(c).length;
    if (curSize && curSize + size > CHUNK_MAX) flush();
    cur[p] = c; curSize += size;
  }
  flush();
}
const contentMeta = {};
for (const [p, c] of Object.entries(contents)) contentMeta[p] = { needs: c.needs, ...(c.theme ? { theme: c.theme } : {}) };
for (const { id, json } of chunkEntries) {
  for (const p of Object.keys(JSON.parse(json))) contentMeta[p].chunk = id;
}
const chunkDigest = createHash('sha256').update(chunkEntries.map((x) => x.id + ':' + x.json).join('\n')).digest('hex').slice(0, 16);
const data = {
  /* 固定项目名，不取本地目录名：否则换机器或进 CI（目录叫 kaiwu）产物就不可复现（R-CN-02） */
  root: 'kaiwu',
  stamp: 'pending',
  entry: 'skeleton/J_governance/J02_docs/~中文架构地图',
  cats: reuseCats,
  nodes,
  content: contentMeta,
  chunks: chunkEntries.map((x) => x.id),
  chunkDigest,
  css: { base: tokensCss + '\n' + viewCss, design: tokensCss + '\n' + lookCss + '\n' + viewCss },
};

data.stamp = 'c-' + createHash('sha256').update(JSON.stringify({ data, chunkDigest })).digest('hex').slice(0, 7);

/* 检查状态不写进产物：status.json 是本机/CI 的运行态，写进去就会让「同一份源码、不同机器」
   产出不同字节（本机有 status → 19 个文件，CI 无 → 18 个）。产物只依赖受管内容；
   界面在运行时向 ./status.json 取一次（单文件离线打开则只显示结构信息）。 */
function makeShell() {
  // 先替换样式与脚本，最后注入数据：避免数据里出现的同名字样被误替换
  return read(path.join(here, 'shell/index.template.html'))
    .replace('@@SHELL_CSS@@', () => tokensCss + '\n' + read(path.join(here, 'shell/shell.css')))
    .replace('@@SHELL_JS@@', () => read(path.join(here, 'shell/shell.js')))
    // 内嵌数据里的 `</script>`、`<!--` 会打断外层脚本解析：只在这些位置转义（JSON 语义不变，体积几乎不涨）
    .replace('@@CONSOLE_DATA@@', () => `window.__CONSOLE__=${JSON.stringify(data).replace(/<\/(script|style)/gi, '<\\/$1').replace(/<!--/g, '\\u003c!--')};`)
    .replace('@@CONSOLE_STATUS@@', () => '<script id="console-status" type="application/json">null</script>');
}

const shell = makeShell();
const outputs = [[path.join(consoleDir, 'out/index.html'), shell]];
for (const [id, code] of chunkFiles) outputs.push([path.join(consoleDir, 'out/chunks', `${id}.js`), code]);

let bad = 0;
const chunkDir = path.join(consoleDir, 'out/chunks');
if (!checkOnly) {
  if (fs.existsSync(chunkDir)) {
    for (const f of fs.readdirSync(chunkDir)) if (/^c-[0-9a-f]+\.js$/.test(f)) fs.rmSync(path.join(chunkDir, f));
  }
}
for (const [file, content] of outputs) {
  const rel = path.relative(repoRoot, file);
  if (checkOnly) {
    const old = fs.existsSync(file) ? read(file) : null;
    if (old === null) { console.log(`✗ ${rel} 不存在`); bad++; }
    else if (old !== content) { console.log(`✗ ${rel} 与生成结果不一致`); bad++; }
  } else {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    console.log(`✓ ${rel}  ${(content.length / 1024).toFixed(0)} KB`);
  }
}
if (checkOnly && fs.existsSync(chunkDir)) {
  const expected = new Set([...chunkFiles.keys()].map((id) => `${id}.js`));
  for (const f of fs.readdirSync(chunkDir)) if (/^c-[0-9a-f]+\.js$/.test(f) && !expected.has(f)) { console.log(`✗ 多余分片 out/chunks/${f}（跑 node build.mjs 重新生成）`); bad++; }
}

/* 线上版本标记：发布出去的产物自带"这是哪个提交、什么时候、md5 多少"，
   任何人打开站点都能核对线上是不是这次提交。运行态，不入库、不参与 --check。 */
if (!checkOnly) {
  const { execSync } = await import('node:child_process');
  let commit = 'unknown';
  try { commit = execSync('git rev-parse --short HEAD', { cwd: repoRoot }).toString().trim(); } catch {}
  const sha256 = (text) => createHash('sha256').update(text).digest('hex');
  const md5 = (text) => createHash('md5').update(text).digest('hex');
  const assets = [
    { path: 'index.html', bytes: Buffer.byteLength(shell, 'utf8'), md5: md5(shell), sha256: sha256(shell) },
    ...[...chunkFiles.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, code]) => ({ path: `chunks/${id}.js`, bytes: Buffer.byteLength(code, 'utf8'), md5: md5(code), sha256: sha256(code) })),
  ];
  const releaseDigest = sha256(assets.map((a) => `${a.path}:${a.sha256}`).join('\n'));
  const version = {
    schema: 'console-release/2',
    commit,
    builtAt: new Date().toISOString(),
    artifact: 'index.html',
    md5: assets[0].md5,
    chunks: [...chunkFiles.keys()].sort(),
    chunkDigest,
    releaseDigest,
    assets,
  };
  fs.writeFileSync(path.join(consoleDir, 'out/version.json'), JSON.stringify(version, null, 2) + '\n');
  console.log(`✓ out/version.json  ${commit} · ${assets.length} 个发布文件 · release ${releaseDigest.slice(0, 12)}`);
}

const files = nodes.filter((n) => !n.d).length;
const views = nodes.filter((n) => n.k === 'view').length;
if (bad) {
  console.log('跑 node build.mjs 重新生成');
  process.exit(1);
}
console.log(checkOnly ? `✓ 验收台与源一致：${files} 个文件 / ${views} 个生成视图` : `验收台已生成：${files} 个文件 / ${views} 个生成视图`);
