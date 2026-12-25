#!/usr/bin/env node
// 门禁：交互层内结构（A02）
// 用法：node governance/J03_rules/门禁/检查交互.mjs [--target=<A02 目录>] [--strict]
//   --strict：空层视为不通过（统一入口使用严格模式）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../../..');
const targetArg = process.argv.find((a) => a.startsWith('--target='));
const target = targetArg ? path.resolve(targetArg.split('=')[1]) : path.join(root, 'design-system/A02_interaction');
const strict = process.argv.includes('--strict');

const errors = [];
const warnings = [];
const rel = (p) => path.relative(root, p);

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    errors.push(`${rel(file)} 读取失败：${e.message}`);
    return null;
  }
}

const files = {
  intents: path.join(target, 'contracts/intents.json'),
  keys: path.join(target, 'contracts/keys.json'),
  focus: path.join(target, 'contracts/focus.json'),
};
const missing = Object.entries(files).filter(([, f]) => !fs.existsSync(f)).map(([k]) => k);
if (missing.length) {
  const msg = `A02 契约缺失：${missing.join('、')}（空层不视为通过）`;
  if (strict) {
    console.error(msg);
    process.exit(1);
  }
  console.warn(`⚠ ${msg}；报告模式放行`);
  process.exit(0);
}

const intentsDoc = readJson(files.intents);
const keysDoc = readJson(files.keys);
const focusDoc = readJson(files.focus);
if (!intentsDoc || !keysDoc || !focusDoc) {
  console.error(`交互契约解析失败（${errors.length} 项）：\n- ${errors.join('\n- ')}`);
  process.exit(1);
}

const intents = intentsDoc.intents || [];
const byId = new Map();
const idPattern = new RegExp(intentsDoc.naming?.pattern || '^[a-z][a-z0-9]*(\\.[a-z][a-z0-9]*)+$');
const verbs = new Set(intentsDoc.naming?.verbs || []);
const forbidden = (intentsDoc.naming?.forbidden || []).map((s) => s.toLowerCase());
const types = new Set(['string', 'number', 'boolean', 'enum']);
const stages = new Set(['P0', 'P1', 'P2', 'P3']);
const feedbackModes = new Set(Object.keys(intentsDoc.feedbackModes || {}));
const failurePolicies = new Set(Object.keys(intentsDoc.failurePolicies || {}));
const conditions = new Set(Object.keys(intentsDoc.conditions || {}));

// R-IX-01/02 意图命名、唯一、说明、载荷
for (const it of intents) {
  const id = it.id || '(无 id)';
  if (!idPattern.test(id)) errors.push(`意图命名不合语法：${id}`);
  const lastSeg = String(id).split('.').pop().toLowerCase();
  if (!verbs.has(lastSeg)) errors.push(`意图动词不在受控表内：${id}（动词 ${lastSeg}）`);
  for (const seg of String(id).split('.')) {
    if (/^on[A-Z]/.test(seg) || /^handle[A-Z]/.test(seg)) {
      errors.push(`意图名用了事件处理式写法：${id}（段 ${seg}）`);
    }
  }
  for (const bad of forbidden) {
    if (bad === 'on' || bad === 'handle') continue;
    if (String(id).toLowerCase().includes(bad)) errors.push(`意图名含事件式词「${bad}」：${id}`);
  }
  if (byId.has(id)) errors.push(`意图重复：${id}`);
  byId.set(id, it);
  if (!it.zh || !String(it.zh).trim()) errors.push(`意图缺中文说明：${id}`);
  if (!stages.has(it.stage)) errors.push(`意图阶段非法：${id}（${it.stage}）`);
  if (!feedbackModes.has(it.feedback?.mode)) errors.push(`意图反馈模式非法：${id}（${it.feedback?.mode}）`);
  if (it.feedback?.failure && !failurePolicies.has(it.feedback.failure)) {
    errors.push(`意图失败策略非法：${id}（${it.feedback.failure}）`);
  }
  if (it.owner && !(intentsDoc.coverage || {})[it.owner]) {
    errors.push(`意图所属组件未在覆盖表登记：${id}（owner=${it.owner}）`);
  }
  for (const [name, spec] of Object.entries(it.payload || {})) {
    if (!spec || typeof spec !== 'object') { errors.push(`载荷字段不是对象：${id}.${name}`); continue; }
    if (!types.has(spec.type)) errors.push(`载荷字段类型非法：${id}.${name}（${spec.type}）`);
    if (!spec.zh) errors.push(`载荷字段缺中文说明：${id}.${name}`);
    if (typeof spec.required !== 'boolean') errors.push(`载荷字段缺 required 布尔：${id}.${name}`);
    if (spec.type === 'enum' && (!Array.isArray(spec.values) || spec.values.length < 2)) {
      errors.push(`枚举载荷缺取值：${id}.${name}`);
    }
  }
}

