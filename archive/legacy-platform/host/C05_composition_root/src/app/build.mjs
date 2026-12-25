// C05 应用宿主 · 交付构建：Build–Release–Run 的 Build 段（契约见 D08 contracts/build-delivery.md）。
// 输入＝项目特性/项目声明 + shell.config + platform.lock.json；构建前 fail-fast 做兼容校验；
// 按拓扑分段（artifact-layout 5 拓扑）；平台代码做模块级可达性裁剪（不再整层携带）；
// 每段独立 manifest（schema/kind/topology/contentHash/平台锁/声明系统/模块与层清单/许可证），
// 根 artifact.json 汇总并给内容指纹；输出无时间戳/无绝对路径/键排序，可复现、拷到仓库外可独立启动。
import fs from 'node:fs';
import path from 'node:path';
import { discoverProjects, applyMount } from './discover.mjs';
import {
  BuildError, TOPOLOGY_SEGMENTS, resolveBuildTopology, validateBuildCompatibility,
  readPlatformLock, systemClosure, buildLicenseBundle, buildSegmentManifest, buildArtifactManifest,
  stableStringify, sha256File, sha256Buffer, readOutputEntries, digestEntries, hashOutputTree, listFiles,
} from './build-contract.mjs';
import { runtimeAssetEntries, frameworkLayerInfo, FRAMEWORK_ROUTE_MOUNTS } from './runtime-assets.mjs';

const EXCLUDE_DIRS = new Set(['node_modules', '.git', 'data', 'tests', 'absorbed', 'dist', 'evidence', 'docs']);
const SERVER_ENTRY_REL = 'platform/host/C05_composition_root/src/index.mjs';
const CATALOG_REL = 'platform/governance/J02_docs/software-catalog/catalog.json';
const SCANNABLE_EXT = /\.(mjs|js|cjs)$/;
const SEED_EXTRA_DIRS = new Set(['out', 'build', 'generated']);
const SEGMENT_MANIFEST = 'manifest.json';
const ARTIFACT_MANIFEST = 'artifact.json';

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

function readJsonFile(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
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

// 忽略模板字符串内容：生成器模板里会出现 `import ... from './shell.config.mjs'` 文本，不是真实依赖。
function stripTemplateLiterals(code) {
  let out = '';
  let quote = null;
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (quote) {
      out += c;
      if (c === '\\') { out += code[i + 1] ?? ''; i++; }
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'") { quote = c; out += c; continue; }
    if (c === '`') {
      i++;
      while (i < code.length) {
        if (code[i] === '\\') { i += 2; continue; }
        if (code[i] === '`') break;
        i++;
      }
      out += '``';
      continue;
    }
    out += c;
  }
  return out;
}

// 抽取静态 import/export/require 说明符；模板字符串与浏览器根 URL 不参与闭包解析。
function extractImportSpecifiers(text) {
  const out = [];
  const re = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)['"]([^'"]+)['"]/g;
  const code = stripTemplateLiterals(stripComments(text));
  let m;
  while ((m = re.exec(code))) out.push(m[1]);
  return out;
}

function buildLayerByCode(catalog) {
  const map = new Map();
  for (const e of catalog.entities || []) {
    if (e.kind === 'Component' && e.spec?.layer && e.spec?.path) map.set(String(e.spec.layer).toLowerCase(), e.spec.path);
  }
  return map;
}

// 解析单个说明符到仓库内绝对文件；node: 与裸第三方包返回 null（本仓零第三方依赖）。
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
    throw new BuildError('BUILD_IMPORT_UNRESOLVED', `交付闭包无法解析别名 ${spec}（来自 ${path.relative(rootDir, importerAbs)}）`);
  }
  if (spec.startsWith('.')) {
    const base = path.resolve(path.dirname(importerAbs), spec);
    const candidates = [base, `${base}.mjs`, `${base}.js`, path.join(base, 'index.mjs'), path.join(base, 'index.js')];
    const hit = candidates.find((c) => fs.existsSync(c) && fs.statSync(c).isFile());
    if (hit) return hit;
    throw new BuildError('BUILD_IMPORT_UNRESOLVED', `交付闭包无法解析相对导入 ${spec}（来自 ${path.relative(rootDir, importerAbs)}）`);
  }
  return null;
}

