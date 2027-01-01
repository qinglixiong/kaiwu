import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadAppContext } from '../../app/context.ts';
import { modulePageHtml } from '../../app/renderers/react/page.ts';
import { navigationRegistry, renderModulePage } from '../../app/registry.ts';
import { assetsModule } from '../../modules/assets/index.ts';

test('资产中心声明投影：槽位目录、外壳、组件、主题与契约都直接投影现行声明', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-assets-proj-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const reg = navigationRegistry(ctx);
    assert.deepEqual(reg.diagnostics, [], '资产中心动态导航声明不应有诊断');
    const navIds = [...reg.sections[0]!.items].flatMap((item) => item.children ?? []).map((item) => item.id);
    assert.ok(navIds.includes('assets.cat.slot'));
    assert.ok(navIds.includes('assets.cat.component'));
    assert.ok(navIds.includes('assets.cat.theme'));
    assert.ok(navIds.includes('assets.cat.contract'));

    const page = async (params: Record<string, string> = {}) => modulePageHtml(await renderModulePage(assetsModule.pages['assets.catalog']!, ctx, params));
    const slots = await page();
    assert.ok(slots.includes('槽位目录'));
    assert.ok(!slots.includes('项平台能力资产'), '资产中心内容区不再插入多余的页头说明');
    assert.ok(slots.includes('primary-nav') && slots.includes('detail-panel') && slots.includes('user-menu'));
    const slotDetail = await page({ slot: 'primary-nav' });
    // 投影只出版形态资产（shells/forms）；console / topnav 是实现，不出投影，这一口径没变。
    assert.ok(slotDetail.includes('sidebar-content') && slotDetail.includes('rail-content'), '槽位详情列出声明了这个槽位的形态资产');
    // 形态不进声明：槽位详情只说落在哪个区，真实长相交给实时预览。
    assert.equal(slotDetail.includes('side-panel'), false, '旧的手写形态名不该再出现在声明投影里');
    const brandDetail = await page({ slot: 'brand' });
    assert.ok(brandDetail.includes('品牌标识') && brandDetail.includes('开物 Kaiwu'));
    assert.ok(brandDetail.includes('在界面中的位置') && brandDetail.includes('技术信息（专业查看）'));
    assert.equal(brandDetail.includes('品牌色来自主题'), false, '品牌标识槽位不再重复展示主题色卡');
    assert.ok(brandDetail.includes('project-switcher'), '品牌槽位的承载去向仍是项目切换槽位');
    assert.ok(brandDetail.includes('kaiwu.brand.json'));

    const shell = await page({ asset: 'console', view: 'overview' });
    assert.ok(shell.includes('外壳声明投影') && shell.includes('物理区域') && shell.includes('槽位绑定'));
    assert.ok(shell.includes('data-kw-tabs="aw-end-mode"') && shell.includes('data-kw-tabs="aw-theme"'), '工作台端/主题切换也使用标准 Tabs 组件');
    assert.ok(shell.includes('导航承载能力'));
    assert.ok(shell.includes('aw-sketch-column') && shell.includes('aw-sketch-flow'), '侧列与内容列分开画，不是把区域平铺成一排');
    assert.ok(shell.includes('aw-sketch-float is-overlay is-end'), '浮层按贴边叠在内容之上，不再另起一行');
    assert.ok(/data-region="side"[\s\S]{0,400}?aw-sketch-chip/.test(shell), '区域里要写清落在这个位置的槽位');
    assert.ok(/data-region="content"[\s\S]{0,400}?页头/.test(shell), '内容区要标出页头与主内容');
    const navSlot = await page({ slot: 'primary-nav' });
    assert.ok(navSlot.includes('aw-sketch-chip is-focus">主导航'), '当前槽位在骨架里高亮');

    const component = await page({ component: 'table' });
    assert.ok(component.includes('状态矩阵') && component.includes('选中'), '状态矩阵按人话展示状态');
    // 组件详情是主从：令牌依赖与出处进从区检查器，主区只留身份、状态矩阵与活样例。
    const componentPage = assetsModule.pages['assets.catalog']!;
    const componentData = await componentPage.load(ctx, { component: 'table' });
    const componentDetail = await modulePageHtml({ title: '组件详情 · 从区', view: componentPage.insertionContent!(componentData as never)['contextual-detail'] });
    assert.ok(componentDetail.includes('--table-bg'), '令牌依赖没进从区检查器');

    const theme = await page({ 'theme-id': 'cockpit-theme' });
    assert.ok(theme.includes('驾驶舱主题') && theme.includes('项 CSS 变量'));
    assert.ok(/class="[^"]*kw-row kw-tabs[^"]*" data-kw-tabs="theme-type"/.test(theme), '类型页签使用标准 Tabs 组件与标准行容器');
    assert.ok(theme.includes('data-kw-tabs-value="color"') && theme.includes('data-kw-tabs-value="space"') && theme.includes('data-kw-tabs-value="font"'));
    assert.ok(/data-kw-tabs="color-family"/.test(theme), '颜色按语义家族提供二级 Tabs');
    assert.ok(theme.includes('data-kw-tabs-value="surface"') && theme.includes('data-kw-tabs-value="text"') && theme.includes('data-kw-tabs-value="state"'));
    assert.ok(theme.includes('data-kw-tabs-grid'), '页签组件带网格快速选择入口（弹层由 React 交互按需渲染）');
    assert.ok(theme.includes('role="tablist"') && theme.includes('role="tabpanel"'));
    assert.ok(theme.includes('data-kw-tabs-panel="theme-type"') && theme.includes('data-kw-tabs-panel="color-family"'));
    assert.ok(theme.includes('aw-token-color') && theme.includes('aw-token-bar') && theme.includes('aw-token-font-family'));
    assert.ok(theme.includes('--kw-s-color-surface-canvas') && theme.includes('--kw-s-space-card'));
    assert.ok(theme.includes('对 AI 说') && theme.includes('data-copy-prompt="使用驾驶舱主题的深色模式"'));
    assert.equal(theme.includes('换主题会发生什么'), false, '主题页只投影变量声明，不放叙述性流程文案');

    const contract = await page({ contract: 'shell-slots' });
    assert.ok(contract.includes('shell-slots') && contract.includes('kaiwu.shell-slots/4'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