// R-IX-03/04/05 键位语法、指向、条件、冲突、保留键
const modifierOrder = ['mod', 'alt', 'shift'];
const reserved = new Map((keysDoc.reserved || []).map((r) => [r.key, r]));
const keySeen = new Map();
const scopeIds = new Set();

function parseKey(key) {
  if (typeof key !== 'string' || !key.trim()) return null;
  const parts = key.split('+');
  const base = parts.pop();
  if (!base) return null;
  const mods = parts.map((p) => p.trim());
  const idx = mods.map((m) => modifierOrder.indexOf(m));
  if (idx.some((i) => i < 0)) return null;
  const sorted = [...idx].sort((a, b) => a - b);
  if (sorted.some((v, i) => v !== idx[i])) return null;
  return { base, mods };
}

for (const scope of keysDoc.scopes || []) {
  if (scopeIds.has(scope.id)) errors.push(`作用域重复：${scope.id}`);
  scopeIds.add(scope.id);
  if (typeof scope.priority !== 'number') errors.push(`作用域缺优先级：${scope.id}`);
  for (const b of scope.bindings || []) {
    const parsed = parseKey(b.key);
    if (!parsed) { errors.push(`键位写法不合语法：${scope.id} / ${b.key}（修饰键须按 mod+alt+shift 顺序）`); continue; }
    if (!byId.has(b.intent)) errors.push(`键位指向不存在的意图：${scope.id} / ${b.key} → ${b.intent}`);
    for (const c of b.when || []) {
      if (!conditions.has(c)) errors.push(`键位条件未登记：${scope.id} / ${b.key} → when=${c}`);
    }
    if (!stages.has(b.stage)) errors.push(`键位阶段非法：${scope.id} / ${b.key}（${b.stage}）`);
    if (!b.zh) errors.push(`键位缺中文说明：${scope.id} / ${b.key}`);
    if (typeof b.preventDefault !== 'boolean') errors.push(`键位缺 preventDefault：${scope.id} / ${b.key}`);
    const intent = byId.get(b.intent);
    if (intent) {
      for (const [k, v] of Object.entries(b.payload || {})) {
        const spec = intent.payload?.[k];
        if (!spec) { errors.push(`键位预设载荷字段不存在：${scope.id} / ${b.key} → ${b.intent}.${k}`); continue; }
        if (spec.type === 'enum' && !spec.values.includes(v)) {
          errors.push(`键位载荷取值不合枚举：${scope.id} / ${b.key} → ${b.intent}.${k}=${v}`);
        }
      }
    }
    if (reserved.has(b.key) && !b.override) {
      errors.push(`占用了保留键：${scope.id} / ${b.key}（${reserved.get(b.key).zh}）`);
    }
    const norm = b.key;
    if (!keySeen.has(norm)) keySeen.set(norm, []);
    keySeen.get(norm).push({ scope: scope.id, priority: scope.priority, key: b.key });
  }
}

for (const [key, uses] of keySeen) {
  const byScope = new Map();
  for (const u of uses) {
    if (!byScope.has(u.scope)) byScope.set(u.scope, []);
    byScope.get(u.scope).push(u);
  }
  for (const [scope, list] of byScope) {
    if (list.length > 1) errors.push(`同一作用域内键位重复：${scope} / ${key}（${list.length} 次）`);
  }
  if (byScope.size > 1) {
    const priorities = [...byScope.keys()].map((s) => (keysDoc.scopes || []).find((x) => x.id === s)?.priority);
    if (new Set(priorities).size !== priorities.length) {
      errors.push(`跨作用域同键但优先级相同，无法裁决：${key}（${[...byScope.keys()].join('、')}）`);
    }
  }
}

