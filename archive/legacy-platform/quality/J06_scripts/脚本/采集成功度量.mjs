#!/usr/bin/env node
/**
 * DORA 取向成功度量采集器（零依赖纯 ESM，只读采集，不写回任何遥测）
 * 口径来源：governance/J01_product/产品一页纸.md「成功度量」；R-GOV-21 跑道闭环
 * 输入：.local/metrics/*.jsonl、.local/check-timings.json、.local/check-all-*.log 与当前 HEAD
 * 纪律：无数据一律标 MISSING，不编造数字；观测值与目标口径分开呈现。
 * 用法：node platform/quality/J06_scripts/脚本/采集成功度量.mjs [--self-test]
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const MISSING = 'MISSING';
export const SCHEMA = 'dora-success-metrics/1';
const here = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(here, '../../../..');
const DIFF_GATE = path.resolve(here, '../../../governance/J03_rules/门禁/检查换挡diff.mjs');

export function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean).flatMap((line) => {
    try {
      const obj = JSON.parse(line);
      return obj && typeof obj === 'object' ? [obj] : [];
    } catch { return []; }
  });
}

export function readJson(file) {
  if (!fs.existsSync(file)) return null;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { return null; }
}

export function summarize(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const round = (n) => Math.round(n * 10) / 10;
  return {
    count: sorted.length,
    min: round(sorted[0]),
    median: round(median),
    max: round(sorted[sorted.length - 1]),
    mean: round(sorted.reduce((a, b) => a + b, 0) / sorted.length),
    unit: 'ms',
  };
}

/** ① 起新项目到可跑耗时：现有埋点仅覆盖脚手架生成，端到端天数 MISSING */
export function collectStartProject(metricsDir) {
  const file = path.join(metricsDir, 'start-project.jsonl');
  const rows = readJsonl(file);
  const durations = rows.map((r) => {
    if (Number.isFinite(r.durationMs)) return r.durationMs;
    if (r.startedAt && r.finishedAt) return Date.parse(r.finishedAt) - Date.parse(r.startedAt);
    return NaN;
  }).filter((v) => Number.isFinite(v) && v >= 0);
  const platformDiffLines = rows.map((r) => r.platformDiffLines).filter(Number.isFinite);
  return {
    id: 'lead_time_to_runnable',
    name: '起新项目到可跑业务耗时',
    target: '天级（非周级）',
    status: MISSING,
    value: MISSING,
    unit: 'day',
    sources: ['.local/metrics/start-project.jsonl'],
    reason: '缺「起新项目→可跑业务」端到端时间戳；现有埋点仅覆盖脚手架生成，不足以折算端到端天数',
    observed: durations.length ? {
      scope: 'scaffold-only (recordStartMetric)，非端到端到可跑业务',
      rows: durations.length,
      durationMs: summarize(durations),
      platformDiffLines: platformDiffLines.length ? platformDiffLines : null,
    } : null,
  };
}

/** ② 换适配器业务改动行数：按 R-PORT-04 换挡 diff 门禁与换装证据断言 */
export async function collectAdapterDiff(repoRoot) {
  const { checkProject } = await import(pathToFileURL(DIFF_GATE).href);
  const projectsDir = path.join(repoRoot, 'projects');
  const dirs = fs.existsSync(projectsDir)
    ? fs.readdirSync(projectsDir).map((id) => path.join(projectsDir, id)).filter((d) => fs.statSync(d).isDirectory())
    : [];
  let checked = 0, skipped = 0;
  const errors = [];
  for (const dir of dirs) {
    const r = checkProject(dir);
    if (r.skipped) skipped++;
    else { checked++; errors.push(...r.errors.map((e) => `${path.basename(dir)}: ${e}`)); }
  }
  const specFile = path.join(repoRoot, 'platform/governance/J01_product/需求规格.md');
  const spec = fs.existsSync(specFile) ? fs.readFileSync(specFile, 'utf8') : '';
  const evidence = {
    diffGate: 'governance/J03_rules/门禁/检查换挡diff.mjs',
    checkedProjectsWithDeliveries: checked,
    skippedProjectsWithoutDeliveries: skipped,
    switchTest: fs.existsSync(path.join(repoRoot, 'projects/storefront/tests/backend-switch.test.mjs')),
    rb05Done: /^\|\s*RB-05\s*\|.*\|\s*已完成\s*\|/m.test(spec),
  };
  const base = {
    id: 'adapter_change_lines',
    name: '换适配器业务改动行数',
    target: '0 行',
    unit: 'business-lines',
    sources: ['.local/metrics/start-project.jsonl', 'governance/J03_rules/门禁/检查换挡diff.mjs', 'projects/storefront/tests/backend-switch.test.mjs'],
    evidence,
  };
  if (errors.length) return { ...base, status: 'FAIL', value: errors.length, errors, note: '换挡 diff 门禁发现非零业务改动或环境分支' };
  if (checked === 0) return {
    ...base, status: MISSING, value: MISSING,
    reason: '无项目声明 deliveries/，换挡 diff 门禁无可量化断言；换装证据文件在位但无业务改动行数记录',
  };
  return { ...base, status: 'OK', value: 0, note: 'modules/ 与 shared/ui/ 摘要跨档一致，业务改动 0 行' };
}

