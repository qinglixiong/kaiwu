#!/usr/bin/env node
/**
 * 派生站点构建器（地基生成器）：扫描仓库 → 装配唯一派生站点项目的 modules/derived 模块 → 统一地基静态壳 + 按需分片。
 *
 * 模型：一个派生站点 = 一个标准项目（project.json 声明 derived）；各导航模块作为项目自己的模块
 *       放在 projects/<id>/modules/derived/<module>/module.json，组合在一起生成同一个站点。
 * 输出：projects/<id>/out/{index.html, chunks/c-*.js, version.json}；生成物不手改。
 * 壳：同目录 shell/{index.template.html,shell.css,shell.js,view.css}，只认模块产物契约，不认识任何具体项目名。
 *
 * 用法：node build.mjs [--check]
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { scanRepo } from './scan.mjs';
import { loadLayerMap } from './core/layer-map.mjs';
import { getSliceProvider, assertSlice } from './slices/registry.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../../..'); // platform/
const repoRoot = path.resolve(skeleton, '..');
const checkOnly = process.argv.includes('--check');
if (process.argv.includes('--project')) {
  console.error('✗ 不支持 --project：派生站点只允许一个（在 project.json 中声明 derived），各导航模块放在 modules/derived/ 下');
  process.exit(2);
}

const read = (p) => fs.readFileSync(p, 'utf8');
const readJson = (p) => JSON.parse(read(p));
const relPath = (p) => path.relative(repoRoot, p).split(path.sep).join('/');
const shortHash = (s, n = 10) => createHash('sha256').update(s).digest('hex').slice(0, n);

/* 发现派生站点：全仓只允许一个项目声明 derived（单站点模型）；不写死项目名/目录名 */
function discoverDerivedSite() {
  const projectsRoot = path.join(repoRoot, 'projects');
  if (!fs.existsSync(projectsRoot)) return [];
  const out = [];
  for (const ent of fs.readdirSync(projectsRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!ent.isDirectory() || ent.name.startsWith('.') || ent.name === 'node_modules') continue;
    const dir = path.join(projectsRoot, ent.name);
    const mf = path.join(dir, 'project.json');
    if (!fs.existsSync(mf)) continue;
    let manifest;
    try { manifest = readJson(mf); } catch (e) { throw new Error(`${relPath(mf)} 解析失败：${e.message}`); }
    if (!manifest || typeof manifest.derived !== 'object' || manifest.derived === null) continue;
    out.push({ id: manifest.id, dir, manifest });
  }
  return out;
}

/* 读取项目级派生模块清单：modules/derived/<module>/module.json 即项目内的功能模块 */
function loadDerivedModules(projectDir) {
  const root = path.join(projectDir, 'modules/derived');
  if (!fs.existsSync(root)) throw new Error(`${relPath(root)} 不存在：派生站点需在 modules/derived/<module>/module.json 声明导航模块`);
  return fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort().map((name) => {
    const mf = path.join(root, name, 'module.json');
    if (!fs.existsSync(mf)) throw new Error(`${relPath(mf)} 缺失：每个派生模块目录必须有 module.json`);
    let m;
    try { m = readJson(mf); } catch (e) { throw new Error(`${relPath(mf)} 解析失败：${e.message}`); }
    if (!m || typeof m !== 'object') throw new Error(`${relPath(mf)} 必须是对象`);
    if (m.id !== name) throw new Error(`${relPath(mf)} 的 id 必须等于目录名 ${name}`);
    if (!String(m.title ?? '').trim()) throw new Error(`${relPath(mf)} 缺 title`);
    if (!String(m.hint ?? '').trim()) throw new Error(`${relPath(mf)} 缺 hint`);
    if (typeof m.order !== 'number' || !Number.isFinite(m.order)) throw new Error(`${relPath(mf)} 缺数字 order`);
    const provider = String(m.provider ?? m.id);
    if (!String(provider).trim()) throw new Error(`${relPath(mf)} 缺 provider`);
    return { id: m.id, title: m.title, hint: m.hint, order: m.order, open: m.open === true, provider, manifest: m };
  });
}

const sites = discoverDerivedSite();
if (!sites.length) {
  /* 第 12 条随形态改写：新口径项目自包含，不再通过 project.json 声明 derived；
     本生成器失去对象时跳过重建并保留既有 projects/console/out，不判失败。 */
  console.log('· 无项目声明 derived（新口径项目自包含）：派生站点重建跳过，保留既有 projects/console/out');
  process.exit(0);
}
if (sites.length > 1) {
  console.error('✗ 派生站点只允许一个：发现多个声明 derived 的项目 → ' + sites.map((x) => x.id).join('、') + '；请把各导航模块合并进同一个项目的 modules/derived/');
  process.exit(2);
}
const projects = sites;

