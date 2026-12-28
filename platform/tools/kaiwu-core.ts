/**
 * Kaiwu 最小 Tooling Core：只做项目创建/检查/上下文/能力/契约，
 * 通过注入 run 与 fs 端口隔离运行环境；CLI 只做参数解析与打印。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  copyAsset,
  checkAssets,
  diffProjectAssets,
  upgradeAsset,
  uninstallAsset,
  loadAssetManifest,
  formatDiffReport,
} from './copy-asset.ts';
import { generateUuidV7 } from '../public/contracts/project-model/src/index.ts';
import type {
  CheckReport,
  CopyAssetResult,
  DiffReport,
  UninstallOptions,
  UninstallResult,
  UpgradeResult,
} from './copy-asset.ts';
import { buildAssetCatalog, REPO_ROOT } from './asset-catalog.ts';
import type { AssetCatalog } from './asset-catalog.ts';
import { loadConfig, repoPath } from '../../tooling/workspace/workspace.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const TEMPLATE_DIR = path.join(HERE, '../../templates/standalone');
const ID_RE = /^[a-z][a-z0-9-]{1,30}$/;

export interface RunResult {
  status: number;
  stdout: string;
  stderr: string;
}

export interface RunOptions {
  cwd?: string | undefined;
  env?: Record<string, string | undefined> | undefined;
}

export type RunFn = (command: string, args: string[], options?: RunOptions) => RunResult;

export function spawnRun(command: string, args: string[], options: RunOptions = {}): RunResult {
  const result = spawnSync(command, args, { cwd: options.cwd, encoding: 'utf8', env: { ...process.env, ...(options.env ?? {}) } });
  return { status: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

function listFiles(dir: string, base: string = dir): string[] {
  const out: string[] = [];
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, item.name);
    if (item.isDirectory()) out.push(...listFiles(abs, base));
    else if (item.isFile()) out.push(path.relative(base, abs).split(path.sep).join('/'));
  }
  return out.sort();
}

function readJson<T = Record<string, unknown>>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

export interface CreateProjectInput {
  id?: string | undefined;
  title?: string | undefined;
  description?: string | undefined;
  root?: string | undefined;
}

export interface CreatedProject {
  id: string;
  title: string;
  description: string;
  dir: string;
  files: string[];
}

export interface ProjectRunResult extends RunResult {
  dir: string;
}

export interface ContractsResult {
  dir: string;
  ok: boolean;
  problems: string[];
  files?: string[];
}

export interface CoreOptions {
  repoRoot?: string | undefined;
  run?: RunFn | undefined;
  nodeBin?: string | undefined;
}

export function createKaiwuCore(options: CoreOptions = {}) {
  const repoRoot = path.resolve(options.repoRoot ?? REPO_ROOT);
  const run: RunFn = options.run ?? spawnRun;
  const nodeBin = options.nodeBin ?? process.execPath;
  const templates = path.join(repoRoot, 'templates/standalone');
  const manifestPath = path.join(repoRoot, 'platform/governance/standards/资产版本清单.json');

  const workspaceConfigPath = (): string =>
    process.env.KAIWU_WORKSPACE_CONFIG || path.join(repoRoot, 'tooling/workspace/workspace.config.json');

  /** 已登记独立项目仓库（tooling/workspace 工作区配置，kind=product）；平台仓库内不存放项目源码。 */
  function workspaceProjects(): Array<{ id: string; dir: string }> {
    const configPath = workspaceConfigPath();
    if (!fs.existsSync(configPath)) return [];
    try {
      const { cfg } = loadConfig(configPath);
      return cfg.repositories
        .filter((repo) => repo.kind === 'product')
        .map((repo) => ({ id: repo.id, dir: repoPath(configPath, repo) }));
    } catch {
      return [];
    }
  }

  function resolveProject(project?: string): string {
    if (!project) throw new Error('缺少项目路径或 id');
    // 先按当前工作目录解析（用户传 ./projects/app 的直觉），再退回仓库根（历史用法）。
    const candidates = [path.resolve(project), path.resolve(repoRoot, project)];
    const byPath = candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) ?? null;
    const registered = workspaceProjects().find((p) => p.id === project || path.basename(p.dir) === project);
    const dir = byPath ?? (registered && fs.existsSync(registered.dir) ? registered.dir : null);
    if (!dir) {
      throw new Error(`项目不存在或未登记：${project}（项目已独立成库：传入项目目录，或先 node tooling/workspace/workspace.ts add <id> <path> --kind product 登记）`);
    }
    return dir;
  }

  function assertTemplateReady(dir: string = templates): void {
    if (!fs.existsSync(dir)) throw new Error(`模板目录不存在：${dir}`);
    if (!fs.existsSync(path.join(dir, 'check.ts'))) throw new Error('模板缺少 check.ts');
  }

  function createProject({ id, title, description = '', root }: CreateProjectInput = {}): CreatedProject {
    const projectId = String(id ?? '');
    if (!ID_RE.test(projectId)) throw new Error(`项目 id 不合规：${JSON.stringify(id)}（小写英文开头，2-31 位，允许数字和连字符）`);
    if (!root) throw new Error('必须指定平台仓库之外的输出目录（--out <path>）；独立产品生成请用 node kaiwu.ts product create --out <path>');
    const cleanTitle = String(title ?? '').trim() || projectId;
    const outRoot = path.resolve(root);
    const target = path.join(outRoot, projectId);
    const relToRepo = path.relative(repoRoot, target);
    if (relToRepo && !relToRepo.startsWith('..') && !path.isAbsolute(relToRepo)) {
      throw new Error(`输出目录必须在 Kaiwu 平台仓库之外：${target}`);
    }
    if (fs.existsSync(target)) throw new Error(`项目目录已存在，拒绝覆盖：${target}`);
    assertTemplateReady(templates);
    // 能力副本由权威资产源通过 copyAsset 安装，模板副本仅作只读参考，避免重复写入触发已存在冲突
    const files = listFiles(templates).filter((f) => !f.startsWith('assets/project-gate/') && !f.startsWith('assets/ai-dev-control-plane/'));
    const source = path.join(repoRoot, 'platform/public/test-suites/project-gate');
    const gateVersion = (JSON.parse(fs.readFileSync(path.join(source, 'version.json'), 'utf8')) as { version: string }).version;
    const controlPlaneSource = path.join(repoRoot, 'platform/public/ai-engineering/ai-dev-control-plane');
    const controlPlaneVersion = (JSON.parse(fs.readFileSync(path.join(controlPlaneSource, 'version.json'), 'utf8')) as { version: string }).version;
    // S03 单轨声明：模板持有 kaiwu.project.json，projectId 为 UUIDv7 身份，由生成器一次性分配
    const declaredId = generateUuidV7();
    fs.mkdirSync(target, { recursive: true });
    for (const rel of files) {
      const raw = fs.readFileSync(path.join(templates, rel), 'utf8');
      const replaced = raw
        .replaceAll('{{projectId}}', declaredId)
        .replaceAll('{{id}}', projectId)
        .replaceAll('{{title}}', cleanTitle)
        .replaceAll('{{kind}}', 'node-service')
        .replaceAll('{{projectGateVersion}}', gateVersion)
        .replaceAll('{{aiDevControlPlaneVersion}}', controlPlaneVersion);
      const outRel = rel.endsWith('.tpl') ? rel.slice(0, -4) : rel;
      const abs = path.join(target, outRel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, replaced);
    }
    copyAsset(source, { project: target, as: 'project-gate', projectSide: 'frontend', manifest: loadAssetManifest(manifestPath), sourceRoot: repoRoot });
    copyAsset(controlPlaneSource, { project: target, as: 'ai-dev-control-plane', projectSide: 'frontend', manifest: loadAssetManifest(manifestPath), sourceRoot: repoRoot });
    const registryTemplate = fs.readFileSync(path.join(controlPlaneSource, 'registry.template.json'), 'utf8')
      .replaceAll('{{projectId}}', declaredId)
      .replaceAll('{{id}}', projectId)
      .replaceAll('{{title}}', cleanTitle.replaceAll('"', '\\"'));
    fs.writeFileSync(path.join(target, 'authority-registry.json'), registryTemplate);
    return {
      id: projectId,
      title: cleanTitle,
      description,
      dir: target,
      files: [
        ...files.map((f) => (f.endsWith('.tpl') ? f.slice(0, -4) : f)),
        'assets/project-gate/.provenance.json',
        'assets/ai-dev-control-plane/.provenance.json',
        'authority-registry.json',
      ],
    };
  }

  function buildProject(project?: string): ProjectRunResult {
    const dir = resolveProject(project);
    return { dir, ...run(nodeBin, ['build.ts'], { cwd: dir }) };
  }

  function checkProject(project?: string): ProjectRunResult {
    const dir = resolveProject(project);
    return { dir, ...run(nodeBin, ['check.ts'], { cwd: dir }) };
  }

  function testProject(project?: string, extra: string[] = []): ProjectRunResult {
    const dir = resolveProject(project);
    const testsDir = path.join(dir, 'tests');
    const files = fs.existsSync(testsDir)
      ? fs.readdirSync(testsDir).filter((name) => name.endsWith('.test.ts')).sort().map((name) => `tests/${name}`)
      : [];
    if (!files.length && !extra.length) throw new Error(`项目没有测试文件：${project}`);
    return { dir, ...run(nodeBin, ['--disable-warning=ExperimentalWarning', '--test', ...files, ...extra], { cwd: dir }) };
  }

  function getContext(project?: string): string {
    const dir = resolveProject(project);
    const agents = fs.existsSync(path.join(dir, 'AGENTS.md')) ? fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8') : '';
    const pkg = readJson<{ name?: string }>(path.join(dir, 'package.json'));
    type ContextConfig = { consumerSide?: string; consumerSides?: string[]; projectContext?: string };
    const declaration = readJson<{ metadata?: Record<string, unknown> }>(path.join(dir, 'kaiwu.project.json'));
    const productMeta = (declaration?.metadata?.['kaiwu.product'] ?? undefined) as ContextConfig | undefined;
    const config: ContextConfig | null = productMeta
      ?? readJson<ContextConfig>(path.join(dir, 'project.config.json'));
    const contractsDir = path.join(dir, 'contracts');
    const contracts = fs.existsSync(contractsDir) ? fs.readdirSync(contractsDir).sort() : [];
    const assetsDir = path.join(dir, 'assets');
    const assets = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir).filter((n) => !n.startsWith('.')).sort() : [];
    const sides = Array.isArray(config?.consumerSides) && config.consumerSides.length
      ? config.consumerSides.join('+')
      : (config?.consumerSide ?? '未声明');
    const contextRel = typeof config?.projectContext === 'string' && config.projectContext.trim() ? config.projectContext : 'project-context.json';
    const contextAbs = path.join(dir, contextRel);
    let contextLines: string[] = [];
    if (fs.existsSync(contextAbs)) {
      try {
        const ctx = readJson<{ intent?: string; entries?: Array<{ kind?: string; status?: string; statement?: string }>; acceptance?: Array<{ status?: string }>; evidence?: Array<{ result?: string }> }>(contextAbs);
        if (!ctx) throw new Error('项目上下文为空');
        const kinds = new Map<string, number>();
        for (const entry of ctx.entries ?? []) kinds.set(entry.kind ?? 'unknown', (kinds.get(entry.kind ?? 'unknown') ?? 0) + 1);
        contextLines = [
          `- 项目上下文：${contextRel}`,
          `- 项目意图：${ctx.intent ?? '未声明'}`,
          `- 上下文条目：${[...kinds.entries()].map(([k, v]) => `${k}=${v}`).join(' ') || '无'}`,
          `- 待验收：${(ctx.acceptance ?? []).filter((a) => a.status === 'pending').length}；未运行证据：${(ctx.evidence ?? []).filter((e) => e.result === 'not-run').length}`,
        ];
      } catch {
        contextLines = [`- 项目上下文：${contextRel}（JSON 无法解析）`];
      }
    }
    return [
      `# 项目上下文 · ${pkg?.name ?? path.basename(dir)}`,
      '',
      `- 路径：${path.relative(repoRoot, dir) || dir}`,
      `- 消费侧：${sides}`,
      `- 能力包：${assets.join('、') || '无'}`,
      `- 契约文件：${contracts.join('、') || '无'}`,
      ...contextLines,
      '',
      '## 项目入口（AGENTS.md）',
      '',
      agents.trim() || '（缺失 AGENTS.md；请先补齐后再让 AI 开发）',
      '',
      '## 最小验证命令',
      '',
      '```bash',
      'node build.ts',
      'node check.ts',
      'node --test tests/*.test.ts',
      '```',
    ].join('\n');
  }

  function listCapabilities(): AssetCatalog {
    return buildAssetCatalog({ repoRoot });
  }

  function capabilityStatus(project?: string): { dir: string } & CheckReport {
    const dir = resolveProject(project);
    const manifest = loadAssetManifest(manifestPath);
    return { dir, ...checkAssets(dir, { manifest }) };
  }

  /** 平台发布版本：优先取 platform/releases/manifest.json，未发版时退回根 package.json 版本。 */
  function platformVersion(): string {
    const release = readJson<{ version?: unknown }>(path.join(repoRoot, 'platform/releases/manifest.json'));
    if (release && typeof release.version === 'string') return release.version;
    const pkg = readJson<{ version?: unknown }>(path.join(repoRoot, 'package.json'));
    return pkg && typeof pkg.version === 'string' ? pkg.version : 'unknown';
  }

  function diffCapability(project?: string, asset?: string): DiffReport[] {
    const dir = resolveProject(project);
    return diffProjectAssets(dir, asset, { sourceRoot: repoRoot });
  }

  function addCapability(project?: string, source?: string): { dir: string } & CopyAssetResult {
    const dir = resolveProject(project);
    if (!source) throw new Error('缺少资产源路径');
    const sourceAbs = path.resolve(repoRoot, source);
    const manifest = loadAssetManifest(manifestPath);
    const result = copyAsset(sourceAbs, { project: dir, manifest, sourceRoot: repoRoot, platformVersion: platformVersion() });
    return { dir, ...result };
  }

  function upgradeCapability(project?: string, asset?: string, { apply = false }: { apply?: boolean | undefined } = {}): UpgradeResult {
    const dir = resolveProject(project);
    if (!asset) throw new Error('缺少资产名');
    const manifest = loadAssetManifest(manifestPath);
    return upgradeAsset(dir, asset, { apply, manifest, sourceRoot: repoRoot });
  }

  function checkContracts(project?: string): ContractsResult {
    const dir = resolveProject(project);
    const contractsDir = path.join(dir, 'contracts');
    const problems: string[] = [];
    if (!fs.existsSync(contractsDir)) return { dir, ok: false, problems: ['缺少 contracts/ 目录'] };
    const files = fs.readdirSync(contractsDir).filter((f) => fs.statSync(path.join(contractsDir, f)).isFile());
    for (const file of files) {
      if (file.endsWith('.json')) {
        if (!readJson(path.join(contractsDir, file))) problems.push(`JSON 解析失败：contracts/${file}`);
      }
    }
    const types = path.join(contractsDir, 'types.d.ts');
    if (!fs.existsSync(types)) problems.push('缺少 contracts/types.d.ts');
    return { dir, ok: problems.length === 0, problems, files: files.sort() };
  }

  return {
    repoRoot,
    platformVersion,
    createProject,
    buildProject,
    checkProject,
    testProject,
    getContext,
    listCapabilities,
    capabilityStatus,
    diffCapability,
    addCapability,
    upgradeCapability,
    uninstallCapability(project?: string, asset?: string, options: UninstallOptions = {}): UninstallResult {
      const dir = resolveProject(project);
      if (!asset) throw new Error('缺少资产名');
      return uninstallAsset(dir, asset, { sourceRoot: repoRoot, ...options });
    },
    checkContracts,
  };
}