/** ③ 门禁红到修绿时长：按 check-all-*.log 日志时间戳（正文无时间戳时取文件 mtime，如实标注） */
export function collectGateRecovery(localDir, metricsDir) {
  const logFiles = (fs.existsSync(localDir) ? fs.readdirSync(localDir) : [])
    .filter((f) => /^check-all-.*\.log$/.test(f)).map((f) => {
    const abs = path.join(localDir, f);
    const text = fs.readFileSync(abs, 'utf8');
    const m = text.match(/^\s*(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\s/m);
    const tsSource = m ? 'log-body-iso' : 'fs.mtimeMs';
    const ts = m ? Date.parse(m[1]) : fs.statSync(abs).mtimeMs;
    const green = /统一检查通过/.test(text) && !/统一检查失败/.test(text);
    const red = /统一检查失败/.test(text) || /✗\s*\[\d+\/\d+\]/.test(text);
    return { file: `.local/${f}`, ts, tsSource, green, red };
  }).sort((a, b) => a.ts - b.ts);

  // 以最近一次红灯→下一次绿灯为「修绿确认时长」，同时记录整段红灯连续期起点→修绿
  const pairs = [];
  let lastRed = null, firstRedInStreak = null;
  for (const run of logFiles) {
    if (run.red) {
      if (!firstRedInStreak) firstRedInStreak = run;
      lastRed = run;
    } else if (run.green && lastRed) {
      pairs.push({
        from: lastRed.file, to: run.file,
        redAt: new Date(lastRed.ts).toISOString(), greenAt: new Date(run.ts).toISOString(),
        durationMs: Math.max(0, run.ts - lastRed.ts),
        streakFrom: firstRedInStreak.file,
        streakDurationMs: Math.max(0, run.ts - firstRedInStreak.ts),
        tsSource: lastRed.tsSource === run.tsSource ? run.tsSource : 'mixed',
      });
      lastRed = null;
      firstRedInStreak = null;
    }
  }
  const timings = readJson(path.join(localDir, 'check-timings.json'));
  const timingEntries = timings && typeof timings === 'object' ? Object.entries(timings).filter(([, v]) => Number.isFinite(v)) : [];
  const slowest = timingEntries.length ? timingEntries.sort((a, b) => b[1] - a[1])[0] : null;
  const timingsInfo = timings ? { steps: timingEntries.length, slowest: slowest ? { name: slowest[0], ms: slowest[1] } : null } : null;

  // 旁证：gate-runs.jsonl 同模式（full/fast）红→绿时长，仅作对照，不替代日志口径
  const gateRows = readJsonl(path.join(metricsDir, 'gate-runs.jsonl'))
    .filter((r) => Number.isFinite(Date.parse(r.ts)) && Number.isFinite(r.failed))
    .sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
  const gatePairs = [];
  let gateRed = null;
  for (const r of gateRows) {
    if (r.failed > 0) gateRed = r;
    else if (gateRed && ['full', 'fast'].includes(r.mode) && ['full', 'fast'].includes(gateRed.mode)) {
      gatePairs.push(Date.parse(r.ts) - Date.parse(gateRed.ts));
      gateRed = null;
    }
  }
  const base = {
    id: 'gate_red_to_green',
    name: '门禁红到修绿时长',
    target: '越短越好（无统一阈值）',
    unit: 'ms',
    sources: ['.local/check-all-*.log', '.local/check-timings.json', '.local/metrics/gate-runs.jsonl'],
    observed: {
      logRuns: logFiles.length,
      redToGreenPairs: pairs.length,
      timings: timingsInfo,
      gateRunsCorroboration: gatePairs.length ? summarize(gatePairs) : null,
    },
  };
  if (!pairs.length) return { ...base, status: MISSING, value: MISSING, reason: '无「红灯→绿灯」相邻日志对，无法计算修绿时长' };
  const durations = pairs.map((p) => p.durationMs);
  const latest = pairs[pairs.length - 1];
  return {
    ...base,
    status: 'OK',
    value: durations[durations.length - 1],
    stats: summarize(durations),
    streakStats: summarize(pairs.map((p) => p.streakDurationMs)),
    latest,
    timeSource: latest.tsSource,
    note: latest.tsSource === 'fs.mtimeMs'
      ? 'check-all-*.log 正文未嵌时间戳，取文件 mtime 作为日志时间戳；nearestRed 口径＝最近一次红灯→下一次绿灯'
      : '按日志正文 ISO 时间戳计算；nearestRed 口径＝最近一次红灯→下一次绿灯',
  };
}

/** ④ 变更批量大小：当前 HEAD 单提交改动文件数 */
export function collectHeadBatch(repoRoot) {
  const git = (args) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try {
    const hash = git(['rev-parse', 'HEAD']);
    const subject = git(['log', '-1', '--format=%s']);
    const committedAt = git(['log', '-1', '--format=%cI']);
    const numstat = git(['show', '--numstat', '--format=', 'HEAD']);
    let filesChanged = 0, insertions = 0, deletions = 0;
    for (const line of numstat.split('\n').filter(Boolean)) {
      const parts = line.split('\t');
      if (parts.length < 3) continue;
      filesChanged++;
      insertions += Number(parts[0]) || 0;
      deletions += Number(parts[1]) || 0;
    }
    return {
      id: 'change_batch_size',
      name: '变更批量大小（单提交改动文件数）',
      target: '观察型（Small Batch，越小越好）',
      status: filesChanged > 0 ? 'OK' : MISSING,
      value: filesChanged > 0 ? filesChanged : MISSING,
      unit: 'files',
      sampleSize: 1,
      sources: ['git HEAD'],
      head: { hash, subject, committedAt, filesChanged, insertions, deletions },
      note: '仅当前 HEAD 单提交读数，非变更批量分布统计',
    };
  } catch {
    return {
      id: 'change_batch_size',
      name: '变更批量大小（单提交改动文件数）',
      target: '观察型（Small Batch，越小越好）',
      status: MISSING, value: MISSING, unit: 'files',
      sources: ['git HEAD'],
      reason: '当前目录无可读 Git HEAD',
    };
  }
}

export async function collect(repoRoot = REPO_ROOT) {
  const localDir = path.join(repoRoot, '.local');
  const metricsDir = path.join(localDir, 'metrics');
  const metrics = {
    lead_time_to_runnable: collectStartProject(metricsDir),
    adapter_change_lines: await collectAdapterDiff(repoRoot),
    gate_red_to_green: collectGateRecovery(localDir, metricsDir),
    change_batch_size: collectHeadBatch(repoRoot),
  };
  return {
    schema: SCHEMA,
    generatedAt: new Date().toISOString(),
    repoRoot,
    metrics,
    missing: Object.values(metrics).filter((m) => m.status === MISSING).map((m) => m.id),
  };
}

export async function selfTest() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-dora-'));
  try {
    // 空目录：四项一律 MISSING，不编造数字
    const empty = fs.mkdtempSync(path.join(tmp, 'empty-'));
    const allMissing = (r) => Object.values(r).every((m) => m.status === MISSING && m.value === MISSING);
    const e = {
      lead_time_to_runnable: collectStartProject(path.join(empty, '.local/metrics')),
      adapter_change_lines: await collectAdapterDiff(empty),
      gate_red_to_green: collectGateRecovery(path.join(empty, '.local'), path.join(empty, '.local/metrics')),
      change_batch_size: collectHeadBatch(empty),
    };
    if (!allMissing(e)) throw new Error('空遥测负例未全部标 MISSING');

    // 正例：start-project 与日志时间戳
    const local = path.join(tmp, '.local');
    const metricsDir = path.join(local, 'metrics');
    fs.mkdirSync(metricsDir, { recursive: true });
    fs.writeFileSync(path.join(metricsDir, 'start-project.jsonl'),
      JSON.stringify({ id: 'demo', startedAt: '2026-12-22T12:22:24.069Z', finishedAt: '2026-12-22T12:22:25.299Z', durationMs: 1230, platformDiffLines: 19 }) + '\n' +
      JSON.stringify({ id: 'demo', startedAt: '2026-12-22T12:27:33.129Z', finishedAt: '2026-12-22T12:27:33.461Z', durationMs: 332, platformDiffLines: 22 }) + '\n');
    const sp = collectStartProject(metricsDir);
    if (sp.status !== MISSING || sp.observed.durationMs.median !== 781) throw new Error('start-project 观测计算错误');

    const redLog = path.join(local, 'check-all-red.log');
    const greenLog = path.join(local, 'check-all-green.log');
    fs.writeFileSync(redLog, '统一检查失败：1/146 项未通过\n');
    fs.writeFileSync(greenLog, '统一检查通过：146/146 项\n');
    const t0 = Date.parse('2026-12-23T15:00:00.000Z');
    fs.utimesSync(redLog, new Date(t0), new Date(t0));
    fs.utimesSync(greenLog, new Date(t0 + 10000), new Date(t0 + 10000));
    const rec = collectGateRecovery(local, metricsDir);
    if (rec.status !== 'OK' || rec.value !== 10000) throw new Error(`日志红→绿计算错误：${rec.status}/${rec.value}`);
    console.log('✓ 成功度量采集器自测通过：空遥测 MISSING + 正例口径');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--self-test')) {
    selfTest().catch((e) => { console.error('✗ 自测失败：' + e.message); process.exit(1); });
  } else {
    collect().then((r) => console.log(JSON.stringify(r, null, 2)));
  }
}
