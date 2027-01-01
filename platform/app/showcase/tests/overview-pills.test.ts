import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_APP_RENDERER } from '../../renderers/index.ts';
import { loadAppContext } from '../../context.ts';
import { assetsCatalog } from '../../../modules/assets/page.ts';
import { regionTones } from '../react/overview.ts';

function tabsGroupText(html: string, tabsKey: string): string {
  const start = html.indexOf(`data-kw-tabs="${tabsKey}"`);
  assert.ok(start >= 0, `应渲染 tabsKey=${tabsKey} 的标准页签组`);
  const rest = html.slice(start);
  const end = rest.indexOf('</div></div>');
  return rest.slice(0, end > 0 ? end : 2000);
}

test('资产总览行业标准层级：体系（应用外壳/槽位）→ 库（模板库/组件库/主题库）→ 地基（契约）六项排列，主题族为真实多套', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-ov-std-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const render = async (params: Record<string, string>): Promise<string> => {
      const data = await assetsCatalog.load(ctx, params);
      return DEFAULT_APP_RENDERER.render(assetsCatalog.view(data));
    };

    const html = await render({ view: 'overview' });
    assert.ok(html.includes('data-aw-ov-top="app"'), '默认进入「应用」主体：完整预览 + 维度条');
    assert.ok(html.includes('data-aw-ov-dims'), '应用层把五个封闭维度摊成一条');
    assert.ok((html.match(/data-kw-tabs="ov-dim-/g) ?? []).length === 5, '五维各有一组候选，来自平台声明');
    assert.ok(html.includes('data-aw-ov-page-layout="single"'), '根属性暴露当前页面分区');
    const split = await render({ view: 'overview', pageLayout: 'split-detail' });
    assert.ok(split.includes('data-aw-ov-page-layout="split-detail"'), '切换分区只改这一维，其余保持');
    assert.ok(html.includes('data-ov-sub-row'));
    assert.ok(!html.includes('kw-cdrop'));

    const topStart = html.indexOf('data-kw-tabs="ov-top"');
    const topGroup = html.slice(topStart, topStart + 2000);
    const labels = ['布局', '槽位', '应用', '模板库', '组件库', '主题库', '契约'];
    const positions = labels.map((label) => topGroup.indexOf(`>${label}<`));
    assert.ok(positions.every((pos) => pos >= 0), '一级资产大类标签齐全，且布局排第一');
    assert.ok(positions.every((pos, i) => i === 0 || pos > (positions[i - 1] ?? -1)), '一级顺序正确');
    assert.ok(!topGroup.includes('布局区域'), '布局区域不单独作一级按钮');
    assert.ok(html.includes('data-aw-ov-library'), '模板库是预览区外的独立入口，不塞进预览区');
    assert.ok(!html.includes('data-kw-tabs="ov-instance"'), '预览区不出现模板实例/案例条');

    const shellHtml = await render({ view: 'overview', facet: 'layout' });
    assert.ok(tabsGroupText(shellHtml, 'ov-shell').includes('全画布'), '布局行第一项就是只有主内容区的全画布');
    assert.ok(tabsGroupText(shellHtml, 'ov-shell').includes('顶栏 + 页签 + 侧栏 + 内容 + 底栏'), '五区形态在清单里');
    const formTitles = [
      '全画布', '顶栏 + 内容', '侧栏 + 内容', '图标条 + 内容', '图标条 + 二级面板 + 内容',
      '顶栏 + 侧栏 + 内容（侧栏通高）', '顶栏通宽 + 侧栏 + 内容', '顶栏 + 侧栏 + 内容 + 底栏',
      '顶栏 + 页签 + 内容', '顶栏 + 页签 + 侧栏 + 内容 + 底栏', '顶栏 + 内容 + 底部导航',
      '侧栏 + 内容 + 底部面板 + 状态栏', '三层上带 + 侧栏 + 内容 + 底栏',
    ];
    assert.ok(formTitles.every((title) => shellHtml.includes(title)), '13 种布局形态一次列全');
    assert.ok(!html.includes('data-kw-tabs="ov-shell"'), '应用层第二行是维度条，不铺子项页签');
    assert.ok(!html.includes('data-kw-tabs="ov-region-tab"'), '区域不再单独占一行胶囊');
    assert.ok(shellHtml.includes('data-ov-insp-tabs') && shellHtml.includes('data-kw-tabs="ov-insp"'), '外壳层右侧详情区提供按分区/按槽位切换');
    assert.ok(!html.includes('aw-ov-region-list') && !html.includes('data-ov-pick-region="side"'), '画布已标注分区，右侧不重复列分区清单');
    assert.ok(shellHtml.includes('点画布上的分区查看槽位'), '外壳层未选分区时给出可操作引导');
    assert.ok(html.includes('"tones"'), '分区色板映射随页面数据下发');
    const payloadMatch = /<script type="application\/json" data-aw-ov-data="">([\s\S]*?)<\/script>/.exec(html);
    assert.ok(payloadMatch, '总览下发锚点投影数据');
    const payload = JSON.parse(payloadMatch[1]!) as { slots: Array<{ id: string; anchorSelector: string }> };
    const anchorOf = (id: string): string => payload.slots.find((slot) => slot.id === id)?.anchorSelector ?? '';
    assert.equal(anchorOf('primary-nav'), '[data-kw-slot~="primary-nav"]', '锚点选择器来自平台 data-kw-slot 契约');
    assert.equal(anchorOf('brand'), '[data-kw-slot~="project-switcher"]', '降级槽位复用目标槽位的平台锚点');
    assert.ok(!html.includes('.kw-project-switch') && !html.includes('#account-trigger'), '展示层不再手写 DOM 选择器字典');
    const sideDetail = await render({ view: 'overview', facet: 'layout', region: 'side' });
    assert.ok(sideDetail.includes('data-ov-slot-item="primary-nav"') && sideDetail.includes('aw-ov-slot-detail-list'), '选中分区后右侧信息主体切换为槽位明细列表');
    assert.ok(!sideDetail.includes('data-ov-slot-item="tabs"'), '侧边分区明细只含本分区的槽位');
    const flatSlots = await render({ view: 'overview', facet: 'layout', insp: 'slot' });
    assert.ok(flatSlots.includes('data-aw-ov-insp="slot"') && flatSlots.includes('aw-ov-slot-row'), '按槽位视角平铺全量槽位列表');
    assert.ok(flatSlots.includes('data-ov-slot-item="primary-nav"') && flatSlots.includes('data-ov-slot-item="tabs"'), '平铺列表不受分区筛选限制');
    assert.ok(!flatSlots.includes('aw-ov-region-list'), '按槽位视角同样不列分区清单');
    assert.ok(tabsGroupText(html, 'ov-theme').includes('深色') && tabsGroupText(html, 'ov-theme').includes('浅色'),
      '画布工具条提供当前主题自带的明暗模式');
    for (const end of ['desktop', 'tablet', 'mobile']) {
      assert.ok(html.includes(`data-ov-device="${end}"`) && html.includes('<svg'), `端切换提供 ${end} 图标按钮`);
    }

    // 没有活样例的布局形态，画布按自己的格网声明画出来：切完形状就变，不靠手工截图。
    const rail = await render({ view: 'overview', facet: 'layout', shell: 'rail-panel-content' });
    assert.ok(rail.includes('data-aw-ov-partition="rail-panel-content"'), '布局形态按自己的格网声明成画');
    for (const region of ['rail', 'panel', 'content']) {
      assert.ok(rail.includes(`data-aw-ov-region-box="${region}"`), `分区 ${region} 有自己的盒子`);
    }
    assert.ok(rail.includes('data-aw-ov-canvas-slot="primary-nav"'), '槽位落点画在它所属的分区里');
    const mono = await render({ view: 'overview', facet: 'layout', shell: 'full-canvas' });
    assert.equal((mono.match(/data-aw-ov-region-box=/g) ?? []).length, 1, '全画布只有一个主内容区');

    const themeHtml = await render({ view: 'overview', facet: 'theme', themeFamily: 'paper-theme' });
    for (const family of ['cockpit-theme', 'paper-theme', 'indigo-theme']) {
      assert.ok(themeHtml.includes(`data-ov-theme-family="${family}"`), `主题检查器列出真实主题族 ${family}`);
    }
    assert.ok(themeHtml.includes('data-aw-ov-theme-family="paper-theme"'), '切换主题族写入预览区状态');

    const slotHtml = await render({ view: 'overview', facet: 'slot' });
    assert.ok(slotHtml.includes('data-aw-ov-top="slot"'));
    assert.ok(tabsGroupText(slotHtml, 'ov-item').includes('主导航'), '槽位一级展示槽位清单');

    const legacy = await render({ view: 'overview', facet: 'region' });
    assert.ok(legacy.includes('data-aw-ov-top="layout"'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('模板库独立卡片视图与加载闭环：选中后加载到预览区，换主题族/明暗/案例只改对应坐标，非法组合明确拒绝', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-ov-tpl-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const render = async (params: Record<string, string>): Promise<string> => {
      const data = await assetsCatalog.load(ctx, params);
      return DEFAULT_APP_RENDERER.render(assetsCatalog.view(data));
    };
    const library = await render({ view: 'library' });
    assert.ok(library.includes('data-aw-lib-card="console-operations:overview"'), '模板库按案例展开缩略卡片');
    assert.ok(library.includes('data-aw-lib-card="console-operations:delivery"'), '同一实例的不同案例各自成卡');
    assert.ok(library.includes('data-aw-lib-card="topnav-workspace:projects"'), '模板库列出全部已登记实例');
    assert.ok(library.includes('保留位') && library.includes('private-registry'), '源适配器并列位如实展示');
    assert.ok(library.includes('返回资产总览'), '模板库可返回总览');

    const cardHref = /href="([^"]*view=library[^"]*)"/.exec(library)?.[1];
    const loadHref = /data-aw-lib-card="console-operations:delivery"[^>]*href="([^"]+)"/.exec(library)?.[1];
    assert.ok(cardHref, '模板库筛选链接存在');
    assert.ok(loadHref && loadHref.includes('instance=console-operations') && loadHref.includes('case=delivery'),
      '卡片链接携带实例与案例坐标');

    const base = await render({ view: 'overview', instance: 'console-operations', case: 'delivery' });
    assert.ok(base.includes('data-aw-ov-loaded-instance="console-operations"'), '选中卡片后加载到预览区');
    assert.ok(base.includes('data-aw-ov-fullscreen'), '授权允许时提供全屏试玩入口');
    assert.ok(base.includes('侧边导航外壳') && base.includes('驾驶舱运营台'), '实例坐标与标题来自目录投影');
    assert.ok(base.includes('case=delivery'), '预览 iframe 携带案例内容变量');

    const paper = await render({ view: 'overview', instance: 'console-operations', themeFamily: 'paper-theme', theme: 'dark' });
    assert.ok(paper.includes('data-aw-ov-theme-family="paper-theme"'), '换主题族只改主题族坐标');
    assert.ok(paper.includes('data-aw-ov-theme="dark"'), '明暗是主题自带模式坐标');
    assert.ok(paper.includes('themeFamily=paper-theme'), '预览 iframe 落到主题族样式');
    assert.ok(paper.includes('侧边导航外壳'), '换主题族不改变外壳坐标');

    const topnav = await render({ view: 'overview', instance: 'topnav-workspace', case: 'projects' });
    assert.ok(topnav.includes('data-aw-ov-shell="topnav"') && topnav.includes('data-aw-ov-loaded-instance="topnav-workspace"')
      && topnav.includes('case=projects'), '换实例与案例可复现视图');

    const invalid = await render({ view: 'overview', instance: 'console-operations', shell: 'ghost-shell' });
    assert.ok(invalid.includes('data-aw-ov-instance-error') && invalid.includes('coordinates.shell'), '非法组合明确拒绝而非静默降级');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('分区稳定着色：按身份映射且新增分区不改变已有分区颜色', () => {
  const before = regionTones([{ id: 'side' }, { id: 'header' }, { id: 'content' }]);
  const after = regionTones([{ id: 'side' }, { id: 'header' }, { id: 'content' }, { id: 'drawer' }]);
  assert.equal(new Set(Object.values(before)).size, 3, '不同分区分配不同色板槽位');
  assert.equal(new Set(Object.values(after)).size, 4, '新增分区仍不撞色');
  for (const id of ['side', 'header', 'content']) {
    assert.equal(after[id], before[id], `追加分区不得改变 ${id} 的颜色`);
  }
  assert.deepEqual(regionTones([{ id: 'side' }, { id: 'header' }]), {
    side: before['side'],
    header: before['header'],
  }, '同一组分区身份在不同声明中颜色一致');
});
