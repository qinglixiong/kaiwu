#!/usr/bin/env node
// dependency-graph 生成器（R-ARCH-12 / ADR-0048 决策 4）：
//   平台侧：按 catalog 的 Component 路径遍历源码，收集 #<层码> 静态/动态 import → layerEdges，
//           再按层归属系统聚合为跨系统 systemEdges（同系统边排除）。
//   项目侧：遍历 projects/*，收集 #platform/<sys> 与 #<层码> 引用 → projectEdges。
//   产物：governance/J02_docs/software-catalog/dependency-graph.json（schema kaiwu.dependency-graph/1）。
// 零依赖 ESM、确定性排序输出；--check 只比对不写。生成物勿手改，改扫描口径改本文件后重跑。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../../..'); // platform/
const repoRoot = path.resolve(platformRoot, '..'); // 仓库根
const catalogFile = path.join(platformRoot, 'governance/J02_docs/software-catalog/catalog.json');
const outputFile = path.join(platformRoot, 'governance/J02_docs/software-catalog/dependency-graph.json');

export const SCHEMA = 'kaiwu.dependency-graph/1';
export const GENERATED_NOTE = '自动生成：dependency-graph 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json（System/Component/API 实体）＋platform/<system> 源码 #层码 import 实况＋projects/* 源码 #platform/#层码 引用；重跑 node platform/delivery/I01_build/generators/dependency-graph/build.mjs';
export const GENERATOR_VERSION = '1.0.0';

const JS_EXT = new Set(['.mjs', '.js', '.cjs']);
const PLATFORM_SKIP_DIRS = new Set(['tests', 'out', 'absorbed', 'node_modules']);
const PROJECT_SKIP_DIRS = new Set(['out', 'data', 'tests', 'node_modules']);
const LAYER_CODE_RE = /^[A-J]\d{2}$/;
const LAYER_SPEC_RE = /^#([a-j]\d{2})(?:\/.*)?$/;
const PLATFORM_SPEC_RE = /^#platform\/([a-z0-9][a-z0-9-]*)$/;
const TEST_FILE_RE = /\.test\.[cm]?js$/;

export function loadCatalog(file = catalogFile) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/* catalog 实体索引：系统名→System、层码→系统、API 名→owner 系统（API 实体 spec.owner 形如 system:kaiwu/<name>） */
export function buildIndex(catalog) {
  const systems = (catalog.entities || []).filter((e) => e.kind === 'System');
  const components = (catalog.entities || []).filter((e) => e.kind === 'Component');
  const apis = (catalog.entities || []).filter((e) => e.kind === 'API');
  const systemByName = new Map(systems.map((s) => [s.metadata.name, s]));
  const layerToSystem = new Map(components.map((c) => [c.spec.layer, c.spec.system]));
  const apiOwner = new Map(apis.map((a) => [a.metadata.name, String(a.spec.owner || '').replace(/^system:kaiwu\//, '')]));
  return { systems, components, apis, systemByName, layerToSystem, apiOwner };
}

/* 注释掩码：把 // 行注释与 /* 块注释替换为空白（保留换行），字符串/模板内容原样保留，
   使注释里的 import 文本不会被当成真实依赖；真实 import 的 specifier 本就是普通字符串，不受影响。 */
export function maskComments(src) {
  let out = '';
  let quote = null;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      out += c;
      if (c === '\\') { out += src[i + 1] || ''; i += 2; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; out += c; continue; }
    if (c === '/' && src[i + 1] === '/') {
      while (i < src.length && src[i] !== '\n') { out += ' '; i++; }
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      out += '  '; i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) { out += src[i] === '\n' ? '\n' : ' '; i++; }
      if (i < src.length) { out += '  '; i += 2; }
      continue;
    }
    out += c;
  }
  return out;
}

/* 提取静态 import/export from 与动态 import() 的 specifier（与 检查依赖方向.mjs 同语义） */
export function collectSpecifiers(src) {
  const masked = maskComments(src);
  const specs = [];
  const patterns = [
    /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const re of patterns) {
    for (const m of masked.matchAll(re)) specs.push(m[1]);
  }
  return specs;
}

function walkJsFiles(dir, skipDirs, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.name.startsWith('.')) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (skipDirs.has(e.name)) continue;
      walkJsFiles(abs, skipDirs, out);
    } else if (JS_EXT.has(path.extname(e.name)) && !TEST_FILE_RE.test(e.name)) {
      out.push(abs);
    }
  }
  return out;
}