const fixtures = readJson(path.join(here, 'pages/fixtures.json'));
const a10 = path.join(skeleton, 'design-system/A10_design_system');
const a01 = path.join(skeleton, 'app-shell/A01_view');
const a02 = path.join(skeleton, 'design-system/A02_interaction');
const contracts = readJson(path.join(a01, 'contracts/components.json')).components;
const catalog = readJson(path.join(a10, 'registry/catalog.json'));
const reuseCats = readJson(path.join(repoRoot, 'platform/governance/J02_docs/复用类别.json')).cats;
const stdFile = path.join(skeleton, 'governance/J02_docs/分层标准.md');
const layerMap = loadLayerMap({ stdFile, skeleton });
const shellConfig = await (async () => {
  try {
    const mod = await import(pathToFileURL(path.join(repoRoot, 'shell.config.mjs')).href);
    return mod.default || {};
  } catch { return {}; }
})();
const brand = String(shellConfig?.name || '开物');
/* 缺省主题：shell.config.mjs 的 design.theme（再回落 standard）；项目在 project.json 用 theme 显式覆盖 */
const defaultTheme = String(shellConfig?.design?.theme || 'standard');

/* 目录显示名：骨架域/层来自层表，其它目录来自词典；项目目录用 project.json 标题 */
function decorateNodes(nodes) {
  const cnByDir = new Map();
  const codeByDir = new Map();
  const enByDir = new Map();
  for (const d of layerMap.domains) {
    cnByDir.set(d.dir, `${d.cn}环位组`);
    codeByDir.set(d.dir, d.letter);
    if (d.tail) enByDir.set(d.dir, d.tail);
    for (const l of d.layers) if (l.dirName) {
      cnByDir.set(l.dirName, l.name);
      codeByDir.set(l.dirName, l.code);
      if (l.tail) enByDir.set(l.dirName, l.tail);
    }
  }
  /* 系统目录中文名/标题来自软件目录（catalog.json）：只作用于 platform/<system> 顶层，不污染同名子目录（如 contracts/） */
  const systemCn = new Map();
  try {
    const sc = JSON.parse(fs.readFileSync(path.join(skeleton, 'governance/J02_docs/software-catalog/catalog.json'), 'utf8'));
    for (const e of sc.entities || []) {
      if (e.kind === 'System' && e.metadata?.name) systemCn.set(e.metadata.name, e.metadata.title || e.metadata.name);
    }
  } catch { /* 软件目录缺失由门禁报红 */ }
  for (const n of nodes) {
    if (n.d !== 1) continue;
    const base = n.p.split('/').pop();
    if (n.p.startsWith('platform/') && !n.p.slice('platform/'.length).includes('/')) {
      const scn = systemCn.get(base);
      if (scn) n.cn = scn;
      continue;
    }
    if (n.p.startsWith('projects')) {
      /* projects 根与项目目录：cn 已由扫描器按清单填好；项目内部目录不套骨架词典 */
      continue;
    }
    if (n.p.includes('/')) {
      const cn = cnByDir.get(base) || layerMap.dict.get(base);
      if (cn) n.cn = cn;
      const code = codeByDir.get(base);
      if (code) { n.code = code; n.cat = reuseCats[code] || null; }
      const en = enByDir.get(base);
      if (en) n.en = en;
      if (!n.cn && /[\u4e00-\u9fa5]/.test(base)) n.cn = base;
    }
    if (base === 'README.md') continue;
  }
  for (const n of nodes) {
    if (n.d === 0 && n.t === 'README.md') {
      const parent = n.p.slice(0, n.p.lastIndexOf('/')).split('/').pop();
      if (/^[A-J]\d{2}_/.test(parent)) n.cn = '层卡';
    }
  }
  return nodes;
}

/* 样式：令牌与外观都来自 A10 生成物；壳只写布局，内容页排版只写一份 */
const tokensCss = read(path.join(a10, 'tokens/generated/tokens.css')) + '\n' + read(path.join(a10, 'tokens/generated/themes.css'));
const lookCss = fs
  .readdirSync(path.join(a10, 'components'))
  .flatMap((c) => {
    const dir = path.join(a10, 'components', c, 'default');
    return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.css')).map((f) => read(path.join(dir, f))) : [];
  })
  .join('\n');
