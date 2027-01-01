/**
 * Profile registry：Profile 的唯一事实源是 `platform/scaffold-profiles/<id>/profile.json`。
 *
 * 本模块只做三件事：发现目录、解析 JSON、按封闭定义校验并解析成运行时对象。
 * 这里不定义任何 Profile 内容——新增/修改 Profile 只改 JSON，不改代码。
 *
 * 发现方式就是目录本身（扫描 `platform/scaffold-profiles` 下的每个子目录），不维护第二份索引清单。
 */
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROFILE_SCHEMA = 'kaiwu.profile/2';

/** S03 `kaiwu.project/1` 允许的项目 kind 枚举。 */
export const PROJECT_KINDS = ['application', 'service', 'library', 'cli', 'other'] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];

/** 封闭字段集：出现未知字段即拒绝，避免 Profile 悄悄长出第二套语义。 */
/** 渲染时机：Profile 用它声明生成物的首屏策略；页面不写死。 */
export const PROFILE_RENDER_MODES = ['static', 'ssr', 'csr'] as const;
export type ProfileRenderMode = (typeof PROFILE_RENDER_MODES)[number];

/** 缺省渲染时机按 Profile id 给出：静态站构建期出页，浏览器应用首屏交客户端，其余服务端渲染。 */
const RENDER_MODE_DEFAULTS: Readonly<Record<string, ProfileRenderMode>> = {
  'static-site': 'static',
  'browser-web-app': 'csr',
};

const PROFILE_FIELDS: readonly string[] = [
  'schema',
  'id',
  'version',
  'templateId',
  'templateVersion',
  'templateRoot',
  'kinds',
  'includeGate',
  'projectKind',
  'renderMode',
  'sharedFiles',
];

/** 可选字段：出现则校验取值，不出现按 id 缺省补齐。 */
const PROFILE_OPTIONAL_FIELDS: readonly string[] = ['renderMode', 'sharedFiles'];

const PROFILE_FILE = 'profile.json';
const PROFILE_README = 'README.md';
/** 与 Profile 同目录的语义快照（由 `profile-lock.ts` 维护）；根目录准入必须放行它。 */
export const PROFILE_LOCK_FILE = 'profile.lock.json';
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** 严格 SemVer 核心段（无预发布/构建后缀）：拒绝前导零，01.0.0 / 1.01.0 / 1.0.01 全部非法。 */
export const SEMVER_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

export interface ProfileDefinition {
  /** Profile 身份，必须等于其所在目录名。 */
  readonly id: string;
  /**
   * Scaffold Profile 自身语义版本（SemVer）。
   * 语义字段（id/templateId/templateRoot/kinds/includeGate/projectKind）变化必须升级它；
   * 纯模板内容变化只升 templateVersion，不升它。门禁见 `profile-lock.ts`。
   */
  readonly version: string;
  /** 模板身份（写进生成物的 templateProvenance.templateId）。 */
  readonly templateId: string;
  readonly templateVersion: string;
  /** 相对仓库根的真实路径，始终用 `/` 分隔。 */
  readonly templateRoot: string;
  /** --kind 取值集合；同一个 kind 全库只允许一个 Profile 声明。 */
  readonly kinds: readonly string[];
  readonly includeGate: boolean;
  readonly projectKind: ProjectKind;
  /** 生成物的渲染时机；未声明时按 Profile id 缺省补齐（见 RENDER_MODE_DEFAULTS）。 */
  readonly renderMode: ProfileRenderMode;
  /** 从 `templates/shared/<文件名>` 并入本 Profile 产物的共享入口（如 check.ts、serve.ts），单一来源。 */
  readonly sharedFiles: readonly string[];
}

/** 校验失败：message 已包含可定位的文件与原因。 */
export class ProfileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProfileError';
  }
}

export interface ProfileSource {
  /** 绝对路径，默认 `<repo>/platform/scaffold-profiles`。 */
  readonly profilesRoot?: string;
  /** 绝对路径，默认从本文件位置上溯两级。 */
  readonly repoRoot?: string;
}

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultRepoRoot = path.resolve(here, '../..');
const defaultProfilesRoot = path.join(defaultRepoRoot, 'platform', 'scaffold-profiles');

function fail(file: string, reason: string): never {
  throw new ProfileError(`Profile 定义无效（${file}）：${reason}`);
}