function bump(map, key, n = 1) {
  map.set(key, (map.get(key) || 0) + n);
}

/* 平台侧：按 Component 归位路径遍历，收集 #层码 边（from 为该 Component 层码） */
export function scanPlatform({ repoRoot, index }) {
  const edgeMap = new Map();
  let fileCount = 0;
  for (const comp of index.components) {
    const fromLayer = comp.spec.layer;
    const dir = path.join(repoRoot, comp.spec.path);
    for (const file of walkJsFiles(dir, PLATFORM_SKIP_DIRS)) {
      fileCount++;
      const text = fs.readFileSync(file, 'utf8');
      for (const spec of collectSpecifiers(text)) {
        const m = spec.match(LAYER_SPEC_RE);
        if (!m) continue;
        const toLayer = m[1].toUpperCase();
        if (!LAYER_CODE_RE.test(toLayer) || !index.layerToSystem.has(toLayer)) continue;
        bump(edgeMap, `${fromLayer}>${toLayer}`);
      }
    }
  }
  const layerEdges = [...edgeMap.entries()]
    .map(([key, count]) => { const [from, to] = key.split('>'); return { from, to, count }; })
    .sort((a, b) => (a.from === b.from ? a.to.localeCompare(b.to) : a.from.localeCompare(b.from)));
  return { layerEdges, fileCount };
}

/* 层边聚合为跨系统边：同系统内边排除，count 求和 */
export function aggregateSystemEdges(layerEdges, layerToSystem) {
  const map = new Map();
  for (const e of layerEdges) {
    const fromSys = layerToSystem.get(e.from);
    const toSys = layerToSystem.get(e.to);
    if (!fromSys || !toSys || fromSys === toSys) continue;
    bump(map, `${fromSys}>${toSys}`, e.count);
  }
  return [...map.entries()]
    .map(([key, count]) => { const [from, to] = key.split('>'); return { from, to, count }; })
    .sort((a, b) => (a.from === b.from ? a.to.localeCompare(b.to) : a.from.localeCompare(b.from)));
}

/* 项目侧：遍历 projects/<id>，收集 #platform/<sys> 与 #层码 引用，按 (project, alias, system) 聚合计数 */
export function scanProjects({ repoRoot, index }) {
  const projectsRoot = path.join(repoRoot, 'projects');
  const projects = [];
  const edgeMap = new Map();
  if (!fs.existsSync(projectsRoot)) return { projectEdges: [], projects };
  const ids = fs.readdirSync(projectsRoot, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => e.name).sort();
  for (const id of ids) {
    const dir = path.join(projectsRoot, id);
    const manifest = readProjectManifest(dir, id);
    projects.push(manifest);
    for (const file of walkJsFiles(dir, PROJECT_SKIP_DIRS)) {
      const text = fs.readFileSync(file, 'utf8');
      for (const spec of collectSpecifiers(text)) {
        const edge = projectEdgeOf(spec, index);
        if (!edge) continue;
        bump(edgeMap, `${id}\u0000${edge.alias}\u0000${edge.system || ''}`);
      }
    }
  }
  const projectEdges = [...edgeMap.entries()]
    .map(([key, count]) => { const [project, alias, system] = key.split('\u0000'); return { project, alias, system: system || null, count }; })
    .sort((a, b) => (a.project === b.project ? a.alias.localeCompare(b.alias) : a.project.localeCompare(b.project)));
  return { projectEdges, projects };
}

