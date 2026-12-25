#!/usr/bin/env node
/**
 * 派生验收项目门禁（R-CN-01..05 等）
 *   01 树覆盖：目录树导航片必须覆盖 platform/ 与 projects/ 全部受管文件及根 README.md
 *   02 产物一致：projects/<id>/out/index.html 必须与源数据逐字节一致（derived-project build --check）
 *   03 壳极简：地基静态壳只允许 4 个文件（模板 + 外壳 CSS/JS + 内容排版 CSS）
 *   04 单文件自包含：不得出现任何外链引用与越级路径
 *   05 视图可打开：每个生成视图既在某个导航片树里、又在内容表里
 *   06 产物入库：index.html 必须被 git 跟踪，clone 后即可打开
 *   07 状态合规：若存在 out/status.json，结构与层归属必须自洽（运行态文件不入库）
 *   08 中文显示名：骨架域/层目录节点必须带中文显示名，且与层表一致（不手写）
 * 用法：node 检查验收台.mjs [--strict] [--check-build]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { derivedSite, derivedOut } from '../../../quality/J06_scripts/脚本/lib/derived-project.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../../..');
const generatorDir = path.join(repoRoot, 'platform/delivery/I01_build/generators/derived-project');
const derived = derivedSite(repoRoot);
const consoleDir = derived ? derived.dir : '';
const outDir = derivedOut(repoRoot) || '';
const outFile = outDir ? path.join(outDir, 'index.html') : '';
const errors = [];
const relRepo = (p) => path.relative(repoRoot, p).split(path.sep).join('/');
const EXCLUDE = new Set(['node_modules', '.git', 'out', 'dist', 'dist_bundle', '.local', '.DS_Store']);

/* git 批量查询：一次 ls-files + 一次 check-ignore 查完全部路径。
   原来每分片各起 2 个 git 进程（18 分片 = 36 次进程启动），同步阻塞且纯启动开销就 2~4s。 */
function gitBatch(paths) {
  const tracked = new Set();
  const ignored = new Set();
  if (!paths.length) return { tracked, ignored };
  const opts = { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 };
  const ls = spawnSync('git', ['ls-files', '-z', '--', ...paths], opts);
  if (ls.status === 0) for (const p of (ls.stdout || '').split('\0').filter(Boolean)) tracked.add(p);
  const ig = spawnSync('git', ['check-ignore', '--stdin', '-z', '--'], { ...opts, input: paths.join('\0') + '\0' });
  if (ig.status === 0) for (const p of (ig.stdout || '').split('\0').filter(Boolean)) ignored.add(p);
  return { tracked, ignored };
}

/* R-CN-01 树覆盖：与扫描器同源（骨架 + 项目；跳过运行态与保真存档） */
function walk(dir, acc = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (EXCLUDE.has(ent.name)) continue;
    if (ent.name.startsWith('.') && ent.name !== '.gitignore') continue;
    if (ent.isDirectory() && ent.name === 'absorbed') continue;
    const abs = path.join(dir, ent.name);
    const rel = relRepo(abs);
    if (ent.isDirectory()) {
      if (/^projects\/[^/]+\/data$/.test(rel)) continue;
      walk(abs, acc);
    } else acc.push(rel);
  }
  return acc;
}

