#!/usr/bin/env node
// 门禁：书写规范（审计报告 §6 落地；报告模式 + 存量基线，先报告后阻断）
//
// 统一语义：默认模式「当前违规数 ≤ 基线」exit 0 并打印报告，超基线 exit 1；
//           --report 永远只报告并 exit 0；--write-baseline 按当前扫描结果重写基线后 exit 0。
//           存量基线只减不增；强规则迁移完成后重跑 --write-baseline 收敛到 0。
//
// 规则号：
//   强规则（终态基线必须为 0，出现即红；当前为迁移期存量，先写入基线）：
//     R-ERR-01 裸错误：projects/*/server.mjs 中 throw new Error( 数量必须为 0（应使用 ActionError）。
//     R-SEC-01 写动作守卫：projects/*/server.mjs 的 actions 条目须为对象形态且含 run 函数，
//               并满足 require 二元组或 self===true；写动词须 require[0]==='write'，
//               self===true 仅允许 accounts.password（自服务改密）。
//     R-SEC-02 弱口令：C05 auth.mjs / src/app/server.mjs / 根 启动.mjs 不得出现 admin123 字面量。
//     R-DUP-01 重复源文件：projects/** 与 platform/**/src/** 下逐字节相同的多路径组（白名单见 DUP_WHITELIST）。
//     R-AUDIT-01 禁止项目自写 audit 包装：projects/*/server.mjs 不得定义 function audit(。
//   报告型规则（存量基线，只减不增）：
//     R-NAME-01 导出短缩写：cockpit/storefront shared/ui 与 platform/**/src 的单/双字母等短导出。
//     R-NAME-03 宿主 action 动词受控：action 键名词段作动词（accounts.password/accounts.role 为待迁移存量白名单）。
//     R-COMPLEX-01 复杂度：文件>500 行、单函数>80 行、单文件导出>25；纯 export…from 桶文件豁免。
//     R-COMPLEX-02 治理域体量：门禁脚本≤500 行、治理域 JSON≤800 行、Markdown 正本≤600 行；
//                 存量超预算文件走基线只减不增报告型，新增违规即红；带 generatedBy 的自动生成 JSON 豁免。
//     R-ERR-03 空 catch：catch 块体仅空白。
//     R-FMT-01 极简格式：行尾空白、文件末尾缺换行、Tab 缩进（模板字符串内不计）；仅报告不自动修复。
//
// 度量卡（R-COMPLEX-01，L2 启发式阈值）：唯一真源＝governance/J03_rules/门禁元数据.json 的 rules["R-COMPLEX-01"]
//   与 thresholds；R-COMPLEX-02 的预算与存量基线同源于该元数据 rules["R-COMPLEX-02"]；
//   本文件不抄具体出处数字，改口径只改元数据一处。
//
// 用法：
//   node platform/governance/J03_rules/门禁/检查书写规范.mjs
//   node platform/governance/J03_rules/门禁/检查书写规范.mjs --report
//   node platform/governance/J03_rules/门禁/检查书写规范.mjs --write-baseline
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { projectForm, loadAdmissionDef } from './lib/项目形态.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../../../..'); // platform/
const repoRoot = path.resolve(platformRoot, '..'); // 仓库根
const baselineFile = path.join(platformRoot, 'governance/J02_docs/书写门禁基线.json');

const args = process.argv.slice(2);
const REPORT_ONLY = args.includes('--report');
const WRITE_BASELINE = args.includes('--write-baseline');

const rel = (p) => path.relative(repoRoot, p).split(path.sep).join('/');
const readText = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } };
const lineOf = (text, idx) => text.slice(0, idx).split('\n').length;

/* ---------------- 通用文件遍历（跳过生成物/依赖/测试夹具，稳健不崩溃） ---------------- */
const SKIP_DIRS = new Set(['node_modules', '.git', 'out', 'dist', 'generated', 'absorbed', 'vendor', 'build', 'output', 'tests', 'fixtures']);
const BINARY_EXT = /\.(png|jpe?g|gif|ico|webp|woff2?|ttf|eot|mp4|webm|zip|tar|gz|pdf|exe|dll|so|dylib|db|sqlite|lock|mp3|wav|mov)$/i;
function walk(dir, { exts = null, extraSkip = [] } = {}, out = []) {
  let ents;
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    if (SKIP_DIRS.has(e.name) || extraSkip.includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, { exts, extraSkip }, out);
    else if (!exts || exts.some((x) => e.name.endsWith(x))) out.push(p);
  }
  return out;
}
const isTestPath = (r) => /(^|\/)(tests?|fixtures)(\/|$)/.test(r);