function readProjectManifest(dir, id) {
  const file = path.join(dir, 'project.json');
  let manifest = {};
  if (fs.existsSync(file)) {
    try { manifest = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { manifest = {}; }
  }
  return {
    id,
    runtime: manifest.runtime ?? 'host',
    systems: Array.isArray(manifest.systems) ? [...manifest.systems].sort() : [],
    recipe: manifest.recipe ?? null,
  };
}

function projectEdgeOf(spec, index) {
  const platform = spec.match(PLATFORM_SPEC_RE);
  if (platform) return { alias: `#platform/${platform[1]}`, system: platform[1] };
  const layer = spec.match(LAYER_SPEC_RE);
  if (layer) {
    const code = layer[1].toUpperCase();
    return { alias: `#${code.toLowerCase()}`, system: index.layerToSystem.get(code) || null };
  }
  return null;
}

export function buildDependencyGraph({ repoRoot: root = repoRoot } = {}) {
  const catalog = loadCatalog(path.join(platformRoot, 'governance/J02_docs/software-catalog/catalog.json'));
  const index = buildIndex(catalog);
  const { layerEdges, fileCount } = scanPlatform({ repoRoot: root, index });
  const systemEdges = aggregateSystemEdges(layerEdges, index.layerToSystem);
  const { projectEdges, projects } = scanProjects({ repoRoot: root, index });
  const systems = index.systems
    .map((s) => ({
      id: s.metadata.name,
      version: s.spec.version ?? null,
      lifecycle: s.spec.lifecycle,
      consumption: s.spec.consumption ?? null,
      facade: Boolean(s.metadata.annotations?.['kaiwu.dev/system-entry']),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const layers = Object.fromEntries([...index.layerToSystem.entries()].sort((a, b) => a[0].localeCompare(b[0])));
  const sum = (arr) => arr.reduce((n, e) => n + e.count, 0);
  return {
    schema: SCHEMA,
    note: GENERATED_NOTE,
    generatedBy: { generator: 'dependency-graph', version: GENERATOR_VERSION },
    nodes: { systems, layers, projects },
    layerEdges,
    systemEdges,
    projectEdges,
    summary: {
      systems: systems.length,
      layers: Object.keys(layers).length,
      projects: projects.length,
      platformFilesScanned: fileCount,
      layerEdges: layerEdges.length,
      systemEdges: systemEdges.length,
      projectEdges: projectEdges.length,
      layerEdgeOccurrences: sum(layerEdges),
      systemEdgeOccurrences: sum(systemEdges),
      projectEdgeOccurrences: sum(projectEdges),
    },
  };
}

export function renderDependencyGraph(graph) {
  return JSON.stringify(graph, null, 2) + '\n';
}

function main() {
  const graph = buildDependencyGraph();
  const text = renderDependencyGraph(graph);
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(outputFile)) {
      console.error(`✗ 缺生成物：${path.relative(repoRoot, outputFile)}（重跑 dependency-graph 生成器）`);
      process.exit(1);
    }
    if (fs.readFileSync(outputFile, 'utf8') !== text) {
      console.error('✗ dependency-graph.json 过期：重跑 node platform/delivery/I01_build/generators/dependency-graph/build.mjs');
      process.exit(1);
    }
    console.log(`dependency-graph 生成物一致：${graph.summary.layerEdges} 层边 / ${graph.summary.systemEdges} 系统边 / ${graph.summary.projectEdges} 项目边`);
    return;
  }
  fs.mkdirSync(path.dirname(outputFile), { recursive: true });
  fs.writeFileSync(outputFile, text);
  console.log(`dependency-graph 已重建：${graph.summary.layerEdges} 层边 / ${graph.summary.systemEdges} 系统边 / ${graph.summary.projectEdges} 项目边`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
