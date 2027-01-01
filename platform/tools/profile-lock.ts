#!/usr/bin/env node
/**
 * Profile Lock：Scaffold Profile 语义快照与版本升级门禁。
 *
 * 解决的问题：`platform/scaffold-profiles/<id>/profile.json` 的语义（模板选择、kinds、gate 注入、projectKind、身份）
 * 一旦被真实产物依赖，就不能在版本号不变的情况下悄悄改变。`profile.lock.json` 是上一版已发布的语义快照，
 * 本工具提供两道门：
 *
 * 1. 快照门（默认 `--check`）：`profile.lock.json` 必须与当前 Profile 逐项一致，否则失败。
 * 2. 版本门（`--update`）：写入新快照前逐条校验版本语义——语义变化必须提升 `version`，版本只允许前进。
 *    `--update` 只负责「把合法的版本升级记录进快照」，不能成为绕过版本升级的后门。
 *
 * 什么算语义：`SEMANTIC_FIELDS`。不含 `version`（它是版本元数据本身）、不含 `templateVersion`
 * （模板内容版本独立演进：只改模板内容只升 templateVersion，不构成 Scaffold Profile 语义变化）。
 *
 * 身份变更（Profile id 改变）不是普通修改：旧 id 在 lock 里成为孤儿，必须用 `--prune <id>` 显式移除，
 * 不允许被 `--update` 静默覆盖。
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeDigest } from './copy-asset/core.ts';
import { PROFILE_LOCK_FILE, SEMVER_PATTERN, loadProfileDefinitions, type ProfileDefinition } from './profile-registry.ts';

export const PROFILE_LOCK_SCHEMA = 'kaiwu.profile-lock/1';
export { PROFILE_LOCK_FILE };

/** 参与语义摘要的字段；顺序即摘要中的行顺序（computeDigest 还会按字段名排序）。 */
const SEMANTIC_FIELDS = ['id', 'templateId', 'templateRoot', 'kinds', 'includeGate', 'projectKind', 'renderMode', 'sharedFiles'] as const;

const LOCK_FIELDS: readonly string[] = ['schema', 'profiles'];
const ENTRY_FIELDS: readonly string[] = ['version', 'semanticDigest'];
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHA256 = /^[0-9a-f]{64}$/;

export interface ProfileLockEntry {
  /** 生成快照时的 Profile version。 */
  readonly version: string;
  /** 语义摘要（对 SEMANTIC_FIELDS 的确定性摘要，不是文件树摘要）。 */
  readonly semanticDigest: string;
}

export interface ProfileLock {
  readonly schema: string;
  readonly profiles: Readonly<Record<string, ProfileLockEntry>>;
}

export interface LockIssue {
  readonly id: string;
  readonly reason: string;
}

export class ProfileLockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProfileLockError';
  }
}

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = path.resolve(here, '../..');
export const DEFAULT_LOCK_PATH = path.join(defaultRepoRoot, 'platform', 'scaffold-profiles', PROFILE_LOCK_FILE);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Profile 的语义字段规范化文本：kinds 视为集合（排序后比较），布尔与字符串按 JSON 字面量。 */
function canonicalValue(field: (typeof SEMANTIC_FIELDS)[number], definition: ProfileDefinition): string {
  if (field === 'kinds') return JSON.stringify([...definition.kinds].sort());
  if (field === 'sharedFiles') return JSON.stringify([...definition.sharedFiles].sort());
  return JSON.stringify(definition[field]);
}

/** 语义摘要：复用 `copy-asset.ts` 的 computeDigest（`${relPath}\0${sha256(content)}\n` 按行排序后整体 sha256）。 */
export function computeSemanticDigest(definition: ProfileDefinition): string {
  const entries = SEMANTIC_FIELDS.map((field) => ({ relPath: field, content: canonicalValue(field, definition) }));
  return computeDigest(entries).sha256;
}

