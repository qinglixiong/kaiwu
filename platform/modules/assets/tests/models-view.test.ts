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
import { MODEL_LAYERS, modelSpecKey, resolveModelSelection, specAssetTarget } from '../model-taxonomy.ts';
import { DESIGN_TOKEN_VAR_NAMES } from '../models-contract-demos.ts';
import type { LiveModelOverview } from '../../../model/live-model-overview.ts';
import type { ModelLayerDef } from '../model-taxonomy.ts';

function layerOfCard(layers: readonly ModelLayerDef[], kind: string): ModelLayerDef {
  const hit = layers.find((l) => l.kindGroups.some((g) => g.kinds.includes(kind)));
  assert.ok(hit, `kind ${kind} 未归入任何模型分层`);
  return hit;
}

function decodeAttr(raw: string): string {
  return raw.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;/g, "'");
}

async function renderModels(ctx: Parameters<typeof assetsCatalog.load>[0], params: Record<string, string>): Promise<{ data: Awaited<ReturnType<typeof assetsCatalog.load>>; html: string }> {
  const data = await assetsCatalog.load(ctx, params);
  const html = await DEFAULT_APP_RENDERER.render(assetsCatalog.view(data));
  return { data, html };
}

test('模型知识分层：7 层不重不漏覆盖全部 100 个规范，资产与令牌映射全部指向真实声明', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-model-taxonomy-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const overview = ctx.liveModelOverview;
    const kindsInLayers = MODEL_LAYERS.flatMap((l) => l.kindGroups.flatMap((g) => g.kinds));
    assert.equal(new Set(kindsInLayers).size, kindsInLayers.length, '同一 kind 不应重复出现在多个分层');

    const expectedKinds = new Set(overview.kindSections.map((s) => s.kind));
    assert.deepEqual(new Set(kindsInLayers), expectedKinds);

    const allCards = overview.kindSections.flatMap((s) => s.cards);
    assert.equal(allCards.length, overview.counts.totalSpecs);
    const seenRefs = new Set<string>();
    const themeId = ctx.projection.themes[0]?.id;
    const tokenNames = new Set((ctx.projection.themes[0]?.tokens ?? []).map((t) => t.name));

    for (const card of allCards) {
      const key = modelSpecKey(card);
      assert.ok(!seenRefs.has(key), `规范重复：${key}`);
      seenRefs.add(key);
      const layer = layerOfCard(MODEL_LAYERS, card.kind);
      const resolved = resolveModelSelection(overview, { mLayer: layer.id, mSpec: key });
      assert.equal(modelSpecKey(resolved.selectedCard), key, `深链直达失败：${key}`);

      const target = specAssetTarget(card, themeId);
      if (target?.previewAsset) {
        const existsInDeclarations = ctx.showcase.some((c) => c.asset === target.previewAsset)
          || ctx.projection.components.some((c) => c.id === target.previewAsset)
          || ctx.projection.shells.some((sh) => sh.id === target.previewAsset);
        assert.ok(existsInDeclarations, `预览资产必须对应真实声明资产：${target.previewAsset}`);
      }
      if (target?.detailParams?.['component']) {
        assert.ok(ctx.projection.components.some((c) => c.id === target.detailParams!['component']));
      }
      if (target?.detailParams?.['slot']) {
        assert.ok(ctx.projection.slots.some((s) => s.id === target.detailParams!['slot']));
      }
      if (target?.detailParams?.['asset']) {
        const id = target.detailParams['asset'];
        assert.ok(ctx.projection.shells.some((sh) => sh.id === id) || ctx.projection.pageTemplates.some((t) => t.id === id));
      }
      if (card.kind === 'DesignToken') {
        const varName = DESIGN_TOKEN_VAR_NAMES[card.name];
        assert.ok(varName, `设计令牌缺少 CSS 变量映射：${card.name}`);
        assert.ok(tokenNames.has(varName), `映射的 CSS 变量必须真实存在于主题声明：${varName}`);
      }
    }
    assert.equal(seenRefs.size, 100);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('模型与配置工作台：合并导航、活样例画布、契约互动演示、试算保留选中态、AI 简报与资产身份卡双向互通', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-model-explorer-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });

    // 1. 默认入口与左侧导航合并
    const { html: defaultHtml } = await renderModels(ctx, { view: 'models' });
    assert.ok(defaultHtml.includes('data-model-explorer'));
    assert.ok(defaultHtml.includes('data-live-models'));
    for (const l of MODEL_LAYERS) assert.ok(defaultHtml.includes(`data-model-layer="${l.id}"`));
    const items = assetNavigation(ctx)[0]!.items.find((n) => n.id === 'nav.assets')?.children ?? [];
    const modelNav = items.find((n) => n.id === 'assets.models');
    assert.ok(modelNav && modelNav.labelKey === '模型与配置');
    assert.ok(!items.some((n) => n.id === 'assets.journey'));
    assert.equal((await assetsCatalog.load(ctx, {})).kind, 'overview');
    assert.equal((await assetsCatalog.load(ctx, { view: 'journey' })).kind, 'journey');

    // 2. 组件规范：真实活样例 iframe + 深色参数 + 资产详情链接 + 简报按钮
    const { html: buttonHtml, data: buttonData } = await renderModels(ctx, { view: 'models', mLayer: 'components', mSpec: 'Component/button', mTheme: 'dark' });
    assert.equal(buttonData.title, '资产中心 · 模型与配置');
    assert.ok(buttonHtml.includes('data-canvas-mode="preview"'));
    assert.ok(buttonHtml.includes('data-model-preview-iframe'));
    assert.ok(buttonHtml.includes('data-preview-asset="button"'));
    assert.ok(buttonHtml.includes('data-model-spec-selected="Component/button"'));
    assert.ok(buttonHtml.includes('mTheme=dark'));
    assert.ok(buttonHtml.includes('data-model-brief-button'));
    assert.ok(buttonData.modelBriefMarkdown?.includes('kaiwu.context-slice/1'));
    assert.ok(buttonData.modelBriefMarkdown?.includes('Component/button'));
    const briefMatch = buttonHtml.match(/data-copy-prompt="([^"]*)"/);
    assert.ok(briefMatch && decodeAttr(briefMatch[1]!).includes('Component/button'));

    // 无独立活样例故事的组件（cascade-nav）如实展示真实公开面，不伪造预览 iframe
    const { html: cnavHtml } = await renderModels(ctx, { view: 'models', mLayer: 'components', mSpec: 'Component/cascade-nav' });
    assert.ok(cnavHtml.includes('data-component-surface-demo'));
    assert.ok(!cnavHtml.includes('data-model-preview-iframe'));

    // 3. 状态机契约演示：事件链接真实按契约迁移状态，非法状态回落初始状态
    const fsmParams = { view: 'models', mLayer: 'data-api', mKind: 'api-event', mSpec: 'WorkflowStateMachine/toast-visibility-fsm' };
    const { html: fsmOpenHtml } = await renderModels(ctx, fsmParams);
    assert.ok(fsmOpenHtml.includes('data-contract-demo="WorkflowStateMachine"'));
    assert.ok(fsmOpenHtml.includes('data-fsm-state="open"'));
    assert.ok(fsmOpenHtml.includes('data-fsm-event="toast/close"'));
    assert.ok(!fsmOpenHtml.includes('data-fsm-event="toast/open"'), 'open 状态下不应把 toast/open 列为可触发事件');
    const { html: fsmClosedHtml } = await renderModels(ctx, { ...fsmParams, mNode: 'closed' });
    assert.ok(fsmClosedHtml.includes('data-fsm-state="closed"'));
    assert.ok(fsmClosedHtml.includes('data-fsm-event="toast/open"'));

    // 4. 权限策略角色切换交互
    const { html: authzHtml } = await renderModels(ctx, {
      view: 'models', mLayer: 'data-api', mKind: 'authz-external', mSpec: 'AuthzPolicy/cross-tenant-deny', mRole: 'member（租户普通成员）',
    });
    assert.ok(authzHtml.includes('data-authz-effect="deny"'));
    assert.ok(authzHtml.includes('member（租户普通成员）'));

    // 5. 配置试算联动：存储维度前置高亮，且试算链接保留 mLayer / mSpec
    const { html: switchHtml } = await renderModels(ctx, {
      view: 'models', mLayer: 'data-api', mKind: 'storage', mSpec: 'StoragePort/record-store', cfgStore: 'sqlite-store',
    });
    assert.ok(switchHtml.includes('data-preview-dimension="storage"'));
    assert.ok(switchHtml.includes('data-preview-focus="true"'));
    const optMatch = switchHtml.match(/<a [^>]*href="([^"]+)"[^>]*data-option-id="web-store"/);
    assert.ok(optMatch, '应渲染 Web 存储试算胶囊链接');
    const optHref = decodeAttr(optMatch[1]!);
    assert.ok(optHref.includes('cfgStore=web-store'), `试算链接应带目标配置：${optHref}`);
    assert.ok(optHref.includes('mSpec=StoragePort%2Frecord-store'), `试算链接应保留当前选中规范：${optHref}`);
    assert.ok(switchHtml.includes('切换预检通过'));

    // 预留位试算仍被明确拦截
    const { html: blockedHtml } = await renderModels(ctx, { view: 'models', mLayer: 'runtime', mKind: 'framework', mSpec: 'RenderFramework/react', cfgDeploy: 'node-host' });
    assert.ok(blockedHtml.includes('data-switch-preview-status="blocked"'));
    assert.ok(blockedHtml.includes('切换已拦截：没有改动任何文件'));

    // 6. 资产详情页反向模型身份卡 → 点击跳回工作台对应规范
    for (const [params, expectedSpec] of [
      [{ component: 'button' }, 'Component/button'],
      [{ slot: 'primary-nav' }, 'ShellSlot/primary-nav'],
      [{ asset: 'console' }, 'Shell/console-shell'],
      [{ 'theme-id': ctx.projection.themes[0]!.id }, 'Theme/brand-theme'],
    ] as const) {
      const d = await assetsCatalog.load(ctx, { ...params });
      const h = await DEFAULT_APP_RENDERER.render(assetsCatalog.view(d));
      assert.ok(h.includes('data-model-identity-card'), `资产详情缺少模型身份卡：${JSON.stringify(params)}`);
      assert.ok(h.includes(`data-identity-spec="${expectedSpec}"`), `身份卡对应规范不符：${expectedSpec}`);
      const linkMatch = h.match(/<a [^>]*href="([^"]+)"[^>]*data-model-identity-link/);
      assert.ok(linkMatch, '身份卡应含返回工作台链接');
      const decoded = decodeURIComponent(decodeAttr(linkMatch[1]!));
      assert.ok(decoded.includes(`mSpec=${expectedSpec}`), `身份卡链接应指向对应规范：${decoded}`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('模型工作台纯消费预计算投影而非硬编码，越界 URL 参数安全回落', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-model-probe-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const customOverview: LiveModelOverview = {
      ...ctx.liveModelOverview,
      kindSections: ctx.liveModelOverview.kindSections.map((s) => s.kind !== 'Component' ? s : {
        ...s,
        cards: s.cards.map((c) => c.name !== 'button' ? c : { ...c, businessMeaning: '自定义按钮语义探针-XYZ' }),
      }),
    };
    const customCtx = createAppContext({
      renderMode: 'ssr', projection: ctx.projection, showcase: ctx.showcase, catalog: ctx.catalog, liveModelOverview: customOverview,
      learningJourney: ctx.learningJourney,
      ...(ctx.modelGraph ? { modelGraph: ctx.modelGraph } : {}),
      ...(ctx.modelRealizations ? { modelRealizations: ctx.modelRealizations } : {}),
    });
    const { html: customHtml } = await renderModels(customCtx, { view: 'models', mLayer: 'components', mSpec: 'Component/button' });
    assert.ok(customHtml.includes('自定义按钮语义探针-XYZ'));

    // 越界参数不报错且回落到合法选中项
    const { data: fallbackData, html: fallbackHtml } = await renderModels(ctx, { view: 'models', mLayer: 'no-such-layer', mSpec: 'Bad/kind', mState: 'unknown' });
    assert.equal(fallbackData.kind, 'models');
    assert.ok(fallbackHtml.includes('data-model-explorer'));
    // 子类「全部」默认项与计数口径一致
    const allDataApi = resolveModelSelection(ctx.liveModelOverview, { mLayer: 'data-api' });
    assert.equal(allDataApi.kindGroup, null);
    assert.equal(allDataApi.scopeTotalCount, 31);
    assert.equal(allDataApi.visibleCards.length, 31);
    const apiEventOnly = resolveModelSelection(ctx.liveModelOverview, { mLayer: 'data-api', mKind: 'api-event' });
    assert.equal(apiEventOnly.scopeTotalCount, 16);
    const { html: subHtml } = await renderModels(ctx, { view: 'models', mLayer: 'data-api', mKind: 'api-event' });
    assert.ok(subHtml.includes('data-model-kind-group="all"'));
    assert.ok(subHtml.includes('本子类共 16 个规范'));
    assert.ok(!subHtml.includes('本子类共 31 个规范'));
    assert.ok(subHtml.includes('页面试算起点基准'));
    const { html: trialHtml } = await renderModels(ctx, { view: 'models', mLayer: 'data-api', mSpec: 'StoragePort/record-store', cfgStore: 'web-store' });
    assert.ok(trialHtml.includes('试算目标组合（仅页面试算，未改动项目代码）'));

    const sel = resolveModelSelection(ctx.liveModelOverview, { mLayer: 'data-api', mKind: 'storage', mState: 'missing' });
    assert.ok(sel.selectedCard);
    assert.ok(sel.visibleCards.every((c) => c.state !== 'ready'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
