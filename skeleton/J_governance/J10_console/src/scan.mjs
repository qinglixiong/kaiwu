/* 扫描仓库目录，产出「树 + 内容」。
   规则：目录树是唯一事实源，不维护任何清单表；可读的渲染，不可读的只报元信息。 */
import fs from 'node:fs';
import path from 'node:path';
import { esc, TEXT_EXT, KIND_BY_EXT, formatBytes } from './core/util.mjs';
import { mdToHtml } from './core/markdown.mjs';

/* 运行态与派生物目录：不计入目录树，保证产物只依赖受管内容（R-CN-02 可复现）
   out=验收台产物与 status.json · dist=生成器输出 · .local=本机密钥与发布记录 */
export const SKIP_DIRS = new Set(['node_modules', '.git', 'out', 'dist', 'dist_bundle', '.local']);
const SKIP_FILES = new Set(['.DS_Store']);
const MAX_TEXT = 400 * 1024;
/* 层内测试/夹具源码（>4KB）不进单页内嵌：测试结论以各层测试入口为准，源码在仓库查看（R-CN-18 单文件 ≤4MiB 留余量）。 */
const TEST_EMBED_LIMIT = 4 * 1024;
/* 大块源码（>12KB 的 .mjs/.js）不进单页内嵌：验收台保留文档/契约/关键片段，单页体积随仓库增长仍守得住 R-CN-18；原文以仓库为准。 */
const HEAVY_SOURCE_BYTES = 12 * 1024;


/* 已在生成视图投影的机器读取源数据：不内嵌进单页 HTML（托管平台单文件上限 R-CN-18）。
   层内标准 data → 「层内标准总览」视图；设计系统令牌/图标/契约源数据 → 各自视图。
   树节点仍保留（R-CN-01 覆盖），只把内容换成指引 stub，与层内标准 data 同一范式。 */
const TEST_CODE = /\/tests\/[^/]+$/;
const LAYER_STANDARD_DOC = /^skeleton\/J_governance\/J02_docs\/层内结构\/[^/]+层内结构标准\.md$/;
const VIEW_PROJECTED_SOURCE = /^(skeleton\/J_governance\/J02_docs\/层内结构\/data\/[^/]+\.json|skeleton\/A_client\/A10_design_system\/tokens\/generated\/(manifest\.json|tokens\.css|themes\.css|令牌对照表\.md)|skeleton\/A_client\/A10_design_system\/tokens\/(core|semantic)\.json|skeleton\/A_client\/A10_design_system\/themes\/[^/]+\/theme\.json|skeleton\/A_client\/A10_design_system\/icons\/(source|index)\.json|skeleton\/A_client\/A02_interaction\/contracts\/intents\.json|skeleton\/A_client\/A01_view\/contracts\/(components|headless-components)\.json)$/;
function viewProjectedStub(name, rel) {
  if (rel.includes('/层内结构/data/')) {
    return `<div class="meta"><p><b>${esc(name)}</b></p><p>层内标准源数据（docs-as-code 唯一事实源，机器读取，不在单页内嵌）。<br>阅读请打开「层内标准总览」视图，或看同层生成物 <code>${esc(name.replace(/\.json$/, ''))}_*层内结构标准.md</code>。</p></div>`;
  }
  return `<div class="meta"><p><b>${esc(name)}</b></p><p>设计系统/契约源数据（机器读取，已在生成视图投影，不在单页内嵌）。<br>阅读请打开对应视图（设计系统亮/暗色 · 图标总览 · 组件契约矩阵 · 交互契约矩阵）。</p></div>`;
}

/* 从 headless-shell 迁入的原样源码（absorbed，已按层归位并进迁移账本）：树保留、内容不在单页重复内嵌，
   控 R-CN-18 单页体积；源码以仓库为准（example/absorb-headless/迁移账本.json 一一对应）。 */
const ABSORBED_SOURCE = /^(skeleton\/D_domain\/D07_bounded_context\/src\/[^/]+|skeleton\/D_domain\/D08_port\/contracts\/[^/]+\.contract\.md|skeleton\/C_application\/C05_composition_root\/src\/compose\/[^/]+|skeleton\/F_infrastructure\/F07_kernel_capability\/src\/defaults\/[^/]+|skeleton\/E_data\/E08_migration\/src\/relational[^/]*|skeleton\/H_cross_cutting\/H01_observability\/src\/(perf|http-trace)[^/]*|skeleton\/H_cross_cutting\/H07_i18n\/src\/format\.mjs)$/;
/* S29 统一宿主运行时大块源码（C05 src/app 约 70KB）与配套大块治理/视图源码：树保留，内容不在单页重复内嵌，
   控 R-CN-18 单页体积上限；运行时结构与装配见验收台「应用地图」视图，源码以仓库为准。 */
const S29_RUNTIME_SOURCE = /^(skeleton\/C_application\/C05_composition_root\/src\/app\/.+|skeleton\/J_governance\/J10_console\/src\/shell\/.+|skeleton\/J_governance\/J10_console\/src\/views\/app-map-page\.mjs|skeleton\/J_governance\/J10_console\/src\/build\.mjs|skeleton\/J_governance\/J03_rules\/门禁\/检查项目\.mjs|skeleton\/E_data\/E04_persistence\/src\/json_file_store\.mjs|skeleton\/A_client\/A08_rendering\/src\/string\.mjs)$/;
const isLayerDir = (name) => /^[A-J]\d\d_/.test(name);