/** 解析并校验 lock 文档；格式不合法直接抛错（不做静默修补）。 */
export function parseProfileLock(text: string, file: string): ProfileLock {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new ProfileLockError(`Profile Lock 无效（${file}）：JSON 语法错误：${detail}`);
  }
  if (!isPlainObject(parsed)) throw new ProfileLockError(`Profile Lock 无效（${file}）：顶层必须是对象`);
  const doc = parsed as Record<string, unknown>;
  const unknown = Object.keys(doc).filter((key) => !LOCK_FIELDS.includes(key));
  if (unknown.length > 0) throw new ProfileLockError(`Profile Lock 无效（${file}）：存在未定义字段：${unknown.join(', ')}`);
  const schema = doc.schema;
  if (schema !== PROFILE_LOCK_SCHEMA) {
    throw new ProfileLockError(`Profile Lock 无效（${file}）：schema 必须是 ${PROFILE_LOCK_SCHEMA}，实际 ${String(schema)}`);
  }
  if (!isPlainObject(doc.profiles)) throw new ProfileLockError(`Profile Lock 无效（${file}）：profiles 必须是对象`);

  const profiles: Record<string, ProfileLockEntry> = {};
  for (const [id, entry] of Object.entries(doc.profiles)) {
    if (!KEBAB.test(id)) throw new ProfileLockError(`Profile Lock 无效（${file}）：非法 Profile id：${id}`);
    if (!isPlainObject(entry)) throw new ProfileLockError(`Profile Lock 无效（${file}）：profiles.${id} 必须是对象`);
    const extra = Object.keys(entry).filter((key) => !ENTRY_FIELDS.includes(key));
    if (extra.length > 0) throw new ProfileLockError(`Profile Lock 无效（${file}）：profiles.${id} 存在未定义字段：${extra.join(', ')}`);
    const version = entry.version;
    if (typeof version !== 'string' || !SEMVER_PATTERN.test(version)) {
      throw new ProfileLockError(`Profile Lock 无效（${file}）：profiles.${id}.version 必须是严格 SemVer（x.y.z），实际 ${String(version)}`);
    }
    const semanticDigest = entry.semanticDigest;
    if (typeof semanticDigest !== 'string' || !SHA256.test(semanticDigest)) {
      throw new ProfileLockError(`Profile Lock 无效（${file}）：profiles.${id}.semanticDigest 必须是 64 位小写十六进制`);
    }
    profiles[id] = Object.freeze({ version, semanticDigest });
  }
  return Object.freeze({ schema: PROFILE_LOCK_SCHEMA, profiles: Object.freeze(profiles) });
}

/**
 * SemVer 比较（仅严格 x.y.z，无预发布段）：a 小于 b 返回 -1，相等 0，大于 1。
 * 输入必须是已通过 `SEMVER_PATTERN` 的版本；非法输入直接抛错，避免把 01.0.0 这类写法当合法版本比较。
 *
 * 数字段用 BigInt 比较：SemVer 的段没有 `Number.MAX_SAFE_INTEGER` 上限，
 * 例如 9007199254740992 与 9007199254740993 在 Number 下相等，会把版本回退误判成「无变化」。
 */
export function compareSemver(a: string, b: string): number {
  for (const value of [a, b]) {
    if (!SEMVER_PATTERN.test(value)) throw new ProfileLockError(`非法 SemVer，拒绝比较：${value}`);
  }
  const pa = a.split('.').map((part) => BigInt(part));
  const pb = b.split('.').map((part) => BigInt(part));
  for (let index = 0; index < 3; index += 1) {
    const left = pa[index] ?? 0n;
    const right = pb[index] ?? 0n;
    if (left !== right) return left < right ? -1 : 1;
  }
  return 0;
}

/**
 * 快照门：当前 Profile 集合与 lock 逐项比对，返回全部问题（空数组 = 一致）。
 * 这里只描述事实差异，不判断是否合法——合法性由 `nextLock` 在 `--update` 时把关。
 */
