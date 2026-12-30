/**
 * copy-asset 命令行前端：参数解析、终端输出、--self-test 与退出码；资产语义在 ./core.ts。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertProvenance,
  assertSafeAssetName,
  checkAssets,
  copyAsset,
  diffProjectAssets,
  digestDirectory,
  errorMessage,
  formatCheckReport,
  formatDiffReport,
  loadAssetManifest,
  toPosix,
  uninstallAsset,
  upgradeAsset,
  type CopyAssetArgs,
} from './core.ts';
/* ---------- 自测 ---------- */

export function runSelfTest(): { passed: number; total: number; failed: number } {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-copy-asset-selftest-'));
  const results: Array<{ name: string; ok: boolean; error?: string }> = [];
  const check = (name: string, fn: () => void): void => {
    try {
      fn();
      results.push({ name, ok: true });
      console.log(`  PASS  ${name}`);
    } catch (err) {
      const message = errorMessage(err);
      results.push({ name, ok: false, error: message });
      console.log(`  FAIL  ${name}: ${message}`);
    }
  };
  const makePkg = (dir: string, version: string, extra: Record<string, unknown> = {}): string => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'demo', version, ...extra }, null, 2));
    fs.writeFileSync(path.join(dir, 'index.mjs'), 'export const ok = true;\n');
    fs.writeFileSync(path.join(dir, 'index.test.ts'), 'export const tested = true;\n');
    return dir;
  };
  const makeProject = (dir: string, side: string): string => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ id: 'demo', side }, null, 2));
    return dir;
  };
  try {
    const frontendSrc = makePkg(path.join(tmp, 'platform', 'frontend', 'tokens', 'colors'), '1.2.3');
    const backendSrc = makePkg(path.join(tmp, 'platform', 'backend', 'api', 'auth'), '2.0.0');
    const project = makeProject(path.join(tmp, 'project'), 'frontend');

    check('正例：拷贝前端能力包并生成完整凭证', () => {
      const { target, provenance } = copyAsset(frontendSrc, { project });
      if (provenance.asset !== 'colors' || provenance.version !== '1.2.3' || provenance.side !== 'frontend') {
        throw new Error('凭证 asset/version/side 错误');
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(provenance.date)) throw new Error('凭证 date 非 ISO 日期');
      if (!provenance.source.includes('platform/frontend/tokens/colors')) throw new Error('凭证 source 非源相对路径');
      if (provenance.sha256 !== digestDirectory(path.join(target)).sha256) throw new Error('sha256 与拷贝内容不符');
      if (!provenance.admission.versioned || !provenance.admission.contractSurface || !provenance.admission.removable) {
        throw new Error('准入三条件未全通过');
      }
      if (!provenance.contractTests.includes('index.test.ts')) throw new Error('契约测试未随拷记录');
      assertProvenance(project);
    });

    check('正例：--check 一致', () => {
      const report = checkAssets(project);
      if (report.summary['一致'] !== 1 || report.violations.length) throw new Error('未判为一致');
    });

    check('反例：拒绝跨消费侧误装（前端项目装后端资产）', () => {
      let threw = false;
      try {
        copyAsset(backendSrc, { project });
      } catch (e) {
        threw = /跨消费侧误装/.test(errorMessage(e));
      }
      if (!threw) throw new Error('未拒绝跨消费侧误装');
    });

    check('反例：拒绝无 .provenance.json 的资产包', () => {
      fs.mkdirSync(path.join(project, 'assets', 'rogue'), { recursive: true });
      fs.writeFileSync(path.join(project, 'assets', 'rogue', 'index.mjs'), 'export {};\n');
      let threw = false;
      try {
        assertProvenance(project);
      } catch (e) {
        threw = /缺少 \.provenance\.json/.test(errorMessage(e));
      }
      fs.rmSync(path.join(project, 'assets', 'rogue'), { recursive: true, force: true });
      if (!threw) throw new Error('未拒绝无凭证资产包');
    });

    check('反例：拒绝覆盖既有资产（升级走显式同步）', () => {
      let threw = false;
      try {
        copyAsset(frontendSrc, { project });
      } catch (e) {
        threw = /显式同步/.test(errorMessage(e));
      }
      if (!threw) throw new Error('未拒绝自动覆盖');
    });

    check('反例：拒绝路径穿越资产名', () => {
      let threw = false;
      try {
        assertSafeAssetName('../evil');
      } catch {
        threw = true;
      }
      if (!threw) throw new Error('未拒绝非法资产名');
    });

    check('反例：--check 检出有更新可同步且不自动覆盖', () => {
      const before = fs.readFileSync(path.join(project, 'assets', 'colors', 'index.mjs'), 'utf8');
      fs.appendFileSync(path.join(frontendSrc, 'index.mjs'), 'export const next = true;\n');
      const report = checkAssets(project);
      if (report.summary['有更新可同步'] !== 1) throw new Error('未检出更新');
      if (fs.readFileSync(path.join(project, 'assets', 'colors', 'index.mjs'), 'utf8') !== before) {
        throw new Error('--check 自动覆盖了目标');
      }
      const synced = copyAsset(frontendSrc, { project, overwrite: true });
      if (checkAssets(project).summary['一致'] !== 1) throw new Error('显式同步后未恢复一致');
      if (synced.provenance.version !== '1.2.3') throw new Error('显式同步凭证异常');
    });

    check('反例：本地修改后升级拒绝静默覆盖，显式 resolve 才同步', () => {
      const localFile = path.join(project, 'assets', 'colors', 'index.mjs');
      fs.appendFileSync(localFile, 'export const localPatch = true;\n');
      fs.appendFileSync(path.join(frontendSrc, 'index.mjs'), 'export const upstream = true;\n');
      const report = checkAssets(project);
      if (report.entries[0]!.status !== '本地修改且上游有更新') throw new Error('未识别本地修改且上游有更新');
      let threw = false;
      try {
        upgradeAsset(project, 'colors', { apply: true });
      } catch (e) {
        threw = /拒绝静默覆盖本地修改/.test(errorMessage(e));
      }
      if (!threw) throw new Error('升级静默覆盖了本地修改');
      if (!fs.readFileSync(localFile, 'utf8').includes('localPatch')) throw new Error('本地修改丢失');
      upgradeAsset(project, 'colors', { apply: true, allowOverwriteLocal: true });
      if (checkAssets(project).summary['一致'] !== 1) throw new Error('显式覆盖后未恢复一致');
    });

    check('反例：--check 检出源已不存在', () => {
      fs.rmSync(frontendSrc, { recursive: true, force: true });
      const report = checkAssets(project);
      if (report.summary['源已不存在'] !== 1) throw new Error('未检出源已不存在');
    });

    check('正例：可退出（删除资产包后门禁恢复干净）', () => {
      fs.rmSync(path.join(project, 'assets', 'colors'), { recursive: true, force: true });
      assertProvenance(project);
    });

    check('正例：版本缺失记 unknown 并给准入提示', () => {
      const noVer = path.join(tmp, 'no-version');
      fs.mkdirSync(noVer, { recursive: true });
      fs.writeFileSync(path.join(noVer, 'index.mjs'), 'export const a = 1;\n');
      const { provenance, admissionHints } = copyAsset(noVer, { project, as: 'noversion', side: 'public' });
      if (provenance.version !== 'unknown') throw new Error('版本未记 unknown');
      if (!admissionHints.some((h) => h.includes('版本化存在'))) throw new Error('缺少版本化提示');
      fs.rmSync(path.join(project, 'assets', 'noversion'), { recursive: true, force: true });
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`[copy-asset --self-test] ${results.length - failed}/${results.length} 通过`);
  return { passed: results.length - failed, total: results.length, failed };
}

/* ---------- CLI ---------- */

export function parseArgs(argv: string[]): CopyAssetArgs {
  const args: CopyAssetArgs = {};
  const booleans = new Set(['self-test', 'force', 'sync', 'apply', 'json']);
  const targets = new Set(['check', 'verify', 'diff', 'upgrade', 'uninstall']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === undefined) continue;
    if (a.startsWith('--')) {
      const key = a.slice(2);
      if (booleans.has(key)) {
        args[key] = true;
        continue;
      }
      if (targets.has(key)) {
        const value = argv[i + 1];
        if (value === undefined || value.startsWith('--')) throw new Error(`参数 ${a} 缺少值`);
        args[key] = value;
        i += 1;
        const next = argv[i + 1];
        if ((key === 'diff' || key === 'upgrade' || key === 'uninstall') && next && !next.startsWith('--')) {
          const asset = argv[++i];
          if (asset !== undefined) args.asset = asset;
        }
        continue;
      }
      const val = argv[i + 1];
      if (val === undefined || val.startsWith('--')) throw new Error(`参数 ${a} 缺少值`);
      args[key] = val;
      i += 1;
    } else if (!args.source) {
      args.source = a;
    } else {
      throw new Error(`未知参数：${a}`);
    }
  }
  return args;
}

