import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { renderModulePage } from '../../app/registry.ts';
import { modulePageHtml } from '../../app/renderers/react/page.ts';
import { loadAppContext } from '../../app/context.ts';
import { assetsModule } from '../../modules/assets/index.ts';
import { ASSET_VIEWS, BLOCK_IDS } from '../../app/showcase/react/blocks.ts';
import { SHELL_REGION_ROLE_PLACEMENT, SHELL_REGION_ROLES } from '../../public/contracts/shell-slots/src/index.ts';
import { GLOSSARY_KINDS, glossaryKeys } from '../../app/showcase/model/glossary.ts';

const here = path.dirname(new URL(import.meta.url).pathname);
const appDir = path.join(here, '../../app');
const read = (relative: string): string => fs.readFileSync(path.join(appDir, relative), 'utf8');

test('资产区块：每类资产都登记了视图，且登记区块都有渲染器', () => {
  for (const kind of ['slot', 'slot-card', 'shell', 'component', 'theme', 'contract'] as const) {
    const view = ASSET_VIEWS[kind];
    assert.ok(view && view.length > 0, `${kind} 必须登记区块清单`);
    assert.equal(view[0], 'identity', `${kind} 的第一个区块是身份信息`);
    for (const block of view) assert.ok(BLOCK_IDS.includes(block), `${kind} 的区块 ${block} 必须有渲染器`);
  }
});

test('资产区块：区块层只认事实，不读声明字段、不碰文件系统', () => {
  const blocks = read('showcase/react/blocks.ts');
  for (const forbidden of ['from \'node:fs\'', 'from \'./projection', 'loadAssetProjection', 'resolvedBindings', 'degradedTo', 'baseline', 'capabilities.json']) {
    assert.equal(blocks.includes(forbidden), false, `区块只吃事实位，不应出现声明细节：${forbidden}`);
  }
  assert.equal(blocks.includes('bindings'), false, '区块不直接消费声明里的绑定结构');
});

test('资产区块：页面模板不按资产手写结构，只做取资产与套视图', () => {
  const module = fs.readFileSync(path.join(appDir, '../modules/assets/page.ts'), 'utf8');
  for (const legacy of ['renderSlotList', 'renderSlotDetail', 'renderBrandDetail', 'renderShellDeclaration', 'renderComponentDetail', 'renderThemeDetail', 'renderContractDetail', 'tokenSpecimen', 'renderTabRow']) {
    assert.equal(module.includes(legacy), false, `资产中心不应再有按资产手写的页面函数：${legacy}`);
  }
  assert.ok(module.includes('renderAssetView'), '页面必须经区块装配输出');
});