function requireString(doc: Record<string, unknown>, key: string, file: string): string {
  const value = doc[key];
  if (typeof value !== 'string' || value.trim() === '') fail(file, `字段 ${key} 必须是非空字符串`);
  return value;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 解析并校验单个 profile.json 文档；`dirName` 用于强制 id 与目录身份一致。 */
export function parseProfileDocument(text: string, file: string, dirName: string): ProfileDefinition {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    fail(file, `JSON 语法错误：${detail}`);
  }
  if (!isPlainObject(parsed)) fail(file, '顶层必须是对象');
  const doc = parsed as Record<string, unknown>;

  const unknown = Object.keys(doc).filter((key) => !PROFILE_FIELDS.includes(key));
  if (unknown.length > 0) fail(file, `存在未定义字段：${unknown.join(', ')}`);
  for (const key of PROFILE_FIELDS) {
    if (PROFILE_OPTIONAL_FIELDS.includes(key)) continue;
    if (!(key in doc)) fail(file, `缺少字段：${key}`);
  }

  const schema = requireString(doc, 'schema', file);
  if (schema !== PROFILE_SCHEMA) fail(file, `schema 必须是 ${PROFILE_SCHEMA}，实际 ${schema}`);

  const id = requireString(doc, 'id', file);
  if (!KEBAB.test(id)) fail(file, `id 必须是 kebab-case，实际 ${id}`);
  if (id !== dirName) fail(file, `id(${id}) 必须与目录名(${dirName})一致`);

  const version = requireString(doc, 'version', file);
  if (!SEMVER_PATTERN.test(version)) fail(file, `version 必须是严格 SemVer（x.y.z，不接受前导零），实际 ${version}`);

  const templateId = requireString(doc, 'templateId', file);
  const templateVersion = requireString(doc, 'templateVersion', file);
  if (!SEMVER_PATTERN.test(templateVersion)) fail(file, `templateVersion 必须是严格 SemVer（x.y.z，不接受前导零），实际 ${templateVersion}`);

  const templateRoot = requireString(doc, 'templateRoot', file);
  if (path.isAbsolute(templateRoot) || templateRoot.includes('\\')) {
    fail(file, 'templateRoot 必须是仓库内相对路径且使用 / 分隔');
  }

  const rawKinds = doc.kinds;
  if (!Array.isArray(rawKinds) || rawKinds.length === 0) fail(file, 'kinds 必须是非空数组');
  const kinds = rawKinds.map((kind) => {
    if (typeof kind !== 'string' || !KEBAB.test(kind)) fail(file, `kinds 元素必须是 kebab-case 字符串，实际 ${String(kind)}`);
    return kind;
  });
  if (new Set(kinds).size !== kinds.length) fail(file, 'kinds 不可重复');

  const includeGate = doc.includeGate;
  if (typeof includeGate !== 'boolean') fail(file, 'includeGate 必须是布尔值');

  const projectKind = requireString(doc, 'projectKind', file);
  if (!(PROJECT_KINDS as readonly string[]).includes(projectKind)) {
    fail(file, `projectKind 必须是 ${PROJECT_KINDS.join(' / ')} 之一，实际 ${projectKind}`);
  }

  const declaredMode = doc['renderMode'];
  if (declaredMode !== undefined && (typeof declaredMode !== 'string' || !(PROFILE_RENDER_MODES as readonly string[]).includes(declaredMode))) {
    fail(file, `renderMode 必须是 ${PROFILE_RENDER_MODES.join(' / ')} 之一，实际 ${String(declaredMode)}`);
  }
  const renderMode: ProfileRenderMode = (declaredMode as ProfileRenderMode | undefined) ?? RENDER_MODE_DEFAULTS[id] ?? 'ssr';

  const rawShared = doc['sharedFiles'];
  if (rawShared !== undefined && !Array.isArray(rawShared)) fail(file, 'sharedFiles 必须是字符串数组');
  // 共享入口是 `templates/shared` 下的相对路径：根目录脚本写 `check.ts`，
  // 构建支撑这类非产品入口放子目录写 `scripts/build-support.ts`，落位即产品内相对路径。
  const sharedFiles = (Array.isArray(rawShared) ? rawShared : []).map((name) => {
    const normalized = typeof name === 'string' ? name.split('\\').join('/') : '';
    const segments = normalized.split('/');
    if (
      normalized === ''
      || path.posix.isAbsolute(normalized)
      || segments.some((segment) => segment === '' || segment === '.' || segment === '..')
      || !/\.[cm]?[jt]s$/.test(normalized)
    ) {
      fail(file, `sharedFiles 元素必须是 templates/shared 下的相对 .ts 路径，实际 ${String(name)}`);
    }
    return normalized;
  });
  if (new Set(sharedFiles).size !== sharedFiles.length) fail(file, 'sharedFiles 不可重复');

  return Object.freeze({
    id,
    version,
    templateId,
    templateVersion,
    templateRoot,
    kinds: Object.freeze(kinds) as readonly string[],
    includeGate,
    projectKind: projectKind as ProjectKind,
    renderMode,
    sharedFiles: Object.freeze(sharedFiles) as readonly string[],
  });
}

