#!/usr/bin/env node
/**
 * 外壳资产诊断报告：一条命令说清「哪些组合有问题、属于哪一类、该谁修、依据是什么」。
 *
 * 按需运行，不是门禁：不进 npm scripts、不进 CI。判定全部在 `partition/src/diagnosis.ts`，
 * 本文件只做四件事——加载、调用、分组渲染、给退出码。不要在这里加任何业务判断。
 *
 * 加载复用 `platform/app/shell.ts` 的 `shellFormIds` / `loadShellLayout`。加载层用 `failure` 标明断在哪一步：
 * `read` / `parse` / `algorithm` / `adapter` 还没读到声明就断了 → `loader-failure`（归加载层）；
 * 只有 `declaration` 是读到之后校验不通过或目录与声明 id 不符 → `schema-invalid`（归资产）。
 * 加载层没标 `failure` 时按 `declaration` 处理。读取与解析都在加载层内部各自捕获，这里再兜一层，
 * 是因为 `loadShellLayout` 仍可能整体抛出（典型是算法文件 JSON 坏掉，加载层直接抛而不进 `errors[]`）：
 * 这种记 `loader-failure` 并在证据里写明阶段，不在这里补一套文件系统校验。
 *
 * 用法：
 *   node platform/tools/check-shell-assets.ts             # 全量
 *   node platform/tools/check-shell-assets.ts --family region-6
 *   node platform/tools/check-shell-assets.ts --json      # 机读
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shellFormIds, loadShellLayout } from '../app/shell.ts';
import {
  diagnoseShell,
  partitionLayoutOf,
  type PartitionLayout,
  type ShellAssetDiagnosis,
  type ShellDiagnosisCode,
} from '../frontend/shells/implementations/partition/src/index.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(HERE, '../frontend');

/** 应用侧接线事实：当前生产求值路径没有把 requirements 传下去，也没有应用声明 slotCapabilities。 */
const RUNTIME_WIRING = Object.freeze({ requirementsWired: false, declaredRequirements: 0 });

const CODE_ORDER: readonly ShellDiagnosisCode[] = Object.freeze([
  'loader-failure', 'schema-invalid', 'no-viable-presentation',
  'entry-shortfall', 'unhostable', 'space-short-unclassified', 'authorized-degradation',
  'absent-in-layout', 'drawer-budget-unknown', 'capability-uncovered', 'surface-unverified',
  'main-container-missing', 'main-container-not-largest', 'geometry-mismatch', 'insert-unit-short',
]);

export interface ShellAssetReport {
  readonly families: readonly string[];
  readonly combinations: number;
  readonly items: readonly ShellAssetDiagnosis[];
  readonly counts: Readonly<Record<string, number>>;
  readonly bySeverity: Readonly<Record<string, number>>;
  /** 按修复归属分开计数：求值侧缺陷不能混进资产侧结论里。 */
  readonly byOwner: Readonly<Record<string, Readonly<Record<string, number>>>>;
}

interface FamilyResult {
  readonly layout?: PartitionLayout;
  readonly items: readonly ShellAssetDiagnosis[];
  readonly combinations: number;
}

function loadFamily(family: string, frontendDir: string): FamilyResult {
  let loaded: ReturnType<typeof loadShellLayout>;
  try {
    loaded = loadShellLayout(family, frontendDir);
  } catch (error) {
    return {
      items: [{
        code: 'loader-failure',
        severity: 'error',
        layout: family,
        algorithm: '*',
        breakpoint: '*',
        repairOwner: 'loader',
        evidence: { phase: 'load', message: (error as Error).message, note: '加载层未把该错误转成 errors[]，属加载校验缺口；此处不判断声明对错' },
        message: `${family} 加载时抛出异常：${(error as Error).message}`,
      }],
      combinations: 0,
    };
  }
  if (loaded.layout === null || loaded.source === null) {
    // 加载层自己标了失败在哪一层：读到声明之后才不合法才是声明问题，其余（读不到、解析坏、
    // 算法文件坏、适配器选到保留位）都还没轮到判断声明，不能记成资产非法。
    const phase = loaded.failure ?? 'declaration';
    const assetProblem = phase === 'declaration';
    return {
      items: loaded.errors.map((message) => ({
        code: assetProblem ? ('schema-invalid' as const) : ('loader-failure' as const),
        severity: 'error' as const,
        layout: family,
        algorithm: '*',
        breakpoint: '*' as const,
        repairOwner: assetProblem ? ('asset' as const) : ('loader' as const),
        evidence: { phase, message, note: assetProblem ? '读到声明后发现不合法，属声明问题' : '声明还没读出来就断了，此处不判断声明对错' },
        message: `${family} 加载未通过（${phase}）：${message}`,
      })),
      combinations: 0,
    };
  }
  try {
    const layout = partitionLayoutOf(loaded.source.record, loaded.source.algorithms);
    return {
      layout,
      items: diagnoseShell(layout, { runtimeWiring: RUNTIME_WIRING }),
      combinations: layout.layouts.length * 3,
    };
  } catch (error) {
    return {
      items: [{
        code: 'loader-failure',
        severity: 'error',
        layout: family,
        algorithm: '*',
        breakpoint: '*',
        repairOwner: 'loader',
        evidence: { phase: 'parse', message: (error as Error).message, note: '解析阶段中断，声明是否合法无从判断' },
        message: `${family} 声明无法解析成布局：${(error as Error).message}`,
      }],
      combinations: 0,
    };
  }
}

