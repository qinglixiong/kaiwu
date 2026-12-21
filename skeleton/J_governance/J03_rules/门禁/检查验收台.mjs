#!/usr/bin/env node
/**
 * 验收台门禁（R-CN-01..05）
 *   01 树覆盖：侧栏数据必须覆盖 skeleton/ 下全部受管文件与根 README.md
 *   02 产物一致：out/index.html 必须与源数据逐字节一致（build.mjs --check）
 *   03 壳极简：手写代码只允许 4 个文件（模板 + 外壳 CSS/JS + 内容排版 CSS）
 *   04 单文件自包含：不得出现任何外链引用与越级路径
 *   05 视图可打开：每个生成视图既在树里、又在内容表里
 *   06 产物入库：out/index.html 必须被 git 跟踪，clone 后即可打开
 *   07 状态合规：若存在 out/status.json，结构与层归属必须自洽（运行态文件不入库）
 *   08 中文显示名：树里每个域/层目录节点必须带中文显示名，且与层表一致（不手写）
 * 用法：node 检查验收台.mjs [--strict] [--check-build]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../../..');
const consoleDir = path.join(repoRoot, 'skeleton/J_governance/J10_console');
const outFile = path.join(consoleDir, 'out/index.html');
const errors = [];
/* 与目录树扫描同源：运行态与派生物不计入受管内容（见 J10_console/src/scan.mjs） */
const EXCLUDE = new Set(['node_modules', '.git', 'out', 'dist', 'dist_bundle', '.local', '.DS_Store']);

/* R-CN-01 树覆盖 ------------------------------------------------------ */
function walk(dir, acc = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (EXCLUDE.has(ent.name)) continue;
    if (ent.isDirectory() && ent.name === 'absorbed') continue; /* 迁入保真存档由迁移账本清点，不进验收台树 */
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(abs, acc);
    else acc.push(path.relative(repoRoot, abs).split(path.sep).join('/'));
  }
  return acc;
}

