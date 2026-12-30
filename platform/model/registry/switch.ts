/**
 * TargetConfig 受控骨架切换的纯函数规划层（零 node:* / 零文件 IO / 零框架依赖）。
 *
 * 受控文件约定（唯一事实）：
 * - 受控目录前缀：`<project>/.kaiwu/generated/`，所有受控 `.ts` 文件首行带 `CONTROLLED_FILE_MARKER`；
 * - 清单文件：`<project>/.kaiwu/model-controlled-manifest.json`（`kaiwu.model-controlled/1`），
 *   记录当前 `targetConfig` 与受控文件相对路径及 sha256；
 * - 引擎只写 `CONTROLLED_DIR` 内并在本次计划输出的文件、只删上一份清单里登记且本次不再需要的文件，
 *   其余任何文件（含 `src/business/`、`src/domain/` 与未登记文件）一律不碰。
 */
import { resolveTargetConfig, validateTargetConfig } from '../../public/contracts/model-system/src/index.ts';
import type { ModelRealizationEntry, TargetConfig, TargetResolutionOptions } from '../../public/contracts/model-system/src/index.ts';
import { CONTROLLED_FILE_MARKER, skeletonRenderers } from './skeletons/index.ts';
import type { SkeletonModuleSpecifiers } from './skeletons/index.ts';

export { CONTROLLED_FILE_MARKER, skeletonRenderers };
export type { SkeletonModuleSpecifiers };

export const CONTROLLED_DIR = '.kaiwu/generated';
export const CONTROLLED_MANIFEST_REL_PATH = '.kaiwu/model-controlled-manifest.json';
export const MODEL_CONTROLLED_MANIFEST_SCHEMA = 'kaiwu.model-controlled/1';

export type SwitchFailureCode =
  | 'TARGET_CONFIG_INVALID'
  | 'REALIZATION_UNKNOWN'
  | 'REALIZATION_RESERVED'
  | 'MANIFEST_INVALID'
  | 'CONTROLLED_PATH_FORBIDDEN'
  | 'CONTROLLED_FILE_MODIFIED'
  | 'CONCURRENT_SWITCH_IN_PROGRESS'
  | 'SKELETON_RENDER_FAILED';

export interface SwitchIssue {
  readonly code: SwitchFailureCode;
  readonly message: string;
  readonly dimension?: string;
  readonly requested?: string;
}

export class TargetSwitchError extends Error {
  readonly code: SwitchFailureCode;
  readonly issues: readonly SwitchIssue[];

  constructor(code: SwitchFailureCode, issues: readonly SwitchIssue[]) {
    super(issues.map((i) => `[${i.code}] ${i.message}`).join('; ') || code);
    this.name = 'TargetSwitchError';
    this.code = code;
    this.issues = issues;
  }
}

export interface ModelControlledManifestFile {
  readonly path: string;
  readonly sha256: string;
}

export interface ModelControlledManifest {
  readonly schema: typeof MODEL_CONTROLLED_MANIFEST_SCHEMA;
  readonly targetConfig: TargetConfig;
  readonly files: readonly ModelControlledManifestFile[];
}

export interface PlannedControlledFile {
  readonly path: string;
  readonly content: string;
}

export interface TargetSwitchPlan {
  readonly targetConfig: TargetConfig;
  readonly selected: Readonly<Record<string, ModelRealizationEntry>>;
  readonly files: readonly PlannedControlledFile[];
  /** 上一份受控清单中登记、但新计划不再生成的受控文件相对路径。 */
  readonly deletePaths: readonly string[];
  readonly previousManifest: ModelControlledManifest | null;
}

