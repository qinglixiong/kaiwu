/**
 * 体验证据脚本自身的结构一致性（不启动浏览器）：
 * 保证"11 个活动资产都有证据页、每个证据页都断言、基线只登记真实存在的资产与断言、
 * 失败会真正让脚本非 0 退出"，避免证据文件存在但没被执行或有断言被悄悄删空的假绿。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadDemos } from '../run.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EVIDENCE = path.resolve(HERE, '..');
const FRONTEND = path.resolve(EVIDENCE, '..');

test('11 个活动前端资产各自有证据页与断言', async () => {
  const demos = await loadDemos();
  assert.equal(demos.length, 11, '活动前端资产数量变化时必须同步证据脚本');
  assert.equal(new Set(demos.map((demo) => demo.id)).size, demos.length, '证据页 id 必须唯一');
  for (const demo of demos) {
    assert.ok(fs.existsSync(path.join(FRONTEND, demo.dir, 'manifest.json')), `${demo.dir} 缺少 manifest.json`);
    assert.ok(demo.html.includes('<body>') && demo.html.includes('</body>'), `${demo.id} 证据页缺少主体结构`);
    assert.ok(demo.checks.length >= 1, `${demo.id} 至少需要一条资产级断言`);
    assert.ok(demo.checks.every((check) => check.name.trim() && typeof check.run === 'function'));
  }
});

test('manifest 成熟度声明只引用真实执行的证据', async () => {
  const demos = await loadDemos();
  for (const demo of demos) {
    const manifest = JSON.parse(fs.readFileSync(path.join(FRONTEND, demo.dir, 'manifest.json'), 'utf8')) as {
      maturity?: { level?: string; evidence?: string };
    };
    assert.ok(manifest.maturity, `${demo.dir} 缺少成熟度声明`);
    assert.ok(
      manifest.maturity?.level === 'evidence-backed' || manifest.maturity?.level === 'evidence-backed-with-gaps',
      `${demo.dir} 成熟度只允许按证据标注，不得声称 stable`,
    );
    assert.ok(manifest.maturity?.evidence?.includes('frontend-evidence'), `${demo.dir} 成熟度必须指向真实执行的证据产物`);
  }
});

test('基线只登记真实存在的资产与断言，且写明原因', async () => {
  const demos = await loadDemos();
  const baseline = JSON.parse(fs.readFileSync(path.join(EVIDENCE, 'baseline.json'), 'utf8')) as {
    knownGaps: Array<{ asset: string; check: string; reason: string }>;
  };
  const byId = new Map(demos.map((demo) => [demo.id, demo]));
  // 运行器自带的三条通用断言不是资产自己声明的，但同样可以被基线登记
  const generic = new Set([
    '浏览器控制台零错误',
    'axe wcag2a/wcag2aa/wcag21aa/wcag22aa 无 serious/critical 违规',
  ]);
  for (const gap of baseline.knownGaps) {
    const demo = byId.get(gap.asset);
    assert.ok(demo, `基线登记了不存在的资产：${gap.asset}`);
    assert.ok(
      generic.has(gap.check) || demo?.checks.some((check) => check.name === gap.check),
      `基线登记的断言不在该资产证据里：${gap.asset} / ${gap.check}`,
    );
    assert.ok(gap.reason.trim().length >= 10, `基线必须写明原因：${gap.asset}`);
  }
});

test('执行器会真正执行断言、失败非 0 退出，且不静默跳过', () => {
  const runner = fs.readFileSync(path.join(EVIDENCE, 'run.ts'), 'utf8');
  assert.ok(runner.includes('--require'), 'CI 必须能用 --require 强制要求浏览器實跑');
  assert.ok(runner.includes('wcag2a') && runner.includes('wcag2aa'), '无障碍断言必须包含 WCAG 2.2 AA 相关标签');
  assert.ok(runner.includes('new AxeBuilder'), '必须真实调用 axe-core');
  assert.ok(/if \(failed\.length\) return 1;/.test(runner) && /return 0;/.test(runner), '有资产失败时必须返回非 0');
  assert.ok(runner.includes('if (REQUIRE)') && runner.includes('return 1'), '--require 下找不到浏览器必须失败');
});