function walk(dir, root, nodes, contents) {
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => {
    if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
    return a.name.localeCompare(b.name, 'zh');
  });
  for (const e of entries) {
    if (e.name.startsWith('.') && e.name !== '.gitignore') continue;
    const full = path.join(dir, e.name);
    const rel = path.relative(root, full).split(path.sep).join('/').normalize('NFC');
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name) || e.name === 'absorbed') continue; /* 迁入保真存档不进验收台（账本登记，见 example/absorb-headless/） */
      nodes.push({ p: rel, t: e.name, d: 1, layer: isLayerDir(e.name) ? e.name.slice(0, 3) : undefined });
      walk(full, root, nodes, contents);
      continue;
    }
    if (SKIP_FILES.has(e.name)) continue;
    const ext = path.extname(e.name).toLowerCase();
    const size = fs.statSync(full).size;
    const kind = KIND_BY_EXT[ext] || 'file';
    const node = { p: rel, t: e.name, d: 0, k: kind, s: size, size: formatBytes(size) };
    if (TEXT_EXT.has(ext) && size <= MAX_TEXT) {
      const raw = fs.readFileSync(full, 'utf8');
      node.lines = raw.split('\n').length;
      if (ext === '.md' && LAYER_STANDARD_DOC.test(rel)) {
        // 层内结构标准生成物：已由「层内标准总览」视图投影，不重复内嵌全文（R-CN-18 单文件体积上限）。
        contents[rel] = `<div class="meta"><p><b>${esc(e.name)}</b></p><p>层内结构标准生成物（由 <code>J02_docs/层内结构/data/</code> 投影，不手改）。<br>阅读请打开「层内标准总览」视图，避免在单页内重复内嵌全部 42 份层标准。</p></div>`;
      } else if (ext === '.md') {
        contents[rel] = `<article class="doc">${mdToHtml(raw)}</article>`;
      } else if (VIEW_PROJECTED_SOURCE.test(rel)) {
        // 机器读取源数据（已在生成视图投影）：不内嵌进单页 HTML（托管平台单文件上限 R-CN-18）。
        contents[rel] = viewProjectedStub(e.name, rel);
      } else if (TEST_CODE.test(rel) && node.s > TEST_EMBED_LIMIT) {
        // 层内测试/夹具代码属回归入口（R-CN-18 单文件 4 MiB 上限）：树节点保留元信息，不内嵌全文。
        contents[rel] = `<div class="meta"><p><b>${esc(e.name)}</b></p><p>层内测试/夹具代码（${esc(node.size)}，${node.lines} 行）不内嵌单页；请在仓库对应层 <code>tests/</code> 目录阅读，或经统一入口运行。</p></div>`;
      } else if (/\.(mjs|js)$/.test(rel) && size > HEAVY_SOURCE_BYTES) {
        contents[rel] = '<div class="meta"><p><b>' + esc(e.name) + '</b></p><p>大块源码（>' + HEAVY_SOURCE_BYTES / 1024 + 'KB）：为守住单页 4MiB 上限不重复内嵌，源码以仓库文件为准。</p></div>';
      } else if (/\/absorbed\//.test(rel)) {
        contents[rel] = '<p>迁入保真存档（原样保留，非运行态）；按迁移账本 example/absorb-headless/迁移账本.json 查来源与归位。</p>';
      } else if (ABSORBED_SOURCE.test(rel)) {
        contents[rel] = '<p>无头迁入源码（账本 example/absorb-headless/迁移账本.json），原文以仓库为准。</p>';
      } else if (S29_RUNTIME_SOURCE.test(rel)) {
        contents[rel] = '<div class="meta"><p><b>' + esc(e.name) + '</b></p><p>大块运行时/验收台壳源码：为守住单页 4MiB 上限不在此重复内嵌。运行时结构与剖面见「应用地图」视图，源码以仓库文件为准。</p></div>';
      } else {
        contents[rel] = `<pre class="code"><code>${esc(raw)}</code></pre>`;
      }
    } else if (ext === '.png' || ext === '.jpg' || ext === '.webp') {
      node.k = 'image';
      node.binary = true;
      contents[rel] = `<div class="meta"><p><b>${esc(e.name)}</b></p><p>${formatBytes(size)} · 二进制文件，不在页面内渲染</p></div>`;
    } else {
      node.binary = true;
      contents[rel] = `<div class="meta"><p><b>${esc(e.name)}</b></p><p>${formatBytes(size)} · ${esc(ext || '无扩展名')} 不在页面内渲染</p></div>`;
    }
    nodes.push(node);
  }
}

export function scanRepo(repoRoot, rootDirName = 'skeleton') {
  const root = path.join(repoRoot, rootDirName);
  const nodes = [{ p: rootDirName, t: rootDirName, d: 1, root: 1 }];
  const contents = {};
  walk(root, repoRoot, nodes, contents);
  // 仓库根文件：只纳入 README.md
  // 其余根文档（CONTRIBUTING/NOTICE 等）不属架构内容，且树节点路径须能按 skeleton 相对解析
  for (const name of ['README.md']) {
    const full = path.join(repoRoot, name);
    if (!fs.existsSync(full)) continue;
    const raw = fs.readFileSync(full, 'utf8');
    nodes.push({ p: name, t: name, d: 0, k: 'doc', s: raw.length, size: formatBytes(raw.length), lines: raw.split('\n').length });
    contents[name] = `<article class="doc">${mdToHtml(raw)}</article>`;
  }
  return { nodes, contents };
}