/* ---------------- 轻量括号配对（跳过字符串/模板/注释，避免被字面量里的括号误导） ---------------- */
function matchBracket(text, openIdx, open, close) {
  if (text[openIdx] !== open) return -1;
  let depth = 0;
  let i = openIdx;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '/') { while (i < n && text[i] !== '\n') i++; continue; }
    if (c === '/' && text[i + 1] === '*') { i += 2; while (i < n && !(text[i] === '*' && text[i + 1] === '/')) i++; i += 2; continue; }
    if (c === '"' || c === "'") { i++; while (i < n && text[i] !== c) { if (text[i] === '\\') i++; i++; } i++; continue; }
    if (c === '`') { i++; while (i < n && text[i] !== '`') { if (text[i] === '\\') { i += 2; continue; } if (text[i] === '$' && text[i + 1] === '{') { const j = matchBracket(text, i + 1, '{', '}'); i = j === -1 ? n : j + 1; continue; } i++; } i++; continue; }
    if (c === open) depth++;
    else if (c === close) { depth--; if (depth === 0) return i; }
    i++;
  }
  return -1;
}

/* ---------------- R-SEC-01 / R-NAME-03：actions 对象解析 ---------------- */
const WRITE_VERBS = new Set(['save', 'remove', 'archive', 'restore', 'toggle', 'reset', 'create', 'update', 'status', 'password', 'role', 'delete', 'add', 'edit', 'clear', 'move', 'import', 'export', 'batchupdate', 'batchremove', 'purge', 'keep', 'enable', 'disable', 'assign', 'grant', 'revoke']);
const NOUN_AS_VERB = new Set(['role', 'password', 'status', 'account', 'order', 'product', 'user', 'category', 'ledger', 'project', 'settings', 'artifact', 'menu', 'dept', 'post', 'param', 'log', 'notice', 'message', 'file', 'data', 'config', 'dict', 'session', 'token']);
// R-NAME-03 白名单：accounts.password / accounts.role 为待迁移存量动作（名词段作动词的历史命名），
// 仅豁免既有键、不允许新增；主 agent 迁移完成后可连同本白名单一并移除。
const NAME3_WHITELIST = new Set(['accounts.password', 'accounts.role']);

function splitTopLevel(body) {
  const segs = [];
  let depth = 0, start = 0, i = 0, n = body.length;
  while (i < n) {
    const c = body[i];
    if (c === '/' && body[i + 1] === '/') { while (i < n && body[i] !== '\n') i++; continue; }
    if (c === '/' && body[i + 1] === '*') { i += 2; while (i < n && !(body[i] === '*' && body[i + 1] === '/')) i++; i += 2; continue; }
    if (c === '"' || c === "'" || c === '`') { const q = c; i++; while (i < n && body[i] !== q) { if (body[i] === '\\') i++; i++; } i++; continue; }
    if ('{[('.includes(c)) depth++;
    else if ('}])'.includes(c)) depth--;
    else if (c === ',' && depth === 0) { segs.push(body.slice(start, i)); start = i + 1; }
    i++;
  }
  const tail = body.slice(start).trim();
  if (tail) segs.push(body.slice(start));
  return segs;
}

function parseActions(text) {
  const m = /\bactions\s*:\s*\{/.exec(text);
  if (!m) return { found: false, entries: [], parseError: null };
  const openIdx = m.index + m[0].length - 1;
  const closeIdx = matchBracket(text, openIdx, '{', '}');
  if (closeIdx === -1) return { found: true, entries: [], parseError: 'actions 对象括号不配对（解析失败，需人工检查）' };
  const inner = text.slice(openIdx + 1, closeIdx);
  const entries = [];
  for (const segRaw of splitTopLevel(inner)) {
    const seg = segRaw.trim();
    if (!seg) continue;
    // 键后紧跟 ':' 为对象形态；紧跟 '(' 为旧方法简写（'k'({ctx}) {…}）。
    const keyM = /^(?:'([^']*)'|"([^"]*)"|([A-Za-z_$][\w$.]*))\s*([:(])/.exec(seg);
    if (!keyM) { entries.push({ action: '(无法解析键)', reason: 'action 条目无法解析' }); continue; }
    const action = keyM[1] ?? keyM[2] ?? keyM[3];
    if (keyM[4] === '(') {
      entries.push({ action, reason: '未迁移为对象形态（旧方法简写，缺 run/require/self）' });
      continue;
    }
    // ':' 对象形态：取冒号后第一个 '{' 作为动作值对象。
    const afterColon = seg.slice(keyM[0].length);
    const objOpenRel = afterColon.indexOf('{');
    if (objOpenRel === -1) { entries.push({ action, reason: '对象形态值不是对象（缺 run/require/self）' }); continue; }
    const objOpen = keyM[0].length + objOpenRel;
    const objClose = matchBracket(seg, objOpen, '{', '}');
    const body = objClose === -1 ? afterColon : seg.slice(objOpen + 1, objClose);
    const hasRun = /\brun\s*:/.test(body) || /\brun\s*\(/.test(body);
    const reqM = /\brequire\s*:\s*\[([^\]]*)\]/.exec(body);
    const requireArr = reqM ? [...reqM[1].matchAll(/['"]([^'"]+)['"]/g)].map((x) => x[1]) : null;
    const selfTrue = /\bself\s*:\s*true\b/.test(body);
    const reasons = [];
    if (!hasRun) reasons.push('对象形态缺 run 函数');
    const reqOk = Array.isArray(requireArr) && requireArr.length === 2;
    if (!reqOk && !selfTrue) reasons.push('缺访问守卫（require 二元组或 self:true）');
    const lastSeg = String(action).split('.').pop().toLowerCase();
    const isWrite = WRITE_VERBS.has(lastSeg);
    if (isWrite) {
      if (selfTrue && action !== 'accounts.password') reasons.push('写动作不允许 self:true（self 仅放行 accounts.password 自服务改密）');
      if (reqOk && requireArr[0] !== 'write') reasons.push(`写动作 require[0] 必须为 write（实际 ${JSON.stringify(requireArr[0])}）`);
      if (!reqOk && !selfTrue) reasons.push('写动作必须 require[0]===\'write\' 或 self:true');
    }
    entries.push({ action, reason: reasons.join('；') || null, require: requireArr, self: selfTrue });
  }
  return { found: true, entries, parseError: null };
}

