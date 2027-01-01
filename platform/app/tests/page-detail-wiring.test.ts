/**
 * 从区内容的接线：页面给出「框架无关节点」，经轨道进外壳模型，最后落到从区格。
 * 这层不验资产内容本身，只验四个接缝：轨道透传、模型不丢、真实页面声明成立、声明能过装配校验。
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { contentTracksFor } from '../render.ts';
import { assertPageLayoutUsage } from '../page-layout-usage.ts';
import { buildConsoleShellModel } from '../../frontend/shells/implementations/console/src/model.ts';
import { assetsCatalog } from '../../modules/assets/page.ts';
import type { ShellLayoutBinding } from '../types.ts';

const binding = (layoutId: string, consumesContentTracks?: boolean): ShellLayoutBinding => ({
  layoutId,
  framework: 'test',
  ...(consumesContentTracks === undefined ? {} : { consumesContentTracks }),
  navigation: () => ({ sections: [], breadcrumb: [], root: { labelKey: 'x' } }) as never,
  navigationModel: () => ({ navSections: undefined, local: false }),
  shellModel: () => ({}),
  shell: () => null,
});

describe('插入点内容接线', () => {
  it('轨道按插入点把内容放进它声明所属的区，原样带给外壳', () => {
    const node = { kind: 'node' };
    const tracks = contentTracksFor(binding('console', true), 'split-detail', {
      insertions: [{ point: 'primary-content', kind: 'content' }, { point: 'contextual-detail', kind: 'detail' }],
      contents: { 'contextual-detail': node },
    });
    assert.equal(tracks?.regions.find((region) => region.id === 'detail')?.content, node, '从区节点被换成了别的东西');
    assert.ok(tracks?.regions.find((region) => region.id === 'primary')?.content === undefined, '主区不该被塞插入点内容');
  });

  it('没给内容就不出现该字段：单栏与省略内容的页面渲染结果不变', () => {
    const tracks = contentTracksFor(binding('console', true), 'split-detail');
    assert.ok(tracks?.regions.every((region) => region.content === undefined), '没声明内容却出现了内容字段');
  });

  it('给了没声明的插入点立刻报错：内容不许悄悄消失', () => {
    assert.throws(() => contentTracksFor(binding('console', true), 'split-detail', { contents: { 'contextual-detail': {} } }), /没有在页面声明里列出/);
  });

  it('外壳模型不丢从区节点', () => {
    const node = { kind: 'node' };
    const model = buildConsoleShellModel({
      brand: { fullName: '甲', internationalName: 'A' },
      workspaceName: '工作区',
      projectCount: 0,
      nav: { sections: [], breadcrumb: [], root: { labelKey: 'x' } },
      hrefFor: (target: { route?: string }) => target.route ?? '#',
      summaryItems: [],
      contentTracks: { layoutId: 'split-detail', columns: 'a', regions: [{ id: 'primary', scroll: 'scroll' }, { id: 'detail', scroll: 'scroll', content: node }] },
    } as never);
    const tracks = (model as { contentTracks?: { cells?: readonly { region: string; node?: unknown }[] } }).contentTracks;
    assert.equal(tracks?.cells?.find((cell) => cell.region === 'detail')?.node, node, '模型装配把从区节点丢了');
  });

  it('真实页面只在组件详情声明主从，其它视图仍是单栏', () => {
    assert.equal(assetsCatalog.layoutOf?.({ kind: 'component' } as never), 'split-detail');
    assert.equal(assetsCatalog.layoutOf?.({ kind: 'overview' } as never), undefined);
    assert.equal(assetsCatalog.layoutOf?.({ kind: 'library' } as never), undefined);
    assert.equal(assetsCatalog.insertionsOf?.({ kind: 'overview' } as never), undefined);
  });

  it('真实页面的声明能过装配期校验：不靠测试专用形状骗过校验', () => {
    const data = { kind: 'component' } as never;
    const layout = assetsCatalog.layoutOf?.(data);
    const insertions = assetsCatalog.insertionsOf?.(data);
    assert.equal(layout, 'split-detail');
    assert.equal(
      assertPageLayoutUsage({ ...(layout === undefined ? {} : { layout }), ...(insertions === undefined ? {} : { insertions }) }),
      'split-detail',
    );
  });
});
