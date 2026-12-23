// C05 应用宿主 · 交付构建：按剖面把「运行时 + 被挂载项目」装进 output/<entry>/，零依赖 node server.mjs 一条命令起。
// S62/R-ARCH-14：不再硬编码运行时层清单，改为从输出入口 server.mjs、shell.config.mjs 与挂载项目全部源码做
// 确定性 import 闭包：#platform/<sys> 走系统门面、#<层码> 走 package.json imports（catalog 层码映射兜底）、
// 相对路径走仓库内文件；每触达一个平台层即整目录携带（沿用排除过滤），扫描被携带 .mjs 的跨层 import 直到收敛。
// 输出根另生成确定性 manifest.json（无时间戳、无绝对路径、键排序），供独立交付审计与 delivery-manifest 测试重算。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { discoverProjects, applyMount } from './discover.mjs';

const EXCLUDE_DIRS = new Set(['node_modules', '.git', 'data', 'tests', 'absorbed', 'dist', 'evidence', 'docs']);
const MANIFEST_SCHEMA = 'kaiwu.delivery-manifest/1';
const MANIFEST_FILE = 'manifest.json';
const SERVER_ENTRY_REL = 'platform/host/C05_composition_root/src/index.mjs';
const CATALOG_REL = 'platform/governance/J02_docs/software-catalog/catalog.json';
const FACADE_ANNOTATION = 'kaiwu.dev/system-entry';
const SCANNABLE_EXT = /\.(mjs|js|cjs)$/;

function copyTree(src, dest, filter = () => true) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const e of fs.readdirSync(src, { withFileTypes: true })) {
      if (!filter(path.join(src, e.name), e.name)) continue;
      copyTree(path.join(src, e.name), path.join(dest, e.name), filter);
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

function listFiles(srcDir, filter = () => true, acc = []) {
  if (!fs.existsSync(srcDir)) return acc;
  for (const e of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const abs = path.join(srcDir, e.name);
    if (!filter(abs, e.name)) continue;
    if (e.isDirectory()) listFiles(abs, filter, acc);
    else if (e.isFile()) acc.push(abs);
  }
  return acc;
}

function readJsonFile(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

// 键递归排序的稳定序列化：数组保序，对象键排序，保证 manifest 跨运行字节一致。
function stableStringify(value) {
  return JSON.stringify(value, (key, val) => {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      return Object.keys(val).sort().reduce((out, k) => { out[k] = val[k]; return out; }, {});
    }
    return val;
  }, 2) + '\n';
}

// 剥离注释（尊重 ' " ` 字符串与转义），避免文档示例里的 import 文本被当成真实依赖。
function stripComments(text) {
  let out = '';
  let quote = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      out += c;
      if (c === '\\') { out += text[i + 1] ?? ''; i++; }
      else if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { quote = c; out += c; continue; }
    if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (c === '/' && text[i + 1] === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++;
      i++;
      continue;
    }
    out += c;
  }
  return out;
}

// 抽取静态 import/export/require 说明符；动态变量 import（import(x)）无法静态解析，
// 但其目标通常在整目录携带的层内或全量种子的项目内，由目录携带覆盖。
function extractImportSpecifiers(text) {
  const out = [];
  const re = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)['"]([^'"]+)['"]/g;
  /* 注释剥离只做一次：原实现把 stripComments(text) 放在 while 条件里，每命中一个 import 就整文件重扫一遍 */
  const code = stripComments(text);
  let m;
  while ((m = re.exec(code))) out.push(m[1]);
  return out;
}

function buildLayerByCode(catalog) {
  const map = new Map();
  for (const e of catalog.entities || []) {
    if (e.kind === 'Component' && e.spec?.layer && e.spec?.path) {
      map.set(String(e.spec.layer).toLowerCase(), e.spec.path);
    }
  }
  return map;
}

