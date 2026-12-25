#!/usr/bin/env node
/**
 * R-NC-01 原生控件残留门禁（P1-B 新增）
 *
 * 扫描生产源码中的原生表单/弹层/阻断式控件：
 *   <select>、<textarea>、<dialog>、<input type=date|datetime-local|number|file|checkbox|radio>、
 *   alert(、confirm(
 * 生产源码范围：projects/<id>/modules/、projects/<id>/assets/、platform/app-shell/A01_view/src/
 *
 * 豁免机制：EXEMPTIONS 显式台账（文件 / 规则 / 符号 / 原因 / owner / 到期日）。
 *   - 标准组件自身实现（A01 src/select.mjs 等）、测试、生成物、generator 不扫/显式豁免；
 *   - 豁免到期后自动转红，防止台账腐化；
 *   - 未登记的命中一律非零退出报红。
 *
 * 用法：node platform/governance/J03_rules/门禁/检查原生控件残留.mjs [--json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../../../../..');
const platformRoot = path.resolve(here, '../../../../..');

const args = process.argv.slice(2);
const asJson = args.includes('--json');

/* ── 规则：只匹配真实标记/调用，不匹配 querySelector('select') 之类字符串 ── */
const RULES = [
  { id: 'select', zh: '原生 <select>，应使用 A01 Select 标准组件（combobox+listbox）', re: /<select\b/gi },
  { id: 'textarea', zh: '原生 <textarea>，应使用标准多行输入组件', re: /<textarea\b/gi },
  { id: 'dialog', zh: '原生 <dialog>，应使用 A01 Dialog 标准组件', re: /<dialog\b/gi },
  {
    id: 'input-native-type',
    zh: '原生 <input type=date|datetime-local|number|file|checkbox|radio>，应使用标准组件',
    re: /<input\b[^>]*\btype\s*=\s*["']?(?:date|datetime-local|number|file|checkbox|radio)\b/gi,
  },
  { id: 'alert', zh: '阻断式 alert()，应使用 A01 Toast/Dialog', re: /(?<![.\w$])alert\s*\(\s*(?!\{)/g },
  { id: 'confirm', zh: '阻断式 confirm()，应使用 A01 Dialog 确认态', re: /(?<![.\w$])confirm\s*\(\s*(?!\{)/g },
];

/* ── 显式豁免台账：文件 / 规则 / 符号(可选) / 原因 / owner / 到期日 ──
 * 到期日必须晚于当前日期；到期未迁移即红。迁移完成后应删除对应条目。 */
const EXEMPTIONS = [
  // ── 技术边界：CRUD 运行时对原生 select 的 FormData/change 语义与联动依赖，待 A02 Select 控制器客户端水合 ──
  { file: 'platform/app-shell/A01_view/src/crud-view.mjs', rule: 'select', reason: 'CRUD 筛选/表单 enum 与联动依赖原生 select 的 FormData/change 语义；A01 Select combobox 客户端水合尚未接入（技术边界）', owner: 'frontend-coord', expires: '2027-01-15' },
  { file: 'platform/app-shell/A01_view/src/crud-runtime.client-helpers-1.mjs', rule: 'select', reason: '批量修改弹窗 batch-field 复用原生 select 语义，同上待 Select 客户端水合（技术边界）', owner: 'frontend-coord', expires: '2027-01-15' },

  // ── 技术边界：CRUD 运行时弹窗依赖原生 dialog.showModal/close 与 A02 createDialog 焦点陷阱状态机，待 Dialog 运行时水合 ──
  { file: 'platform/app-shell/A01_view/src/crud-view.mjs', rule: 'dialog', reason: 'CRUD 主弹窗骨架依赖原生 dialog.showModal/close 与 A02 createDialog 状态机，待 A01 Dialog 运行时水合（技术边界）', owner: 'frontend-coord', expires: '2027-01-15' },
  { file: 'platform/app-shell/A01_view/src/crud-runtime.client-helpers-3.mjs', rule: 'dialog', reason: '主/子/确认弹窗容器依赖原生 dialog.open/showModal/close 与焦点陷阱，待 A01 Dialog 运行时水合（技术边界）', owner: 'frontend-coord', expires: '2027-01-15' },

  // ── 技术边界：文件选择必须由浏览器原生 input[type=file] 提供安全文件句柄，A10 尚无 file 标准组件 ──
  { file: 'platform/app-shell/A01_view/src/crud-view.mjs', rule: 'input-native-type', symbol: 'type="file"', reason: '文件字段上传依赖原生 input[type=file] 与 helpers-2 XHR 上传钩子；A10 尚无 file 标准组件（技术边界）', owner: 'frontend-coord', expires: '2027-01-15' },
  { file: 'platform/app-shell/A01_view/src/crud-runtime.client-helpers-1.mjs', rule: 'input-native-type', symbol: 'type="file"', reason: 'CSV 导入弹窗文件选择依赖原生 input[type=file]；A10 尚无 file 标准组件（技术边界）', owner: 'frontend-coord', expires: '2027-01-15' },
  { file: 'platform/app-shell/A01_view/src/data-ops-view.mjs', rule: 'input-native-type', symbol: 'type="file"', reason: '导入向导文件选择依赖原生 input[type=file]；A10 尚无 file 标准组件（技术边界）', owner: 'frontend-coord', expires: '2027-01-15' },
];

/* 标准组件自身实现：不扫（它们用 h() vnode，本就不含原生标记；显式登记防误报） */
const EXEMPT_FILES = new Set([
  'platform/app-shell/A01_view/src/select.mjs',
  'platform/app-shell/A01_view/src/dialog.mjs',
  'platform/app-shell/A01_view/src/input.mjs',
  'platform/app-shell/A01_view/src/field.mjs',
  'platform/app-shell/A01_view/src/textarea.mjs',
]);

const SCAN_EXTS = new Set(['.mjs', '.js', '.html', '.ts', '.tsx']);
const SKIP_DIRS = new Set(['node_modules', 'dist', 'out', 'data', '.git', 'coverage', '.local']);

function collectRoots() {
  const roots = [];
  const projectsDir = path.join(repoRoot, 'projects');
  if (fs.existsSync(projectsDir)) {
    for (const name of fs.readdirSync(projectsDir)) {
      for (const sub of ['modules', 'assets']) {
        const d = path.join(projectsDir, name, sub);
        if (fs.existsSync(d)) roots.push(d);
      }
    }
  }
  const a01src = path.join(platformRoot, 'app-shell/A01_view/src');
  if (fs.existsSync(a01src)) roots.push(a01src);
  return roots;
}

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      // 已安装的能力资产包（带 .provenance.json）是平台源码的项目内副本，不是项目手写生产代码
      if (fs.existsSync(path.join(p, '.provenance.json'))) continue;
      if (!SKIP_DIRS.has(ent.name)) walk(p, out);
    } else if (SCAN_EXTS.has(path.extname(ent.name))) {
      out.push(p);
    }
  }
  return out;
}

function relOf(p) {
  return path.relative(repoRoot, p).replaceAll(path.sep, '/');
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

const usedExemptions = new Set();
function findExemption(rel, ruleId, lineText) {
  return EXEMPTIONS.find((e) => {
    if (e.file !== rel || e.rule !== ruleId) return false;
    if (e.symbol && !lineText.includes(e.symbol)) return false;
    return true;
  });
}

const today = new Date();
today.setHours(0, 0, 0, 0);
const ledgerErrors = [];
for (const e of EXEMPTIONS) {
  if (!e.file || !e.rule || !e.reason || !e.owner || !e.expires) {
    ledgerErrors.push(`豁免台账条目缺字段（file/rule/reason/owner/expires）：${JSON.stringify(e)}`);
    continue;
  }
  const exp = new Date(`${e.expires}T00:00:00`);
  if (Number.isNaN(exp.getTime())) ledgerErrors.push(`豁免到期日非法：${e.file} ${e.rule} -> ${e.expires}`);
  else if (exp < today) ledgerErrors.push(`豁免已过期：${e.file} ${e.rule}（到期 ${e.expires}），请迁移或续期`);
}

const findings = [];
const scanned = [];
for (const root of collectRoots()) {
  for (const file of walk(root)) {
    const rel = relOf(file);
    if (EXEMPT_FILES.has(rel)) continue;
    scanned.push(rel);
    const text = fs.readFileSync(file, 'utf8');
    const lines = text.split('\n');
    for (const rule of RULES) {
      rule.re.lastIndex = 0;
      for (const m of text.matchAll(rule.re)) {
        const lineNo = lineOf(text, m.index);
        const lineText = lines[lineNo - 1] || '';
        const ex = findExemption(rel, rule.id, lineText);
        if (ex) { usedExemptions.add(ex); continue; }
        findings.push({ file: rel, line: lineNo, rule: rule.id, zh: rule.zh, snippet: lineText.trim().slice(0, 160) });
      }
    }
  }
}

if (asJson) {
  console.log(JSON.stringify({ scannedFiles: scanned.length, findings, ledgerErrors, exemptions: EXEMPTIONS.length }, null, 2));
}

for (const e of EXEMPTIONS) {
  if (!usedExemptions.has(e)) ledgerErrors.push(`冗余豁免（无实际命中，请删除）：${e.file} ${e.rule}`);
}

if (ledgerErrors.length || findings.length) {
  console.error(`\n✗ R-NC-01 原生控件残留门禁未通过：未豁免命中 ${findings.length} 处，台账问题 ${ledgerErrors.length} 项`);
  for (const e of ledgerErrors) console.error(' - [台账] ' + e);
  for (const f of findings.slice(0, 60)) {
    console.error(` - ${f.file}:${f.line} [${f.rule}] ${f.zh}`);
    console.error(`     ${f.snippet}`);
  }
  if (findings.length > 60) console.error(` ... 其余 ${findings.length - 60} 处省略（加 --json 查看全量）`);
  process.exit(1);
}

console.log(`✓ R-NC-01 原生控件残留：扫描 ${scanned.length} 个生产源码文件，${EXEMPTIONS.length} 条显式豁免台账有效，未豁免原生控件 0 处`);