let data = null;
let chunkRawAll = '';
const chunkFilesOnDisk = [];
const chunkPack = {};
if (!outFile || !fs.existsSync(outFile)) {
  errors.push('缺派生项目产物 projects/<id>/out/index.html（跑 node platform/delivery/I01_build/generators/derived-project/build.mjs）· 现状：无项目声明 derived，派生站点存续待 ADR-0066 裁决（治理/J02_docs/adr/ADR-0066-派生站点在项目自包含口径下的存续.md）');
} else {
  const html = fs.readFileSync(outFile, 'utf8');
  const m = html.match(/window\.__CONSOLE__=(\{[\s\S]*?\});<\/script>/);
  if (!m) errors.push('产物里找不到 __CONSOLE__ 数据块');
  else {
    try { data = JSON.parse(m[1]); } catch (e) { errors.push('数据块不是合法 JSON：' + e.message); }
  }

  /* R-CN-04 同源自包含：壳层不得引用外链；S31 拆包后允许同源相对 chunks/*.js 分片 */
  const shellHtml = html.replace(/<script>window\.__CONSOLE__=[\s\S]*?<\/script>/, '');
  const external = [...shellHtml.matchAll(/(?:src|href)="([^"]+)"/g)].map((x) => x[1]).filter((u) => !/^(#|data:)/.test(u));
  for (const u of external) if (!/^chunks\/[A-Za-z0-9._-]+\.js$/.test(u)) errors.push(`产物含外部引用：${u}`);
  const styleCss = [...shellHtml.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((x) => x[1]).join('\n');
  const badUrl = styleCss.match(/url\(\s*["']?(?!data:)[^)"']+["']?\s*\)/g) || [];
  if (badUrl.length) errors.push('产物 CSS 含外部 url() 引用：' + badUrl.slice(0, 3).join(', '));

  /* R-CN-19 S31 拆包：按元信息校验每个分片存在/可解析/不超过 4MiB，并回填 html 供后续门禁合并检查 */
  const chunkDir = path.join(outDir, 'chunks');
  if (data && Array.isArray(data.chunks) && data.chunks.length) {
    for (const id of data.chunks) {
      const f = path.join(chunkDir, `${id}.js`);
      if (!fs.existsSync(f)) { errors.push(`缺分片 out/chunks/${id}.js（跑 build.mjs）`); continue; }
      const code = fs.readFileSync(f, 'utf8');
      chunkFilesOnDisk.push(f);
      chunkRawAll += '\n' + code;
      if (Buffer.byteLength(code, 'utf8') > 4 * 1024 * 1024) errors.push(`分片 ${id}.js 超过 4 MiB 上限`);
      const prefix = `window.__KAIWU_CHUNKS__=window.__KAIWU_CHUNKS__||{};window.__KAIWU_CHUNKS__[${JSON.stringify(id)}]=`;
      if (!code.startsWith(prefix) || !code.trim().endsWith(';')) { errors.push(`分片 ${id}.js 结构非法`); continue; }
      try { chunkPack[id] = JSON.parse(code.slice(prefix.length, -1)); } catch (e) { errors.push(`分片 ${id}.js 不是合法 JSON：${e.message}`); }
    }
    for (const [p, meta] of Object.entries(data.content || {})) {
      if (!meta.chunk) continue;
      const pack = chunkPack[meta.chunk];
      if (!pack || !pack[p] || typeof pack[p].html !== 'string') errors.push(`内容 ${p} 在分片 ${meta.chunk} 中缺失`);
      else data.content[p] = { ...meta, ...pack[p] };
    }
    const chunkChecks = [];
    for (const id of data.chunks) {
      if (!chunkFilesOnDisk.some((f) => path.basename(f) === `${id}.js`)) continue;
      chunkChecks.push([id, relRepo(path.join(chunkDir, `${id}.js`))]);
    }
    const chunkGit = gitBatch(chunkChecks.map(([, rel]) => rel));
    for (const [id, relChunk] of chunkChecks) {
      if (!chunkGit.tracked.has(relChunk)) errors.push(`分片 out/chunks/${id}.js 未被 git 跟踪：clone 后验收台内容缺失`);
      if (chunkGit.ignored.has(relChunk)) errors.push(`分片 out/chunks/${id}.js 被 .gitignore 忽略`);
    }
    console.log(`S31 拆包：索引 ${chunkFilesOnDisk.length} 个同源分片，共 ${(chunkRawAll.length / 1024).toFixed(0)} KB`);
  } else if (data) {
    errors.push('产物缺 S31 内容分片映射：大块内容必须拆包到 out/chunks/');
  }
}

if (data) {
  const slices = Array.isArray(data.slices) ? data.slices : [];
  const dirSlice = slices.find((s) => s.id === 'directory');
  const dirNodes = dirSlice ? dirSlice.nodes : [];
  const allNodePaths = new Set(slices.flatMap((s) => s.nodes.map((n) => n.p)));

  const expected = new Set([...walk(path.join(repoRoot, 'platform')), ...walk(path.join(repoRoot, 'projects'))]);
  expected.add('README.md');
  const got = new Set(dirNodes.filter((n) => n.d !== 1).map((n) => n.p));
  const dirs = new Set(dirNodes.filter((n) => n.d === 1).map((n) => n.p));
  const missing = [...expected].filter((p) => !got.has(p));
  if (missing.length) errors.push(`目录树未覆盖 ${missing.length} 个文件，例如：${missing.slice(0, 5).join('、')}`);
  const ghost = [...got].filter((p) => !expected.has(p) && !p.includes('/~'));
  const ghostDirs = [...dirs].filter((p) => !fs.existsSync(path.join(repoRoot, p)));
  if (ghostDirs.length) errors.push(`目录树里有 ${ghostDirs.length} 个已不存在的目录`);
  if (ghost.length) errors.push(`目录树里有 ${ghost.length} 个不存在的路径，例如：${ghost.slice(0, 5).join('、')}`);

  /* 导航片契约：每片自带树与入口；目录树与文档树是两棵独立树 */
  if (slices.length < 2) errors.push('导航片不足：至少应有目录树与文档树两个独立片');
  for (const s of slices) {
    if (!s.id || !s.title || !s.hint || typeof s.order !== 'number') errors.push(`导航片元数据不完整：${s.id || '?'}`);
    if (!Array.isArray(s.nodes) || !s.nodes.length) errors.push(`导航片 ${s.id} 没有树节点`);
    const paths = new Set(s.nodes.map((n) => n.p));
    if (s.entry && !paths.has(s.entry)) errors.push(`导航片 ${s.id} 的 entry 不在本片树里：${s.entry}`);
  }
  if (!slices.some((s) => s.id === 'directory')) errors.push('缺目录树导航片（directory）');
  if (!slices.some((s) => s.id === 'docs')) errors.push('缺文档树导航片（docs）');

  /* 内容所有权（R-CN-28）：目录树只映射元数据；文档树拥有全部 Markdown 正文；生成视图归各模块；
     除 doc/view 外的文件正文不得进入内容表（避免整仓源码堆进页面导致上传超预算）。 */
  const docsSlice = slices.find((s) => s.id === 'docs');
  if (dirSlice && dirSlice.metadataOnly !== true) errors.push('目录树导航片必须声明 metadataOnly=true：只做物理结构映射，不拥有文件正文');
  const kindByPath = new Map();
  for (const s of slices) for (const n of s.nodes || []) if (!kindByPath.has(n.p)) kindByPath.set(n.p, n.k);
  const docLeaves = (docsSlice?.nodes || []).filter((n) => n.d === 0 && n.k === 'doc');
  const missingDocContent = docLeaves.filter((n) => !data.content || !data.content[n.p]);
  if (!docLeaves.length) errors.push('文档树没有 Markdown 文档叶子节点');
  if (missingDocContent.length) errors.push(`文档树有 ${missingDocContent.length} 个 Markdown 文档缺正文（例如 ${missingDocContent.slice(0, 3).map((n) => n.p).join('、')}）`);
  const badOwnership = Object.keys(data.content || {}).filter((p) => {
    const k = kindByPath.get(p);
    return k !== 'doc' && k !== 'view';
  });
  if (badOwnership.length) errors.push(`内容表混入非文档/非生成视图正文 ${badOwnership.length} 项（例如 ${badOwnership.slice(0, 3).join('、')}）：源码/数据正文不应内嵌进派生站点`);

  /* R-CN-05 视图可打开：生成视图必须在某个导航片树里且内容非空 */
  const views = Object.keys(data.content || {}).filter((k) => k.includes('/~'));
  if (!views.length) errors.push('没有任何生成视图');
  for (const v of views) {
    if (!allNodePaths.has(v)) errors.push(`视图不在任何导航片树里：${v}`);
    const c = data.content[v];
    if (!c || !c.html || c.html.length < 200) errors.push(`视图内容过短或缺失：${v}`);
  }
  const covered = [...expected].filter((p) => got.has(p)).length;
  if (!errors.length) console.log(`目录树覆盖 ${covered}/${expected.size} 个文件 · 生成视图 ${views.length} 个 · 导航片 ${slices.length} 个`);

  /* R-CN-08 中文显示名与层表一致 ---------------------------------------- */
  const std = fs.readFileSync(path.join(repoRoot, 'platform/governance/J02_docs/分层标准.md'), 'utf8');
  const s3 = std.indexOf('## 三、完整层表');
  const s32 = std.indexOf('## 三·二');
  const cnOf = new Map();
  const domCn = new Map();
  let checkedDom = 0;
  let checkedLayer = 0;
  for (const line of (s3 >= 0 && s32 > s3 ? std.slice(s3, s32) : '').split('\n')) {
    const h = line.match(/^###\s+([A-J])\s+(.+?)域\s+—\s+(\w+)（/);
    if (h) { domCn.set(h[3], h[2] + '域'); continue; }
    const r = line.match(/^\|\s*([A-J]\d{2})\s*\|\s*([^|]+?)\s*\|/);
    if (r) cnOf.set(r[1], r[2]);
  }
  for (const n of dirNodes) {
    if (n.d !== 1 || n.p.startsWith('projects')) continue;
    const base = n.p.split('/').pop();
    if (domCn.has(base)) {
      checkedDom++;
      if (n.cn !== domCn.get(base)) errors.push(`域目录 ${n.p} 中文显示名应为「${domCn.get(base)}」，实际「${n.cn || '无'}」`);
      continue;
    }
    const m = base.match(/^([A-J]\d{2})_/);
    if (m && cnOf.has(m[1])) {
      checkedLayer++;
      if (n.cn !== cnOf.get(m[1])) errors.push(`层目录 ${n.p} 中文显示名应为「${cnOf.get(m[1])}」，实际「${n.cn || '无'}」`);
    }
  }
  console.log(`中文显示名与层表一致：${checkedDom} 个域 / ${checkedLayer} 个层`);

  /* R-CN-09 层码前缀可剥离：树里英文只显示后缀，必须保证「层码_后缀」恒成立 ---- */
  const head = std.indexOf('## 三、完整层表');
  const tailAt = std.indexOf('## 三·二');
  const domLetter = new Map();
  for (const line of (head >= 0 && tailAt > head ? std.slice(head, tailAt) : '').split('\n')) {
    const h = line.match(/^###\s+([A-J])\s+.+?域\s+—\s+(\w+)（/);
    if (h) domLetter.set(h[2], h[1]);
  }
  let okDom = 0;
  let okLayer = 0;
  for (const n of dirNodes) {
    if (n.d !== 1 || n.p.startsWith('projects')) continue;
    const base = n.p.split('/').pop();
    const dl = domLetter.get(base);
    if (dl) {
      const suffix = base.startsWith(dl + '_') ? base.slice(dl.length + 1) : '';
      if (!suffix) errors.push(`域目录 ${n.p} 不满足「字母_后缀」结构，无法剥离层码前缀`);
      else if (n.code !== dl) errors.push(`域目录 ${n.p} 树里层码应为「${dl}」，实际「${n.code || '无'}」`);
      else if (n.en !== suffix) errors.push(`域目录 ${n.p} 树里英文后缀应为「${suffix}」，实际「${n.en || '无'}」`);
      else okDom++;
      continue;
    }
    const m = base.match(/^([A-J]\d{2})_/);
    if (!m) continue;
    const suffix = base.slice(m[1].length + 1);
    if (!suffix) errors.push(`层目录 ${n.p} 不满足「层码_后缀」结构，无法剥离层码前缀`);
    else if (n.code !== m[1]) errors.push(`层目录 ${n.p} 树里层码应为「${m[1]}」，实际「${n.code || '无'}」`);
    else if (n.en !== suffix) errors.push(`层目录 ${n.p} 树里英文后缀应为「${suffix}」，实际「${n.en || '无'}」`);
    else okLayer++;
  }
  console.log(`层码前缀可剥离：${okDom} 个域 / ${okLayer} 个层`);

  /* R-CN-10 目录显示名全覆盖：骨架域/层来自层表，其余目录必须收录进 §十三 词典；项目区按 project.json 标题 */
  const at = std.indexOf('## 十三');
  const dict = new Map();
  for (const line of (at > 0 ? std.slice(at) : '').split('\n')) {
    const m = line.match(/^\|\s*`([A-Za-z0-9_.-]+)`\s*\|\s*([^|]+?)\s*\|\s*([^|]*?)\s*\|\s*([^|]*?)\s*\|/);
    if (m && m[2]) dict.set(m[1], { cn: m[2], kind: m[3], basis: m[4] });
  }
 /* 系统目录显示名来自软件目录 catalog.json 的 System.title（顶层 platform/<system>），不走目录词典 */
  let systemTitle = new Map();
  try {
    const cat = JSON.parse(fs.readFileSync(path.join(repoRoot, 'platform/governance/J02_docs/software-catalog/catalog.json'), 'utf8'));
    systemTitle = new Map((cat.entities || []).filter((e) => e.kind === 'System').map((e) => [e.metadata.name, e.metadata.title]));
  } catch { /* 软件目录缺失由 检查软件目录 报红 */ }
  const used = new Set();
  let okDict = 0;
  let okSelf = 0;
  let okSystem = 0;
  for (const n of dirNodes) {
    if (n.d !== 1) continue;
    const base = n.p.split('/').pop();
    if (n.p === 'platform') continue;
    if (n.p.startsWith('platform/') && !n.p.slice('platform/'.length).includes('/')) {
      const want = systemTitle.get(base);
      if (want && n.cn === want) okSystem++;
      else errors.push(`系统目录 ${n.p} 显示名应为软件目录标题「${want || '未登记'}」，实际「${n.cn || '无'}」`);
      continue;
    }
    if (n.p === 'projects' || n.p.startsWith('projects/')) continue; /* 项目区显示名按 project.json 标题/目录名，不套骨架词典 */
    if (/\/absorbed(\/|$)/.test(n.p)) continue;
    if (/^[A-J](_[a-z_]+|\d{2}_.+)$/.test(base)) continue;
    if (/[\u4e00-\u9fa5]/.test(base)) {
      okSelf++;
      if (n.cn !== base) errors.push(`中文目录 ${n.p} 显示名应等于目录名「${base}」，实际「${n.cn || '无'}」`);
      continue;
    }
    const entry = dict.get(base);
    if (!entry) { errors.push(`目录 ${n.p} 未收录进§十三显示名词典：先补词典再建目录`); continue; }
    used.add(base);
    if (!entry.basis) errors.push(`词典条目 ${base} 缺译法依据（类别 ${entry.kind || '无'}）`);
    if (n.cn !== entry.cn) errors.push(`目录 ${n.p} 中文显示名应为「${entry.cn}」，实际「${n.cn || '无'}」`);
    else okDict++;
  }
  const unused = [...dict.keys()].filter((k) => !used.has(k));
  if (unused.length) console.log(`  ! 词典有条目未被任何目录使用：${unused.join('、')}`);
  const byCn = new Map();
  for (const [k, v] of dict) {
    if (v.cn === k) continue;
    const list = byCn.get(v.cn) || [];
    list.push(k);
    byCn.set(v.cn, list);
  }
  for (const [cn, keys] of byCn) {
    if (keys.length !== 1) {
      const sorted = keys.slice().sort();
      const pair = sorted.length === 2 && sorted[1] === sorted[0] + 's';
      if (!pair) errors.push(`同一中文词「${cn}」对应多个英文目录：${keys.join('、')}（一个词只能一个目录，单复数对除外）`);
    }
  }
  console.log(`目录显示名覆盖：${okSystem} 个系统目录 / ${okDict} 个词典目录 / ${okSelf} 个中文目录，未收录 0；中文词唯一 ${byCn.size} 个`);
}

/* R-CN-12 层码徽标承载状态 -------------------------------------------- */
function checkBadgeState(html) {
  const src = path.join(generatorDir, 'shell');
  const errs = [];
  const allowed = ['ok', 'fail', 'todo', 'none'];
  const tpl = fs.readFileSync(path.join(src, 'index.template.html'), 'utf8');
  const css = fs.readFileSync(path.join(src, 'shell.css'), 'utf8');
  const js = fs.readFileSync(path.join(src, 'shell.js'), 'utf8');

  if (!/<details class="foot">/.test(tpl)) errs.push('底栏必须收敛成一个折起入口（details.foot）：默认一行摘要，细节点开看');
  else for (const st of allowed) if (!new RegExp(`data-s="${st}"`).test(tpl)) errs.push(`底栏弹层缺状态样本「${st}」`);
  if (!/id="foot-line"/.test(tpl) || !/id="foot-detail"/.test(tpl)) errs.push('底栏摘要缺锚点（foot-line / foot-detail）：一行摘要与明细必须分离');

  for (const st of allowed) if (!new RegExp(`\[data-s="${st}"\]`).test(css)) errs.push(`样式缺状态「${st}」：徽标着色不完整`);
  if (/tw__state/.test(css) || /tw__state/.test(js)) errs.push('仍有独立状态点 .tw__state：状态必须由徽标承载，不能两份信息');
  if (!/unknown/.test(js)) errs.push('脚本缺"状态未知"分支：取不到状态时必须不显示状态，不能拿 none/ok 冒充');
  if (!/未建 \$\{todos\.length\} 层/.test(js)) errs.push('脚本未把未建层折叠成一行：几十个层卡平铺会把树拖乱');
  if (!/STATUS\.stamp === D\.stamp/.test(js)) errs.push('脚本未校验状态新鲜度：过期 status.json 会被当成真的');
  if (!/class="tw__badge"[\s\S]{0,80}?data-s=/.test(js)) errs.push('脚本未给徽标挂 data-s：层目录看不出状态');
  if (!/aria-label="\$\{escAttr\(st\.t\)\}"/.test(js)) errs.push('徽标缺 aria-label 状态文本：颜色不能是唯一载体');
  if (!/<details class="foot">/.test(html)) errs.push('产物里没有底栏入口：构建未注入');
  return errs;
}

/* R-CN-13 交付与密钥面板 ---------------------------------------------- */
function checkDelivery(raw) {
  const html = raw.replace(/\\"/g, '"').replace(/\\n/g, '\n');
  const errs = [];
  if (!/交付与密钥/.test(html)) errs.push('产物缺「交付与密钥」面板：部署形态与密钥位在验收台上不可见');
  if (!/data-sec="/.test(html)) errs.push('密钥位表缺 data-sec 行：运行时无法回填是否已配');
  if (!/密钥位/.test(html)) errs.push('密钥位表缺标题');
  if (/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i.test(html)) errs.push('产物里出现 UUID 形状的密钥值：值绝不能进产物');
  if (!/值永不显示/.test(html)) errs.push('面板未声明"值永不显示"：没有这条，下一个人就会往表里加值');
  if (!/取不到就显示"未知"|未知/.test(html)) errs.push('面板未交代取不到状态时显示未知');
  return errs;
}
if (outFile && fs.existsSync(outFile)) {
  const derrs = checkDelivery(fs.readFileSync(outFile, 'utf8') + chunkRawAll);
  for (const e of derrs) errors.push(e);
  if (!derrs.length) console.log('✓ R-CN-13 交付与密钥：面板在位、密钥位行可回填、产物内无密钥值、声明值不显示');
  const badgeErrs = checkBadgeState(fs.readFileSync(outFile, 'utf8'));
  for (const e of badgeErrs) errors.push(e);
  if (!badgeErrs.length) console.log('✓ R-CN-12 层徽标承载状态：图例四态在位、样式四态齐备、徽标带 data-s 与 aria 文本、无独立状态点');
}

/* R-CN-06 产物入库 ---------------------------------------------------- */
if (outFile && fs.existsSync(outFile)) {
  const relIndex = relRepo(outFile);
  const indexGit = gitBatch([relIndex]);
  if (!indexGit.tracked.has(relIndex)) errors.push('out/index.html 未被 git 跟踪：clone 后验收台不存在（检查 .gitignore 例外）');
  if (indexGit.ignored.has(relIndex)) errors.push('out/index.html 被 .gitignore 忽略，产物无法入库');
}

/* R-CN-07 状态合规 ---------------------------------------------------- */
const statusFile = outDir ? path.join(outDir, 'status.json') : '';
if (statusFile && fs.existsSync(statusFile)) {
  let st = null;
  try { st = JSON.parse(fs.readFileSync(statusFile, 'utf8')); } catch (e) { errors.push('out/status.json 不是合法 JSON：' + e.message); }
  if (st) {
    if (!['console-status/1', 'console-status/2', 'console-status/3', 'console-status/4'].includes(st.schema)) errors.push('status.schema 不是 console-status/1 //2 //3 //4');
    if (st.schema === 'console-status/4') {
      if (!st.domainAlerts || typeof st.domainAlerts !== 'object') errors.push('v4 状态缺 domainAlerts 对象');
      else for (const [dom, n] of Object.entries(st.domainAlerts)) {
        if (!/^[A-J]$/.test(dom)) errors.push(`domainAlerts 域字母不合法：${dom}`);
        if (!(Number.isInteger(n) && n >= 1)) errors.push(`domainAlerts ${dom} 红层数须为正整数`);
      }
    }
    if (st.schema === 'console-status/3' || st.schema === 'console-status/4') {
      if (!Array.isArray(st.secrets)) errors.push('v3 状态缺 secrets 数组');
      for (const x of st.secrets || []) {
        for (const v of Object.values(x)) {
          if (typeof v === 'string' && /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i.test(v)) errors.push(`secrets 里出现疑似密钥值：${x.name}`);
        }
        for (const k of ['ci', 'local']) {
          if (!(x[k] === true || x[k] === false || x[k] === null)) errors.push(`secrets 项 ${x.name} 的 ${k} 必须是 已配/未配/未知 三态`);
        }
      }
    }
    if (st.schema === 'console-status/2') {
      if (!Array.isArray(st.todo)) errors.push('v2 状态缺 todo 数组');
      if (!st.structure || typeof st.structure.total !== 'number') errors.push('v2 状态缺 structure 汇总');
      const overlap = (st.todo || []).filter((c) => st.layers && st.layers[c]);
      if (overlap.length) errors.push('todo 与 layers 重复登记：' + overlap.join('、'));
    }
    if (!st.summary || typeof st.summary.total !== 'number') errors.push('status 缺 summary');
    if (!Array.isArray(st.global)) errors.push('status 缺 global 数组');
    for (const [L, v] of Object.entries(st.layers || {})) {
      if (!/^[A-J]\d{2}$/.test(L)) errors.push(`status 里层码不合法：${L}`);
      if (v.ok && v.steps.some((x) => !x.ok)) errors.push(`${L} 标为通过但含失败步骤`);
      if (!v.ok && v.steps.every((x) => x.ok)) errors.push(`${L} 标为失败但所有步骤都通过`);
    }
    const before = JSON.parse(fs.readFileSync(statusFile, 'utf8'));
    if (JSON.stringify(before) !== JSON.stringify(st)) errors.push('status 读取不稳定');
  }
  const statusGit = gitBatch([relRepo(statusFile)]);
  if (!statusGit.ignored.has(relRepo(statusFile))) errors.push('out/status.json 未被忽略：运行态状态不应入库');
}

/* R-CN-03 壳极简 ------------------------------------------------------ */
const shellDir = path.join(generatorDir, 'shell');
const allowed = new Set(['index.template.html', 'shell.css', 'shell.js', 'view.css']);
if (!fs.existsSync(shellDir)) errors.push('缺地基静态壳目录 derived-project/shell');
else {
  const files = fs.readdirSync(shellDir).filter((f) => fs.statSync(path.join(shellDir, f)).isFile());
  for (const f of files) if (!allowed.has(f)) errors.push(`壳目录出现未登记文件：${f}`);
  for (const f of allowed) if (!files.includes(f)) errors.push(`壳目录缺少文件：${f}`);
}

/* R-CN-02 产物一致 ---------------------------------------------------- */
if (process.argv.includes('--check-build') || process.argv.includes('--strict')) {
  if (process.env.KAIWU_DERIVED_PRECHECKED === '1') {
    console.log('产物与源数据一致（同轮 build-all --check 已验证 derived-project，跳过重复比对）');
  } else {
    const r = spawnSync(process.execPath, [path.join(generatorDir, 'build.mjs'), '--check'], { cwd: repoRoot, encoding: 'utf8' });
    if (r.status !== 0) errors.push('产物与源数据不一致（跑 node platform/delivery/I01_build/generators/derived-project/build.mjs 重新生成）');
    else console.log('产物与源数据一致');
  }
}

/* R-CN-14 复用类别正交维度：覆盖全层＋三值封闭＋徽标/启动三栏/图例在位 */
if (data) {
  const slices = data.slices || [];
  const dirNodes = slices.find((s) => s.id === 'directory')?.nodes || [];
  const cats = data.cats || {};
  const codes = [...new Set(dirNodes.filter((n) => n.d === 1 && /^[A-J]\d{2}$/.test(n.code || '')).map((n) => n.code))];
  const missing = codes.filter((c) => !cats[c]);
  if (missing.length) errors.push(`复用类别未覆盖 ${missing.length} 层：${missing.slice(0, 5).join('、')}`);
  const badv = Object.entries(cats).filter(([, v]) => !['u', 's', 'b'].includes(v));
  if (badv.length) errors.push('复用类别出现封闭三值之外的值：' + badv.slice(0, 3).map((x) => x.join('=')).join('、'));
  const extra = Object.keys(cats).filter((c) => !codes.includes(c));
  if (extra.length) errors.push('复用类别登记了不存在的层：' + extra.join('、'));
  const html = outFile && fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '';
  for (const k of ['u', 's', 'b']) if (!html.includes('cat--' + k)) errors.push('产物缺类别样式类 cat--' + k);
  if (!html.includes('color-warning-text')) errors.push('业务类别须用 warning 语义色（可变=需要注意，须醒目）');
  if (/\.cat--b\s*\{[^}]*background/.test(html)) errors.push('类别标记带底色＝做成按钮形态，须纯语义色文字与树内同形态');
  for (const w of ['内核', '选型', '业务']) if (!html.includes(w)) errors.push('产物缺中文类别词：' + w);
  if (!html.includes('rgroup')) errors.push('侧栏缺分组折叠结构 rgroup');
  if (!html.includes('id="slice-groups"')) errors.push('侧栏缺导航片容器 slice-groups');
  if (!html.includes('data-slice')) errors.push('侧栏未按导航片生成分组（缺 data-slice）');
  if (!html.includes('目录树') || !html.includes('文档树')) errors.push('导航片缺目录树/文档树分组');
  const htmlBytes = Buffer.byteLength(html, 'utf8');
  if (htmlBytes > 4 * 1024 * 1024) errors.push(`out/index.html ${(htmlBytes / 1048576).toFixed(2)} MiB 超过托管平台 4 MiB 单文件上限：大块源数据不要内嵌进单页`);
  else console.log(`R-CN-18 单页体积：${(htmlBytes / 1048576).toFixed(2)} MiB / 4 MiB`);
  const su = Object.keys(data.content || {}).find((k) => k.includes('~新项目启动'));
  const lg = Object.keys(data.content || {}).find((k) => k.includes('~状态与类别解读'));
  if (!su) errors.push('缺「新项目启动」视图');
  else {
    for (const col of ['keep', 'pick', 'write']) if (!(data.content[su].html || '').includes('data-col="' + col + '"')) errors.push('启动视图缺栏 ' + col);
    if (!(data.content[su].html || '').includes('成熟整源')) errors.push('启动视图须声明交付的是成熟整源（类别是相对调整量，不是能不能用的判决）');
  }
  if (!lg) errors.push('缺「状态与类别解读」视图');
  if (!missing.length && !badv.length && !extra.length && su && lg) console.log(`R-CN-14 复用类别：${codes.length} 层全覆盖、三值封闭，启动三栏与图例在位`);
  /* R-ARCH-09/R-ARCH-14 平台系统总览：catalog/project/recipes 只读投影，系统卡、项目行、术语、门面、黄金路径配方与运营记分卡须在位 */
  const sc = Object.keys(data.content || {}).find((k) => k.includes('~平台系统总览'));
  if (!sc) errors.push('缺「平台系统总览」视图（应出现在 验收与交付 导航片）');
  else {
    const h = data.content[sc].html || '';
    const cat = JSON.parse(fs.readFileSync(path.join(repoRoot, 'platform/governance/J02_docs/software-catalog/catalog.json'), 'utf8'));
    const sys = cat.entities.filter((e) => e.kind === 'System');
    for (const s of sys) {
      const name = s.metadata.name;
      if (!h.includes(`id="sys-${name}"`)) errors.push(`平台系统总览缺系统卡片：${name}`);
      if (!h.includes(`id="score-${name}"`)) errors.push(`平台运营记分卡缺系统行：score-${name}`);
      if (s.metadata.annotations?.['kaiwu.dev/system-entry'] && !h.includes(`#platform/${name}`)) errors.push(`平台系统总览缺门面别名：#platform/${name}`);
    }
    const projDir = path.join(repoRoot, 'projects');
    for (const id of fs.readdirSync(projDir).sort()) {
      if (!fs.existsSync(path.join(projDir, id, 'project.json'))) continue;
      if (!h.includes(`<code>${id}</code>`)) errors.push(`平台系统总览缺项目装配行：${id}`);
    }
    for (const word of ['Domain 领域', 'System 系统', 'Component 层组件', '项目装配', 'ADR-0046', '项目是主体', '按需选用', '不代表归属', 'experimental', '1.0.0']) {
      if (!h.includes(word)) errors.push(`平台系统总览缺口径说明：${word}`);
    }
    for (const recipeId of ['admin-crud', 'storefront', 'landing-site']) {
      if (!h.includes(`id="recipe-${recipeId}"`)) errors.push(`黄金路径配方板块缺配方：${recipeId}`);
    }
    if (!h.includes('id="score-summary"') || !/A 级系统/.test(h) || !/B 级系统/.test(h) || !/C 级系统/.test(h)) {
      errors.push('平台运营记分卡缺 A/B/C 等级汇总');
    }
    if (!h.includes('#platform/app-shell') || !h.includes('#platform/contracts') || !h.includes('#platform/data')) {
      errors.push('平台系统总览缺关键门面别名（app-shell/contracts/data）');
    }
    console.log(`R-ARCH-09/R-ARCH-14 平台系统总览：${sys.length} 个系统卡片与记分卡行、3 条黄金路径配方、全部项目装配在位`);
  }
}

if (errors.length) {
  console.error('\n验收台门禁未通过：');
  for (const e of errors) console.error(' ✗ ' + e);
  process.exit(1);
}
console.log('验收台门禁通过：派生项目产物、导航片、目录/文档树、壳极简与状态口径全部合规');