function platformFilter(p, name) {
  return !EXCLUDE_DIRS.has(name) && !name.endsWith('.test.mjs');
}

function makeProjectFilter(projectRoot, { staticWeb = false } = {}) {
  return (abs, name) => {
    if (staticWeb && name === 'server.mjs' && path.dirname(abs) === projectRoot) return false;
    if (!EXCLUDE_DIRS.has(name)) return true;
    if (name === 'data') return path.dirname(abs) !== projectRoot;
    return false;
  };
}

function makeProjectSeedFilter(projectRoot, opts = {}) {
  const base = makeProjectFilter(projectRoot, opts);
  return (abs, name) => base(abs, name) && !SEED_EXTRA_DIRS.has(name);
}

function seedFilesFor({ rootDir, mounted, kind }) {
  const seeds = [];
  if (kind !== 'static') {
    seeds.push(path.join(rootDir, SERVER_ENTRY_REL), path.join(rootDir, 'shell.config.mjs'));
  }
  const opts = kind === 'static' ? { staticWeb: true } : {};
  for (const project of mounted) {
    for (const f of listFiles(project.rootDir, makeProjectSeedFilter(project.rootDir, opts))) {
      if (SCANNABLE_EXT.test(f)) seeds.push(f);
    }
  }
  for (const project of mounted) {
    for (const layer of project.extraLayers ?? []) {
      const rel = String(layer).replace(/^\.\//, '');
      const abs = path.resolve(path.join(rootDir, 'platform'), rel);
      if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) seeds.push(...listFiles(abs, platformFilter).filter((f) => SCANNABLE_EXT.test(f)));
    }
  }
  return seeds;
}

// 模块级可达性收集：只追踪真实 import 触达的平台文件，记录触达层（资产随层、代码按模块）。
function collectClosure({ rootDir, mounted, importsMap, layerByCode, kind }) {
  const platformRoot = path.join(rootDir, 'platform');
  const platformFiles = new Set();
  const touchedLayers = new Set();
  const visited = new Set();
  const queue = [];
  const enqueue = (f) => { if (f && SCANNABLE_EXT.test(f) && fs.existsSync(f) && !visited.has(f)) queue.push(f); };
  const classify = (abs) => {
    const rel = path.relative(rootDir, abs).split(path.sep).join('/');
    if (!rel.startsWith('platform/')) return;
    platformFiles.add(abs);
    const parts = rel.split('/');
    if (parts.length >= 4) touchedLayers.add(path.join(platformRoot, parts[1], parts[2]));
    enqueue(abs);
  };
  for (const seed of seedFilesFor({ rootDir, mounted, kind })) {
    if (seed.includes(`${path.sep}platform${path.sep}`)) classify(seed);
    else enqueue(seed);
  }
  while (queue.length) {
    const file = queue.shift();
    if (visited.has(file)) continue;
    visited.add(file);
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    for (const spec of extractImportSpecifiers(text)) {
      if (spec.startsWith('/')) continue; // 浏览器根 URL（/framework/* 等）由 runtime-assets 显式清单携带，不走 Node 闭包
      const resolved = resolveSpecifier(spec, file, rootDir, importsMap, layerByCode);
      if (resolved) classify(resolved);
    }
  }
  return { platformFiles, touchedLayers };
}

