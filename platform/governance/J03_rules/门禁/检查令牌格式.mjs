#!/usr/bin/env node
/**
 * 检查令牌格式（DTCG 合规 + 复合令牌结构 + 减少动效）
 *
 * 用法：
 *   node 检查令牌格式.mjs [--target=<A10 目录>] [--strict]
 *
 * 规则（对应 规则清单.md R-DS-18 / R-DS-19）：
 *   R-DS-18 DTCG 合规：
 *     1) 每个令牌的 $type 可判定（自身或最近父组继承，规格不允许猜）
 *     2) 别名 {a.b} 必须可解析到已有令牌，且无循环
 *     3) 复合类型结构完整：typography 四要素、shadow 五要素、cubicBezier 四元、duration {value,unit}
 *     4) 生成物不得出现 [object Object]
 *   R-DS-19 减少动效：tokens.css 必须提供 prefers-reduced-motion 降级，动效时长归零
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const getArg = (name, fb = '') => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fb;
};
const strict = args.includes('--strict');
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const target = path.resolve(getArg('target', path.join(rootDir, 'design-system/A10_design_system')));
const tokensDir = path.join(target, 'tokens');

const errors = [];
const warnings = [];
const tokens = new Map(); // "path" -> {type, value, file}

function walk(node, prefix, inheritedType, file) {
  const type = node.$type || inheritedType;
  for (const [key, child] of Object.entries(node)) {
    if (key.startsWith('$')) continue;
    if (!child || typeof child !== 'object') {
      errors.push(`${file}: ${[...prefix, key].join('.')} 不是对象，DTCG 节点必须是组或含 $value 的令牌`);
      continue;
    }
    const p = [...prefix, key];
    if ('$value' in child) {
      const id = p.join('.');
      if (tokens.has(id)) errors.push(`令牌重复定义：${id}（${file} 与 ${tokens.get(id).file}）`);
      const t = child.$type || type;
      if (!t) errors.push(`${file}: 令牌 ${id} 无法判定 $type（自身与父组都没有声明）`);
      tokens.set(id, { type: t, value: child.$value, file });
    } else {
      walk(child, p, type, file);
    }
  }
}

const sourceFiles = fs.existsSync(tokensDir)
  ? fs.readdirSync(tokensDir).filter((f) => f.endsWith('.json') && f !== 'contrast.json')
  : [];
if (!sourceFiles.length) errors.push('未找到令牌源文件（tokens/*.json）');

const isOverlay = (f) => /\.dark\.json$/.test(f);
const baseFiles = sourceFiles.filter((f) => !isOverlay(f));
for (const f of baseFiles) {
  const doc = JSON.parse(fs.readFileSync(path.join(tokensDir, f), 'utf8'));
  walk(doc, [], null, f);
}

// 主题覆盖文件（*.dark.json）：只允许覆盖已存在的令牌，类型沿用基础集
const overlayTokens = [];
for (const f of sourceFiles.filter(isOverlay)) {
  const doc = JSON.parse(fs.readFileSync(path.join(tokensDir, f), 'utf8'));
  const rec = (node, prefix) => {
    for (const [k, child] of Object.entries(node)) {
      if (k.startsWith('$')) continue;
      const p = [...prefix, k];
      if (child && typeof child === 'object' && '$value' in child) {
        const id = p.join('.');
        const base = tokens.get(id);
        if (!base) errors.push(`${f}: 覆盖了基础集不存在的令牌 ${id}（主题只允许覆盖语义层已有角色）`);
        else {
          overlayTokens.push({ id, file: f, value: child.$value, type: child.$type || base.type });
        }
      } else if (child && typeof child === 'object') rec(child, p);
    }
  };
  rec(doc, []);
}

const isAlias = (v) => typeof v === 'string' && /^\{[^}]+\}$/.test(v.trim());
const aliasTarget = (v) => v.trim().slice(1, -1);

function resolve(id, seen = []) {
  const t = tokens.get(id);
  if (!t) return { ok: false, reason: '不存在' };
  if (!isAlias(t.value)) return { ok: true, type: t.type, value: t.value };
  if (seen.includes(id)) return { ok: false, reason: `循环引用 ${[...seen, id].join(' → ')}` };
  const next = aliasTarget(t.value);
  if (!tokens.has(next)) return { ok: false, reason: `别名指向不存在的令牌 {${next}}` };
  const r = resolve(next, [...seen, id]);
  return r.ok ? { ok: true, type: r.type, value: r.value } : r;
}

const dimOk = (v) => typeof v === 'string' && /^-?\d*\.?\d+(px|rem|em|%)$/.test(v);
let composite = 0;
for (const [id, t] of tokens) {
  const r = resolve(id);
  if (!r.ok) { errors.push(`${t.file}: ${id} ${r.reason}`); continue; }
  const v = r.value;
  if (r.type === 'typography') {
    composite++;
    const need = ['fontFamily', 'fontSize', 'lineHeight', 'fontWeight'];
    if (!v || typeof v !== 'object' || Array.isArray(v)) errors.push(`${t.file}: ${id} typography 必须是复合对象`);
    else for (const k of need) if (v[k] === undefined) errors.push(`${t.file}: ${id} typography 缺字段 ${k}`);
  } else if (r.type === 'shadow') {
    composite++;
    const need = ['color', 'offsetX', 'offsetY', 'blur', 'spread'];
    if (!v || typeof v !== 'object' || Array.isArray(v)) errors.push(`${t.file}: ${id} shadow 必须是复合对象`);
    else for (const k of need) if (v[k] === undefined) errors.push(`${t.file}: ${id} shadow 缺字段 ${k}`);
  } else if (r.type === 'cubicBezier') {
    composite++;
    if (!Array.isArray(v) || v.length !== 4 || v.some((n) => typeof n !== 'number')) {
      errors.push(`${t.file}: ${id} cubicBezier 必须是 4 个数字的数组`);
    }
  } else if (r.type === 'duration') {
    composite++;
    if (!v || typeof v !== 'object' || typeof v.value !== 'number' || !['ms', 's'].includes(v.unit)) {
      errors.push(`${t.file}: ${id} duration 必须是 {value:number, unit:'ms'|'s'}`);
    }
  } else if (r.type === 'dimension') {
    if (!dimOk(v)) errors.push(`${t.file}: ${id} dimension 值不合法：${JSON.stringify(v)}`);
  } else if (r.type === 'color') {
    if (typeof v !== 'string' || !/^(#|rgb|hsl|oklch|color\()/.test(v)) errors.push(`${t.file}: ${id} color 值不合法：${JSON.stringify(v)}`);
  }
}

// 生成物自检：不得把复合值序列化成 [object Object]
const genDir = path.join(tokensDir, 'generated');
for (const f of ['manifest.json', 'tokens.css', 'tokens.ts', '令牌对照表.md']) {
  const p = path.join(genDir, f);
  if (!fs.existsSync(p)) { errors.push(`缺少生成物 ${f}，先运行 build-tokens.mjs`); continue; }
  if (fs.readFileSync(p, 'utf8').includes('[object Object]')) errors.push(`生成物 ${f} 出现 [object Object]，复合令牌序列化失败`);
}

// R-DS-19 减少动效
const cssPath = path.join(genDir, 'tokens.css');
if (fs.existsSync(cssPath)) {
  const css = fs.readFileSync(cssPath, 'utf8');
  if (!/@media\s*\(\s*prefers-reduced-motion:\s*reduce\s*\)/.test(css)) {
    errors.push('tokens.css 缺少 prefers-reduced-motion: reduce 降级块');
  } else if (!/--motion-duration-(fast|base|slow)\s*:\s*0ms/.test(css)) {
    errors.push('tokens.css 的减少动效块未把动效时长归零');
  }
}

// 覆盖值一并校验类型与复合结构（先解开别名）
function resolveRaw(value, seen = []) {
  if (!isAlias(value)) return { ok: true, value };
  const target = aliasTarget(value);
  if (!tokens.has(target)) return { ok: false, reason: `别名指向不存在的令牌 {${target}}` };
  if (seen.includes(target)) return { ok: false, reason: '循环引用' };
  return resolveRaw(tokens.get(target).value, [...seen, target]);
}
for (const o of overlayTokens) {
  const raw = resolveRaw(o.value);
  if (!raw.ok) { errors.push(`${o.file}: ${o.id} ${raw.reason}`); continue; }
  const v = raw.value;
  if (o.type === 'shadow' && (!v || typeof v !== 'object' || v.offsetX === undefined || v.color === undefined)) {
    errors.push(`${o.file}: ${o.id} 覆盖值必须是 shadow 复合对象`);
  }
  if (o.type === 'color' && (typeof v !== 'string' || !/^(#|rgb|hsl|oklch|color\()/.test(v))) {
    errors.push(`${o.file}: ${o.id} 覆盖值不是合法颜色：${JSON.stringify(v)}`);
  }
}

const byType = {};
for (const t of tokens.values()) byType[t.type] = (byType[t.type] || 0) + 1;
const typeText = Object.entries(byType).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(' / ');

console.log(`令牌格式检查：${tokens.size} 个令牌（${typeText}），复合令牌 ${composite} 个`);
if (warnings.length) warnings.forEach((w) => console.log(`- 告警：${w}`));
if (errors.length) {
  console.log(`\n不合规 ${errors.length} 项：`);
  errors.forEach((e) => console.log(`- ${e}`));
  if (strict) process.exit(1);
} else {
  console.log('✓ DTCG 合规：类型可判定、别名可解析、复合结构完整、无循环；减少动效已提供');
}
