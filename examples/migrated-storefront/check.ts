/**
 * 项目级轻量门禁：node check.ts
 * 单源口径：顶层准入、assets 凭证、源码边界（面内命名/深度）、契约声明集、深度/粒度均直接复用同仓
 * 本地 assets/project-gate/src/admission.ts 的 checkProjectDir（随包冻结的判定式唯一源 准入定义.json + 资产版本清单.json），
 * 仅保留本项目特有的业务契约一致性检查与自带单测。
 * 同仓开发期依赖：check.ts 是项目级开发检查工具，server.ts/build.ts/源码不引用平台，项目可脱离平台运行。
 */
import { readFileSync, readdirSync } from 'node:fs';
import type { Dirent } from 'node:fs';
import { readdir as readdirAsync } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkProjectDir, gateProfile } from './assets/project-gate/src/admission.ts';

const root = dirname(fileURLToPath(import.meta.url));
const admission = gateProfile();
const structural = checkProjectDir(root);
// 以拼接形式声明禁止引用，避免门禁脚本自身被静态 grep 误命中
const FORBIDDEN_PATTERNS = ['#' + 'platform/', 'shell.' + 'config', '启动' + '.mjs', 'platform.' + 'lock.json', '..' + '/..'];
const SCAN_DIRS = ['frontend', 'backend', 'contracts', 'tests'];
const SCAN_ROOT_FILES = ['server.ts', 'build.ts', 'package.json'];
const SOURCE_EXT = new Set(['.ts', '.mjs', '.js', '.html', '.json', '.css']);

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  let entries: Dirent[];
  try {
    entries = await readdirAsync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'dist') continue;
      out.push(...(await walk(full)));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

interface Constants {
  PRODUCT_STATUSES: unknown[];
  ORDER_STATUSES: unknown[];
  MAX_NAME_LENGTH: number;
}

interface PropertySchema {
  enum?: unknown;
  maxLength?: number;
}

interface ObjectSchema {
  properties: Record<string, PropertySchema>;
  required: string[];
}

interface CheckResult {
  ok: boolean;
  problems: string[];
  note: string;
}

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function checkSourceBoundary(files: string[]): CheckResult {
  const problems: string[] = [];
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const pattern of FORBIDDEN_PATTERNS) {
      if (text.includes(pattern)) problems.push(`${relative(root, file)} 含禁止引用：${pattern}`);
    }
  }
  // 源码区统一 TypeScript（.d.ts 声明 + .ts 实现），JS/.mjs 仅编译产物
  for (const dir of ['frontend', 'backend']) {
    for (const file of files) {
      const rel = relative(root, file);
      if (!rel.startsWith(`${dir}/`) || rel.includes('/dist/')) continue;
      if (!file.endsWith('.ts') && !file.endsWith('.html')) {
        problems.push(`${rel} 不是 TypeScript 源码或页面声明`);
      }
    }
  }
  return {
    ok: problems.length === 0,
    problems,
    note: `扫描 ${files.length} 个源码文件，${problems.length} 处禁止引用或非 TS 源码`,
  };
}

function collectContractRefs(files: string[]): Map<string, string> {
  const refs = new Map<string, string>();
  for (const file of files) {
    if (!file.endsWith('.ts') && !file.endsWith('.mjs')) continue;
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/\b(CONSTANTS|ERROR_CODES)\.([A-Z][A-Z0-9_]*)\b/g)) {
      const key = `${match[1]}.${match[2]}`;
      if (!refs.has(key)) refs.set(key, relative(root, file));
    }
  }
  return refs;
}

