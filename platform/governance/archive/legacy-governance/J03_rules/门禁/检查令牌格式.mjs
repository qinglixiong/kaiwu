#!/usr/bin/env node
/**
 * 检查令牌格式（DTCG 合规 + 复合令牌结构 + 减少动效 + 四层值来源）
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
 *   四层值来源：L2 语义层只允许别名引用（primitives / 同层角色），禁止裸字面量；
 *     L1 primitives 允许字面量；_shell-legacy.json 为待 B 删除的暂存组，豁免裸值检查。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPrimitives, loadSemanticBase, resolveValue } from '../../../delivery/I01_build/generators/tokens/resolver.mjs';

const args = process.argv.slice(2);
const getArg = (name, fb = '') => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fb;
};
const strict = args.includes('--strict');
/* CP1 迁移期：B 包尚未删除 _shell-legacy.json 前，以 --migration 放行并告警；默认不传参必须报错 */
const migration = args.includes('--migration');
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const target = path.resolve(getArg('target', path.join(rootDir, 'design-system/A10_design_system')));
const tokensDir = path.join(target, 'tokens');

const errors = [];
const warnings = [];

const primitives = loadPrimitives();
const base = loadSemanticBase();

const isAlias = (v) => typeof v === 'string' && /^\{[^}]+\}$/.test(v.trim());

/** 语义层裸字面量巡检：叶子必须是别名；复合对象逐字段巡检 */
function checkNoLiteral(raw, path, file) {
  if (isAlias(raw)) return;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw)) checkNoLiteral(v, `${path}.${k}`, file);
    return;
  }
  errors.push(`${file}: ${path} 语义层禁止裸字面量：${JSON.stringify(raw)}`);
}

let composite = 0;
for (const [id, t] of base.roles) {
  // 别名可解析性
  let resolved;
  try {
    resolved = resolveValue(t.value, { base, primitives, palette: new Map() });
  } catch (e) {
    errors.push(`${id} ${e.message}`);
    continue;
  }
  if (t.type === 'typography') {
    composite++;
    const need = ['fontFamily', 'fontSize', 'lineHeight', 'fontWeight'];
    if (!resolved || typeof resolved !== 'object' || Array.isArray(resolved)) errors.push(`${id} typography 必须是复合对象`);
    else for (const k of need) if (resolved[k] === undefined) errors.push(`${id} typography 缺字段 ${k}`);
  } else if (t.type === 'shadow') {
    composite++;
    const need = ['color', 'offsetX', 'offsetY', 'blur', 'spread'];
    if (!resolved || typeof resolved !== 'object' || Array.isArray(resolved)) errors.push(`${id} shadow 必须是复合对象`);
    else for (const k of need) if (resolved[k] === undefined) errors.push(`${id} shadow 缺字段 ${k}`);
  } else if (t.type === 'cubicBezier') {
    composite++;
    if (!Array.isArray(resolved) || resolved.length !== 4 || resolved.some((n) => typeof n !== 'number')) {
      errors.push(`${id} cubicBezier 必须是 4 个数字的数组`);
    }
  } else if (t.type === 'duration') {
    composite++;
    if (!resolved || typeof resolved !== 'object' || typeof resolved.value !== 'number' || !['ms', 's'].includes(resolved.unit)) {
      errors.push(`${id} duration 必须是 {value:number, unit:'ms'|'s'}`);
    }
  } else if (t.type === 'dimension') {
    if (!/^-?\d*\.?\d+(px|rem|em|%)$/.test(String(resolved))) errors.push(`${id} dimension 值不合法：${JSON.stringify(resolved)}`);
  } else if (t.type === 'color') {
    if (typeof resolved !== 'string' || !/^(#|rgb|hsl|oklch|color\()/.test(resolved)) errors.push(`${id} color 值不合法：${JSON.stringify(resolved)}`);
  }
  checkNoLiteral(t.value, id, 'tokens/semantic');
}

// legacy 暂存组：只要求 JSON 可解析（已由 resolver 加载成功），不参与裸值/类型约束
const legacyFile = path.join(tokensDir, 'semantic/_shell-legacy.json');
if (fs.existsSync(legacyFile)) {
  if (migration) warnings.push(`_shell-legacy.json 迁移期暂存 ${base.legacy.size} 个壳私有角色（--migration 放行），B 包合并同批删除`);
  else errors.push('旧结构退役：tokens/semantic/_shell-legacy.json 必须不存在（B 包删除后转最终绿；迁移期可显式 --migration 放行）');
}

// 旧聚合文件与暗色双路径不得存在
if (fs.existsSync(path.join(tokensDir, 'semantic.json'))) errors.push('tokens/semantic.json 聚合文件已删除，不得恢复');
if (fs.existsSync(path.join(tokensDir, 'semantic.dark.json'))) errors.push('tokens/semantic.dark.json 暗色双路径已删除，不得恢复');

// 生成物自检：不得把复合值序列化成 [object Object]；manifest ≤ 64KB 且禁运行时加载
const genDir = path.join(tokensDir, 'generated');
const MANIFEST_MAX_BYTES = 65536;
for (const f of ['manifest.json', 'tokens.css', 'tokens.ts', '令牌对照表.md']) {
  const p = path.join(genDir, f);
  if (!fs.existsSync(p)) { errors.push(`缺少生成物 ${f}，先运行 build-tokens.mjs`); continue; }
  if (fs.readFileSync(p, 'utf8').includes('[object Object]')) errors.push(`生成物 ${f} 出现 [object Object]，复合令牌序列化失败`);
  if (f === 'manifest.json' && fs.statSync(p).size > MANIFEST_MAX_BYTES) errors.push(`manifest.json 体积 ${fs.statSync(p).size}B，超上限 ${MANIFEST_MAX_BYTES}B（运行时只加载 CSS/TS）`);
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

const byType = {};
for (const t of base.roles.values()) byType[t.type] = (byType[t.type] || 0) + 1;
const typeText = Object.entries(byType).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(' / ');

console.log(`令牌格式检查：${base.roles.size} 个语义令牌（${typeText}），复合令牌 ${composite} 个`);
if (warnings.length) warnings.forEach((w) => console.log(`- 告警：${w}`));
if (errors.length) {
  console.log(`\n不合规 ${errors.length} 项：`);
  errors.forEach((e) => console.log(`- ${e}`));
  process.exit(1);
} else {
  console.log('✓ DTCG 合规：类型可判定、别名可解析、复合结构完整、无循环；语义层无裸值；减少动效已提供');
}
