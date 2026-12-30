import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_APP_RENDERER } from '../../../app/renderers/index.ts';
import { loadAppContext } from '../../../app/context.ts';
import { createAppContext } from '../../../app/app-context.ts';
import { assetsCatalog } from '../page.ts';
import { assetNavigation } from '../index.ts';
import type { LiveModelOverview } from '../../../model/live-model-overview.ts';

test('资产中心 ?view=models 活模型页：渲染真实 PIM/PSM 挂接、预设推演理由与统一 Plan 看板，并支持 seed 投影覆盖', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-models-view-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const data = await assetsCatalog.load(ctx, { view: 'models' });
    assert.equal(data.kind, 'models');
    const html = await DEFAULT_APP_RENDERER.render(assetsCatalog.view(data));

    // 1. 三段结构存在（选型推演 / PIM-PSM 挂接 / Plan 看板）
    assert.ok(html.includes('data-live-models'));
    assert.ok(html.includes('data-model-section="presets"'));
    assert.ok(html.includes('data-model-section="pim-psm"'));
    assert.ok(html.includes('data-model-section="plan"'));

    // 2. 模型图真实数字与页面上展示的数字一致（不是写死文案）
    assert.equal(data.liveModelOverview.counts.totalSpecs, data.liveModelOverview.kindSections.reduce((sum, s) => sum + s.specTotal, 0));
    assert.ok(html.includes(`${data.liveModelOverview.counts.readySpecs} / ${data.liveModelOverview.counts.totalSpecs}`));
    assert.ok(html.includes(data.liveModelOverview.presets[0]!.question));
    assert.ok(html.includes(data.liveModelOverview.presets[0]!.reasons[0]!));
    assert.ok(html.includes(data.liveModelOverview.plan[0]!.title));

    // 3. 新推广领域 EventContract 与 WorkflowStateMachine 已进入页面模型分组，且有未落地项进入 Plan 渲染
    assert.ok(html.includes('data-model-kind="EventContract"'));
    assert.ok(html.includes('data-model-kind="WorkflowStateMachine"'));
    const planOnlyIds = data.liveModelOverview.plan.map((p) => p.targetLabel);
    assert.ok(planOnlyIds.includes('project-created'));
    assert.ok(planOnlyIds.includes('project-release-workflow'));

    // 4. 链接与导航入口可用，默认总览与原 journey 深链不变
    assert.ok(html.includes('view=models'));
    const items = assetNavigation(ctx)[0]!.items.find((n) => n.id === 'nav.assets')?.children ?? [];
    assert.ok(items.some((n) => n.id === 'assets.models'));
    assert.equal((await assetsCatalog.load(ctx, {})).kind, 'overview');
    assert.equal((await assetsCatalog.load(ctx, { view: 'journey' })).kind, 'journey');

    // 5. 证明页面纯消费预计算数据而非硬编码：用 createAppContext 注入自定义活模型投影，渲染内容随之变化
    const customOverview: LiveModelOverview = {
      ...data.liveModelOverview,
      title: '自定义活模型标题探针',
      presets: [{ ...data.liveModelOverview.presets[0]!, question: '自定义预设问题探针' }],
    };
    const customCtx = createAppContext({
      renderMode: 'ssr', projection: ctx.projection, showcase: ctx.showcase, catalog: ctx.catalog, liveModelOverview: customOverview,
      ...(ctx.modelGraph ? { modelGraph: ctx.modelGraph } : {}),
      ...(ctx.modelRealizations ? { modelRealizations: ctx.modelRealizations } : {}),
    });
    const customData = await assetsCatalog.load(customCtx, { view: 'models' });
    const customHtml = await DEFAULT_APP_RENDERER.render(assetsCatalog.view(customData));
    assert.ok(customHtml.includes('自定义活模型标题探针'));
    assert.ok(customHtml.includes('自定义预设问题探针'));
    assert.ok(!customHtml.includes(data.liveModelOverview.title));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