// R-IX-06 焦点策略五字段
const orders = new Set(['dom', 'managed', 'roving']);
const traps = new Set(['none', 'cycle', 'soft']);
const visibles = new Set(['always', 'keyboard-only']);
const focusSeen = new Set();
for (const s of focusDoc.surfaces || []) {
  const id = s.id || '(无 id)';
  if (focusSeen.has(id)) errors.push(`焦点表面重复：${id}`);
  focusSeen.add(id);
  if (!s.zh) errors.push(`焦点表面缺中文名：${id}`);
  if (!orders.has(s.order)) errors.push(`焦点顺序非法：${id}（${s.order}）`);
  if (!traps.has(s.trap)) errors.push(`焦点陷阱非法：${id}（${s.trap}）`);
  if (!visibles.has(s.visible)) errors.push(`焦点可见性非法：${id}（${s.visible}）`);
  if (!s.initial) errors.push(`焦点表面缺初始焦点策略：${id}`);
  if (!s.restore) errors.push(`焦点表面缺归还策略：${id}`);
  if (s.order === 'roving' && !(s.roving && s.roving.container && s.roving.item)) {
    errors.push(`roving 表面缺容器与项声明：${id}`);
  }
  if (s.trap === 'cycle' && s.inertBackground !== true) {
    errors.push(`循环陷阱必须让背景 inert：${id}`);
  }
}

// R-IX-07 六组件最小意图覆盖
for (const [component, need] of Object.entries(intentsDoc.coverage || {})) {
  for (const id of need) {
    if (!byId.has(id)) errors.push(`覆盖表引用了不存在的意图：${component} → ${id}`);
  }
  const owned = intents.filter((i) => i.owner === component).map((i) => i.id);
  if (owned.length === 0) errors.push(`组件无任何意图：${component}`);
}