function isInside(parent: string, candidate: string): boolean {
  const relative = path.relative(parent, candidate);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

/** 扫描目录加载全部 Profile，按 id 排序返回。模板引用必须真实存在。 */
export function loadProfileDefinitions(options: ProfileSource = {}): readonly ProfileDefinition[] {
  const repoRoot = options.repoRoot ?? defaultRepoRoot;
  const profilesRoot = options.profilesRoot ?? defaultProfilesRoot;
  if (!existsSync(profilesRoot)) throw new ProfileError(`Profile 目录不存在：${profilesRoot}`);
  const entries = readdirSync(profilesRoot, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const definitions: ProfileDefinition[] = [];
  const kindOwner = new Map<string, string>();
  for (const entry of entries) {
    if (!entry.isDirectory()) {
      if (entry.name.startsWith('.')) continue;
      if (entry.name === PROFILE_README) continue;
      if (entry.name === PROFILE_LOCK_FILE) continue;
      throw new ProfileError(`Profile 根目录只允许子目录、${PROFILE_README} 与 ${PROFILE_LOCK_FILE}，发现其他条目：${entry.name}`);
    }
    const file = path.join(profilesRoot, entry.name, PROFILE_FILE);
    if (!existsSync(file)) throw new ProfileError(`Profile 目录缺少 ${PROFILE_FILE}：${path.join(profilesRoot, entry.name)}`);
    const definition = parseProfileDocument(readFileSync(file, 'utf8'), file, entry.name);
    if (definitions.some((existing) => existing.id === definition.id)) {
      throw new ProfileError(`Profile id 重复：${definition.id}（${file}）`);
    }
    for (const kind of definition.kinds) {
      const owner = kindOwner.get(kind);
      if (owner !== undefined) throw new ProfileError(`kind 重复声明：${kind} 已被 Profile ${owner} 占用（${file}）`);
      kindOwner.set(kind, definition.id);
    }
    const templateDir = path.resolve(repoRoot, definition.templateRoot);
    if (!isInside(repoRoot, templateDir)) fail(file, `templateRoot 越出仓库根：${definition.templateRoot}`);
    if (!existsSync(templateDir) || !lstatSync(templateDir).isDirectory()) fail(file, `templateRoot 指向的模板目录不存在：${definition.templateRoot}`);
    if (!existsSync(path.join(templateDir, 'kaiwu.project.json.tpl'))) fail(file, `模板目录缺少 kaiwu.project.json.tpl：${definition.templateRoot}`);
    definitions.push(definition);
  }
  if (definitions.length === 0) throw new ProfileError(`Profile 目录为空：${profilesRoot}`);
  return Object.freeze(definitions);
}

/** 生成器运行时视图：`root` 是解析后的绝对路径。 */
export interface TemplateProfile {
  readonly root: string;
  readonly renderMode: ProfileRenderMode;
  readonly templateId: string;
  readonly templateVersion: string;
  readonly kinds: readonly string[];
  readonly includeGate: boolean;
  readonly projectKind: ProjectKind;
  /** 从 `templates/shared/` 并入本 Profile 产物的共享入口文件名。 */
  readonly sharedFiles: readonly string[];
}

export interface ProfileRegistry {
  readonly definitions: readonly ProfileDefinition[];
  readonly profiles: Readonly<Record<string, TemplateProfile>>;
  readonly kindToProfile: Readonly<Record<string, string>>;
}

function buildRegistry(definitions: readonly ProfileDefinition[], repoRoot: string): ProfileRegistry {
  const profiles: Record<string, TemplateProfile> = {};
  const kindToProfile: Record<string, string> = {};
  for (const definition of definitions) {
    profiles[definition.id] = Object.freeze({
      root: path.resolve(repoRoot, definition.templateRoot),
      templateId: definition.templateId,
      templateVersion: definition.templateVersion,
      kinds: definition.kinds,
      includeGate: definition.includeGate,
      projectKind: definition.projectKind,
      renderMode: definition.renderMode,
      sharedFiles: definition.sharedFiles,
    });
    for (const kind of definition.kinds) kindToProfile[kind] = definition.id;
  }
  return Object.freeze({ definitions, profiles: Object.freeze(profiles), kindToProfile: Object.freeze(kindToProfile) });
}

let cachedDefault: ProfileRegistry | undefined;

/** 默认路径的注册表按进程缓存一次；显式注入来源时每次重新加载（便于测试与未来独立分发）。 */
export function profileRegistry(options: ProfileSource = {}): ProfileRegistry {
  const injected = options.profilesRoot !== undefined || options.repoRoot !== undefined;
  if (!injected) {
    cachedDefault ??= buildRegistry(loadProfileDefinitions(), defaultRepoRoot);
    return cachedDefault;
  }
  const repoRoot = options.repoRoot ?? defaultRepoRoot;
  return buildRegistry(loadProfileDefinitions(options), repoRoot);
}

export function resolveProfileByKind(kind: string, options: ProfileSource = {}): TemplateProfile {
  const registry = profileRegistry(options);
  const id = registry.kindToProfile[kind];
  const profile = id === undefined ? undefined : registry.profiles[id];
  if (!profile) throw new ProfileError(`未找到模板 profile：${kind}`);
  return profile;
}

export function profileKinds(options: ProfileSource = {}): readonly string[] {
  return Object.keys(profileRegistry(options).kindToProfile).sort();
}
