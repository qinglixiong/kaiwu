/**
 * 品类样板间视图：只吃品类声明与故事目录，不读盘。
 *
 * 目录装载留在 `category.ts`（服务端），本文件可在客户端复用同一份渲染。
 */
import * as React from 'react';
import type { CategoryDef, CategoryVariant } from '../model/category.ts';
import type { ShowcaseCatalogView } from '../index.ts';
import { linksHref, routePath, type RouteLinks } from '../../links.ts';

const h = React.createElement;

/** 页面内链接出口（与总览同一份契约）：由页面注入，缺省回落到资产目录路由。 */
export type CatalogHref = (params: Readonly<Record<string, string>>) => string;
const DEFAULT_CATALOG_HREF: CatalogHref = (params) => linksHref({ base: routePath('assets.catalog'), states: {} } satisfies RouteLinks, params);

function variantLiveSample(variant: CategoryVariant, catalogs: readonly ShowcaseCatalogView[], catalogHref: CatalogHref): React.ReactNode {
  const catalog = catalogs.find((item) => item.asset === variant.asset);
  if (!catalog) {
    return h('p', { className: 'kw-muted' }, '资产清单里没有找到 ', h('code', null, variant.asset), '。');
  }
  const story = catalog.stories[0];
  if (!catalog.renderable || !story) {
    return h('p', { className: 'kw-muted' }, `该变体没有声明故事预览（${catalog.diagnostic ?? '未提供 manifest.preview.stories'}）；真实形态由`, h('a', { href: catalogHref({ view: 'overview' }) }, '资产总览画布'), '承载。');
  }
  const src = story.previewUrls[story.defaultTheme][story.defaultEnd] ?? story.previewUrl;
  return h(React.Fragment, null,
    h('figure', { className: 'aw-cat-live' },
      h('iframe', { src, title: `${catalog.title} · ${story.title} 活样例`, loading: 'lazy' })),
    h('span', { className: 'aw-meta' }, `v${catalog.version} · 活样例 `, h('code', null, catalog.asset), ` / ${story.id}`));
}

/** 品类样板间：收口 / 放开 / 变体矩阵（带活样例）/ 升格门槛。只投影声明与真实预览。 */
export function renderCategoryPage(category: CategoryDef, catalogs: readonly ShowcaseCatalogView[], catalogHref: CatalogHref = DEFAULT_CATALOG_HREF): React.ReactElement {
  const closed = category.closed.map((item, index) => h('article', { key: index, className: 'aw-card', 'data-aw-filter-item': '' },
    h('div', { className: 'aw-detail' },
      h('h4', { className: 'aw-hero-title' }, item.item),
      h('p', { className: 'kw-muted' }, '唯一 owner：', h('code', null, item.owner)))));
  const open = category.open.map((item, index) => h('li', { key: index }, item));
  const variants = category.variants.map((variant, index) => h('article', {
    key: index, className: 'aw-card', 'data-aw-variant': variant.asset,
  }, h('div', { className: 'aw-detail' },
    h('h4', { className: 'aw-hero-title' }, `${variant.asset} · ${variant.role}`),
    h('p', { className: 'kw-muted' }, `什么时候用：${variant.when}`),
    variantLiveSample(variant, catalogs, catalogHref))));
  const gates = category.promotion.map((gate, index) => h('li', {
    key: index, className: 'aw-cat-gate', 'data-met': gate.met ? 'true' : 'false',
  }, h('strong', null, gate.gate),
    h('span', { className: 'aw-meta' }, `${gate.met ? '已达成' : '未达成'} · ${gate.evidence}`)));
  const head = (title: string, note: string): React.ReactElement => h('header', { className: 'aw-section-head' },
    h('h3', { className: 'kw-section-title' }, title), h('span', { className: 'kw-muted' }, note));
  return h('section', { className: 'kw-stack asset-workbench', 'data-aw-root': '', 'aria-labelledby': 'showcase-title' },
    h('div', { className: 'aw-head' },
      h('div', null,
        h('h2', { className: 'kw-section-title', id: 'showcase-title' }, category.title),
        h('p', { className: 'kw-muted' }, category.problem)),
      h('span', { className: 'aw-meta' }, `品类 · ${category.variants.length} 个变体 · 共享契约 `, h('code', null, category.sharedContract))),
    h('section', { className: 'aw-block aw-block--group' },
      head('收口：平台统一，变体不得各写一套', `${category.closed.length} 项`),
      h('div', { className: 'aw-card-grid' }, closed)),
    h('section', { className: 'aw-block aw-block--group' },
      head('放开：只改取值与实现，底层不变', `${category.open.length} 项`),
      h('ul', { className: 'aw-cat-list' }, open)),
    h('section', { className: 'aw-block aw-block--group' },
      head('变体矩阵（活样例直接可点）', `${category.variants.length} 个变体`),
      h('div', { className: 'aw-cat-variants' }, variants)),
    h('section', { className: 'aw-block aw-block--group' },
      head('升格门槛（五条）', `${category.promotion.filter((gate) => gate.met).length} / ${category.promotion.length} 已达成`),
      h('ul', { className: 'aw-cat-gates' }, gates)));
}
