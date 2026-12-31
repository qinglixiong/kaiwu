/**
 * 从区内容的接线：页面给出「框架无关节点」，经轨道进外壳模型，最后落到从区格。
 * 这层不验资产内容本身，只验四个接缝：轨道透传、模型不丢、真实页面声明成立、声明能过装配校验。
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { contentTracksFor } from '../render.ts';
import { assertPageLayoutUsage } from '../page-layout-usage.ts';
import { buildConsoleShellModel } from '../../frontend/layouts/console/src/model.ts';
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

describe('从区内容接线', () => {
  it('轨道把从区节点原样带给外壳，不做序列化', () => {
    const node = { kind: 'node' };
    const tracks = contentTracksFor(binding('console', true), 'split-detail', node);
    assert.equal(tracks?.detail, node, '从区节点被换成了别的东西');
  });

  it('没给从区内容就不出现该字段：单栏与省略从区的页面渲染结果不变', () => {
    assert.ok(!('detail' in (contentTracksFor(binding('console', true), 'split-detail') ?? {})));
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
      contentTracks: { layoutId: 'split-detail', columns: 'a', regions: [{ id: 'primary', scroll: 'scroll' }, { id: 'detail', scroll: 'scroll' }], detail: node },
    } as never);
    const tracks = (model as { contentTracks?: { detail?: unknown } }).contentTracks;
    assert.equal(tracks?.detail, node, '模型装配把从区节点丢了');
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
