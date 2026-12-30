/**
 * 平台依赖重装（按需运行）：产品仓库只提交 `kaiwu.deps.lock.json`，`deps/` 不进版本库；
 * 换机器或清空依赖后用本命令按锁文件重装，路径与摘要与原先一致。
 *
 * 用法：node kaiwu.ts deps install <项目目录>
 */
import { rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installDependency, listDependencies, verifyDependencies } from './platform-deps.ts';
import { buildRuntimeBundle } from './runtime-bundle.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** 工具依赖的平台源目录：门禁与控制面都以 platform/public 下的真源为准，模板里不留副本。 */
function toolingSource(toolingId: string): string {
  const sources: Record<string, string> = {
    'project-gate': path.join(repoRoot, 'platform', 'public', 'test-suites', 'project-gate'),
    'ai-dev-control-plane': path.join(repoRoot, 'platform', 'public', 'ai-engineering', 'ai-dev-control-plane'),
  };
  const hit = sources[toolingId];
  if (hit === undefined) throw new Error(`找不到工具 ${toolingId} 的平台源目录`);
  return hit;
}

/** 契约依赖的源目录：按平台公开契约目录定位，支持无 manifest 的基础契约（如 shared）。 */
function contractSource(contractId: string): string {
  const dir = path.join(repoRoot, 'platform', 'public', 'contracts', contractId);
  if (!existsSync(path.join(dir, 'src'))) throw new Error(`契约 ${contractId} 的平台源目录不存在`);
  return dir;
}

/** 资产依赖的源目录：以能力资产目录的登记来源为唯一依据，不按目录名猜。 */
function assetSource(assetId: string): string {
  const catalog = JSON.parse(
    readFileSync(path.join(repoRoot, 'platform', 'governance', 'standards', '能力资产目录.json'), 'utf8'),
  ) as { entries: Array<{ asset: string; source: string }> };
  const entry = catalog.entries.find((item) => item.asset === assetId);
  if (entry === undefined) throw new Error(`能力资产目录未登记 ${assetId}，无法按锁文件重装`);
  const dir = path.join(repoRoot, entry.source);
  if (!existsSync(dir)) throw new Error(`资产 ${assetId} 的登记来源不存在：${entry.source}`);
  return dir;
}

async function main(): Promise<number> {
  const projectDir = path.resolve(process.argv[2] ?? process.cwd());
  const dependencies = listDependencies(projectDir);
  if (dependencies.length === 0) {
    console.log(`[deps install] ${projectDir} 没有平台依赖声明，无需重装。`);
    return 0;
  }
  const staging = path.join(os.tmpdir(), `kw-deps-${process.pid}-${Date.now()}`);
  try {
    buildRuntimeBundle({ out: staging, repoRoot });
    for (const dependency of dependencies) {
      const sourceDir = dependency.kind === 'app-runtime'
        ? staging
        : dependency.kind === 'tooling'
          ? toolingSource(dependency.name)
          : dependency.kind === 'contracts'
            ? contractSource(dependency.name)
            : assetSource(dependency.name);
      installDependency({
        projectDir,
        name: dependency.name,
        kind: dependency.kind,
        version: dependency.version,
        sourceDir,
      });
      console.log(`  · ${dependency.kind}/${dependency.name}@${dependency.version}`);
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  const verified = verifyDependencies(projectDir);
  if (!verified.ok) {
    for (const problem of verified.problems) console.log(`  - ${problem}`);
    return 1;
  }
  console.log(`[deps install] 已按锁文件重装 ${dependencies.length} 个平台依赖，校验通过。`);
  return 0;
}

process.exitCode = await main();