// R-IX-08 越界扫描：契约里不得出现样式值、框架事件名
const raw = [files.intents, files.keys, files.focus].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
for (const bad of [/\b\d+px\b/, /#[0-9a-fA-F]{3,8}\b/, /var\(--/, /\brgba?\(/]) {
  if (bad.test(raw)) errors.push(`契约里出现样式值（${bad}），交互层不承载外观`);
}
for (const bad of ['onclick', 'onchange', 'addeventlistener', 'react', 'vue']) {
  if (raw.toLowerCase().includes(bad)) errors.push(`契约里出现框架/原始事件痕迹：${bad}`);
}

// R-IX-09 行为层纯性：不碰框架、不碰 DOM、不碰存储；只发契约内意图；有行为必须有测试
const behaviorsDir = path.join(target, 'behaviors');
const testsDir = path.join(target, 'tests');
function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.mjs') || e.name.endsWith('.js')) out.push(p);
  }
  return out;
}
const behaviorFiles = walk(behaviorsDir);
if (behaviorFiles.length) {
  for (const f of behaviorFiles) {
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
      const spec = m[1];
      if (spec.startsWith('node:')) errors.push(`行为层引用 Node 内置模块：${rel(f)} → ${spec}`);
      if (/^(react|vue|svelte|@angular|solid-js|preact)/.test(spec)) errors.push(`行为层引用框架：${rel(f)} → ${spec}`);
    }
    for (const bad of ['document.', 'window.', 'localStorage', 'sessionStorage', 'fetch(']) {
      if (text.includes(bad)) errors.push(`行为层出现平台副作用「${bad}」：${rel(f)}`);
    }
    for (const m of text.matchAll(/dispatch\(\s*['"]([a-z][a-zA-Z0-9_.]*)['"]/g)) {
      if (!byId.has(m[1])) errors.push(`行为层发出未登记意图：${rel(f)} → ${m[1]}`);
    }
  }
  const testFiles = fs.existsSync(testsDir)
    ? fs.readdirSync(testsDir).filter((f) => f.endsWith('.test.mjs'))
    : [];
  if (testFiles.length === 0) errors.push('行为层已落地但 tests/ 无 *.test.mjs（每个行为必须有测试）');
  const testText = testFiles.map((f) => fs.readFileSync(path.join(testsDir, f), 'utf8')).join('\n');
  for (const it of intents) {
    if (it.stage !== 'P0' && it.stage !== 'P1') continue;
    if (!testText.includes(it.id)) errors.push(`意图已进 P0/P1 但无测试引用：${it.id}`);
    if (!behaviorFiles.some((f) => fs.readFileSync(f, 'utf8').includes(it.id))) {
      errors.push(`意图已进 P0/P1 但无行为实现：${it.id}`);
    }
  }
} else {
  warnings.push('行为层尚未落地（P1 未开始），仅契约通过检查');
}

// R-IX-10 行业模式对标：patterns.json 必须存在，必需键位/焦点/行为齐备；单字符快捷键须可关闭可改键
const patternsFile = path.join(target, 'contracts/patterns.json');
if (!fs.existsSync(patternsFile)) {
  errors.push('缺少 contracts/patterns.json（每个组件必须声明对标模式与必需键位）');
} else {
  const patternsDoc = readJson(patternsFile);
  const focusById = new Map((focusDoc.surfaces || []).map((s) => [s.id, s]));
  const allBindings = (keysDoc.scopes || []).flatMap((s) => s.bindings.map((b) => ({ ...b, scope: s.id })));
  const behaviorText = behaviorFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  for (const p of patternsDoc.patterns || []) {
    const owned = new Set(intents.filter((i) => i.owner === p.component).map((i) => i.id));
    if (owned.size === 0) errors.push(`对标模式指向无意图的组件：${p.component}`);
    for (const key of p.keys || []) {
      const hit = allBindings.find((b) => b.key === key && owned.has(b.intent));
      if (!hit) errors.push(`组件 ${p.component} 缺少对标必需键：${key}`);
    }
    for (const token of p.behaviors || []) {
      if (!behaviorText.toLowerCase().includes(token)) {
        errors.push(`组件 ${p.component} 声明了行为 ${token}，但行为层找不到`);
      }
    }
    if (p.focus) {
      const surface = focusById.get(p.focus.surface);
      if (!surface) errors.push(`组件 ${p.component} 指向不存在的焦点表面：${p.focus.surface}`);
      else {
        for (const field of ['trap', 'restore', 'inertBackground']) {
          const actual = field === 'inertBackground' ? surface[field] === true : surface[field];
          if (p.focus[field] !== undefined && actual !== p.focus[field]) {
            errors.push(`组件 ${p.component} 的焦点要求与 focus.json 不一致：${field}`);
          }
        }
      }
    }
    if (!/^https:\/\/(www\.w3\.org|developer\.mozilla\.org)\//.test(p.url || '')) {
      errors.push(`组件 ${p.component} 的对标来源须为 W3C/MDN：${p.url || '(空)'}`);
    }
  }
}

// R-IX-11 单字符快捷键合规（WCAG 2.2 SC 2.1.4）
const policy = keysDoc.shortcutPolicy;
if (!policy || policy.disableable !== true || policy.remappable !== true) {
  errors.push('keys.json 缺 shortcutPolicy：单字符快捷键必须声明可关闭且可改键（WCAG 2.1.4）');
}
for (const scope of keysDoc.scopes || []) {
  for (const b of scope.bindings || []) {
    const single = b.key.length === 1 && !b.key.startsWith('mod+');
    if (single && b.singleChar !== true) {
      errors.push(`单字符键位未声明 singleChar：${scope.id} / ${b.key}`);
    }
  }
}

const stats = `意图 ${intents.length} 个 / 键位作用域 ${(keysDoc.scopes || []).length} 个 / 键位 ${[...keySeen.values()].flat().length} 条 / 焦点表面 ${(focusDoc.surfaces || []).length} 个`;
if (warnings.length) console.warn(warnings.map((w) => `⚠ ${w}`).join('\n'));
if (errors.length) {
  console.error(`交互层内结构检查失败（${errors.length} 项）：\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log(`交互层内结构检查通过：${stats}。`);
