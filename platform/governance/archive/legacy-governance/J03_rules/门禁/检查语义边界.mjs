#!/usr/bin/env node
// 门禁 R-SEM-01/02：语义边界（业务只认意图词，不认实现概念）
//   R-SEM-00 第一道结构断言：C05 baseCtx 顶层键＝封闭业务 ctx；manage 专属字段只在 manage 分区分支暴露。
//   R-SEM-01 意图词封闭：业务 ctx.require/can、actions.*.require[0] 只能在 D09 封闭词表内。
//   R-SEM-02 负向清单：业务源码禁 ctx.role、适配器专有方法、权限套角色常量、实现模型词；
//            manage 专属字段（session/auth/config）在 business 分区即红；合法内化演示走 semantic-exceptions.json（过期即红）。
// 形态分轨（准入定义.json 派生）：旧形态保留全量 .mjs 扫描；新形态（package.json + frontend/backend/contracts，
//   无 project.json）不经过平台 C05 宿主 ctx 与 business/manage 分区，按准入定义.json 扫描登记入口文件
//   （build.mjs/check.mjs/server.mjs），排除 build.mjs 生成的 dist/** 产物，新形态入口豁免走 基线/语义边界新形态豁免.json。
// 单一真源：iam/D09_policy/src/intent-vocabulary.json（意图词/分区/ctx 暴露面）；承载点登记 semantic.intents。
// 用法：
//   node governance/J03_rules/门禁/检查语义边界.mjs              默认检查，失败 exit 1
//   node governance/J03_rules/门禁/检查语义边界.mjs --report     仅报告，exit 0
//   node governance/J03_rules/门禁/检查语义边界.mjs --self-test  负例自测（故意造泄漏必须变红）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectForm, projectDirs, newFormEntryFiles, loadAdmissionDef } from './lib/项目形态.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../../../..');
const repoRoot = path.dirname(platformRoot);
const reportOnly = process.argv.includes('--report');
const SELF_TEST = process.argv.includes('--self-test');
const rel = (p) => path.relative(repoRoot, p).split(path.sep).join('/');

const vocabPath = path.join(platformRoot, 'iam/D09_policy/src/intent-vocabulary.json');
const vocab = JSON.parse(fs.readFileSync(vocabPath, 'utf8'));
const INTENTS = new Set(vocab.intents);
const SECTIONS = new Set(vocab.sections);
const BUSINESS_CTX = new Set(vocab.businessContext);
const MANAGE_ONLY_CTX = new Set(vocab.manageOnlyContext);

// 无条件禁止：不管在哪个分区，出现即红
const ALWAYS_FORBIDDEN = [
  { re: /\bctx\.role\b/g, label: 'ctx.role（业务不得读角色事实）' },
  { re: /\bctx\.db\.(replace|write|read|transaction)\b/g, label: '适配器专有方法（业务只用 get/list/save/remove）' },
  { re: /\b(SUPER_ADMIN_CODE|SUPER_ROLE_ID|isAdminRole|isSuperRole)\b/g, label: '权限套角色常量（业务不得认具体套）' },
  { re: /\b(sqlite|postgres|turso|casbin|rbac|abac)\b/gi, label: '实现模型词（业务不得写选型）' },
];
// 仅 business 分区禁止：manage 分区（管理面）合法使用宿主管理门面
const MANAGE_ONLY_FORBIDDEN = [...MANAGE_ONLY_CTX].map((k) => ({
  re: new RegExp(`\\bctx\\.${k}\\b`, 'g'),
  label: `ctx.${k}（仅 manage 分区管理面可用）`,
}));

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'data', 'out', 'docs', 'generated'].includes(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.mjs')) out.push(p);
  }
  return out;
}