test('资产词典：声明里出现的枚举值都能翻成人话', () => {
  const dictionaries: Record<string, Set<string>> = {};
  for (const kind of GLOSSARY_KINDS) dictionaries[kind] = new Set(glossaryKeys(kind));
  const gaps: string[] = [];
  const record = (kind: string, value: string | undefined): void => {
    if (!value) return;
    if (!dictionaries[kind]?.has(value)) gaps.push(`${kind}:${value}`);
  };
  return (async () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-assets-blocks-')));
    try {
      const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
      for (const slot of ctx.projection.slots) {
        record('group', slot.group);
        for (const layout of slot.layouts) {
          record('state', layout.state);
          for (const binding of [...layout.bindings, ...(layout.resolvedBindings ?? [])]) {
            record('presentation', binding.presentation);
            record('breakpoint', binding.breakpoint);
          }
        }
      }
      for (const shell of ctx.projection.shells) {
        for (const region of shell.regions) record('role', region.role);
        for (const slot of shell.slots) record('state', slot.state);
      }
      for (const component of ctx.projection.components) {
        record('maturity', component.maturity);
        for (const state of component.states) record('componentState', state.name);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    assert.deepEqual([...new Set(gaps)].sort(), [], '声明里出现了词典没有的枚举值：新增取值要在 glossary.ts 补人话，展示层才算零改动');
  })();
});

test('资产目录：卡片覆盖全部槽位，分布数字与声明一致', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-assets-cards-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const html = await modulePageHtml(await renderModulePage(assetsModule.pages['assets.catalog']!, ctx, {}));
    for (const slot of ctx.projection.slots) {
      assert.ok(html.includes(`/assets/catalog/?slot=${slot.id}`), `目录必须给出${slot.label}的入口`);
    }
    const total = ctx.projection.shells.length;
    for (const slot of ctx.projection.slots) {
      const detail = await modulePageHtml(await renderModulePage(assetsModule.pages['assets.catalog']!, ctx, { slot: slot.id }));
      const counts = slot.layouts.reduce((sum, layout) => sum + 1, 0);
      assert.equal(counts, total, `${slot.label}的落点数量必须等于外壳数量`);
      if (total === 0) continue;
      assert.ok(detail.includes(slot.description) || slot.description === '', `${slot.label}详情要带上契约里的承载说明`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('外壳详情：绑定表行数与声明槽位数一致，降级行给出实际承载位置', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-assets-shell-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    for (const shell of ctx.projection.shells) {
      const html = await modulePageHtml(await renderModulePage(assetsModule.pages['assets.catalog']!, ctx, { asset: shell.id }));
      const rows = (html.match(/class="table__row"/g) ?? []).length;
      assert.ok(rows >= shell.slots.length, `${shell.title}的绑定表必须列出全部槽位`);
      for (const slot of shell.slots.filter((item) => item.degradedTo)) {
        assert.ok(html.includes('由「'), `${shell.title}里合并降级的槽位要说明由谁承载`);
      }
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('区域排布语义：每个角色都说明它是常驻区还是浮层，浮层还说明贴哪条边', () => {
  for (const role of SHELL_REGION_ROLES) {
    const placement = SHELL_REGION_ROLE_PLACEMENT[role];
    assert.ok(placement, `${role} 必须有排布语义`);
    assert.ok(placement.layer === 'inline' || placement.layer === 'floating', `${role} 的层必须是 inline 或 floating`);
    assert.ok(placement.edge === 'start' || placement.edge === 'end', `${role} 必须说明贴哪条边`);
    if (placement.layer === 'inline') assert.ok(placement.axis === 'column' || placement.axis === 'row', `${role} 常驻区必须说明走向`);
    else assert.equal(placement.axis, undefined, `${role} 是浮层，不参与主排列走向`);
  }
});

test('声明与渲染一致：外壳声明的每个区域在装配里恰有一个同名容器，常驻区顺序与声明一致', () => {
  const layouts = ['console', 'topnav'] as const;
  for (const layout of layouts) {
    const source = fs.readFileSync(path.join(here, `../../frontend/shells/implementations/${layout}/src/bindings/react.ts`), 'utf8');
    const capabilities = JSON.parse(fs.readFileSync(path.join(here, `../../frontend/shells/implementations/${layout}/appearance/capabilities.json`), 'utf8')) as {
      regions: Array<{ id: string; role: string }>;
    };
    assert.ok(capabilities.regions.length > 0, `${layout} 必须声明区域`);
    const indexOfRegion = (id: string): number => source.indexOf(`'data-region': '${id}'`);
    for (const region of capabilities.regions) {
      assert.notEqual(indexOfRegion(region.id), -1, `${layout} 声明的区域 ${region.id} 必须在装配里打上同名 data-region`);
    }
    const inline = capabilities.regions.filter((region) => SHELL_REGION_ROLE_PLACEMENT[region.role as keyof typeof SHELL_REGION_ROLE_PLACEMENT].layer === 'inline');
    const ascending = inline.map((region) => indexOfRegion(region.id));
    assert.deepEqual(ascending, [...ascending].sort((a, b) => a - b), `${layout} 常驻区在装配里的顺序应与声明顺序一致`);
  }
});

test('组件详情：活样例来自组件自己的声明，页面不贴任何运行截图', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-assets-component-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    for (const component of ctx.projection.components) {
      const html = await modulePageHtml(await renderModulePage(assetsModule.pages['assets.catalog']!, ctx, { component: component.id }));
      assert.equal(html.includes('aw-shots'), false, `${component.id} 不得再贴运行截图：资产中心只做声明投影`);
      assert.equal(html.includes('/evidence/artifact/'), false, `${component.id} 不得引用证据位图`);
      if (component.previews.length === 0) {
        assert.equal(html.includes('活样例'), false, `${component.id} 没有声明故事时不画活样例区块`);
      } else {
        assert.ok(html.includes('活样例'), `${component.id} 要提供活样例入口`);
        for (const story of component.previews) {
          const href = `/assets/catalog/?asset=${encodeURIComponent(component.id)}&story=${encodeURIComponent(story.id)}`.replace(/&/g, '&amp;');
          assert.ok(html.includes(href), `${component.id} 的活样例 ${story.id} 要能直接打开`);
        }
      }
      for (const gap of component.gaps) {
        const escaped = gap.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        assert.ok(html.includes(escaped), `${component.id} 的已知缺口要露出来：${gap}`);
      }
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('契约详情：协议标识、公开面与依赖方来自声明，缺依赖时如实说明', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-assets-contract-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    for (const contract of ctx.projection.contracts) {
      const html = await modulePageHtml(await renderModulePage(assetsModule.pages['assets.catalog']!, ctx, { contract: contract.id }));
      assert.ok(html.includes('谁依赖它'), `${contract.id} 要回答被谁依赖`);
      if (contract.schemaId) assert.ok(html.includes(contract.schemaId), `${contract.id} 要露出协议标识 ${contract.schemaId}`);
      for (const dependent of contract.dependents) assert.ok(html.includes(dependent.id), `${contract.id} 要列出依赖它的资产 ${dependent.id}`);
      for (const line of contract.publicSurface) assert.ok(html.includes(line.replace(/</g, '&lt;').replace(/>/g, '&gt;')), `${contract.id} 的公开面要出现在技术区`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('主题详情：每个分组都给出自己的读数方式，不共用一条只对颜色成立的总说明', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-assets-theme-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    for (const theme of ctx.projection.themes) {
      const html = await modulePageHtml(await renderModulePage(assetsModule.pages['assets.catalog']!, ctx, { 'theme-id': theme.id }));
      const notes = (html.match(/class="kw-muted aw-group-note"/g) ?? []).length;
      const colorGroups = theme.groups.filter((group) => group.subgroups && group.subgroups.length > 0).length;
      assert.ok(notes >= theme.groups.length - colorGroups, `${theme.title} 每个非颜色分组都要有读数说明`);
      for (const group of theme.groups) {
        if (group.subgroups && group.subgroups.length > 0) continue;
        assert.ok(html.includes(group.label), `${theme.title} 要列出分组 ${group.label}`);
      }
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
