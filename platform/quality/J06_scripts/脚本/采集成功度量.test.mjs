// 成功度量采集器单测：只读采集、MISSING 纪律、日志时间戳与换挡/HEAD 断言
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  MISSING, SCHEMA, readJsonl, summarize, collectStartProject, collectAdapterDiff,
  collectGateRecovery, collectHeadBatch, collect, selfTest,
} from './采集成功度量.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(here, '../../../..');
const tmpRoots = [];
function makeRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-dora-test-'));
  tmpRoots.push(root);
  return root;
}
test.after(() => { for (const r of tmpRoots) fs.rmSync(r, { recursive: true, force: true }); });

test('空遥测：四项一律 MISSING 且 value=MISSING，不编造数字', async () => {
  const root = makeRoot();
  const r = await collect(root);
  assert.equal(r.schema, SCHEMA);
  assert.equal(r.missing.length, 4);
  for (const m of Object.values(r.metrics)) {
    assert.equal(m.status, MISSING);
    assert.equal(m.value, MISSING);
  }
});

test('start-project.jsonl：只作 scaffold-only 观测，端到端天数仍 MISSING', () => {
  const root = makeRoot();
  const dir = path.join(root, '.local/metrics');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'start-project.jsonl'), [
    JSON.stringify({ id: 'a', durationMs: 1230, platformDiffLines: 19 }),
    JSON.stringify({ id: 'b', startedAt: '2026-12-22T12:27:33.129Z', finishedAt: '2026-12-22T12:27:33.461Z', platformDiffLines: 22 }),
    'not-json\n',
  ].join('\n') + '\n');
  const m = collectStartProject(dir);
  assert.equal(m.status, MISSING);
  assert.equal(m.value, MISSING);
  assert.equal(m.observed.rows, 2);
  assert.equal(m.observed.durationMs.min, 332);
  assert.equal(m.observed.durationMs.median, 781);
  assert.equal(m.observed.durationMs.max, 1230);
  assert.deepEqual(m.observed.platformDiffLines, [19, 22]);
});

test('check-all-*.log 红→绿时长按日志时间戳（mtime 回退与正文 ISO 优先）', () => {
  const root = makeRoot();
  const local = path.join(root, '.local');
  const metricsDir = path.join(local, 'metrics');
  fs.mkdirSync(metricsDir, { recursive: true });
  const red = path.join(local, 'check-all-red.log');
  const green = path.join(local, 'check-all-green.log');
  fs.writeFileSync(red, '统一检查失败：1/10 项未通过\n');
  fs.writeFileSync(green, '统一检查通过：10/10 项\n');
  const t0 = Date.parse('2026-12-23T15:00:00.000Z');
  fs.utimesSync(red, new Date(t0), new Date(t0));
  fs.utimesSync(green, new Date(t0 + 10000), new Date(t0 + 10000));
  let m = collectGateRecovery(local, metricsDir);
  assert.equal(m.status, 'OK');
  assert.equal(m.value, 10000);
  assert.equal(m.timeSource, 'fs.mtimeMs');
  assert.equal(m.latest.from, '.local/check-all-red.log');
  assert.equal(m.latest.to, '.local/check-all-green.log');

  // 两绿无红：MISSING
  fs.utimesSync(red, new Date(t0), new Date(t0));
  fs.writeFileSync(red, '统一检查通过：10/10 项\n');
  m = collectGateRecovery(local, metricsDir);
  assert.equal(m.status, MISSING);
  assert.equal(m.value, MISSING);

  // 正文 ISO 时间戳优先于 mtime
  fs.writeFileSync(red, '2026-12-23T15:00:00.000Z 统一检查失败：1/10 项未通过\n');
  fs.writeFileSync(green, '2026-12-23T15:00:07.000Z 统一检查通过：10/10 项\n');
  m = collectGateRecovery(local, metricsDir);
  assert.equal(m.value, 7000);
  assert.equal(m.timeSource, 'log-body-iso');
});