export function checkProfileLock(definitions: readonly ProfileDefinition[], lock: ProfileLock): readonly LockIssue[] {
  const issues: LockIssue[] = [];
  const byId = new Map(definitions.map((definition) => [definition.id, definition]));

  for (const id of Object.keys(lock.profiles).sort()) {
    if (!byId.has(id)) {
      issues.push({ id, reason: '锁定的 Profile 已不存在（身份删除/改名必须显式 run --prune <id>，不得静默覆盖）' });
    }
  }

  for (const definition of definitions) {
    const entry = lock.profiles[definition.id];
    if (entry === undefined) {
      issues.push({ id: definition.id, reason: '新增 Profile 未纳入 Lock，运行 node platform/tools/profile-lock.ts --update' });
      continue;
    }
    const digest = computeSemanticDigest(definition);
    const order = compareSemver(definition.version, entry.version);
    if (digest === entry.semanticDigest) {
      if (order < 0) issues.push({ id: definition.id, reason: `版本回退：${entry.version} → ${definition.version}（版本只允许前进）` });
      else if (order > 0) issues.push({ id: definition.id, reason: `版本已提升 ${entry.version} → ${definition.version}，Lock 未刷新（run --update）` });
      continue;
    }
    if (order === 0) {
      issues.push({ id: definition.id, reason: `语义已变化但 version 未升级（仍为 ${definition.version}）：语义变化必须提升 version` });
    } else if (order < 0) {
      issues.push({ id: definition.id, reason: `语义已变化且 version 回退（${entry.version} → ${definition.version}）` });
    } else {
      issues.push({ id: definition.id, reason: `语义已变化，version 已升级 ${entry.version} → ${definition.version}，Lock 未刷新（run --update）` });
    }
  }
  return issues;
}

/**
 * 版本门：计算新 lock。`previous` 存在时逐条校验版本语义，任何违规都拒绝写入：
 * - 语义变化 → version 必须严格高于旧记录（同版本、回退都失败）；
 * - 版本只能前进（回退失败）；
 * - 旧 id 消失 → 必须先 `--prune`，不能在 `--update` 里被静默删除。
 */
export function nextProfileLock(definitions: readonly ProfileDefinition[], previous?: ProfileLock): ProfileLock {
  const problems: string[] = [];
  const byId = new Map(definitions.map((definition) => [definition.id, definition]));
  if (previous) {
    for (const id of Object.keys(previous.profiles).sort()) {
      if (!byId.has(id)) problems.push(`${id}：旧 Lock 中的 Profile 已不存在，身份删除/迁移须显式 run --prune ${id}`);
    }
  }
  const profiles: Record<string, ProfileLockEntry> = {};
  for (const definition of [...definitions].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    const digest = computeSemanticDigest(definition);
    const entry = previous?.profiles[definition.id];
    if (entry) {
      const order = compareSemver(definition.version, entry.version);
      if (order < 0) problems.push(`${definition.id}：版本回退 ${entry.version} → ${definition.version}，版本只允许前进`);
      if (digest !== entry.semanticDigest && order <= 0) {
        problems.push(`${definition.id}：语义已变化但 version 未提升（仍为 ${definition.version}），必须先升级 version 再 run --update`);
      }
    }
    profiles[definition.id] = Object.freeze({ version: definition.version, semanticDigest: digest });
  }
  if (problems.length > 0) {
    throw new ProfileLockError(`拒绝更新 Profile Lock（版本门未通过）：\n${problems.map((item) => `  - ${item}`).join('\n')}`);
  }
  return Object.freeze({ schema: PROFILE_LOCK_SCHEMA, profiles: Object.freeze(profiles) });
}

/** 显式删除已不存在的 Profile 的 lock 条目（身份迁移的显式动作），返回新 lock 与实际删除的 id。 */
export function pruneProfileLock(
  definitions: readonly ProfileDefinition[],
  lock: ProfileLock,
  ids: readonly string[],
): { lock: ProfileLock; removed: readonly string[] } {
  const alive = new Set(definitions.map((definition) => definition.id));
  for (const id of ids) {
    if (!(id in lock.profiles)) throw new ProfileLockError(`拒绝 prune：${id} 不在 Lock 中`);
    if (alive.has(id)) throw new ProfileLockError(`拒绝 prune：${id} 仍是有效 Profile，必须保留锁定条目`);
  }
  const removed: string[] = [];
  const profiles: Record<string, ProfileLockEntry> = {};
  for (const [id, entry] of Object.entries(lock.profiles)) {
    if (ids.includes(id)) {
      removed.push(id);
      continue;
    }
    profiles[id] = entry;
  }
  return { lock: Object.freeze({ schema: PROFILE_LOCK_SCHEMA, profiles: Object.freeze(profiles) }), removed };
}

