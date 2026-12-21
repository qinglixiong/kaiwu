/* 扫描仓库目录，产出「树 + 内容」。
   规则：目录树是唯一事实源，不维护任何清单表；可读的渲染，不可读的只报元信息。
   目录树覆盖地基（skeleton/）与全部项目（projects/），让「地基 + 项目」在同一棵树里可见；
   运行态与派生物（out/dist/.local、项目 data）不进树，保证产物只依赖受管内容（可复现构建）。 */
import fs from 'node:fs';
import path from 'node:path';
import { esc, TEXT_EXT, KIND_BY_EXT, formatBytes } from './core/util.mjs';
import { mdToHtml } from './core/markdown.mjs';

/* 运行态与派生物目录：不计入目录树，保证产物只依赖受管内容（R-CN-02 可复现）
   out=派生项目产物与 status.json · dist=生成器输出 · .local=本机密钥与发布记录 */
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
/* 统一宿主运行时大块源码（C05 src/app）与配套大块治理/派生项目生成器源码：树保留，内容不在单页重复内嵌，
   控 R-CN-18 单页体积上限；运行时结构与装配见「应用地图」视图，源码以仓库为准。 */
const RUNTIME_GENERATOR_SOURCE = /^(skeleton\/C_application\/C05_composition_root\/src\/app\/.+|skeleton\/I_delivery\/I01_build\/generators\/derived-project\/(shell\/.+|pages\/app-map-page\.mjs|build\.mjs|scan\.mjs)|skeleton\/J_governance\/J03_rules\/门禁\/检查项目\.mjs|skeleton\/E_data\/E04_persistence\/src\/json_file_store\.mjs|skeleton\/A_client\/A08_rendering\/src\/string\.mjs)$/;
const isLayerDir = (name) => /^[A-J]\d\d_/.test(name);

/* 空目录剪枝：Git 不跟踪空目录，若把本机残留空目录写进树，干净检出重建就会分叉（破坏 R-CN-02 可复现）。 */
function walk(dir, root, nodes, contents, state) {
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => {
    if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
    return a.name.localeCompare(b.name, 'zh');
  });
  for (const e of entries) {
    if (e.name.startsWith('.') && e.name !== '.gitignore') continue;
    const full = path.join(dir, e.name);
    const rel = path.relative(root, full).split(path.sep).join('/').normalize('NFC');
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name) || e.name === 'absorbed') continue; /* 迁入保真存档不进目录树（账本登记，见 example/absorb-headless/） */
      /* 项目运行态数据（projects/<id>/data）不进目录树；骨架层内标准 data 属受管源数据，保留 */
      if (e.name === 'data' && /^projects\/[^/]+\/data$/.test(rel)) continue;
      const node = { p: rel, t: e.name, d: 1, layer: state.inSkeleton && isLayerDir(e.name) ? e.name.slice(0, 3) : undefined };
      /* 项目目录显示项目标题；项目标记让显示名门禁按项目清单校验，而不是套骨架目录词典 */
      if (state.inProjects && /^projects\/[^/]+$/.test(rel)) {
        const mf = path.join(full, 'project.json');
        if (fs.existsSync(mf)) {
          try {
            const meta = JSON.parse(fs.readFileSync(mf, 'utf8'));
            if (meta && meta.title) node.cn = String(meta.title);
            node.project = true;
          } catch { /* 清单解析失败时保留目录名，由项目门禁报错 */ }
        }
      }
      if (rel === 'projects') node.cn = '项目';
      const at = nodes.length;
      nodes.push(node);
      walk(full, root, nodes, contents, state);
      if (nodes.length === at + 1) nodes.splice(at, 1); // 空目录（无任何受管文件）不进树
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
        contents[rel] = `<div class="meta"><p><b>${esc(e.name)}</b></p><p>层内结构标准生成物（由 <code>J02_docs/层内结构/data/</code> 投影，不手改）。<br>阅读请打开「层内标准总览」视图，避免在单页内重复内嵌全部层标准。</p></div>`;
      } else if (ext === '.md') {
        contents[rel] = `<article class="doc">${mdToHtml(raw)}</article>`;
      } else if (VIEW_PROJECTED_SOURCE.test(rel)) {
        // 机器读取源数据（已在生成视图投影）：不内嵌进单页 HTML（托管平台单文件上限 R-CN-18）。
        contents[rel] = viewProjectedStub(e.name, rel);
      } else if (TEST_CODE.test(rel) && node.s > TEST_EMBED_LIMIT) {
        // 层内/项目测试/夹具代码属回归入口（R-CN-18 单文件 4 MiB 上限）：树节点保留元信息，不内嵌全文。
        contents[rel] = `<div class="meta"><p><b>${esc(e.name)}</b></p><p>测试/夹具代码（${esc(node.size)}，${node.lines} 行）不内嵌单页；请在仓库对应目录阅读，或经统一入口运行。</p></div>`;
      } else if (/\.(mjs|js)$/.test(rel) && size > HEAVY_SOURCE_BYTES) {
        contents[rel] = '<div class="meta"><p><b>' + esc(e.name) + '</b></p><p>大块源码（>' + HEAVY_SOURCE_BYTES / 1024 + 'KB）：为守住单页 4MiB 上限不重复内嵌，源码以仓库文件为准。</p></div>';
      } else if (/\/absorbed\//.test(rel)) {
        contents[rel] = '<p>迁入保真存档（原样保留，非运行态）；按迁移账本 example/absorb-headless/迁移账本.json 查来源与归位。</p>';
      } else if (ABSORBED_SOURCE.test(rel)) {
        contents[rel] = '<p>无头迁入源码（账本 example/absorb-headless/迁移账本.json），原文以仓库为准。</p>';
      } else if (RUNTIME_GENERATOR_SOURCE.test(rel)) {
        contents[rel] = '<div class="meta"><p><b>' + esc(e.name) + '</b></p><p>大块运行时/生成器源码：为守住单页 4MiB 上限不在此重复内嵌。运行时结构与剖面见「应用地图」视图，源码以仓库文件为准。</p></div>';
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

export function scanRepo(repoRoot) {
  const nodes = [];
  const contents = {};
  for (const rootDirName of ['skeleton', 'projects']) {
    const root = path.join(repoRoot, rootDirName);
    if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) continue;
    nodes.push({ p: rootDirName, t: rootDirName, d: 1, root: 1, ...(rootDirName === 'projects' ? { cn: '项目' } : {}) });
    walk(root, repoRoot, nodes, contents, { inSkeleton: rootDirName === 'skeleton', inProjects: rootDirName === 'projects' });
  }
  // 仓库根文件：只纳入 README.md（其余根文档不属架构内容）
  for (const name of ['README.md']) {
    const full = path.join(repoRoot, name);
    if (!fs.existsSync(full)) continue;
    const raw = fs.readFileSync(full, 'utf8');
    nodes.push({ p: name, t: name, d: 0, k: 'doc', s: raw.length, size: formatBytes(raw.length), lines: raw.split('\n').length });
    contents[name] = `<article class="doc">${mdToHtml(raw)}</article>`;
  }
  return { nodes, contents };
}