/* ---------------- 各规则扫描 ---------------- */
function scanServerFiles() {
  const dir = path.join(repoRoot, 'projects');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(dir, e.name, 'server.mjs')).filter((p) => fs.existsSync(p));
}

function scanRERR01(serverFiles) {
  const files = [];
  let count = 0;
  for (const f of serverFiles) {
    const t = readText(f); if (t == null) continue;
    const c = (t.match(/throw\s+new\s+Error\s*\(/g) || []).length;
    if (c) { count += c; files.push({ file: rel(f), count: c }); }
  }
  return { count, files };
}

function scanRSEC01(serverFiles) {
  const entries = [];
  const legacyHandlerFiles = [];
  let parseErrors = [];
  for (const f of serverFiles) {
    const t = readText(f); if (t == null) continue;
    const parsed = parseActions(t);
    if (!parsed.found) {
      // 无 actions 块：projects/*/server.mjs 中 export default { handler } 属 handler 式宿主（非 C05 action 宿主），
      // 不在 28 个 action 迁移范围，仅作信息记录；若将来出现 default 导出的 action 宿主却缺 actions，应在此收紧。
      if (/export\s+default\s*\{[^}]*handler/.test(t)) legacyHandlerFiles.push(rel(f));
      continue;
    }
    if (parsed.parseError) { parseErrors.push(`${rel(f)}：${parsed.parseError}`); continue; }
    for (const e of parsed.entries) if (e.reason) entries.push({ file: rel(f), action: e.action, reason: e.reason });
  }
  return { count: entries.length + parseErrors.length, entries, parseErrors, legacyHandlerFiles };
}

function scanRSEC02() {
  const targets = [
    path.join(platformRoot, 'host/C05_composition_root/src/app/auth.mjs'),
    path.join(platformRoot, 'host/C05_composition_root/src/app/server.mjs'),
    path.join(repoRoot, '启动.mjs'),
  ];
  const files = [];
  let count = 0;
  for (const f of targets) {
    const t = readText(f); if (t == null) continue;
    const c = (t.match(/admin123/g) || []).length;
    if (c) { count += c; files.push({ file: rel(f), count: c }); }
  }
  return { count, files };
}

function scanRAUDIT01(serverFiles) {
  const files = [];
  let count = 0;
  for (const f of serverFiles) {
    const t = readText(f); if (t == null) continue;
    const c = (t.match(/\bfunction\s+audit\s*\(/g) || []).length;
    if (c) { count += c; files.push({ file: rel(f), count: c }); }
  }
  return { count, files };
}

// R-DUP-01 白名单：旧形态同构页面清单＋新形态 AHA 允许的项目级重复（理由与退役条件见 ADR-0063）。
// 不在此登记的新增逐字节重复，或旧形态项目出现重复，仍判违规。
const admissionDef = loadAdmissionDef();
const newFormId = (file) => {
  const m = /^projects\/([^/]+)\//.exec(file);
  if (!m) return null;
  return projectForm(path.join(repoRoot, 'projects', m[1]), admissionDef) === 'new' ? m[1] : null;
};
const matchNewFormGroup = (files, re) => {
  if (files.length < 2) return false;
  const ids = new Set();
  for (const f of files) {
    if (!re.test(f)) return false;
    const id = newFormId(f);
    if (!id) return false;
    ids.add(id);
  }
  return ids.size === files.length;
};
const DUP_WHITELIST = [
  {
    id: 'admin-demo↔admin-scaffold 同构 page.json',
    reason: 'admin-demo 与 admin-scaffold 是两个独立可部署演示宿主；pages/<id>/page.json 为约定加载的极简清单（title/order），跨宿主同构属有意复制的演示夹具，非共享源模块。',
    retire: '两个演示宿主迁出 modules/ 或改用共享页面清单时注销本条。',
    match: (files) => {
      if (files.length !== 2) return false;
      const pageRe = /^projects\/admin-(demo|scaffold)\/modules\/business\/app\/pages\/([^/]+)\/page\.json$/;
      const ids = new Set();
      for (const f of files) { const m = f.match(pageRe); if (!m) return false; ids.add(m[2]); }
      return ids.size === 1;
    },
  },
  {
    id: '新形态设计令牌能力包（AHA 合法重复）',
    reason: '准入定义.json 新形态项目完全自包含，assets/design-tokens 是按 .provenance.json 拷源码分发的版本化能力包（目标态决策 5 AHA 项目级重复、9 拷源码分发）；各项目同版令牌凭证与外观文件必须逐字节一致，以保证离线可运行与升级对账。',
    retire: '抽出跨项目共享令牌包并统一依赖分发，或项目切换统一令牌源后注销本条并重扫。',
    match: (files) => matchNewFormGroup(files, /^projects\/[^/]+\/assets\/design-tokens\/(?:\.capability\.json|\.provenance\.json|manifest\.json|version\.json|appearance\/tokens\.css)$/),
  },
  {
    id: '新形态表格能力包（AHA 合法重复）',
    reason: '准入定义.json 新形态项目完全自包含，assets/table 是按 .provenance.json 拷源码分发的版本化能力包（目标态决策 5 AHA 项目级重复、9 拷源码分发）；各项目同版资产凭证与清单必须逐字节一致，以保证离线可运行与升级对账。',
    retire: '抽出跨项目共享表格包并统一依赖分发，或项目切换统一组件来源后注销本条并重扫。',
    match: (files) => matchNewFormGroup(files, /^projects\/[^/]+\/assets\/table\/(?:\.capability\.json|\.provenance\.json|manifest\.json|version\.json)$/),
  },
  {
    id: '新形态模板化 build.mjs（AHA 合法重复）',
    reason: '新形态项目按目标态决策 4「构建归项目」自带零依赖 build.mjs（Node 24 stripTypeScriptTypes）；模板化入口在各项目内逐字节一致属 AHA 允许的项目级重复，避免回退到平台集中构建关口。',
    retire: '抽出版本化共享构建预设并由各项目统一引用后注销本条并重扫。',
    match: (files) => matchNewFormGroup(files, /^projects\/[^/]+\/build\.mjs$/),
  },
  {
    id: '新形态契约声明 error-codes.json（AHA 合法重复）',
    reason: '准入定义.json 规定每个项目 contracts/ 固定自带声明集（只含常量/协议、无运行时逻辑）；同一组错误码声明在多个自包含项目逐字节一致属 AHA 合法重复，非共享实现源码。',
    retire: '错误码声明抽为版本化共享声明包统一分发后注销本条并重扫。',
    match: (files) => matchNewFormGroup(files, /^projects\/[^/]+\/contracts\/error-codes\.json$/),
  },
];

function scanRDUP01() {
  const roots = [
    { dir: path.join(repoRoot, 'projects'), extraSkip: ['data'] },
    { dir: path.join(platformRoot), extraSkip: [] }, // 仅取 platform/**/src
  ];
  const hashGroups = new Map();
  for (const { dir, extraSkip } of roots) {
    for (const f of walk(dir, { exts: ['.mjs', '.js', '.cjs', '.json', '.html', '.css'], extraSkip })) {
      const r = rel(f);
      if (isTestPath(r)) continue;
      if (r.startsWith('platform/') && !/\/src\//.test(r)) continue; // platform 只扫 src
      if (BINARY_EXT.test(f)) continue;
      const t = readText(f); if (t == null || !t.trim()) continue;
      if (path.basename(f) === 'index.mjs' && /^(\s*export\s+(\*|\{[^}]*\})\s+from\s+['"][^'"]+['"]\s*;?\s*)+$/.test(t)) continue; // 纯导出桶文件
      const h = crypto.createHash('sha256').update(t).digest('hex');
      if (!hashGroups.has(h)) hashGroups.set(h, []);
      hashGroups.get(h).push(r);
    }
  }
  const groups = [], whitelistedGroups = [];
  for (const files of hashGroups.values()) {
    if (files.length < 2) continue;
    const wl = DUP_WHITELIST.find((w) => w.match(files));
    if (wl) whitelistedGroups.push({ files: files.sort(), whitelist: wl.id, reason: wl.reason, retire: wl.retire });
    else groups.push({ files: files.sort() });
  }
  return { count: groups.length, groups, whitelistedGroups };
}

function scanRNAME01() {
  const targets = [
    ...walk(path.join(repoRoot, 'projects/cockpit/shared/ui'), { exts: ['.mjs'] }),
    ...walk(path.join(repoRoot, 'projects/storefront/shared/ui'), { exts: ['.mjs'] }),
    ...walk(path.join(platformRoot), { exts: ['.mjs'] }).filter((f) => /\/src\//.test(f)),
  ];
  // h/i/j/e 为框架惯例（h=createElement，i/j/e 常见事件/迭代短名），按需白名单；其余短导出报告。
  const WHITELIST = new Set(['h', 'i', 'j', 'e']);
  const SHORT_RE = /\bexport\s+(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)\b/g;
  const files = [];
  let count = 0;
  for (const f of targets) {
    const t = readText(f); if (t == null) continue;
    const names = [];
    for (const m of t.matchAll(SHORT_RE)) {
      const name = m[1];
      const isShort = /^[a-z]{1,2}$/.test(name) || ['ico', 'kv', 'num'].includes(name);
      if (!isShort || WHITELIST.has(name)) continue;
      names.push(name);
    }
    if (names.length) { count += names.length; files.push({ file: rel(f), names: [...new Set(names)] }); }
  }
  return { count, files };
}

function scanRNAME03(serverFiles) {
  const entries = [];
  let count = 0;
  for (const f of serverFiles) {
    const t = readText(f); if (t == null) continue;
    const parsed = parseActions(t);
    if (!parsed.found) continue;
    for (const e of parsed.entries) {
      if (!e.action || e.action.startsWith('(')) continue;
      const last = e.action.split('.').pop().toLowerCase();
      if (!NOUN_AS_VERB.has(last)) continue;
      if (NAME3_WHITELIST.has(e.action)) continue;
      count++;
      entries.push({ file: rel(f), action: e.action });
    }
  }
  return { count, entries };
}

function isBarrelIndex(text) {
  // 桶文件：index.mjs 且所有 export 都是重导出（export … from / export { … }），
  // 没有自有声明（export function/const/let/var/class/default）。兼容多行 export { … } from。
  let hasExport = false;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('//') || line.startsWith('/*') || line.startsWith('*')) continue;
    if (!/^export\b/.test(line)) continue;
    hasExport = true;
    if (/^export\s+(default\s+)?(function|const|let|var|class)\b/.test(line)) return false;
  }
  return hasExport;
}
function countExports(text) {
  let n = 0;
  const re = /^[ \t]*export\b/gm;
  let m;
  while ((m = re.exec(text))) {
    const rest = text.slice(m.index + m[0].length);
    if (/^\s*default\b/.test(rest)) { n++; continue; }
    if (/^\s*\*\s*(?:from|as)\b/.test(rest)) { n++; continue; }
    if (/^\s*(function|const|let|var|class)\b/.test(rest)) { n++; continue; }
    if (/^\s*\{/.test(rest)) {
      const open = rest.indexOf('{');
      const close = matchBracket(rest, open, '{', '}');
      if (close !== -1) {
        n += rest.slice(open + 1, close).split(',').map((s) => s.trim()).filter(Boolean).length;
        continue;
      }
    }
    n++;
  }
  return n;
}
function scanFunctionsOver80(text) {
  const out = [];
  const re = /\bfunction\s+[A-Za-z_$][\w$]*\s*\(|\b(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*=\s*(?:async\s*)?(?:function\s*[A-Za-z_$]*\s*)?\(/g;
  let m;
  while ((m = re.exec(text))) {
    const parenOpen = text.indexOf('(', m.index);
    const parenClose = matchBracket(text, parenOpen, '(', ')');
    if (parenClose === -1) continue;
    let i = parenClose + 1;
    while (i < text.length && /\s/.test(text[i])) i++;
    if (text.slice(i, i + 2) === '=>') { i += 2; while (i < text.length && /\s/.test(text[i])) i++; }
    if (text[i] !== '{') continue;
    const close = matchBracket(text, i, '{', '}');
    if (close === -1) continue;
    const lines = text.slice(m.index, close).split('\n').length;
    if (lines > 80) {
      const nameM = /(?:function\s+([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([A-Za-z_$][\w$]*))/.exec(m[0]);
      out.push({ line: lineOf(text, m.index), name: nameM?.[1] || nameM?.[2] || '(anonymous)', lines });
    }
    re.lastIndex = close;
  }
  return out;
}

function scanRCOMPLEX01(serverFiles) {
  const files = [
    ...walk(path.join(platformRoot), { exts: ['.mjs'] }).filter((f) => /\/src\//.test(f)),
    ...serverFiles,
  ];
  const over500 = [], overFunc = [], overExports = [];
  let fileCount = 0;
  for (const f of files) {
    const t = readText(f); if (t == null) continue;
    fileCount++;
    const r = rel(f);
    const lines = t.split('\n').length;
    const barrel = path.basename(f) === 'index.mjs' && isBarrelIndex(t);
    if (lines > 500) over500.push({ file: r, lines });
    if (!barrel) {
      for (const fn of scanFunctionsOver80(t)) overFunc.push({ file: r, ...fn });
      const ex = countExports(t);
      if (ex > 25) overExports.push({ file: r, exports: ex });
    }
  }
  return { count: over500.length + overFunc.length + overExports.length, filesScanned: fileCount, over500, overFunc, overExports };
}

function loadGateMeta() {
  const p = path.join(platformRoot, 'governance/J03_rules/门禁元数据.json');
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); }
  catch (e) { console.error(`✗ 门禁元数据解析失败：${rel(p)}：${e.message}`); process.exit(1); }
}

/* R-COMPLEX-02：治理域自身体量（预算与存量基线均由门禁元数据.json 派生） */
function scanRCOMPLEX02(meta) {
  const rule = meta.rules?.['R-COMPLEX-02'] || {};
  const budgets = rule.budgets || {};
  const baselineFiles = rule.baseline?.files || {};
  const govDir = path.join(platformRoot, 'governance');
  const norm = (p) => rel(p).replace(/^platform\//, '');
  const newOver = [], baselineOver = [], baselineCleared = [];
  let filesScanned = 0;
  for (const f of walk(govDir, { exts: ['.mjs', '.json', '.md'] })) {
    const t = readText(f); if (t == null) continue;
    const r = norm(f);
    let budget, kind;
    if (r.endsWith('.mjs') && r.startsWith('governance/J03_rules/门禁/')) {
      budget = budgets.gateScriptLines; kind = '门禁脚本';
    } else if (r.endsWith('.json')) {
      if (/"generatedBy"\s*:/.test(t)) continue; // 自动生成 JSON 豁免
      budget = budgets.governanceJsonLines; kind = '治理域 JSON';
    } else if (r.endsWith('.md')) {
      budget = budgets.governanceMarkdownLines; kind = 'Markdown 正本';
    } else continue;
    if (!Number.isFinite(budget)) continue;
    filesScanned++;
    const lines = (t.match(/\n/g) || []).length; // wc -l 口径
    if (lines > budget) {
      const item = { file: r, kind, lines, budget, baselineLines: baselineFiles[r] ?? null };
      if (Object.hasOwn(baselineFiles, r)) baselineOver.push(item);
      else newOver.push(item);
    }
  }
  for (const r of Object.keys(baselineFiles)) {
    if (!baselineOver.some((x) => x.file === r)) baselineCleared.push(r);
  }
  return {
    count: newOver.length,
    filesScanned,
    newOver,
    baselineOver,
    baselineCleared,
    note: '治理域体量存量基线只减不增；新增超预算文件即红。',
  };
}

function scanRERR03(serverFiles) {
  const files = [
    ...walk(path.join(platformRoot), { exts: ['.mjs'] }).filter((f) => /\/src\//.test(f)),
    ...serverFiles,
  ];
  const perFile = [];
  let count = 0;
  for (const f of files) {
    const t = readText(f); if (t == null) continue;
    const hits = [];
    const re = /catch\s*(\([^)]*\))?\s*\{/g;
    let m;
    while ((m = re.exec(t))) {
      const open = m.index + m[0].length - 1;
      const close = matchBracket(t, open, '{', '}');
      if (close === -1) continue;
      const body = t.slice(open + 1, close);
      if (!body.trim()) { count++; hits.push(lineOf(t, m.index)); }
    }
    if (hits.length) perFile.push({ file: rel(f), count: hits.length, lines: hits });
  }
  return { count, files: perFile };
}

function scanRFMT01() {
  const targets = [
    ...walk(path.join(platformRoot), { exts: ['.mjs'] }).filter((f) => /\/src\//.test(f)),
    ...walk(path.join(repoRoot, 'projects'), { exts: ['.mjs'] }),
    ...fs.readdirSync(path.join(platformRoot, 'governance/J03_rules/门禁')).filter((n) => n.endsWith('.mjs')).map((n) => path.join(platformRoot, 'governance/J03_rules/门禁', n)),
  ];
  const trailing = [], missingNewline = [], tabIndent = [];
  let tw = 0, mn = 0, ti = 0;
  for (const f of targets) {
    const t = readText(f); if (t == null) continue;
    const r = rel(f);
    const lines = t.split('\n');
    let ftw = 0;
    for (const ln of lines) if (/[ \t]+$/.test(ln)) ftw++;
    if (ftw) { tw += ftw; trailing.push({ file: r, count: ftw }); }
    if (t.length > 0 && !t.endsWith('\n')) { mn++; missingNewline.push(r); }
    // Tab 缩进：逐行状态机排除模板字符串/注释/字符串内的 Tab（仅看行首空白）。
    let ftab = 0;
    const lineStartState = [];
    const state = { tpl: false, block: false, quote: null };
    for (let li = 0; li < lines.length; li++) {
      lineStartState.push({ ...state });
      const ln = lines[li];
      for (let i = 0; i < ln.length; i++) {
        const c = ln[i];
        if (state.block) { if (c === '*' && ln[i + 1] === '/') { state.block = false; i++; } continue; }
        if (state.quote) { if (c === '\\') { i++; continue; } if (c === state.quote) state.quote = null; continue; }
        if (state.tpl) { if (c === '\\') { i++; continue; } if (c === '`') state.tpl = false; continue; }
        if (c === '/' && ln[i + 1] === '/') break;
        if (c === '/' && ln[i + 1] === '*') { state.block = true; i++; continue; }
        if (c === '"' || c === "'") { state.quote = c; continue; }
        if (c === '`') { state.tpl = true; continue; }
      }
      if (state.quote) state.quote = null; // 单行字符串不应跨行（模板除外），兜底复位
    }
    lines.forEach((ln, li) => {
      const lead = /^[ \t]*/.exec(ln)[0];
      if (lead.includes('\t') && !lineStartState[li].tpl && !lineStartState[li].block && !lineStartState[li].quote) ftab++;
    });
    if (ftab) { ti += ftab; tabIndent.push({ file: r, count: ftab }); }
  }
  return { count: tw + mn + ti, trailingWhitespace: trailing, missingFinalNewline: missingNewline, tabIndent };
}

/* ---------------- 汇总扫描 ---------------- */
function scanAll() {
  const serverFiles = scanServerFiles();
  const govComplex = scanRCOMPLEX02(loadGateMeta());
  const rules = {
    'R-ERR-01': { strong: true, ...scanRERR01(serverFiles), note: '裸 throw new Error 只减不增；迁移到 ActionError 后为 0。' },
    'R-SEC-01': { strong: true, ...scanRSEC01(serverFiles), note: '写动作守卫只减不增；28 个 action 迁移为对象形态+run+require/self 后为 0。' },
    'R-SEC-02': { strong: true, ...scanRSEC02(), note: '弱口令字面量只减不增；主 agent 清零后重跑 --write-baseline 收敛。' },
    'R-DUP-01': { strong: true, ...scanRDUP01(), note: '重复源文件组只减不增；白名单为独立演示宿主同构夹具，新增重复即红。' },
    'R-AUDIT-01': { strong: true, ...scanRAUDIT01(serverFiles), note: '项目自写 audit 包装只减不增；迁移到宿主审计后为 0。' },
    'R-NAME-01': { strong: false, ...scanRNAME01(), note: '导出短缩写存量只减不增；h/i/j/e 为框架惯例白名单。' },
    'R-NAME-03': { strong: false, ...scanRNAME03(serverFiles), note: '名词段作动词的 action 键存量只减不增；accounts.password/accounts.role 为待迁移白名单。' },
    'R-COMPLEX-01': { strong: false, ...scanRCOMPLEX01(serverFiles), note: '复杂度报告型存量只减不增；桶文件（纯 export…from）豁免。' },
    'R-COMPLEX-02': { strong: false, ...govComplex },
    'R-ERR-03': { strong: false, ...scanRERR03(serverFiles), note: '空 catch 存量只减不增。' },
    'R-FMT-01': { strong: false, ...scanRFMT01(), note: '极简格式仅报告不自动修复；存量只减不增。' },
  };
  return { rules, serverCount: serverFiles.length, govScanned: govComplex.filesScanned };
}

/* ---------------- 基线读写 ---------------- */
function loadBaseline() {
  if (!fs.existsSync(baselineFile)) return null;
  try { return JSON.parse(fs.readFileSync(baselineFile, 'utf8')); }
  catch (e) { console.error(`✗ 基线 JSON 解析失败：${baselineFile}：${e.message}`); process.exit(1); }
}
function writeBaseline(result) {
  const payload = {
    schema: 'writing-gate-baseline/1',
    note: '书写门禁存量基线：存量只减不增，先报告后阻断；默认模式当前违规≤基线 exit 0，超基线 exit 1；--report 仅报告 exit 0；--write-baseline 按当前扫描重写。强规则迁移完成后重跑 --write-baseline 收敛到 0。',
    generated: new Date().toISOString().slice(0, 10),
    rules: {},
  };
  for (const [id, r] of Object.entries(result.rules)) {
    const { strong, note, count, ...details } = r;
    payload.rules[id] = { strong, count, note, ...details };
  }
  const tmp = baselineFile + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, baselineFile);
}

/* ---------------- 报告输出 ---------------- */
const ORDER = ['R-ERR-01', 'R-SEC-01', 'R-SEC-02', 'R-DUP-01', 'R-AUDIT-01', 'R-NAME-01', 'R-NAME-03', 'R-COMPLEX-01', 'R-COMPLEX-02', 'R-ERR-03', 'R-FMT-01'];
const RULE_TITLE = {
  'R-ERR-01': '裸错误 throw new Error',
  'R-SEC-01': '写动作守卫',
  'R-SEC-02': '弱口令 admin123',
  'R-DUP-01': '重复源文件',
  'R-AUDIT-01': '项目自写 audit 包装',
  'R-NAME-01': '导出短缩写',
  'R-NAME-03': '宿主 action 动词受控',
  'R-COMPLEX-01': '复杂度报告',
  'R-COMPLEX-02': '治理域体量（脚本/JSON/Markdown 行数）',
  'R-ERR-03': '空 catch',
  'R-FMT-01': '极简格式',
};
function cap(arr, n = 12) { return arr.length > n ? [...arr.slice(0, n), `…另有 ${arr.length - n} 项`] : arr; }

function printReport(result, baseline) {
  console.log('书写规范检查报告（审计报告 §6；存量基线只减不增，先报告后阻断）');
  console.log(`扫描 projects/*/server.mjs ${result.serverCount} 个、治理域文件 ${result.govScanned} 个；基线：${baseline ? baseline.schema : '缺失（--write-baseline 生成）'}`);
  for (const id of ORDER) {
    const r = result.rules[id];
    const base = baseline?.rules?.[id]?.count ?? 0;
    const tag = r.strong ? '强规则' : '报告型';
    const cmp = baseline ? (r.count > base ? ` ✗ 超基线 ${base}→${r.count}` : r.count < base ? ` ↓ 已收缩 ${base}→${r.count}` : ` = 基线 ${base}`) : '（无基线）';
    console.log(`\n[${id}] ${RULE_TITLE[id]}（${tag}）当前 ${r.count}${cmp}`);
    printDetails(id, r);
  }
}
function printDetails(id, r) {
  const line = (s) => console.log('   · ' + s);
  // cap() 末尾可能追加省略号字符串，统一兜底，避免对象式取值打印 undefined。
  const emit = (arr, fmt) => { for (const item of cap(arr || [])) { if (typeof item === 'string') line(item); else line(fmt(item)); } };
  switch (id) {
    case 'R-ERR-01':
    case 'R-SEC-02':
    case 'R-AUDIT-01':
      emit(r.files, (f) => `${f.file} ×${f.count}`);
      break;
    case 'R-SEC-01':
      emit(r.entries, (e) => `${e.file} :: ${e.action} —— ${e.reason}`);
      emit(r.parseErrors, (e) => `解析错误：${e}`);
      if ((r.legacyHandlerFiles || []).length) line(`info：${r.legacyHandlerFiles.length} 个 handler 式 server（export default { handler }，无 actions，不在 28 action 范围）：${r.legacyHandlerFiles.join('、')}`);
      break;
    case 'R-DUP-01':
      emit(r.groups, (g) => '重复组：' + g.files.join('  ==  '));
      emit(r.whitelistedGroups, (g) => `白名单放行（${g.whitelist}）：${g.files.join('  ==  ')}｜退役条件：${g.retire}`);
      break;
    case 'R-NAME-01':
      emit(r.files, (f) => `${f.file}：${f.names.join(', ')}`);
      break;
    case 'R-NAME-03':
      emit(r.entries, (e) => `${e.file} :: ${e.action}`);
      break;
    case 'R-COMPLEX-01':
      emit(r.over500, (f) => `文件 >500 行：${f.file}（${f.lines}）`);
      emit(r.overFunc, (f) => `函数 >80 行：${f.file}:${f.line} ${f.name}（${f.lines} 行）`);
      emit(r.overExports, (f) => `导出 >25：${f.file}（${f.exports}）`);
      break;
    case 'R-COMPLEX-02':
      emit(r.newOver, (f) => `新增超预算：${f.kind} ${f.file}（${f.lines} > ${f.budget}）`);
      emit(r.baselineOver, (f) => `存量基线：${f.kind} ${f.file}（${f.lines} > ${f.budget}，基线 ${f.baselineLines}）`);
      emit(r.baselineCleared, (f) => `基线已收敛：${f}`);
      break;
    case 'R-ERR-03':
      emit(r.files, (f) => `${f.file} ×${f.count}（行 ${f.lines.join(',')}）`);
      break;
    case 'R-FMT-01':
      emit(r.trailingWhitespace, (f) => `行尾空白：${f.file} ×${f.count}`);
      emit(r.missingFinalNewline, (f) => `文件末尾缺换行：${f}`);
      emit(r.tabIndent, (f) => `Tab 缩进：${f.file} ×${f.count}`);
      break;
  }
}

/* ---------------- 主流程 ---------------- */
function main() {
  const result = scanAll();

  if (WRITE_BASELINE) {
    writeBaseline(result);
    printReport(result, null);
    console.log(`\n✓ 已写入基线：${rel(baselineFile)}（schema writing-gate-baseline/1）`);
    return;
  }

  const baseline = loadBaseline();
  printReport(result, baseline);

  if (REPORT_ONLY) {
    console.log('\n--report 模式：仅报告，exit 0。');
    return;
  }

  if (!baseline) {
    console.error(`\n✗ 缺基线文件：${rel(baselineFile)}；先运行 node platform/governance/J03_rules/门禁/检查书写规范.mjs --write-baseline`);
    process.exit(1);
  }

  const over = [];
  for (const id of ORDER) {
    const cur = result.rules[id].count;
    const base = baseline.rules?.[id]?.count ?? 0;
    if (cur > base) over.push(`${id}（${base}→${cur}）`);
  }
  if (over.length) {
    console.error(`\n✗ 书写规范检查未通过（${over.length} 项超基线，存量只减不增）：${over.join('；')}`);
    process.exit(1);
  }
  const totalCur = ORDER.reduce((n, id) => n + result.rules[id].count, 0);
  console.log(`\n✓ 书写规范检查通过：${ORDER.length} 条规则当前合计 ${totalCur} 项，均未超基线（强规则迁移完成后重跑 --write-baseline 归零）。`);
}

export { scanAll, parseActions, scanServerFiles, baselineFile, ORDER };

// 仅作为脚本直接运行时执行；被测试 import 时不触发 main。
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