/** 稳定序列化：profiles 按 id 排序，条目只含 version 与 semanticDigest。 */
export function serializeProfileLock(lock: ProfileLock): string {
  const profiles: Record<string, ProfileLockEntry> = {};
  for (const id of Object.keys(lock.profiles).sort()) {
    const entry = lock.profiles[id];
    if (entry) profiles[id] = entry;
  }
  return `${JSON.stringify({ schema: PROFILE_LOCK_SCHEMA, profiles }, null, 2)}\n`;
}

export function readProfileLock(file = DEFAULT_LOCK_PATH): ProfileLock {
  if (!existsSync(file)) throw new ProfileLockError(`Profile Lock 不存在：${file}（首次生成运行 --update）`);
  return parseProfileLock(readFileSync(file, 'utf8'), file);
}

function usage(): void {
  console.log(
    [
      'Profile Lock —— Scaffold Profile 语义快照与版本门禁',
      '',
      '  node platform/tools/profile-lock.ts            校验 lock 与当前 Profile 一致（默认）',
      '  node platform/tools/profile-lock.ts --check    同上',
      '  node platform/tools/profile-lock.ts --update   校验版本语义后写入新 lock（语义变化必须先升 version）',
      '  node platform/tools/profile-lock.ts --prune <id...>  显式移除已不存在的 Profile 条目',
      '',
      '公共选项：--root <dir>  以 <dir> 作为仓库根（读取 <dir>/platform/scaffold-profiles，默认当前仓库；供测试与隔离环境使用）',
    ].join('\n'),
  );
}

interface CliArgs {
  readonly command: string;
  readonly ids: readonly string[];
  /** 仓库根；undefined 表示当前仓库。测试必须传临时目录，避免碰到真实 Profile Lock。 */
  readonly root: string | undefined;
}

const ROOT_OPTION = '--root';

function parseCliArgs(argv: readonly string[]): CliArgs {
  const positional: string[] = [];
  let root: string | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === ROOT_OPTION) {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('-')) throw new ProfileLockError(`${ROOT_OPTION} 需要一个目录参数`);
      root = path.resolve(value);
      index += 1;
      continue;
    }
    if (arg !== undefined) positional.push(arg);
  }
  const [command = '', ...ids] = positional;
  return { command, ids, root };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  try {
    if (argv.includes('--help') || argv.includes('-h')) {
      usage();
    } else {
      const { command, ids, root } = parseCliArgs(argv);
      const source = root === undefined ? {} : { repoRoot: root, profilesRoot: path.join(root, 'platform', 'scaffold-profiles') };
      const lockPath = root === undefined ? DEFAULT_LOCK_PATH : path.join(root, 'platform', 'scaffold-profiles', PROFILE_LOCK_FILE);
      if (command === '--prune') {
        if (ids.length === 0) throw new ProfileLockError('--prune 需要至少一个 Profile id');
        const { lock, removed } = pruneProfileLock(loadProfileDefinitions(source), readProfileLock(lockPath), ids);
        writeFileSync(lockPath, serializeProfileLock(lock));
        console.log(`已从 Profile Lock 移除：${removed.join(', ')}`);
      } else if (command === '--update') {
        const previous = existsSync(lockPath) ? readProfileLock(lockPath) : undefined;
        const lock = nextProfileLock(loadProfileDefinitions(source), previous);
        writeFileSync(lockPath, serializeProfileLock(lock));
        console.log(`Profile Lock 已更新：${Object.keys(lock.profiles).length} 个 Profile`);
      } else if (command === '' || command === '--check') {
        const definitions = loadProfileDefinitions(source);
        const issues = checkProfileLock(definitions, readProfileLock(lockPath));
        if (issues.length > 0) {
          console.error(`✗ Profile Lock 与当前 Profile 不一致（${issues.length} 项）：`);
          for (const issue of issues) console.error(`  - ${issue.id}：${issue.reason}`);
          process.exit(1);
        }
        console.log(`Profile Lock 一致：${definitions.length} 个 Profile`);
      } else {
        usage();
        process.exit(2);
      }
    }
  } catch (error) {
    console.error(`✗ ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