export interface PlanTargetSwitchInput {
  readonly targetConfig: unknown;
  readonly catalog: readonly ModelRealizationEntry[];
  readonly previousManifest?: unknown;
  readonly protectedPaths?: readonly string[];
  readonly checkCombination?: TargetResolutionOptions['checkCombination'];
  readonly moduleSpecifiers?: SkeletonModuleSpecifiers;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pathSegments(path: string): string[] {
  return path.split('/').filter((s) => s.length > 0);
}

/**
 * 校验路径必须是 CONTROLLED_DIR 下的普通相对文件路径，且不与 protectedPaths 前缀重叠。
 * 任何越界、`..`、反斜杠、绝对路径都直接抛 `CONTROLLED_PATH_FORBIDDEN`。
 */
export function assertSafeControlledPath(path: string, protectedPaths: readonly string[] = []): void {
  const reject = (reason: string): never => {
    throw new TargetSwitchError('CONTROLLED_PATH_FORBIDDEN', [{ code: 'CONTROLLED_PATH_FORBIDDEN', message: `Unsafe controlled path "${path}": ${reason}` }]);
  };
  if (!path || path.startsWith('/') || path.includes('\\') || path.includes('\0')) reject('must be a posix relative path inside the controlled directory');
  const segs = pathSegments(path);
  if (segs.some((s) => s === '.' || s === '..')) reject('dot or parent segments are forbidden');
  if (!path.startsWith(`${CONTROLLED_DIR}/`) || segs.length < 3) reject(`must live under "${CONTROLLED_DIR}/"`);
  for (const rawPrefix of protectedPaths) {
    const prefix = rawPrefix.replace(/\\/g, '/').replace(/\/+$/, '').replace(/^\/+/, '');
    if (!prefix) continue;
    if (path === prefix || path.startsWith(`${prefix}/`)) reject(`overlaps protectedPaths entry "${rawPrefix}"`);
  }
}

/** 解析并校验磁盘读出的旧 manifest；格式非法或含越界路径时拒绝执行（0 写入）。 */
export function parseControlledManifest(input: unknown, protectedPaths: readonly string[] = []): ModelControlledManifest | null {
  if (input === undefined || input === null) return null;
  const fail = (message: string): never => {
    throw new TargetSwitchError('MANIFEST_INVALID', [{ code: 'MANIFEST_INVALID', message }]);
  };
  if (!isRecord(input) || input.schema !== MODEL_CONTROLLED_MANIFEST_SCHEMA) {
    return fail(`manifest.schema must be "${MODEL_CONTROLLED_MANIFEST_SCHEMA}"`);
  }
  if (!isRecord(input.targetConfig)) return fail('manifest.targetConfig must be an object');
  const parsedTarget = validateTargetConfig(input.targetConfig);
  if (!parsedTarget.ok) return fail(`manifest.targetConfig invalid: ${parsedTarget.errors.join('；')}`);
  if (!Array.isArray(input.files)) return fail('manifest.files must be an array');
  const seen = new Set<string>();
  const files: ModelControlledManifestFile[] = [];
  for (const item of input.files) {
    if (!isRecord(item) || typeof item.path !== 'string' || typeof item.sha256 !== 'string') {
      return fail('manifest.files items must have string path and sha256');
    }
    try {
      assertSafeControlledPath(item.path, protectedPaths);
    } catch (err) {
      return fail(`manifest contains forbidden file path: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (!/^[0-9a-f]{64}$/.test(item.sha256)) return fail(`manifest file sha256 must be 64 lowercase hex chars for "${item.path}"`);
    if (seen.has(item.path)) return fail(`manifest contains duplicate path "${item.path}"`);
    seen.add(item.path);
    files.push({ path: item.path, sha256: item.sha256 });
  }
  return {
    schema: MODEL_CONTROLLED_MANIFEST_SCHEMA,
    targetConfig: input.targetConfig as unknown as TargetConfig,
    files,
  };
}

/** 构造确定性排序的受控清单（sha256 由 Node 执行层计算后传入）。 */
export function createControlledManifest(
  targetConfig: TargetConfig,
  files: readonly ModelControlledManifestFile[],
): ModelControlledManifest {
  return {
    schema: MODEL_CONTROLLED_MANIFEST_SCHEMA,
    targetConfig,
    files: [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
  };
}

export interface AppShapeCombinationRow {
  readonly renderMode: string;
  readonly host: string;
  readonly client: string;
  readonly renderer: string;
}

/**
 * 用真实 `APP_SHAPES` 组合表构造 `checkCombination` 回调（数据由调用方注入，纯层不反向依赖 UI 包）。
 * 只校验已在 TargetConfig 中显式声明的维度子集：只要存在至少一行同时满足这些维度即合法；
 * 已声明维度互相矛盾（如 static + node-http、vue + client react）时返回非空原因字符串。
 */
export function createAppShapeCombinationChecker(shapes: readonly AppShapeCombinationRow[]): NonNullable<TargetResolutionOptions['checkCombination']> {
  return (_selected, config) => {
    const checked = [
      ['renderMode', config.renderMode],
      ['host', config.host],
      ['client', config.client],
      ['framework', config.framework],
    ].filter((pair): pair is [string, string] => typeof pair[1] === 'string');

    if (checked.length === 0) return null;
    const matches = shapes.some((row) =>
      (config.renderMode === undefined || row.renderMode === config.renderMode)
      && (config.host === undefined || row.host === config.host)
      && (config.client === undefined || row.client === config.client)
      && (config.framework === undefined || row.renderer === config.framework),
    );
    if (matches) return null;
    return `no APP_SHAPES row matches ${checked.map(([k, v]) => `${k}=${v}`).join(', ')}`;
  };
}

function defaultModuleSpecifiers(): SkeletonModuleSpecifiers {
  return { renderers: 'platform/app/renderers/index.ts', renderModes: 'platform/app/render-modes/index.ts', repoRoot: '.' };
}

/**
 * 纯内存预检与骨架规划：所有校验与文件内容渲染都在内存完成后才返回计划。
 * 任一失败抛出 `TargetSwitchError`，调用方无需任何回滚。
 */
export function planTargetSwitch(input: PlanTargetSwitchInput): TargetSwitchPlan {
  const protectedPaths = input.protectedPaths ?? [];
  const previousManifest = parseControlledManifest(input.previousManifest, protectedPaths);

  const resolution = resolveTargetConfig(
    input.targetConfig,
    input.catalog,
    input.checkCombination ? { checkCombination: input.checkCombination } : {},
  );
  if (!resolution.ok) {
    const issues: SwitchIssue[] = resolution.issues.map((i) => ({
      code: i.code,
      message: i.message,
      ...(i.dimension !== undefined ? { dimension: i.dimension } : {}),
      ...(i.requested !== undefined ? { requested: i.requested } : {}),
    }));
    const firstCode: SwitchFailureCode = resolution.issues[0]?.code ?? 'TARGET_CONFIG_INVALID';
    throw new TargetSwitchError(firstCode, issues);
  }

  const context = {
    config: resolution.config,
    selected: resolution.selected,
    imports: input.moduleSpecifiers ?? defaultModuleSpecifiers(),
  };
  const files: PlannedControlledFile[] = [];
  for (const name of Object.keys(skeletonRenderers).sort()) {
    const renderer = skeletonRenderers[name];
    if (!renderer) continue;
    let content: string;
    try {
      content = renderer(context);
    } catch (err) {
      if (err instanceof TargetSwitchError) throw err;
      throw new TargetSwitchError('SKELETON_RENDER_FAILED', [{ code: 'SKELETON_RENDER_FAILED', message: `Skeleton renderer "${name}" failed: ${err instanceof Error ? err.message : String(err)}` }]);
    }
    if (!content.startsWith(`${CONTROLLED_FILE_MARKER}\n`)) {
      throw new TargetSwitchError('SKELETON_RENDER_FAILED', [{ code: 'SKELETON_RENDER_FAILED', message: `Renderer "${name}" output lacks controlled marker on line 1` }]);
    }
    const relPath = `${CONTROLLED_DIR}/${name}.ts`;
    assertSafeControlledPath(relPath, protectedPaths);
    files.push({ path: relPath, content });
  }

  const nextPaths = new Set(files.map((f) => f.path));
  const deletePaths = (previousManifest?.files.map((f) => f.path) ?? [])
    .filter((p) => !nextPaths.has(p))
    .sort();

  return {
    targetConfig: resolution.config,
    selected: resolution.selected,
    files,
    deletePaths,
    previousManifest,
  };
}