/** 逐行分区判定：目录路由优先；server.mjs 按 action 块的 require[1]/self:true 判定，未知从严按 business。 */
function linePartitions(fileRel, text) {
  const lines = text.split('\n');
  const parts = new Array(lines.length).fill(
    fileRel.includes('/modules/manage/') ? 'manage' : 'business',
  );
  if (path.basename(fileRel) !== 'server.mjs' || fileRel.includes('/modules/')) return parts;
  let i = 0;
  while (i < lines.length) {
    const start = lines[i];
    if (/^\s{4}'[^']+':\s*\{/.test(start)) {
      let j = i + 1;
      let part = 'business';
      while (j < lines.length && !/^\s{4}\},?\s*$/.test(lines[j])) {
        const req = lines[j].match(/require:\s*\[\s*['"][^'"]+['"]\s*,\s*['"](business|manage)['"]/);
        if (req) part = req[1];
        if (/\bself:\s*true\b/.test(lines[j])) part = 'manage';
        j++;
      }
      for (let k = i; k < Math.min(j + 1, lines.length); k++) parts[k] = part;
      i = j + 1;
    } else i++;
  }
  return parts;
}

function loadExceptions(projectId, errors, warnings) {
  const file = path.join(repoRoot, 'projects', projectId, 'semantic-exceptions.json');
  if (!fs.existsSync(file)) return { entries: [], file };
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { errors.push(`projects/${projectId}/semantic-exceptions.json 解析失败：${e.message}`); return { entries: [], file }; }
  if (data.schema !== 'semantic-exceptions/1') errors.push(`projects/${projectId}/semantic-exceptions.json schema 须为 semantic-exceptions/1`);
  const entries = Array.isArray(data.entries) ? data.entries : [];
  if (!entries.length) errors.push(`projects/${projectId}/semantic-exceptions.json 无 entries（空台账不要入库）`);
  for (const e of entries) {
    if (!e.file || !e.symbol || !e.reason || !e.due) {
      errors.push(`projects/${projectId}/semantic-exceptions.json 条目缺 file/symbol/reason/due`);
    } else if (Date.parse(e.due) < Date.now()) {
      errors.push(`projects/${projectId}/semantic-exceptions.json 豁免已过期（${e.due}）：${e.file} ${e.symbol}`);
    }
  }
  return { entries, file, data };
}

function isExempt(entries, fileRel, symbol, line) {
  return entries.some((e) => e.file === fileRel && (e.symbol === symbol || e.symbol === '*')
    && (!e.line || e.line === line));
}

/** 新形态入口豁免台账（理由＋退役条件；不写入业务源码，不静默跳过）。 */
function loadGateExemptions(errors) {
  const file = path.join(here, '基线/语义边界新形态豁免.json');
  if (!fs.existsSync(file)) return [];
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { errors.push(`基线/语义边界新形态豁免.json 解析失败：${e.message}`); return []; }
  const entries = Array.isArray(data.entries) ? data.entries : [];
  for (const e of entries) {
    if (!e.file || !e.symbol || !e.reason || !e.retire) {
      errors.push(`基线/语义边界新形态豁免.json 条目缺 file/symbol/reason/retire`);
    }
  }
  return entries;
}

/** 纯检查函数：供正式扫描与 --self-test 共用同一判据。 */
function checkSource({ fileRel, text, exceptions = [], gateExemptions = [], errors = [], warnings = [], usedExceptions = new Set() }) {
  const parts = linePartitions(fileRel, text);
  let hits = 0;
  const push = (msg) => { errors.push(msg); hits++; };

  // R-SEM-01：意图词封闭（只认 D09 词表）
  for (const m of text.matchAll(/\bctx\.(?:require|can)\(\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]/g)) {
    const [intent, section] = [m[1], m[2]];
    if (!INTENTS.has(intent)) push(`${fileRel} 意图词 ${intent} 不在封闭词表（${[...INTENTS].join('/')}）`);
    if (!SECTIONS.has(section)) push(`${fileRel} 分区 ${section} 不在封闭词表（${[...SECTIONS].join('/')}）`);
  }
  for (const m of text.matchAll(/\brequire:\s*\[\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]/g)) {
    if (!INTENTS.has(m[1])) push(`${fileRel} action.require 意图词 ${m[1]} 不在封闭词表`);
    if (!SECTIONS.has(m[2])) push(`${fileRel} action.require 分区 ${m[2]} 不在封闭词表`);
  }

  // R-SEM-02：负向清单（逐行；注释行豁免；manage 专属按分区判定）
  const rules = [
    ...ALWAYS_FORBIDDEN.map((r) => ({ ...r, manageOnly: false })),
    ...MANAGE_ONLY_FORBIDDEN.map((r) => ({ ...r, manageOnly: true })),
  ];
  for (const rule of rules) {
    for (const m of text.matchAll(rule.re)) {
      const line = text.slice(0, m.index).split('\n').length;
      const src = text.split('\n')[line - 1]?.trim() ?? '';
      if (src.startsWith('//') || src.startsWith('*') || src.startsWith('/*')) continue;
      if (rule.manageOnly && parts[line - 1] === 'manage') continue;
      const allExemptions = [...exceptions, ...gateExemptions];
      if (isExempt(allExemptions, fileRel, m[0], line)) {
        usedExceptions.add(allExemptions.find((e) => e.file === fileRel && (e.symbol === m[0] || e.symbol === '*') && (!e.line || e.line === line)));
        continue;
      }
      push(`${fileRel}:${line} ${rule.label}（命中 ${m[0]}）`);
    }
  }
  return hits;
}

/** R-SEM-00：第一道 ctx 收窄结构断言（守住唯一装配根，不让 manage 字段漏回 business）。
 *  C05 可按复杂度拆分文件，故在 src/app/*.mjs 内定位唯一的 baseCtx 对象字面量。 */
function checkCtxNarrowing(errors) {
  const appDir = path.join(platformRoot, 'host/C05_composition_root/src/app');
  const candidates = fs.readdirSync(appDir).filter((f) => f.endsWith('.mjs') && !f.includes('.test.'));
  const found = [];
  for (const f of candidates) {
    const text = fs.readFileSync(path.join(appDir, f), 'utf8');
    const fn = text.match(/function baseCtx\([\s\S]*?\n\}/);
    if (!fn) continue;
    const block = fn[0].match(/const ctx = \{([\s\S]*?)\n\s*return ctx;/);
    if (block) found.push({ f, body: block[1] });
  }
  if (found.length !== 1) { errors.push(`C05 baseCtx 定位到 ${found.length} 处（须恰好 1 处），无法断言 ctx 收窄`); return; }
  const { body } = found[0];
  const firstKey = body.match(/^([ \t]+)[a-zA-Z_$][\w$]*\s*[:,]/m);
  const indent = firstKey ? firstKey[1] : '    ';
  const keys = [...body.matchAll(new RegExp(`^${indent}([a-zA-Z_$][\\w$]*)\\s*[:,]`, 'gm'))].map((m) => m[1]);
  const spread = body.match(/\.\.\.\(manage \? \{([^}]*)\} : \{\}\)/);
  if (!spread) { errors.push('C05 baseCtx 缺少 manage 分区分支（...(manage ? {...} : {})）'); return; }
  const manageKeys = spread[1].split(',').map((s) => s.trim().split(':')[0].trim()).filter(Boolean).sort();
  const expectedManage = [...MANAGE_ONLY_CTX].sort();
  if (JSON.stringify(manageKeys) !== JSON.stringify(expectedManage)) {
    errors.push(`C05 manage 专属 ctx 字段与封闭词表不一致：实际 [${manageKeys}]，期望 [${expectedManage}]`);
  }
  const missing = [...BUSINESS_CTX].filter((k) => !keys.includes(k));
  const extra = keys.filter((k) => !BUSINESS_CTX.has(k));
  if (missing.length || extra.length) {
    errors.push(`C05 business ctx 暴露面与封闭词表不一致：缺 [${missing}]，多 [${extra}]`);
  }
}

function runAll() {
  const errors = [];
  const warnings = [];
  checkCtxNarrowing(errors);
  const def = loadAdmissionDef();
  const gateExemptions = loadGateExemptions(errors);
  const usedGateExemptions = new Set();
  for (const dir of projectDirs(repoRoot)) {
    const id = path.basename(dir);
    const { entries } = loadExceptions(id, errors, warnings);
    const form = projectForm(dir, def);
    const files = form === 'new'
      ? newFormEntryFiles(dir, def).filter((f) => /\.(mjs|js)$/.test(f))
      : walk(dir);
    const usedExceptions = new Set();
    for (const file of files) {
      const fileRel = rel(file);
      if (fileRel.includes('/tests/')) continue;
      checkSource({ fileRel, text: fs.readFileSync(file, 'utf8'), exceptions: entries, gateExemptions, errors, warnings, usedExceptions });
    }
    for (const e of entries) if (!usedExceptions.has(e)) warnings.push(`豁免条目未被命中（可能已失效）：${e.file} ${e.symbol}`);
    for (const e of gateExemptions) if (usedExceptions.has(e)) usedGateExemptions.add(e);
  }
  for (const e of gateExemptions) if (!usedGateExemptions.has(e)) warnings.push(`新形态入口豁免条目未被命中（可注销）：${e.file} ${e.symbol}`);
  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}

function selfTest() {
  const errors = [];
  const warnings = [];
  const cases = [
    { name: '意图词越界', text: `ctx.require('delete', 'business');`, expect: '不在封闭词表' },
    { name: 'business 读 ctx.auth', text: `const a = ctx.auth.listAudit();`, expect: '仅 manage 分区管理面可用' },
    { name: 'ctx.role 角色事实', text: `const r = ctx.role;`, expect: 'ctx.role' },
    { name: '实现模型词', text: `const x = 'sqlite';`, expect: '实现模型词' },
    { name: 'manage 分区合法用 ctx.auth（不得误报）', fileRel: 'projects/cockpit/modules/manage/system/pages/accounts/view.mjs', text: `const a = ctx.auth.listUsers();`, expect: null },
  ];
  let ok = true;
  for (const c of cases) {
    const found = [];
    checkSource({ fileRel: c.fileRel ?? 'projects/demo/server.mjs', text: c.text, errors: found, warnings });
    const hit = found.join(' ');
    const pass = c.expect ? hit.includes(c.expect) : found.length === 0;
    if (!pass) ok = false;
    console.log(`${pass ? '✓' : '✗'} ${c.name}${pass ? '' : `（期望 ${c.expect ?? '零命中'}，实际 ${hit || '零命中'}）`}`);
  }
  if (!ok) process.exit(1);
  console.log('语义边界负例自测通过：5 例');
}

export { checkSource, linePartitions, runAll, INTENTS, SECTIONS, BUSINESS_CTX, MANAGE_ONLY_CTX };

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  if (SELF_TEST) selfTest();
  else {
    const { errors, warnings } = runAll();
    for (const w of warnings) console.warn(`  ! ${w}`);
    if (errors.length) {
      console.error(`语义边界检查失败：${errors.length} 项`);
      for (const e of errors.slice(0, 40)) console.error(`  ✗ ${e}`);
      if (!reportOnly) process.exit(1);
    } else {
      console.log(`语义边界检查通过：ctx 收窄有效、意图词封闭、负向清单零命中、豁免台账有效`);
    }
  }
}