test('check-timings.json 与 gate-runs.jsonl 旁证解析', () => {
  const root = makeRoot();
  const local = path.join(root, '.local');
  const metricsDir = path.join(local, 'metrics');
  fs.mkdirSync(metricsDir, { recursive: true });
  fs.writeFileSync(path.join(local, 'check-timings.json'), JSON.stringify({ 慢项A: 120, 慢项B: 900 }));
  fs.writeFileSync(path.join(metricsDir, 'gate-runs.jsonl'), [
    JSON.stringify({ ts: '2026-12-23T17:00:00.000Z', mode: 'full', failed: 3 }),
    JSON.stringify({ ts: '2026-12-23T17:01:00.000Z', mode: 'full', failed: 0 }),
    JSON.stringify({ ts: '2026-12-23T17:02:00.000Z', mode: 'only', failed: 0 }),
  ].join('\n') + '\n');
  const m = collectGateRecovery(local, metricsDir);
  assert.equal(m.status, MISSING);
  assert.equal(m.observed.timings.steps, 2);
  assert.deepEqual(m.observed.timings.slowest, { name: '慢项B', ms: 900 });
  assert.equal(m.observed.gateRunsCorroboration.median, 60000);
  assert.deepEqual(readJsonl(path.join(metricsDir, 'gate-runs.jsonl')).length, 3);
  assert.deepEqual(summarize([10, 20, 30]), { count: 3, min: 10, median: 20, max: 30, mean: 20, unit: 'ms' });
});

test('adapter_change_lines：按 检查换挡diff.mjs 断言 0 行，业务改动即 FAIL', async () => {
  const root = makeRoot();
  const proj = path.join(root, 'projects/demo');
  fs.mkdirSync(path.join(proj, 'modules/business/shop'), { recursive: true });
  fs.mkdirSync(path.join(proj, 'shared/ui'), { recursive: true });
  fs.mkdirSync(path.join(proj, 'deliveries'), { recursive: true });
  const biz = path.join(proj, 'modules/business/shop/list.mjs');
  fs.writeFileSync(biz, 'export const run = () => 1;\n');
  const ui = path.join(proj, 'shared/ui/button.mjs');
  fs.writeFileSync(ui, 'export const render = () => "button";\n');
  // 借用真实门禁的 hashTree 口径生成一致的 deliveries 摘要
  const { hashTree } = await import(pathToFileURL(path.resolve(here, '../../../governance/J03_rules/门禁/检查换挡diff.mjs')).href);
  const md = hashTree(path.join(proj, 'modules'));
  const ud = hashTree(path.join(proj, 'shared/ui'));
  fs.writeFileSync(path.join(proj, 'deliveries/g6.json'), JSON.stringify({ modulesDigest: md, uiDigest: ud }));
  fs.writeFileSync(path.join(proj, 'deliveries/g2.json'), JSON.stringify({ modulesDigest: md, uiDigest: ud }));

  let m = await collectAdapterDiff(root);
  assert.equal(m.status, 'OK');
  assert.equal(m.value, 0);
  assert.equal(m.evidence.checkedProjectsWithDeliveries, 1);

  fs.appendFileSync(biz, '// business changed\n');
  m = await collectAdapterDiff(root);
  assert.equal(m.status, 'FAIL');
  assert.ok(m.errors.some((e) => e.includes('modulesDigest 与当前 modules/ 不一致')));
});

test('change_batch_size：当前 HEAD 单提交改动文件数', () => {
  const m = collectHeadBatch(REPO_ROOT);
  assert.equal(m.status, 'OK');
  assert.equal(m.value, m.head.filesChanged);
  assert.ok(m.head.filesChanged >= 1);
  assert.ok(m.head.hash.length === 40);
  assert.equal(m.sampleSize, 1);
});

test('真实仓采集与 --self-test 通过', async () => {
  const r = await collect(REPO_ROOT);
  assert.equal(r.missing.includes('change_batch_size'), false);
  assert.equal(r.missing.includes('gate_red_to_green'), false);
  await selfTest();
  const s = spawnSync(process.execPath, [path.join(here, '采集成功度量.mjs'), '--self-test'], { encoding: 'utf8' });
  assert.equal(s.status, 0, s.stderr || s.stdout);
  assert.match(s.stdout, /自测通过/);
});