function copyPlatformFiles({ rootDir, segDir, closure }) {
  for (const abs of closure.platformFiles) {
    const rel = path.relative(rootDir, abs);
    const dest = path.join(segDir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(abs, dest);
  }
  for (const layerDir of closure.touchedLayers) {
    for (const abs of listFiles(layerDir, platformFilter)) {
      if (SCANNABLE_EXT.test(abs)) continue; // 代码只带可达模块；非代码资产随层携带（运行时动态读取 CSS/JSON/SVG）
      const rel = path.relative(rootDir, abs);
      const dest = path.join(segDir, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(abs, dest);
    }
  }
}

function copyProjects({ mounted, segDir, kind }) {
  const opts = kind === 'static' ? { staticWeb: true } : {};
  for (const project of mounted) {
    copyTree(project.rootDir, path.join(segDir, 'projects', project.id), makeProjectFilter(project.rootDir, opts));
  }
}

function writePackageJson(segDir, importsMap) {
  fs.writeFileSync(path.join(segDir, 'package.json'), stableStringify({
    $comment: '交付分段包：零第三方依赖；imports 映射用于段内 #层码/#platform 解析',
    private: true,
    type: 'module',
    imports: { ...importsMap },
  }));
}

function writeRuntimeAssets({ rootDir, segDir, kind, runtimeEntries }) {
  const staticWeb = kind === 'static';
  const manifestEntries = [];
  for (const e of runtimeEntries) {
    const destRel = staticWeb ? `framework/${e.layer}/${e.rel}` : e.relPath;
    const dest = path.join(segDir, destRel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(e.absPath, dest);
    manifestEntries.push({ url: e.url, file: destRel, source: e.relPath });
  }
  const manifestPath = path.join(segDir, 'runtime-assets.json');
  fs.writeFileSync(manifestPath, stableStringify({
    schema: 'kaiwu.runtime-assets/1',
    kind,
    routes: Object.entries(FRAMEWORK_ROUTE_MOUNTS).map(([layer, mount]) => ({ prefix: `/framework/${layer}/`, source: `platform/${mount}` })),
    entries: manifestEntries,
  }));
  return { manifest: 'runtime-assets.json', count: manifestEntries.length, sha256: sha256File(manifestPath) };
}

function serverEntrySource(entry) {
  return `// 交付入口：同域提供页面与 /api（剖面 ${entry}；根目录=本段目录）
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
}

function functionHandlerSource(entry) {
  return `// 请求级函数入口（function/edge-function 分段）：模块级复用，无本地监听。
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import config from './shell.config.mjs';
import { createAppHost } from './platform/host/C05_composition_root/src/index.mjs';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
let appPromise;
function getApp() {
  if (!appPromise) {
    appPromise = createAppHost({
      rootDir,
      config,
      profileName: process.env.KAIWU_PROFILE || ${JSON.stringify(entry)},
      dataDir: process.env.KAIWU_DATA_DIR || path.join(rootDir, 'data'),
      host: process.env.HOST || '0.0.0.0',
      port: 0,
      onlyExisting: true,
    });
  }
  return appPromise;
}
export async function handler(req, res) {
  const app = await getApp();
  app.server.emit('request', req, res);
}
export default handler;
`;
}

function moduleSystemOf(rel) {
  const parts = rel.split('/');
  if (parts[0] === 'framework' && parts.length >= 2) {
    const info = frameworkLayerInfo(parts[1]);
    if (info) return { system: info.system, layer: info.layerPath };
  }
  if (parts[0] === 'platform' && parts.length >= 2) {
    return { system: parts[1], layer: parts.length >= 4 ? `platform/${parts[1]}/${parts[2]}` : null };
  }
  if (parts[0] === 'projects' && parts.length >= 2) return { system: `project:${parts[1]}`, layer: null };
  return { system: 'generated', layer: null };
}

function moduleRecords(entries) {
  return entries
    .filter((e) => SCANNABLE_EXT.test(e.rel))
    .map((e) => ({ path: e.rel, sha256: e.sha, ...moduleSystemOf(e.rel) }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

function layerRecords(entries, touchedLayers, rootDir) {
  const routeByLayerPath = new Map(Object.keys(FRAMEWORK_ROUTE_MOUNTS).map((layer) => {
    const info = frameworkLayerInfo(layer);
    return [info.layerPath, layer];
  }));
  return [...touchedLayers].map((abs) => {
    const rel = path.relative(rootDir, abs).split(path.sep).join('/');
    const prefix = `${rel}/`;
    const routeLayer = routeByLayerPath.get(rel);
    const platformSub = entries.filter((e) => e.rel.startsWith(prefix)).map((e) => ({ rel: e.rel.slice(prefix.length), sha: e.sha }));
    const mirrorPrefix = routeLayer ? `framework/${routeLayer}/` : null;
    const mirrorSub = routeLayer ? entries.filter((e) => e.rel.startsWith(mirrorPrefix)).map((e) => ({ rel: e.rel.slice(mirrorPrefix.length), sha: e.sha })) : [];
    const sub = [...platformSub, ...mirrorSub].sort((a, b) => a.rel.localeCompare(b.rel));
    return {
      path: rel,
      sha256: digestEntries(sub),
      files: sub.length,
      modules: sub.filter((e) => SCANNABLE_EXT.test(e.rel)).length,
    };
  }).filter((x) => !x.path.startsWith('..'))
}

function checkDeclaredSystems({ carriedSystems, allowedSystems, segId }) {
  for (const sys of carriedSystems) {
    if (sys.startsWith('project:') || sys === 'generated') continue;
    if (!allowedSystems.includes(sys)) {
      throw new BuildError('BUILD_UNDECLARED_SYSTEM', `分段 ${segId} 携带了未声明且非传递依赖的系统模块：${sys}`);
    }
  }
}

function writeSegment(ctx, segment) {
  const { rootDir, outRoot, topology, entry, lock, declaredSystems, allowedSystems, bundles, licenseBundle } = ctx;
  const segDir = path.join(outRoot, 'segments', segment.id);
  fs.mkdirSync(segDir, { recursive: true });
  const closure = collectClosure({ rootDir, mounted: ctx.mounted, importsMap: ctx.importsMap, layerByCode: ctx.layerByCode, kind: segment.kind });
  const runtimeEntries = ctx.runtimeEntries ?? runtimeAssetEntries(rootDir);
  for (const e of runtimeEntries) {
    const info = frameworkLayerInfo(e.layer);
    if (info) closure.touchedLayers.add(path.join(rootDir, info.layerPath));
  }
  copyPlatformFiles({ rootDir, segDir, closure });
  const runtimeAssets = writeRuntimeAssets({ rootDir, segDir, kind: segment.kind, runtimeEntries });
  copyProjects({ mounted: ctx.mounted, segDir, kind: segment.kind });
  writePackageJson(segDir, ctx.importsMap);
  if (segment.kind !== 'static') {
    fs.copyFileSync(path.join(rootDir, 'shell.config.mjs'), path.join(segDir, 'shell.config.mjs'));
    fs.writeFileSync(path.join(segDir, 'server.mjs'), serverEntrySource(entry));
    if (segment.kind === 'function' || segment.kind === 'edge-function') fs.writeFileSync(path.join(segDir, 'handler.mjs'), functionHandlerSource(entry));
  }
  const entries = readOutputEntries(segDir);
  const modules = moduleRecords(entries);
  const carriedSystems = [...new Set(modules.map((m) => m.system))].filter((s) => !s.startsWith('project:') && s !== 'generated').sort();
  checkDeclaredSystems({ carriedSystems, allowedSystems, segId: segment.id });
  const layers = layerRecords(entries, closure.touchedLayers, rootDir);
  const tree = hashOutputTree(entries);
  const manifest = buildSegmentManifest({
    segment, topology, profile: entry, lock, declaredSystems, carriedSystems, modules, layers, runtimeAssets,
    licenses: licenseBundle.licenses, contentHash: tree.contentHash,
    summary: { files: tree.files, bytes: tree.bytes, modules: modules.length, layers: layers.length, carrier: ctx.compat.carrier, runtimeAssets: runtimeAssets.count },
  });
  fs.writeFileSync(path.join(segDir, SEGMENT_MANIFEST), stableStringify(manifest));
  bundles.segments.push({ segment, manifest, carriedSystems, contentHash: tree.contentHash });
  return manifest;
}

function artifactFingerprintOf({ segments, noticesSha, sbomSha }) {
  const canon = [
    ...segments.map((s) => `${s.id}\0${s.kind}\0${s.contentHash}\n`),
    `notices\0${noticesSha}\n`, `sbom\0${sbomSha}\n`,
  ].join('');
  return sha256Buffer(canon);
}

function writeArtifactRoot(ctx, bundles, carriedSystems) {
  const { rootDir, outRoot, entry, topology, lock, declaredSystems } = ctx;
  const licenseBundle = ctx.licenseBundle;
  fs.writeFileSync(path.join(outRoot, 'NOTICES.txt'), licenseBundle.noticesText);
  fs.writeFileSync(path.join(outRoot, 'sbom.json'), stableStringify(licenseBundle.sbom));
  const noticesSha = sha256File(path.join(outRoot, 'NOTICES.txt'));
  const sbomSha = sha256File(path.join(outRoot, 'sbom.json'));
  const segments = bundles.segments.map(({ segment, manifest, contentHash }) => ({
    id: segment.id, kind: segment.kind, manifest: `segments/${segment.id}/${SEGMENT_MANIFEST}`, contentHash,
  }));
  const fp = artifactFingerprintOf({ segments, noticesSha, sbomSha });
  const primary = bundles.segments.find((s) => s.segment.kind === 'server' || s.segment.kind === 'function' || s.segment.kind === 'edge-function');
  if (primary) fs.writeFileSync(path.join(outRoot, 'server.mjs'), `// 制品根启动垫片：进入 ${primary.segment.id} 分段（node server.mjs）\nimport './segments/${primary.segment.id}/server.mjs';\n`);
  const preEntries = readOutputEntries(outRoot).filter((e) => e.rel !== ARTIFACT_MANIFEST);
  const artifactManifest = buildArtifactManifest({
    profile: entry, topology, entry: primary ? 'server.mjs' : null, lock, declaredSystems, carriedSystems,
    segments, licenses: licenseBundle.licenses, noticesSha, sbomSha,
    files: preEntries.length, bytes: preEntries.reduce((s, e) => s + e.bytes, 0), artifactFingerprint: fp,
  });
  fs.writeFileSync(path.join(outRoot, ARTIFACT_MANIFEST), stableStringify(artifactManifest));
  return artifactManifest;
}

export function buildDelivery({ rootDir, config, entry, outDir, topology, deployment, projectsRoot }) {
  const apps = config.apps ?? {};
  if (!entry || !apps[entry] || entry === 'dev') throw new BuildError('BUILD_ENTRY_INVALID', `build 需要 config.apps 里声明的剖面名（可选：${Object.keys(apps).filter((k) => k !== 'dev').join('、')}）`);
  const discovery = discoverProjects(projectsRoot ? path.resolve(projectsRoot) : path.join(rootDir, 'projects'), config);
  const mounted = applyMount(discovery.projects, apps[entry].mount ?? []);
  if (!mounted.length) throw new BuildError('BUILD_EMPTY_PROFILE', `剖面 ${entry} 没有可挂载的项目`);

  const catalog = readJsonFile(path.join(rootDir, CATALOG_REL));
  const rootPkg = readJsonFile(path.join(rootDir, 'package.json'));
  const declaredSystems = [...new Set(mounted.flatMap((p) => { try { return readJsonFile(path.join(p.rootDir, 'project.json')).systems ?? []; } catch { return []; } }))].sort();
  const topo = resolveBuildTopology({ topology: deployment?.topology ?? topology, config });
  const compat = validateBuildCompatibility({ rootDir, config, mounted, topology: topo, deployment });
  const lock = readPlatformLock(rootDir, catalog, declaredSystems);
  const allowedSystems = systemClosure(catalog, topo === 'client-only' ? declaredSystems : [...new Set([...declaredSystems, 'host'])]);
  const outRoot = path.resolve(rootDir, outDir ?? 'output', entry);
  fs.rmSync(outRoot, { recursive: true, force: true });
  fs.mkdirSync(outRoot, { recursive: true });

  const bundles = { segments: [] };
  const ctx = {
    rootDir, outRoot, topology: topo, entry, lock, declaredSystems, allowedSystems, mounted, compat,
    importsMap: rootPkg.imports ?? {}, layerByCode: buildLayerByCode(catalog),
    runtimeEntries: runtimeAssetEntries(rootDir),
    licenseBundle: buildLicenseBundle({ rootDir, catalog, carriedSystems: allowedSystems }),
  };
  const layout = TOPOLOGY_SEGMENTS[topo];
  for (const segment of layout) writeSegment({ ...ctx, bundles }, segment);
  const carriedSystems = [...new Set(bundles.segments.flatMap((s) => s.carriedSystems))].sort();
  ctx.licenseBundle = buildLicenseBundle({ rootDir, catalog, carriedSystems });
  const manifest = writeArtifactRoot(ctx, bundles, carriedSystems);
  return {
    outRoot, entry, topology: topo, carrier: compat.carrier, projects: mounted.map((p) => p.id),
    segments: manifest.segments, manifest, manifestPath: path.join(outRoot, ARTIFACT_MANIFEST),
    artifactFingerprint: manifest.artifactFingerprint,
  };
}