const viewCss = read(path.join(here, 'shell/view.css'));

const CHUNK_MAX = 300 * 1024;

async function buildProject({ id, dir, manifest }) {
  const derived = manifest.derived;
  if (!String(derived.entry ?? '').trim()) throw new Error(`projects/${id}/project.json derived.entry 必须是非空字符串`);
  /* 主题 id：项目 theme 声明优先，缺省取 shell.config.mjs 的 design.theme（再回落 standard）；不写死任何主题名 */
  const siteTheme = String(manifest.theme || defaultTheme);
  const modules = loadDerivedModules(dir);
  if (!modules.length) throw new Error(`projects/${id}/modules/derived 下没有任何模块`);
  if (new Set(modules.map((m) => m.id)).size !== modules.length) throw new Error(`projects/${id}/modules/derived 模块 id 重复`);

  const { nodes: rawNodes } = scanRepo(repoRoot);
  const nodes = decorateNodes(rawNodes);
  const ctx = {
    skeleton, repoRoot, a10, a01, a02, fixtures, contracts, catalog, layerMap, cats: reuseCats, stdFile,
    projectId: id, projectDir: dir, manifest, nodes,
  };

  /* 内容所有权：构建器不预置全仓正文；每个模块只提交自己节点树拥有的内容，
     目录树 metadataOnly 不产出内容，Markdown 正文归文档树，生成视图归各自模块。 */
  const slices = [];
  const contents = {};
  const extraChunks = new Map();
  for (const mod of modules) {
    const provider = getSliceProvider(mod.provider);
    if (!provider) throw new Error(`项目 ${id} 的模块 ${mod.id} 使用了未注册的提供者：${mod.provider}（在 slices/registry.mjs 登记）`);
    const built = await provider.build(ctx);
    const slice = assertSlice({
      ...mod.manifest,
      ...built,
      id: mod.id,
      title: mod.title,
      hint: mod.hint,
      order: mod.order,
      ...(mod.open ? { open: true } : {}),
    }, mod.id);
    for (const [p, c] of Object.entries(slice.contents || {})) {
      if (contents[p] && contents[p].html !== c.html) throw new Error(`模块 ${mod.id} 的内容键 ${p} 与已有内容冲突`);
      contents[p] = c;
    }
    for (const [cid, chunk] of slice.extraChunks || []) {
      if (extraChunks.has(cid)) throw new Error(`详情分片 ID 冲突：${cid}`);
      extraChunks.set(cid, chunk);
    }
    slices.push({
      id: slice.id, title: slice.title, hint: slice.hint, order: slice.order,
      ...(slice.open ? { open: true } : {}),
      ...(slice.metadataOnly ? { metadataOnly: true } : {}),
      ...(slice.entry ? { entry: slice.entry } : {}),
      nodes: slice.nodes,
    });
  }
  slices.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  for (let i = 1; i < slices.length; i++) if (slices[i].order === slices[i - 1].order) throw new Error(`模块 order 冲突：${slices[i - 1].id} / ${slices[i].id}`);

  /* 内容分片：全部内容按约 300KB 打包，索引保留节点/片元信息与分片映射 */
  const chunkEntries = [];
  const chunkFiles = new Map();
  {
    let cur = {}; let curSize = 0;
    const flush = () => {
      if (!Object.keys(cur).length) return;
      const json = JSON.stringify(cur);
      const cid = 'c-' + shortHash(json, 10);
      const code = `window.__KAIWU_CHUNKS__=window.__KAIWU_CHUNKS__||{};window.__KAIWU_CHUNKS__[${JSON.stringify(cid)}]=${json};`;
      chunkFiles.set(cid, code);
      chunkEntries.push({ id: cid, json });
      cur = {}; curSize = 0;
    };
    for (const [p, c] of Object.entries(contents)) {
      const size = JSON.stringify(c).length;
      if (curSize && curSize + size > CHUNK_MAX) flush();
      cur[p] = c; curSize += size;
    }
    flush();
  }
  const contentMeta = {};
  for (const [p, c] of Object.entries(contents)) contentMeta[p] = { needs: c.needs, ...(c.theme ? { theme: c.theme } : {}) };
  for (const { id: cid, json } of chunkEntries) {
    for (const p of Object.keys(JSON.parse(json))) contentMeta[p].chunk = cid;
  }
  for (const [cid, chunk] of extraChunks) {
    if (chunkFiles.has(cid)) throw new Error(`详情分片与内容分片 ID 冲突：${cid}`);
    chunkFiles.set(cid, chunk.code);
    chunkEntries.push({ id: cid, json: chunk.json });
  }
  const chunkDigest = shortHash(chunkEntries.map((x) => x.id + ':' + x.json).join('\n'), 16);
  const entry = derived.entry || slices[0]?.entry || slices[0]?.nodes.find((n) => n.d === 0)?.p || '';

  const data = {
    root: 'kaiwu',
    stamp: 'pending',
    project: { id, title: manifest.title || id, brand, theme: siteTheme },
    entry,
    cats: reuseCats,
    slices: slices.map(({ id: sid, title, hint, order, open, metadataOnly, entry: se, nodes: sn }) => ({
      id: sid, title, hint, order, ...(open ? { open: true } : {}), ...(metadataOnly ? { metadataOnly: true } : {}), ...(se ? { entry: se } : {}), nodes: sn,
    })),
    content: contentMeta,
    chunks: chunkEntries.map((x) => x.id),
    chunkDigest,
    css: { base: tokensCss + '\n' + viewCss, design: tokensCss + '\n' + lookCss + '\n' + viewCss },
  };
  data.stamp = 'c-' + shortHash(JSON.stringify({ data, chunkDigest }), 7);

  const title = data.project.title;
  const shell = read(path.join(here, 'shell/index.template.html'))
    .replaceAll('@@APP_TITLE@@', () => `${title} · ${brand}`)
    .replaceAll('@@BRAND@@', () => brand)
    .replaceAll('@@PROJECT_TITLE@@', () => title)
    .replaceAll('@@THEME@@', () => siteTheme)
    .replaceAll('@@SHELL@@', () => 'console-review')
    .replace('@@SHELL_CSS@@', () => tokensCss + '\n' + read(path.join(here, 'shell/shell.css')))
    .replace('@@SHELL_JS@@', () => read(path.join(here, 'shell/shell.js')))
    .replace('@@CONSOLE_DATA@@', () => `window.__CONSOLE__=${JSON.stringify(data).replace(/<\/(script|style)/gi, '<\\/$1').replace(/<!--/g, '\\u003c!--')};`)
    .replace('@@CONSOLE_STATUS@@', () => '<script id="console-status" type="application/json">null</script>');

  const outDir = path.join(dir, 'out');
  const outputs = [[path.join(outDir, 'index.html'), shell]];
  for (const [cid, code] of chunkFiles) outputs.push([path.join(outDir, 'chunks', `${cid}.js`), code]);

  let bad = 0;
  const chunkDir = path.join(outDir, 'chunks');
  if (!checkOnly) {
    if (fs.existsSync(chunkDir)) {
      for (const f of fs.readdirSync(chunkDir)) if (/^c-[0-9a-f]+\.js$/.test(f)) fs.rmSync(path.join(chunkDir, f));
    }
  }
  for (const [file, content] of outputs) {
    const rel = relPath(file);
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
    const expected = new Set([...chunkFiles.keys()].map((cid) => `${cid}.js`));
    for (const f of fs.readdirSync(chunkDir)) if (/^c-[0-9a-f]+\.js$/.test(f) && !expected.has(f)) { console.log(`✗ 多余分片 ${relPath(path.join(chunkDir, f))}`); bad++; }
  }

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
        .map(([cid, code]) => ({ path: `chunks/${cid}.js`, bytes: Buffer.byteLength(code, 'utf8'), md5: md5(code), sha256: sha256(code) })),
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
    fs.writeFileSync(path.join(outDir, 'version.json'), JSON.stringify(version, null, 2) + '\n');
    console.log(`✓ ${relPath(path.join(outDir, 'version.json'))}  ${commit} · ${assets.length} 个发布文件 · release ${releaseDigest.slice(0, 12)}`);
  }
  return { bad, slices: slices.length, chunks: chunkFiles.size };
}

let bad = 0;
for (const p of projects) {
  const r = await buildProject(p);
  bad += r.bad;
  if (!checkOnly) console.log(`→ ${p.id}：${r.slices} 个导航模块 · ${r.chunks} 个分片`);
}
if (bad) {
  console.error(`\n✗ 派生项目产物检查未通过（${bad} 项）：重新运行 node ${relPath(path.join(here, 'build.mjs'))}`);
  process.exit(1);
}
if (checkOnly) console.log(`派生站点产物一致：${projects[0].id}（单站点）`);