let data = null;
let chunkRawAll = '';
const chunkFilesOnDisk = [];
const chunkPack = {};
if (!fs.existsSync(outFile)) {
  errors.push('缺产物 J10_console/out/index.html（跑 node src/build.mjs）');
} else {
  const html = fs.readFileSync(outFile, 'utf8');
  const m = html.match(/window\.__CONSOLE__=(\{[\s\S]*?\});<\/script>/);
  if (!m) errors.push('产物里找不到 __CONSOLE__ 数据块');
  else {
    try {
      data = JSON.parse(m[1]);
    } catch (e) {
      errors.push('数据块不是合法 JSON：' + e.message);
    }
  }

  /* R-CN-04 同源自包含：壳层不得引用外链；S31 拆包后允许同源相对 chunks/*.js 分片 */
  const shellHtml = html.replace(/<script>window\.__CONSOLE__=[\s\S]*?<\/script>/, '');
  const external = [...shellHtml.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((x) => x[1])
    .filter((u) => !/^(#|data:)/.test(u));
  for (const u of external) {
    if (!/^chunks\/[A-Za-z0-9._-]+\.js$/.test(u)) errors.push(`产物含外部引用：${u}`);
  }
  const styleCss = [...shellHtml.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((x) => x[1]).join('\n');
  const badUrl = styleCss.match(/url\(\s*["']?(?!data:)[^)"']+["']?\s*\)/g) || [];
  if (badUrl.length) errors.push('产物 CSS 含外部 url() 引用：' + badUrl.slice(0, 3).join(', '));

  /* R-CN-19 S31 拆包：按元信息校验每个分片存在/可解析/不超过 4MiB，并回填 html 供后续门禁合并检查 */
  const chunkDir = path.join(consoleDir, 'out/chunks');
  if (data && Array.isArray(data.chunks) && data.chunks.length) {
    for (const id of data.chunks) {
      const f = path.join(chunkDir, `${id}.js`);
      if (!fs.existsSync(f)) { errors.push(`缺分片 out/chunks/${id}.js（跑 node build.mjs）`); continue; }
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
    for (const id of data.chunks) {
      if (!chunkFilesOnDisk.some((f) => path.basename(f) === `${id}.js`)) continue;
      const tracked = spawnSync('git', ['ls-files', '--error-unmatch', `skeleton/J_governance/J10_console/out/chunks/${id}.js`], { cwd: repoRoot, stdio: 'ignore' });
      if (tracked.status !== 0) errors.push(`分片 out/chunks/${id}.js 未被 git 跟踪：clone 后验收台内容缺失`);
      const ignored = spawnSync('git', ['check-ignore', '-q', `skeleton/J_governance/J10_console/out/chunks/${id}.js`], { cwd: repoRoot });
      if (ignored.status === 0) errors.push(`分片 out/chunks/${id}.js 被 .gitignore 忽略`);
    }
    console.log(`S31 拆包：索引 ${chunkFilesOnDisk.length} 个同源分片，共 ${(chunkRawAll.length / 1024).toFixed(0)} KB`);
  } else if (data) {
    errors.push('产物缺 S31 内容分片映射：大块内容必须拆包到 out/chunks/');
  }
}

if (data) {
  const expected = new Set(walk(path.join(repoRoot, 'skeleton')));
  expected.add('README.md');
  const all = data.nodes || [];
  const got = new Set(all.filter((n) => n.d !== 1).map((n) => n.p));
  const dirs = new Set(all.filter((n) => n.d === 1).map((n) => n.p));
  const missing = [...expected].filter((p) => !got.has(p));
  if (missing.length) {
    errors.push(`树未覆盖 ${missing.length} 个文件，例如：${missing.slice(0, 5).join('、')}`);
  }
  const ghost = [...got].filter((p) => !expected.has(p) && !p.includes('/~'));
  const ghostDirs = [...dirs].filter((p) => !fs.existsSync(path.join(repoRoot, p)));
  if (ghostDirs.length) errors.push(`树里有 ${ghostDirs.length} 个已不存在的目录`);
  if (ghost.length) errors.push(`树里有 ${ghost.length} 个不存在的路径，例如：${ghost.slice(0, 5).join('、')}`);

  /* R-CN-05 视图可打开 */
  const views = Object.keys(data.content || {}).filter((k) => k.includes('/~'));
  if (!views.length) errors.push('没有任何生成视图');
  for (const v of views) {
    if (!got.has(v)) errors.push(`视图不在树里：${v}`);
    const c = data.content[v];
    if (!c || !c.html || c.html.length < 200) errors.push(`视图内容过短或缺失：${v}`);
  }
  const covered = [...expected].filter((p) => got.has(p)).length;
  if (!errors.length) {
    console.log(`树覆盖 ${covered}/${expected.size} 个文件 · 生成视图 ${views.length} 个`);
  }
}

/* R-CN-08 中文显示名与层表一致 ---------------------------------------- */
if (data) {
  const std = fs.readFileSync(path.join(repoRoot, 'skeleton/J_governance/J02_docs/分层标准.md'), 'utf8');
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
  for (const n of data.nodes || []) {
    if (n.d !== 1) continue;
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
}

/* R-CN-09 层码前缀可剥离：树里英文只显示后缀，必须保证「层码_后缀」恒成立 ---- */
if (data) {
  const std = fs.readFileSync(path.join(repoRoot, 'skeleton/J_governance/J02_docs/分层标准.md'), 'utf8');
  const head = std.indexOf('## 三、完整层表');
  const tailAt = std.indexOf('## 三·二');
  const domLetter = new Map();
  for (const line of (head >= 0 && tailAt > head ? std.slice(head, tailAt) : '').split('\n')) {
    const h = line.match(/^###\s+([A-J])\s+.+?域\s+—\s+(\w+)（/);
    if (h) domLetter.set(h[2], h[1]);
  }
  let okDom = 0;
  let okLayer = 0;
  for (const n of data.nodes || []) {
    if (n.d !== 1) continue;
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
}

/* R-CN-10 目录显示名全覆盖：域/层来自层表，其余目录必须收录进 §十三 词典 ------- */
if (data) {
  const std = fs.readFileSync(path.join(repoRoot, 'skeleton/J_governance/J02_docs/分层标准.md'), 'utf8');
  const at = std.indexOf('## 十三');
  const dict = new Map();
  for (const line of (at > 0 ? std.slice(at) : '').split('\n')) {
    const m = line.match(/^\|\s*`([A-Za-z0-9_.-]+)`\s*\|\s*([^|]+?)\s*\|\s*([^|]*?)\s*\|\s*([^|]*?)\s*\|/);
    if (m && m[2]) dict.set(m[1], { cn: m[2], kind: m[3], basis: m[4] });
  }
  const used = new Set();
  let okDict = 0;
  let okSelf = 0;
  for (const n of data.nodes || []) {
    if (n.d !== 1) continue;
    const base = n.p.split('/').pop();
    if (n.p === 'skeleton') continue; /* 根目录本身不译 */
    if (/\/absorbed(\/|$)/.test(n.p)) continue; /* 迁入保真套内保留原外部目录名，不改不译 */
    if (/^[A-J](_[a-z_]+|\d{2}_.+)$/.test(base)) continue; /* 域/层由 R-CN-08 管 */
    if (/[\u4e00-\u9fa5]/.test(base)) {
      okSelf++;
      if (n.cn !== base) errors.push(`中文目录 ${n.p} 显示名应等于目录名「${base}」，实际「${n.cn || '无'}」`);
      continue;
    }
    const entry = dict.get(base);
    if (!entry) {
      errors.push(`目录 ${n.p} 未收录进§十三显示名词典：先补词典再建目录`);
      continue;
    }
    used.add(base);
    if (!entry.basis) errors.push(`词典条目 ${base} 缺译法依据（类别 ${entry.kind || '无'}）`);
    if (n.cn !== entry.cn) errors.push(`目录 ${n.p} 中文显示名应为「${entry.cn}」，实际「${n.cn || '无'}」`);
    else okDict++;
  }
  const unused = [...dict.keys()].filter((k) => !used.has(k));
  if (unused.length) console.log(`  ! 词典有条目未被任何目录使用：${unused.join('、')}`);

  /* R-CN-11 一义一词：同一中文词只能对应一个英文目录（反向已由 Map 天然保证） */
  const byCn = new Map();
  for (const [k, v] of dict) {
    if (v.cn === k) continue; /* 专名不译，不算撞词 */
    const list = byCn.get(v.cn) || [];
    list.push(k);
    byCn.set(v.cn, list);
  }
  for (const [cn, keys] of byCn) {
    if (keys.length !== 1) {
      /* 单复数对（shell / shells）属于同一概念，允许共用一译；其余一律红灯 */
      const sorted = keys.slice().sort();
      const pair = sorted.length === 2 && sorted[1] === sorted[0] + 's';
      if (!pair) errors.push(`同一中文词「${cn}」对应多个英文目录：${keys.join('、')}（一个词只能一个目录，单复数对除外）`);
    }
  }
  console.log(`目录显示名覆盖：${okDict} 个词典目录 / ${okSelf} 个中文目录，未收录 0；中文词唯一 ${byCn.size} 个`);
}

/* R-CN-12 层码徽标承载状态 --------------------------------------------
   树是前端渲染的，产物静态 HTML 里没有逐行徽标；所以查"源"三条 + 产物一条：
   ①模板图例四态齐备 ②样式四态都有规则 ③脚本给徽标挂 data-s 且不再造独立状态点 ④产物里有图例 */
function checkBadgeState(html) {
  const src = path.join(here, '../../J10_console/src/shell');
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
  /* 产物里的视图 HTML 存在 JSON 字符串里，引号是 \" 转义形态，先还原再断言 */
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
if (fs.existsSync(outFile)) {
  const derrs = checkDelivery(fs.readFileSync(outFile, 'utf8') + chunkRawAll);
  for (const e of derrs) errors.push(e);
  if (!derrs.length) console.log('✓ R-CN-13 交付与密钥：面板在位、密钥位行可回填、产物内无密钥值、声明值不显示');
}

/* R-CN-06 产物入库 ---------------------------------------------------- */
if (fs.existsSync(outFile)) {
  const badgeErrs = checkBadgeState(fs.readFileSync(outFile, 'utf8'));
  for (const e of badgeErrs) errors.push(e);
  if (!badgeErrs.length) console.log('✓ R-CN-12 层徽标承载状态：图例四态在位、样式四态齐备、徽标带 data-s 与 aria 文本、无独立状态点');
}
if (fs.existsSync(outFile)) {
  const tracked = spawnSync('git', ['ls-files', '--error-unmatch', 'skeleton/J_governance/J10_console/out/index.html'], {
    cwd: repoRoot,
    stdio: 'ignore',
  });
  if (tracked.status !== 0) errors.push('out/index.html 未被 git 跟踪：clone 后验收台不存在（检查 .gitignore 例外）');
  const ignored = spawnSync('git', ['check-ignore', '-q', 'skeleton/J_governance/J10_console/out/index.html'], { cwd: repoRoot });
  if (ignored.status === 0) errors.push('out/index.html 被 .gitignore 忽略，产物无法入库');
}

/* R-CN-07 状态合规 ---------------------------------------------------- */
const statusFile = path.join(consoleDir, 'out/status.json');
if (fs.existsSync(statusFile)) {
  let st = null;
  try {
    st = JSON.parse(fs.readFileSync(statusFile, 'utf8'));
  } catch (e) {
    errors.push('out/status.json 不是合法 JSON：' + e.message);
  }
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
  const ignoredStatus = spawnSync('git', ['check-ignore', '-q', 'skeleton/J_governance/J10_console/out/status.json'], { cwd: repoRoot });
  if (ignoredStatus.status !== 0) errors.push('out/status.json 未被忽略：运行态状态不应入库');
}

/* R-CN-03 壳极简 ------------------------------------------------------ */
const shellDir = path.join(consoleDir, 'src/shell');
const allowed = new Set(['index.template.html', 'shell.css', 'shell.js', 'view.css']);
if (!fs.existsSync(shellDir)) errors.push('缺 src/shell 手写壳目录');
else {
  const files = fs.readdirSync(shellDir).filter((f) => fs.statSync(path.join(shellDir, f)).isFile());
  for (const f of files) if (!allowed.has(f)) errors.push(`壳目录出现未登记文件：${f}`);
  for (const f of allowed) if (!files.includes(f)) errors.push(`壳目录缺少文件：${f}`);
}

/* R-CN-02 产物一致 ---------------------------------------------------- */
if (process.argv.includes('--check-build') || process.argv.includes('--strict')) {
  const r = spawnSync(process.execPath, [path.join(consoleDir, 'src/build.mjs'), '--check'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  if (r.status !== 0) errors.push('产物与源数据不一致（跑 node src/build.mjs 重新生成）');
  else console.log('产物与源数据一致');
}

/* R-CN-14 复用类别正交维度：覆盖全层＋三值封闭＋徽标/启动三栏/图例在位 */
if (data) {
  const cats = data.cats || {};
  const codes = [...new Set((data.nodes || []).filter((n) => n.d === 1 && /^[A-J]\d{2}$/.test(n.code || '')).map((n) => n.code))];
  const missing = codes.filter((c) => !cats[c]);
  if (missing.length) errors.push(`复用类别未覆盖 ${missing.length} 层：${missing.slice(0, 5).join('、')}`);
  const badv = Object.entries(cats).filter(([, v]) => !['u', 's', 'b'].includes(v));
  if (badv.length) errors.push('复用类别出现封闭三值之外的值：' + badv.slice(0, 3).map((x) => x.join('=')).join('、'));
  const extra = Object.keys(cats).filter((c) => !codes.includes(c));
  if (extra.length) errors.push('复用类别登记了不存在的层：' + extra.join('、'));
  const html = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '';
  for (const k of ['u', 's', 'b']) if (!html.includes('cat--' + k)) errors.push('产物缺类别样式类 cat--' + k);
  if (!html.includes('color-warning-text')) errors.push('业务类别须用 warning 语义色（可变=需要注意，须醒目）');
  if (/\.cat--b\s*\{[^}]*background/.test(html)) errors.push('类别标记带底色＝做成按钮形态，须纯语义色文字与树内同形态');
  for (const w of ['内核', '选型', '业务']) if (!html.includes(w)) errors.push('产物缺中文类别词：' + w);
  if (!html.includes('rgroup')) errors.push('侧栏缺分组折叠结构 rgroup');
  if (!html.includes('data-group="views"')) errors.push('侧栏缺「重点视图」分组');
  if (/data-group="views"[^>]*open/.test(html)) errors.push('「重点视图」分组应默认收起');
  /* R-CN-18 单文件体积上限：托管平台（热铁盒）拒绝 >4 MiB 的 HTML，超限必须在本地/CI 拦下 */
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
}

if (errors.length) {
  console.error('\n验收台门禁未通过：');
  for (const e of errors) console.error(' ✗ ' + e);
  process.exit(1);
}
console.log('✓ R-CN-01..05 全部通过');
