/**
 * 页面声明 → 分区轨道 → 外壳模型的接线。
 * 只验接线本身的判断：单栏不出投影、支持多区的布局拿到真轨道、保留位布局被选中即报错。
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { contentTracksFor, pageLayoutOf } from '../render.ts';
import { pageResult } from '../page-result.ts';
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

describe('页面声明到分区轨道的接线', () => {
  it('单栏不出投影：既有页面一个字段都不改，渲染结果也不变', () => {
    assert.equal(contentTracksFor(binding('console', true), 'single'), undefined);
  });

  it('支持多区的布局拿到轨道：列轨道与逐区滚动都来自契约投影', () => {
    const tracks = contentTracksFor(binding('console', true), 'split-detail');
    assert.equal(tracks?.layoutId, 'split-detail');
    assert.equal(tracks?.columns, 'minmax(0, 2fr) minmax(0, 1fr)');
    assert.deepEqual(tracks?.regions.map((region) => `${region.id}:${region.scroll}`), ['primary:scroll', 'detail:scroll']);
  });

  it('保留位布局被选中即报错，不静默退回单栏', () => {
    assert.throws(() => contentTracksFor(binding('topnav'), 'split-detail'), /topnav 尚未支持多区内容/);
  });

  it('未知分区直接报错，不猜', () => {
    assert.throws(() => contentTracksFor(binding('console', true), 'left-right'), /未知的内容区分区/);
  });

  it('页面没声明布局按单栏，声明了才生效', () => {
    assert.equal(pageLayoutOf(undefined), 'single');
    assert.equal(pageLayoutOf({ title: '概览' }), 'single');
    assert.equal(pageLayoutOf({ title: '概览', layout: 'split-detail' }), 'split-detail');
  });

  it('页面上游一路带下来：pageResult 的声明能被管线读到并算成轨道', () => {
    const page = pageResult('概览', null, 'split-detail');
    assert.equal(pageLayoutOf(page), 'split-detail');
    assert.equal(contentTracksFor(binding('console', true), pageLayoutOf(page))?.columns, 'minmax(0, 2fr) minmax(0, 1fr)');
    // 不声明就不带字段，壳拿到 undefined 走既有单栏
    assert.equal(pageLayoutOf(pageResult('概览', null)), 'single');
  });
});