// 解析单个说明符到仓库内绝对文件；node: 与裸第三方包返回 null（本仓零第三方依赖，运行时缺失会由启动暴露）。
function resolveSpecifier(spec, importerAbs, rootDir, importsMap, layerByCode) {
  if (spec.startsWith('node:')) return null;
  if (spec.startsWith('#')) {
    const mapped = importsMap[spec];
    if (mapped) return path.resolve(rootDir, mapped);
    const sysMatch = spec.match(/^#platform\/([a-z0-9-]+)$/);
    if (sysMatch) return path.join(rootDir, 'platform', sysMatch[1], 'index.mjs');
    const layerMatch = spec.match(/^#([a-z]\d{2})$/i);
    if (layerMatch) {
      const layerDir = layerByCode.get(layerMatch[1].toLowerCase());
      if (layerDir) return path.join(rootDir, layerDir, 'src', 'index.mjs');
    }
    throw new Error(`交付闭包无法解析别名 ${spec}（来自 ${path.relative(rootDir, importerAbs)}）：package.json imports 与 catalog 层码映射均无登记`);
  }
  if (spec.startsWith('.') || spec.startsWith('/')) {
    // 先按导入文件自身目录解析（标准 ESM 语义）；未命中再按仓库根兜底，
    // 兼容 build.mjs 内生成 server.mjs 的模板字符串（其相对路径以输出根为基准）。
    const bases = [
      spec.startsWith('/') ? path.join(rootDir, spec) : path.resolve(path.dirname(importerAbs), spec),
      path.join(rootDir, spec),
    ];
    for (const base of bases) {
      const candidates = [base, `${base}.mjs`, `${base}.js`, path.join(base, 'index.mjs'), path.join(base, 'index.js')];
      const hit = candidates.find((c) => fs.existsSync(c) && fs.statSync(c).isFile());
      if (hit) return hit;
    }
    throw new Error(`交付闭包无法解析相对导入 ${spec}（来自 ${path.relative(rootDir, importerAbs)}）`);
  }
  return null;
}

function platformFilter(p, name) {
  return !EXCLUDE_DIRS.has(name) && !name.endsWith('.test.mjs');
}

// 项目过滤：tests/node_modules 等按名排除；data 只排除项目根运行态目录（<project>/data），
// 嵌套 data（如 shared/data 源码资产）必须保留，否则交付服务器启动即缺资源。
function makeProjectFilter(projectRoot) {
  return (abs, name) => {
    if (!EXCLUDE_DIRS.has(name)) return true;
    if (name === 'data') return path.dirname(abs) !== projectRoot; // 根级运行态 data 排除，嵌套源码 data 保留
    return false; // tests/node_modules/.git 等其余排除名一律排除
  };
}

// 闭包种子扫描过滤：在拷贝过滤基础上再排除生成产物目录（out/chunks 等内嵌来源字符串，不是运行时 import）。
const SEED_EXTRA_DIRS = new Set(['out', 'build', 'generated']);
function makeProjectSeedFilter(projectRoot) {
  const base = makeProjectFilter(projectRoot);
  return (abs, name) => base(abs, name) && !SEED_EXTRA_DIRS.has(name);
}

// 闭包收集：种子入队 → 逐文件解析 import → 触达平台层即整目录携带并把层内 .mjs 入队，直到队列收敛。
function collectClosure({ rootDir, mounted, importsMap, layerByCode }) {
  const platformSrc = path.join(rootDir, 'platform');
  const carriedDirs = new Set();
  const extraFiles = new Set();
  const facadeSystems = new Set();
  const visited = new Set();
  const queue = [];
  const enqueue = (f) => { if (f && SCANNABLE_EXT.test(f) && !visited.has(f)) queue.push(f); };
  const carryLayerDir = (absDir) => {
    if (!fs.existsSync(absDir) || !fs.statSync(absDir).isDirectory()) return;
    if (carriedDirs.has(absDir)) return;
    carriedDirs.add(absDir);
    for (const f of listFiles(absDir, platformFilter)) enqueue(f);
  };
  const classify = (abs) => {
    const rel = path.relative(rootDir, abs).split(path.sep).join('/');
    if (!rel.startsWith('platform/')) return; // 项目源码已全量种子；根级文件由显式拷贝处理
    const parts = rel.split('/');
    if (parts.length === 3 && parts[2] === 'index.mjs') {
      extraFiles.add(abs); // 系统门面 platform/<sys>/index.mjs 单文件携带
      const sysName = parts[1];
      if (fs.existsSync(path.join(platformSrc, sysName, 'index.mjs'))) facadeSystems.add(sysName);
      enqueue(abs);
    } else if (parts.length >= 4) {
      carryLayerDir(path.join(platformSrc, parts[1], parts[2]));
    }
  };

  enqueue(path.join(rootDir, SERVER_ENTRY_REL));
  enqueue(path.join(rootDir, 'shell.config.mjs'));
  for (const project of mounted) {
    for (const f of listFiles(project.rootDir, makeProjectSeedFilter(project.rootDir))) enqueue(f);
  }
  for (const project of mounted) {
    for (const layer of project.extraLayers ?? []) {
      const rel = String(layer).replace(/^\.\//, '');
      const abs = path.resolve(platformSrc, rel);
      const inside = abs === platformSrc || abs.startsWith(platformSrc + path.sep);
      if (!inside || path.relative(platformSrc, abs).startsWith('..') || !fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
        throw new Error(`extraLayers 只允许 platform/ 下真实存在的层目录（<系统>/<层目录>），收到：${layer}`);
      }
      carryLayerDir(abs); // 治理/开发者门户等额外骨架层（如 console 的 developer-portal/J10_console）
    }
  }

  while (queue.length) {
    const file = queue.shift();
    if (visited.has(file)) continue;
    visited.add(file);
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    for (const spec of extractImportSpecifiers(text)) {
      const resolved = resolveSpecifier(spec, file, rootDir, importsMap, layerByCode);
      if (resolved) classify(resolved);
    }
  }
  return { carriedDirs, extraFiles, facadeSystems };
}

/* 输出树一次遍历 + 每文件只读一次、只算一次 sha256：
   层哈希与总哈希都从同一份条目派生（原实现 hashLayerDir 逐层读一遍、hashOutputTree 又整树读一遍）。 */
function readOutputEntries(outRoot) {
  return listFiles(outRoot)
    .map((f) => ({
      rel: path.relative(outRoot, f).split(path.sep).join('/'),
      sha: sha256File(f),
      bytes: fs.statSync(f).size,
    }))
    .sort((a, b) => a.rel.localeCompare(b.rel));
}

/* 以「相对路径\0文件sha256\n」拼接整体 sha256：层哈希与总哈希共用同一口径。 */
function digestEntries(entries) {
  const canon = entries.map((e) => `${e.rel}\0${e.sha}\n`).join('');
  return crypto.createHash('sha256').update(canon).digest('hex');
}

/* 总哈希口径与原实现一致：清单文件（任意层级的 manifest.json）不计入全树汇总；层哈希则按原 hashLayerDir 全量计。 */
function hashOutputTree(entries) {
  const kept = entries.filter((e) => path.basename(e.rel) !== MANIFEST_FILE);
  return {
    contentHash: digestEntries(kept),
    files: kept.length,
    bytes: kept.reduce((sum, e) => sum + e.bytes, 0),
  };
}

function readProjectManifest(project) {
  const file = path.join(project.rootDir, 'project.json');
  try { return readJsonFile(file); } catch { return {}; }
}

function buildSystemsManifest({ catalog, facadeSystems, mounted }) {
  const byName = new Map((catalog.entities || []).filter((e) => e.kind === 'System').map((e) => [e.metadata.name, e]));
  const declared = new Set(mounted.flatMap((p) => readProjectManifest(p).systems ?? []));
  const names = [...new Set([...facadeSystems, ...declared])].sort();
  return names.map((name) => {
    const sys = byName.get(name);
    if (!sys) throw new Error(`项目声明或门面触达的系统 ${name} 不在 catalog.json（software-catalog/2）中`);
    return {
      name,
      version: sys.spec.version,
      lifecycle: sys.spec.lifecycle,
      facade: sys.metadata.annotations?.[FACADE_ANNOTATION] ? `#platform/${name}` : null,
    };
  });
}

function buildManifest({ rootDir, entry, outRoot, mounted, carriedDirs, facadeSystems, catalog }) {
  const systems = buildSystemsManifest({ catalog, facadeSystems, mounted });
  const entries = readOutputEntries(outRoot);
  const layers = [...carriedDirs].sort().map((abs) => {
    const rel = path.relative(path.join(rootDir, 'platform'), abs).split(path.sep).join('/');
    const prefix = `platform/${rel}/`;
    const sub = entries
      .filter((e) => e.rel.startsWith(prefix))
      .map((e) => ({ rel: e.rel.slice(prefix.length), sha: e.sha }));
    return { path: `platform/${rel}`, sha256: digestEntries(sub) };
  });
  const projects = mounted.map((p) => {
    const pm = readProjectManifest(p);
    const item = { id: p.id, title: p.title, runtime: p.runtime, systems: Array.isArray(pm.systems) ? pm.systems : [] };
    if (typeof pm.recipe === 'string' && pm.recipe) item.recipe = pm.recipe;
    return item;
  }).sort((a, b) => a.id.localeCompare(b.id));
  const tree = hashOutputTree(entries);
  return {
    schema: MANIFEST_SCHEMA,
    profile: entry,
    entry: 'server.mjs',
    projects,
    systems,
    layers,
    summary: { projects: projects.length, systems: systems.length, layers: layers.length, files: tree.files, bytes: tree.bytes },
    contentHash: tree.contentHash,
  };
}

export function buildDelivery({ rootDir, config, entry, outDir }) {
  const apps = config.apps ?? {};
  if (!entry || !apps[entry] || entry === 'dev') throw new Error(`build 需要 config.apps 里声明的剖面名（可选：${Object.keys(apps).filter((k) => k !== 'dev').join('、')}）`);
  const discovery = discoverProjects(path.join(rootDir, 'projects'), config);
  const mounted = applyMount(discovery.projects, apps[entry].mount ?? []);
  if (!mounted.length) throw new Error(`剖面 ${entry} 没有可挂载的项目`);
  const outRoot = path.resolve(rootDir, outDir ?? 'output', entry);
  fs.rmSync(outRoot, { recursive: true, force: true });
  fs.mkdirSync(outRoot, { recursive: true });

  const rootPkg = readJsonFile(path.join(rootDir, 'package.json'));
  const importsMap = rootPkg.imports ?? {};
  const catalog = readJsonFile(path.join(rootDir, CATALOG_REL));
  const layerByCode = buildLayerByCode(catalog);
  const closure = collectClosure({ rootDir, mounted, importsMap, layerByCode });

  const platformSrc = path.join(rootDir, 'platform');
  for (const layerDir of closure.carriedDirs) {
    const rel = path.relative(platformSrc, layerDir).split(path.sep).join('/');
    copyTree(layerDir, path.join(outRoot, 'platform', rel), platformFilter);
  }
  for (const facadeFile of closure.extraFiles) {
    const rel = path.relative(rootDir, facadeFile).split(path.sep).join('/');
    fs.mkdirSync(path.dirname(path.join(outRoot, rel)), { recursive: true });
    fs.copyFileSync(facadeFile, path.join(outRoot, rel));
  }
  for (const project of mounted) {
    copyTree(project.rootDir, path.join(outRoot, 'projects', project.id), makeProjectFilter(project.rootDir));
  }

  fs.writeFileSync(path.join(outRoot, 'package.json'), JSON.stringify({
    $comment: `交付产物：node server.mjs（剖面 ${entry}）`,
    private: true,
    type: 'module',
    imports: { ...importsMap },
  }, null, 2) + '\n');

  fs.copyFileSync(path.join(rootDir, 'shell.config.mjs'), path.join(outRoot, 'shell.config.mjs'));
  const serverSource = `// 交付入口：同域提供页面与 /api（剖面 ${entry}）
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import config from './shell.config.mjs';
import { createAppHost } from './platform/host/C05_composition_root/src/index.mjs';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || config.dev?.port || 5180);
const host = process.env.HOST || '0.0.0.0';
const app = await createAppHost({
  rootDir,
  config,
  profileName: process.env.KAIWU_PROFILE || ${JSON.stringify(entry)},
  dataDir: process.env.KAIWU_DATA_DIR || path.join(rootDir, 'data'),
  host,
  port,
  onlyExisting: true,
});
const addr = await app.listen();
console.log(\`[开物] 剖面 ${entry} 交付运行：http://localhost:\${addr.port}\`);
`;
  fs.writeFileSync(path.join(outRoot, 'server.mjs'), serverSource);

  const manifest = buildManifest({ rootDir, entry, outRoot, mounted, ...closure, catalog });
  fs.writeFileSync(path.join(outRoot, MANIFEST_FILE), stableStringify(manifest));
  return { outRoot, projects: mounted.map((p) => p.id), entry, manifest, manifestPath: path.join(outRoot, MANIFEST_FILE) };
}