/**
 * capability 子命令的单一实现：仓库内 dev CLI（`node kaiwu.ts`）与 npm 发布包（`kaiwu`）共用。
 * 只有参数分派与打印在这里，资产语义仍在 copy-asset.ts。
 */
export function runCapabilityCommand(core: ReturnType<typeof createKaiwuCore>, rest: string[]): number {
  const sub = rest[0];
  if (sub === 'list') {
    const catalog = core.listCapabilities();
    if (rest.includes('--json')) {
      console.log(JSON.stringify(catalog, null, 2));
      return catalog.summary.issues.length ? 1 : 0;
    }
    for (const entry of catalog.entries) {
      console.log(`${entry.asset.padEnd(18)} ${String(entry.version).padEnd(8)} ${String(entry.side ?? '').padEnd(9)} ${String(entry.kind ?? '').padEnd(14)} ${entry.summary}`);
    }
    console.log(`共 ${catalog.summary.total} 项；安装副本 ${catalog.summary.installedCopies} 个；问题 ${catalog.summary.issues.length} 条；平台版本 ${core.platformVersion()}`);
    return catalog.summary.issues.length ? 1 : 0;
  }
  if (sub === 'status') {
    const result = core.capabilityStatus(rest[1]);
    for (const entry of result.entries) console.log(`[${entry.status}] ${entry.asset} version=${entry.version} source=${entry.source}`);
    for (const violation of result.violations) console.log(`[违规] ${violation.path}：${violation.reason}`);
    console.log(`平台版本 ${core.platformVersion()}`);
    return result.violations.length ? 1 : 0;
  }
  if (sub === 'diff') {
    const reports = core.diffCapability(rest[1], rest[2]);
    console.log(formatDiffReport(reports));
    return reports.some((r) => r.error) ? 1 : 0;
  }
  if (sub === 'add') {
    const result = core.addCapability(rest[1], rest[2]);
    console.log(`[kaiwu capability add] ${result.provenance.source} → ${result.target}（version=${result.provenance.version}，平台版本=${result.provenance.platformVersion ?? 'unknown'}）`);
    return 0;
  }
  if (sub === 'upgrade') {
    const result = core.upgradeCapability(rest[1], rest[2], { apply: rest.includes('--apply') });
    console.log(formatDiffReport([{ asset: result.asset, source: result.source, version: result.provenance?.version, diff: result.diff }]));
    console.log(result.applied ? `[kaiwu capability upgrade] 已同步 assets/${result.asset}` : '[kaiwu capability upgrade] 仅差异审查，确认后追加 --apply');
    return 0;
  }
  if (sub === 'uninstall') {
    const preview = core.uninstallCapability(rest[1], rest[2], { apply: false });
    const r = rest.includes('--apply') && !preview.blocked
      ? core.uninstallCapability(rest[1], rest[2], { apply: true, expectedScanDigest: preview.scanDigest })
      : preview;
    console.log(`[kaiwu capability uninstall] ${r.asset} version=${r.version} source=${r.source} sha256=${r.sha256}`);
    if (r.blocked) console.error(`  拒绝卸载：${r.reason}；引用：${r.references.map((x) => `${x.file}:${x.line}`).join('、')}；unknown：${r.unknowns.length}`);
    else if (r.applied) console.log(`  已删除 assets/${r.asset}；剩余副本门禁违规 ${r.remainingViolations!.length} 条`);
    else console.log(`  ${r.reason}；文件数 ${r.files}，扫描 ${r.scannedFiles.length} 文件，消费侧引用 ${r.references.length} 处`);
    return r.blocked ? 1 : 0;
  }
  throw new Error('未知 capability 子命令；运行 kaiwu --help');
}