export function main(argv: string[] = process.argv.slice(2)): number {
  const args = parseArgs(argv);
  const manifest = args.manifest ? loadAssetManifest(path.resolve(args.manifest)) : undefined;
  if (args['self-test']) {
    const r = runSelfTest();
    return r.failed ? 1 : 0;
  }
  if (args.check) {
    const report = checkAssets(args.check, { projectSide: args['project-side'], sourceRoot: args['source-root'], manifest });
    console.log(formatCheckReport(report));
    return report.violations.length ? 1 : 0;
  }
  if (args.verify) {
    assertProvenance(args.verify);
    const report = checkAssets(args.verify, { projectSide: args['project-side'], sourceRoot: args['source-root'], manifest });
    if (report.violations.length) {
      console.error(`[copy-asset --verify] 拒绝：${report.violations.map((v) => `${v.path}(${v.reason})`).join('；')}`);
      return 1;
    }
    console.log(`[copy-asset --verify] 门禁通过：${report.entries.length} 个资产包均有出处凭证且消费侧合规`);
    return 0;
  }
  if (args.diff) {
    const reports = diffProjectAssets(args.diff, args.asset, { sourceRoot: args['source-root'] });
    console.log(formatDiffReport(reports));
    return reports.some((r) => r.error) ? 1 : 0;
  }
  if (args.upgrade) {
    if (!args.asset) throw new Error('--upgrade 需要 <项目根> <资产名>');
    const result = upgradeAsset(args.upgrade, args.asset, {
      apply: Boolean(args.apply),
      allowOverwriteLocal: args.resolve === 'overwrite',
      sourceRoot: args['source-root'],
      manifest,
      projectSide: args['project-side'],
    });
    console.log(formatDiffReport([{ asset: result.asset, source: result.source, version: result.provenance?.version, diff: result.diff }]));
    console.log(result.applied
      ? `[copy-asset --upgrade] 已显式同步：assets/${result.asset} → version=${result.provenance.version}`
      : `[copy-asset --upgrade] 仅差异审查，未写入；确认后追加 --apply 执行同步`);
    return 0;
  }
  if (args.uninstall) {
    if (!args.asset) throw new Error('--uninstall 需要 <项目根> <资产名>');
    const options = { apply: Boolean(args.apply), sourceRoot: args['source-root'] };
    const preview = uninstallAsset(args.uninstall, args.asset, { apply: false, sourceRoot: args['source-root'] });
    const result = args.apply && !preview.blocked
      ? uninstallAsset(args.uninstall, args.asset, { ...options, expectedScanDigest: preview.scanDigest })
      : preview;
    console.log(`[copy-asset --uninstall] ${result.asset} version=${result.version} source=${result.source} sha256=${result.sha256}`);
    if (result.blocked) console.error(`  拒绝卸载：${result.reason}；引用：${result.references.map((r) => `${r.file}:${r.line}`).join('、')}；unknown：${result.unknowns.length}`);
    else if (result.applied) console.log(`  已删除本地副本 ${toPosix(path.relative(process.cwd(), result.target))}；剩余副本门禁违规 ${result.remainingViolations!.length} 条`);
    else console.log(`  ${result.reason}；文件数 ${result.files}，扫描 ${result.scannedFiles.length} 文件，消费侧引用 ${result.references.length} 处，scanDigest=${result.scanDigest}`);
    return result.blocked ? 1 : 0;
  }
  if (!args.source) {
    console.log('用法：node platform/tools/copy-asset.ts <资产源路径> --project <项目根> [--as <资产名>] [--side frontend|backend|public] [--source-root <目录>] [--manifest <json>] [--force|--sync]');
    console.log('      node platform/tools/copy-asset.ts --check <项目根> [--source-root <目录>] | --verify <项目根>');
    console.log('      node platform/tools/copy-asset.ts --diff <项目根> [资产名] | --upgrade <项目根> <资产名> [--apply] | --self-test');
    console.log('      node platform/tools/copy-asset.ts --uninstall <项目根> <资产名> [--apply]  # 默认只读预览，--apply 删除本地副本');
    return 2;
  }
  const { target, provenance, admissionHints } = copyAsset(args.source, {
    project: args.project,
    as: args.as,
    side: args.side,
    projectSide: args['project-side'],
    sourceRoot: args['source-root'],
    manifest,
    version: args.version,
    overwrite: Boolean(args.force || args.sync),
  });
  console.log(`[copy-asset] 已拷贝 ${provenance.source} → ${toPosix(path.relative(process.cwd(), target) || target)}`);
  console.log(`  凭证：${JSON.stringify({
    asset: provenance.asset,
    version: provenance.version,
    date: provenance.date,
    source: provenance.source,
    sha256: provenance.sha256,
    side: provenance.side,
    files: provenance.files,
    contractTests: provenance.contractTests,
    admission: provenance.admission,
  })}`);
  for (const hint of admissionHints) console.log(`  ${hint}`);
  return 0;
}

/** 命令行入口：跑 main，异常统一打印为 `[copy-asset] 错误：…` 并置退出码 1 */
export function runCli(argv: string[] = process.argv.slice(2)): void {
  try {
    process.exitCode = main(argv);
  } catch (err) {
    console.error(`[copy-asset] 错误：${errorMessage(err)}`);
    process.exitCode = 1;
  }
}