function checkContracts(sourceFiles: string[]): CheckResult {
  const problems: string[] = [];
  const contractsDir = join(root, 'contracts');
  const constants = readJson<Constants>(join(contractsDir, 'constants.json'));
  const errorCodes = readJson<Record<string, string>>(join(contractsDir, 'error-codes.json'));
  const types = readFileSync(join(contractsDir, 'types.d.ts'), 'utf8');
  const productSchema = readJson<ObjectSchema>(join(contractsDir, 'product.schema.json'));
  const orderSchema = readJson<ObjectSchema>(join(contractsDir, 'order.schema.json'));
  const orderStatusSchema = readJson<ObjectSchema>(join(contractsDir, 'order-status.schema.json'));

  const refs = collectContractRefs(sourceFiles);
  for (const [ref, file] of refs) {
    const [group, key] = ref.split('.');
    const table = group === 'CONSTANTS' ? constants : errorCodes;
    if (!key || !(key in table)) problems.push(`${file} 引用未声明的 ${group}.${key}`);
  }

  const declared = Object.values(errorCodes);
  const union = /export\s+type\s+ErrorCode\s*=\s*([^;]+);/.exec(types)?.[1] ?? '';
  for (const code of declared) {
    if (!union.includes(`'${code}'`)) problems.push(`types.d.ts 的 ErrorCode 未声明错误码：${code}`);
  }
  const exportedTypes = new Set([...types.matchAll(/export\s+(?:interface|type)\s+(\w+)/g)].map((m) => m[1] ?? ''));
  for (const file of sourceFiles) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/import\s+type\s*\{([^}]+)\}\s*from\s*['"]\.\.\/contracts\/types\.d\.ts['"]/g)) {
      for (const name of (match[1] ?? '').split(',')) {
        const clean = name.trim().replace(/^type\s+/, '');
        if (clean && !exportedTypes.has(clean)) problems.push(`${relative(root, file)} 引用未声明的类型：${clean}`);
      }
    }
  }

  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
  if (!same(productSchema.properties.status?.enum, constants.PRODUCT_STATUSES)) problems.push('product.schema.json 状态枚举与 CONSTANTS.PRODUCT_STATUSES 不一致');
  if (productSchema.properties.name?.maxLength !== constants.MAX_NAME_LENGTH) problems.push('product.schema.json 名称长度与 CONSTANTS.MAX_NAME_LENGTH 不一致');
  if (!productSchema.required.includes('name')) problems.push('product.schema.json 缺少 required: name');
  if (!same(orderSchema.properties.status?.enum, constants.ORDER_STATUSES)) problems.push('order.schema.json 状态枚举与 CONSTANTS.ORDER_STATUSES 不一致');
  if (!same(orderStatusSchema.properties.status?.enum, constants.ORDER_STATUSES)) problems.push('order-status.schema.json 状态枚举与 CONSTANTS.ORDER_STATUSES 不一致');
  if (orderSchema.properties.customer?.maxLength !== constants.MAX_NAME_LENGTH) problems.push('order.schema.json 客户长度与 CONSTANTS.MAX_NAME_LENGTH 不一致');
  if (!orderSchema.required.includes('customer')) problems.push('order.schema.json 缺少 required: customer');

  return {
    ok: problems.length === 0,
    problems,
    note: `${refs.size} 处常量/错误码引用均在 contracts 声明，类型与 Schema 一致`,
  };
}

function checkStructural(): CheckResult {
  const problems = structural.errors.filter((e) => !e.startsWith('assets/'));
  const note = `顶层 ${admission.requiredDirs.length}/${admission.allowedDirs.length} 类；声明集/深度/粒度单源（≤${admission.depthMaxDir} 级 · ≤${admission.limits.maxSourceLines} 行）`;
  return { ok: problems.length === 0, problems, note };
}

function checkAssetsAdmission(): CheckResult {
  const problems = structural.errors.filter((e) => e.startsWith('assets/'));
  const notes = structural.notes.filter((n) => n.startsWith('assets/'));
  const note = structural.assets.length
    ? `${structural.assets.length} 个能力包按准入定义校验（${admission.provenanceFields.slice(0, 4).join('/')} + 清单）${notes.length ? ' · ' + notes.join('；') : ''}`
    : 'assets/ 为空（暂无能力包）';
  return { ok: problems.length === 0, problems, note };
}

function checkUnitTests(): CheckResult {
  const unitTest = join(root, 'tests', 'contract.test.ts');
  try {
    readFileSync(unitTest);
  } catch {
    return { ok: false, problems: ['缺少自带单测 tests/contract.test.ts'], note: '' };
  }
  const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--test', 'tests/contract.test.ts'], {
    cwd: root,
    encoding: 'utf8',
    timeout: 30000,
  });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  const pass = /(?:#|ℹ)\s+pass\s+(\d+)/.exec(output)?.[1] ?? '?';
  const fail = /(?:#|ℹ)\s+fail\s+(\d+)/.exec(output)?.[1] ?? '?';
  const problems = result.status === 0 ? [] : [`单测失败（退出码 ${result.status}）：`, ...output.trim().split('\n').slice(-20)];
  return { ok: result.status === 0, problems, note: `node --test：${pass} pass / ${fail} fail` };
}

const sourceFiles = [
  ...(await Promise.all(SCAN_DIRS.map((dir) => walk(join(root, dir))))).flat(),
  ...SCAN_ROOT_FILES.map((name) => join(root, name)),
].filter((file) => SOURCE_EXT.has(file.slice(file.lastIndexOf('.'))));

const checks: Array<[string, CheckResult]> = [
  ['顶层准入', checkStructural()],
  ['源码边界', checkSourceBoundary(sourceFiles)],
  ['契约一致性', checkContracts(sourceFiles)],
  ['assets 出处凭证', checkAssetsAdmission()],
  ['自带单测', checkUnitTests()],
];

const nameWidth = 16;
console.log('=== 项目级门禁 · migrated-storefront ===');
for (const [index, [name, result]] of checks.entries()) {
  const label = `[${index + 1}/5] ${name}`.padEnd(nameWidth + 6, ' ');
  console.log(`${label} ${result.ok ? 'PASS' : 'FAIL'}  ${result.note}`);
  for (const problem of result.problems) console.log(`       - ${problem}`);
}
const failed = checks.filter(([, result]) => !result.ok).length;
console.log('─'.repeat(56));
console.log(failed === 0 ? '通过 5/5 · 退出码 0' : `失败 ${failed}/5 · 退出码 1`);
process.exit(failed === 0 ? 0 : 1);
