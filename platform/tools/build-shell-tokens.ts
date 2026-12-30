#!/usr/bin/env node
/**
 * 外壳几何令牌生成器：把 geometry/app-shell/contract.json 里的值渲染成 CSS 变量文件。
 *
 * 单一真源规则（见 设计系统与组件标准 §7.7）：
 * - 值的唯一来源是 contract.json；变量名由本工具按「层前缀 + 类别名」派生，不写在契约里；
 * - 产物 appearance/shell-geometry.generated.css 是生成物，任何文件不得手改；
 * - 生成必须可复现：同一份契约连跑两次，`git diff` 为空；`--check` 用同一份契约反查产物是否被手改。
 *
 * 契约形状（kaiwu.shell-geometry/1）：
 * - tokens[]：{ layer: 'components' | 'semantic', group, token, value | ref }
 *   value 为数字时按契约 unit 补单位，为字符串时原样输出（时长、缓动曲线）；
 *   ref 指向同契约内 components 层的 token，渲染为 var(--kw-c-<ref>)；
 * - breakpoints：构建期刻度。CSS 变量不能用于 @media，布局媒体查询的数值必须与这里一致，
 *   由 platform/tools/tests/token-architecture.test.ts 比对。
 *
 * 用法：
 *   node platform/tools/build-shell-tokens.ts            重生成产物
 *   node platform/tools/build-shell-tokens.ts --check    只校验产物与契约一致（不改文件）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CONTRACT = 'platform/frontend/tokens/cockpit-tokens/geometry/app-shell/contract.json';
const OUTPUT = 'platform/frontend/tokens/cockpit-tokens/appearance/shell-geometry.generated.css';
const SCHEMA = 'kaiwu.shell-geometry/1';
const CHECK = process.argv.includes('--check');

type Layer = 'components' | 'semantic';
interface TokenEntry {
  layer: Layer;
  group: string;
  token: string;
  value?: number | string;
  ref?: string;
  /** 数值种类：length 补 unit（默认）、number 原样输出（如层级）、literal 字符串原样输出（时长、曲线）。 */
  kind?: 'length' | 'number' | 'literal';
}
interface Contract {
  $schema: string;
  unit: string;
  generator: string;
  output: string;
  tokens: TokenEntry[];
  breakpoints: Record<string, unknown>;
}

const LAYER_PREFIX: Record<Layer, string> = { components: 'c', semantic: 's' };

function fail(message: string): never {
  console.error(`build-shell-tokens: ${message}`);
  process.exit(1);
}

function readContract(): Contract {
  const abs = path.join(ROOT, CONTRACT);
  if (!fs.existsSync(abs)) fail(`缺契约 ${CONTRACT}`);
  const contract = JSON.parse(fs.readFileSync(abs, 'utf8')) as Contract;
  if (contract.$schema !== SCHEMA) fail(`契约 schema 必须是 ${SCHEMA}，实际 ${String(contract.$schema)}`);
  if (contract.output !== OUTPUT) fail(`契约 output 必须指向 ${OUTPUT}`);
  if (!Array.isArray(contract.tokens) || contract.tokens.length === 0) fail('契约 tokens 为空');

  const names = new Set<string>();
  const byToken = new Map<string, TokenEntry>();
  for (const entry of contract.tokens) {
    if (!entry.layer || !(entry.layer in LAYER_PREFIX)) fail(`token ${entry.token} 的 layer 非法`);
    if (!entry.group) fail(`token ${entry.token} 缺 group`);
    if (!entry.token) fail('存在缺 token 名的条目');
    if (names.has(entry.token)) fail(`token 重名：${entry.token}`);
    if ((entry.value === undefined) === (entry.ref === undefined)) fail(`token ${entry.token} 必须二选一：value 或 ref`);
    if (entry.ref === undefined) {
      const kind = entry.kind ?? (typeof entry.value === 'number' ? 'length' : 'literal');
      if (typeof entry.value === 'number' && entry.kind === 'literal') fail(`token ${entry.token} 是数值却标了 literal`);
      if (typeof entry.value === 'string' && entry.kind === 'length') fail(`token ${entry.token} 是字符串却标了 length`);
      if (entry.group === 'z' && kind !== 'number') fail(`token ${entry.token} 属层级组，kind 必须是 number`);
      entry.kind = kind;
    }
    names.add(entry.token);
    byToken.set(entry.token, entry);
  }
  for (const entry of contract.tokens) {
    if (entry.ref === undefined) continue;
    const target = byToken.get(entry.ref);
    if (!target) fail(`token ${entry.token} 引用了不存在的 ${entry.ref}`);
    if (target.layer !== 'components') fail(`token ${entry.token} 只能引用 components 层的 token`);
    if (target.ref !== undefined) fail(`token ${entry.token} 的引用目标 ${entry.ref} 不能再是引用`);
  }
  if (!contract.breakpoints || typeof contract.breakpoints !== 'object') fail('契约缺 breakpoints');
  return contract;
}

function render(contract: Contract): string {
  const lines: string[] = [];
  lines.push(`/* ⚙️ 由 ${contract.generator} 从 ${CONTRACT} 生成——勿手改。 */`);
  lines.push('/* 外壳几何唯一真相源 = contract.json；tokens.css 不再手写这些值。 */');
  lines.push('');
  lines.push(':root {');
  for (const entry of contract.tokens) {
    const name = `--kw-${LAYER_PREFIX[entry.layer]}-${entry.token}`;
    const value = entry.ref !== undefined
      ? `var(--kw-c-${entry.ref})`
      : entry.kind === 'number' ? String(entry.value)
      : entry.kind === 'literal' ? String(entry.value)
      : `${String(entry.value)}${contract.unit}`;
    lines.push(`  ${name}: ${value};`);
  }
  lines.push('}');
  lines.push('');
  return lines.join('\n');
}

const contract = readContract();
const next = render(contract);
const outAbs = path.join(ROOT, OUTPUT);

if (CHECK) {
  const current = fs.existsSync(outAbs) ? fs.readFileSync(outAbs, 'utf8') : '';
  if (current !== next) {
    console.error(`build-shell-tokens: ${OUTPUT} 与契约不一致（生成物被手改或契约已变），重跑 node platform/tools/build-shell-tokens.ts`);
    process.exit(1);
  }
  console.log(`build-shell-tokens: ${OUTPUT} 与契约一致（${contract.tokens.length} 个变量）`);
} else {
  // 原子替换：并发跑生成器与 --check 时，读取方只会看到完整旧版或完整新版，不会读到半截文件
  const tmp = `${outAbs}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, next);
  fs.renameSync(tmp, outAbs);
  console.log(`build-shell-tokens: 写入 ${OUTPUT}（${contract.tokens.length} 个变量）`);
}