export function checkShellAssets(
  options: { readonly family?: string; readonly frontendDir?: string } = {},
): ShellAssetReport {
  const frontendDir = options.frontendDir ?? FRONTEND_DIR;
  const families = (options.family === undefined ? shellFormIds(frontendDir) : [options.family]).slice();
  const items: ShellAssetDiagnosis[] = [];
  let combinations = 0;
  for (const family of families) {
    const result = loadFamily(family, frontendDir);
    items.push(...result.items);
    combinations += result.combinations;
  }
  const counts: Record<string, number> = {};
  for (const code of CODE_ORDER) counts[code] = 0;
  const bySeverity: Record<string, number> = { error: 0, warn: 0, info: 0 };
  const byOwner: Record<string, Record<string, number>> = {};
  for (const item of items) {
    counts[item.code] = (counts[item.code] ?? 0) + 1;
    bySeverity[item.severity] = (bySeverity[item.severity] ?? 0) + 1;
    const owner = (byOwner[item.repairOwner] ??= { error: 0, warn: 0, info: 0 });
    owner[item.severity] = (owner[item.severity] ?? 0) + 1;
  }
  return { families, combinations, items, counts, bySeverity, byOwner };
}

const head = (item: ShellAssetDiagnosis): string =>
  [item.layout, item.algorithm, item.breakpoint === '*' ? undefined : item.breakpoint].filter((part) => part !== undefined).join('/');

function line(item: ShellAssetDiagnosis): string {
  const where = [item.slot, item.region].filter((part) => part !== undefined).join(' @ ');
  // 只写有信息增量的部分：原始声明与最终落区相同就不再重复，来源与声明来源一致也不再重复。
  const from = item.declaredRegion === undefined || item.declaredRegion === item.region
    ? '' : `  原始声明 ${item.declaredRegion}${item.declaredRegionSource === undefined ? '' : `(${item.declaredRegionSource})`}`;
  const source = item.placementSource === undefined || item.placementSource === item.declaredRegionSource ? '' : ` (${item.placementSource})`;
  const verdict = item.verdict === undefined ? '' : `  ${item.verdict}`;
  return `  ${item.severity.padEnd(5)} ${head(item).padEnd(30)} ${where}${from}${source}${verdict}  ← ${item.repairOwner}\n         ${item.message}`;
}

function render(report: ShellAssetReport): string {
  const lines: string[] = [];
  lines.push(`外壳资产诊断 · ${report.families.length} 族 / ${report.combinations} 组合`);
  lines.push(`合计 错误 ${report.bySeverity.error ?? 0} · 警告 ${report.bySeverity.warn ?? 0} · 提示 ${report.bySeverity.info ?? 0}`);
  const ownerLabel: Record<string, string> = { loader: '加载层', asset: '资产声明', 'evaluation-geometry': '求值几何', 'runtime-wiring': '运行时接线', application: '应用声明' };
  for (const [owner, tally] of Object.entries(report.byOwner)) {
    lines.push(`  ${(ownerLabel[owner] ?? owner).padEnd(6)} 错误 ${tally.error ?? 0} · 警告 ${tally.warn ?? 0} · 提示 ${tally.info ?? 0}`);
  }
  lines.push('');
  for (const code of CODE_ORDER) {
    const group = report.items.filter((item) => item.code === code);
    lines.push(`[${code}] ${group.length}`);
    if (group.length === 0) continue;
    if (code === 'absent-in-layout') {
      const reasons: Record<string, ShellAssetDiagnosis[]> = {
        'region-absent-from-algorithm': [], 'collapsed-to-drawer': [], 'binding-mismatch': [], 'family-inherited': [], 'derived-fallback': [],
      };
      for (const item of group) {
        const reason = String(item.evidence.reason);
        (reasons[reason] ??= []).push(item);
      }
      // 五个子类全部列出（含 0）：某一类为空也要让人看见「查过且没有」，不能靠缺席暗示。
      for (const [reason, list] of Object.entries(reasons)) {
        lines.push(`  子类 ${reason}：${list.length}`);
        for (const item of list.slice(0, 3)) lines.push(line(item));
        if (list.length > 3) lines.push(`  …… 另有 ${list.length - 3} 条同子类`);
      }
      lines.push('');
      continue;
    }
    for (const item of group) lines.push(line(item));
    lines.push('');
  }
  return lines.join('\n');
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const familyFlag = process.argv.indexOf('--family');
  const report = checkShellAssets(familyFlag === -1 ? {} : { family: process.argv[familyFlag + 1] ?? '' });
  if (process.argv.includes('--json')) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(`${render(report)}\n`);
  }
  process.exitCode = (report.bySeverity.error ?? 0) > 0 ? 1 : 0;
}
