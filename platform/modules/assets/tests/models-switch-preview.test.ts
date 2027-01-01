import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_APP_RENDERER } from '../../../app/renderers/index.ts';
import { loadAppContext } from '../../../app/context.ts';
import { assetsCatalog } from '../page.ts';
import { collectRealizationCatalog } from '../../../tools/discover-model-realizations.ts';
import { buildPlatformModelGraph } from '../../../model/graph.ts';
import {
  buildPreviewCatalog,
  computeSwitchPreview,
  configsToQueryParams,
  DEFAULT_BASELINE_CONFIG,
  parseConfigsFromParams,
} from '../models-switch-preview.ts';
import type { TargetConfig } from '../../../public/contracts/model-system/src/index.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

test('2C 预演目录直接投影真实 LiveModelOverview 状态，且所有实现入口文件真实存在于磁盘', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-switch-preview-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: REPO_ROOT });
    const data = await assetsCatalog.load(ctx, { view: 'models' });
    const realSidecars = collectRealizationCatalog(REPO_ROOT).items.map((i) => i.realization);
    const catalog = buildPreviewCatalog(realSidecars);

    for (const entry of catalog) {
      assert.equal(fs.existsSync(path.join(REPO_ROOT, entry.entrypoint)), true, `entrypoint must exist: ${entry.entrypoint}`);
    }
    const byKey = new Map(catalog.map((e) => [`${e.slot}:${e.id}`, e]));
    assert.equal(byKey.get('framework:react')?.status, 'available');
    assert.equal(byKey.get('framework:vue')?.status, 'available');
    assert.equal(byKey.get('renderMode:ssr')?.status, 'available');
    assert.equal(byKey.get('renderMode:static')?.status, 'available');
    assert.equal(byKey.get('storage:sqlite-store')?.status, 'available');
    assert.equal(byKey.get('deployTarget:cloudflare')?.status, 'available');
    assert.equal(byKey.get('deployTarget:node-host')?.status, 'reserved', 'node-host is reserved in real model graph');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('computeSwitchPreview switches framework+storage+renderMode via real resolver and surfaces real PlanItems while keeping business protected', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-switch-preview-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: REPO_ROOT });
    const data = await assetsCatalog.load(ctx, { view: 'models' });
    const target: TargetConfig = { schema: 'kaiwu.target-config/1', framework: 'vue', renderMode: 'static', storage: 'sqlite-store', deployTarget: 'cloudflare' };
    const realSidecars = collectRealizationCatalog(REPO_ROOT).items.map((i) => i.realization);
    const res = computeSwitchPreview(DEFAULT_BASELINE_CONFIG, target, realSidecars, buildPlatformModelGraph(REPO_ROOT));
    assert.equal(res.ok, true);
    assert.equal(res.status, 'ready');
    assert.equal(res.changedCount, 3);
    assert.equal(res.selectedLabels['framework'], 'Vue');
    assert.equal(res.selectedLabels['storage'], 'SQLite 数据库');
    assert.equal(res.planItems.length, 3, '3 real PlanItems from planModelTransformation');
    assert.ok(res.untouchedSummary.includes('哈希不变'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('reserved selection is blocked with friendly Chinese explanation and never silently falls back', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-switch-preview-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: REPO_ROOT });
    const data = await assetsCatalog.load(ctx, { view: 'models' });
    const target: TargetConfig = { ...DEFAULT_BASELINE_CONFIG, deployTarget: 'node-host' };
    const realSidecars = collectRealizationCatalog(REPO_ROOT).items.map((i) => i.realization);
    const res = computeSwitchPreview(DEFAULT_BASELINE_CONFIG, target, realSidecars, buildPlatformModelGraph(REPO_ROOT));
    assert.equal(res.ok, false);
    assert.equal(res.status, 'blocked');
    assert.equal(res.planItems.length, 0, 'no execution plan emitted on blocked preflight');
    assert.equal(res.selectedLabels['deployTarget'], undefined, 'reserved failed -> no selected deployTarget fallback');
    assert.equal(res.friendlyIssues[0]?.code, 'REALIZATION_RESERVED');
    assert.ok(res.friendlyIssues[0]?.title.includes('预留') || res.friendlyIssues[0]?.title.includes('实现还没到位'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

async function renderWholePage(data: Awaited<ReturnType<typeof assetsCatalog.load>>): Promise<string> {
  const main = await DEFAULT_APP_RENDERER.render(assetsCatalog.view(data));
  const detail = assetsCatalog.insertionContent?.(data)['secondary-content'];
  return detail === undefined ? main : `${main}${await DEFAULT_APP_RENDERER.render(detail as never)}`;
}

test('URL params round-trip cleanly and ?view=models SSR HTML renders runtime config canvas without showing reserved as active', async () => {
  const parsed = parseConfigsFromParams({ cfgFw: 'vue', cfgStore: 'sqlite-store' });
  assert.equal(parsed.baseline.framework, 'react');
  assert.equal(parsed.target.framework, 'vue');
  assert.equal(parsed.target.storage, 'sqlite-store');
  const qs = configsToQueryParams(parsed.baseline, parsed.target);
  const reparsed = parseConfigsFromParams(qs);
  assert.deepEqual(reparsed, parsed);

  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-switch-preview-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: REPO_ROOT });
    const data = await assetsCatalog.load(ctx, { view: 'models', cfgFw: 'vue', cfgStore: 'sqlite-store' });
    // 运行与配置是双栏：配置在左栏、预览与预检条在右栏，整页事实要两半合起来看。
    const html = await renderWholePage(data);
    assert.ok(html.includes('data-rcfg-root'));
    assert.ok(html.includes('data-rcfg-precheck="ok"'));
    assert.ok(html.includes('data-kw-tabs-value="vue"'));
    assert.ok(html.includes('data-kw-tabs-value="sqlite-store"'));

    const blockedData = await assetsCatalog.load(ctx, { view: 'models', cfgDeploy: 'node-host' });
    const blockedHtml = await renderWholePage(blockedData);
    assert.ok(blockedHtml.includes('data-rcfg-fallback="true"'));
    assert.ok(blockedHtml.includes('data-rcfg-precheck="ok"'));
    const nodeHostBtn = blockedHtml.match(/<button[^>]*data-kw-tabs-value="node-host"[^>]*>/)?.[0] ?? '';
    assert.ok(nodeHostBtn.includes('aria-selected="false"'), '预留位部署按钮在页面中绝不能呈现为已选中状态');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
