/** 品类（category）与样板间（showroom）：一类交互问题的标准解 = 共享契约 + 变体资产 + 样板间。
 *
 * 数据源唯一：`platform/governance/standards/品类目录.json`（kaiwu.category-catalog/1）。
 * 本层只做声明投影：变体的活样例来自各资产自己的 stories 与同一个预览宿主，
 * 不复制预览、不编使用方、不编视觉样例；没有故事预览的变体如实说明由哪里承载。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as React from 'react';
import { reactPage } from '../react-ui.ts';
import type { ShowcaseCatalogView } from './index.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CATALOG_PATH = path.resolve(HERE, '../../governance/standards/品类目录.json');

/** 按运行资源根解析品类目录：仓库内为源目录，CLI 发布包内为 resources/ 镜像。 */
export function categoryCatalogPath(resourcesRoot?: string): string {
  return resourcesRoot === undefined ? CATALOG_PATH : path.join(resourcesRoot, 'platform/governance/standards/品类目录.json');
}

export interface CategoryClosedItem {
  readonly item: string;
  readonly owner: string;
}

export interface CategoryVariant {
  readonly asset: string;
  readonly role: string;
  readonly when: string;
}

export interface CategoryGate {
  readonly gate: string;
  readonly met: boolean;
  readonly evidence: string;
}

export interface CategoryDef {
  readonly id: string;
  readonly title: string;
  readonly problem: string;
  readonly sharedContract: string;
  readonly closed: readonly CategoryClosedItem[];
  readonly open: readonly string[];
  readonly variants: readonly CategoryVariant[];
  readonly promotion: readonly CategoryGate[];
}

export interface CategoryCatalog {
  readonly schema: string;
  readonly categories: readonly CategoryDef[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseCategory(raw: unknown): CategoryDef {
  if (!isRecord(raw)) throw new Error('品类条目必须是对象');
  const id = raw['id'];
  const title = raw['title'];
  const problem = raw['problem'];
  const sharedContract = raw['sharedContract'];
  if (typeof id !== 'string' || typeof title !== 'string' || typeof problem !== 'string' || typeof sharedContract !== 'string') {
    throw new Error('品类条目缺少 id / title / problem / sharedContract');
  }
  return {
    id,
    title,
    problem,
    sharedContract,
    closed: Array.isArray(raw['closed']) ? raw['closed'].map((item) => {
      if (!isRecord(item) || typeof item['item'] !== 'string' || typeof item['owner'] !== 'string') throw new Error(`品类 ${id} 的 closed 条目必须含 item 与 owner`);
      return { item: item['item'], owner: item['owner'] };
    }) : [],
    open: Array.isArray(raw['open']) ? raw['open'].filter((item): item is string => typeof item === 'string') : [],
    variants: Array.isArray(raw['variants']) ? raw['variants'].map((item) => {
      if (!isRecord(item) || typeof item['asset'] !== 'string' || typeof item['role'] !== 'string' || typeof item['when'] !== 'string') {
        throw new Error(`品类 ${id} 的 variants 条目必须含 asset / role / when`);
      }
      return { asset: item['asset'], role: item['role'], when: item['when'] };
    }) : [],
    promotion: Array.isArray(raw['promotion']) ? raw['promotion'].map((item) => {
      if (!isRecord(item) || typeof item['gate'] !== 'string' || typeof item['met'] !== 'boolean' || typeof item['evidence'] !== 'string') {
        throw new Error(`品类 ${id} 的 promotion 条目必须含 gate / met / evidence`);
      }
      return { gate: item['gate'], met: item['met'], evidence: item['evidence'] };
    }) : [],
  };
}

/** 读取并校验品类目录；结构不合法直接抛错，不静默降级。 */
export function loadCategoryCatalog(file: string = CATALOG_PATH): CategoryCatalog {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
  if (!isRecord(raw) || raw['schema'] !== 'kaiwu.category-catalog/1' || !Array.isArray(raw['categories'])) {
    throw new Error('品类目录 schema 必须是 kaiwu.category-catalog/1 且含 categories 数组');
  }
  return { schema: raw['schema'], categories: raw['categories'].map(parseCategory) };
}

export function findCategory(catalog: CategoryCatalog, id: string): CategoryDef | undefined {
  return catalog.categories.find((category) => category.id === id);
}

const h = React.createElement;

function variantLiveSample(variant: CategoryVariant, catalogs: readonly ShowcaseCatalogView[]): React.ReactNode {
  const catalog = catalogs.find((item) => item.asset === variant.asset);
  if (!catalog) {
    return h('p', { className: 'kw-muted' }, '资产清单里没有找到 ', h('code', null, variant.asset), '。');
  }
  const story = catalog.stories[0];
  if (!catalog.renderable || !story) {
    return h('p', { className: 'kw-muted' }, `该变体没有声明故事预览（${catalog.diagnostic ?? '未提供 manifest.preview.stories'}）；真实形态由`, h('a', { href: '#/assets.catalog?view=overview' }, '资产总览画布'), '承载。');
  }
  const src = story.previewUrls[story.defaultTheme][story.defaultEnd] ?? story.previewUrl;
  return h(React.Fragment, null,
    h('figure', { className: 'aw-cat-live' },
      h('iframe', { src, title: `${catalog.title} · ${story.title} 活样例`, loading: 'lazy' })),
    h('span', { className: 'aw-meta' }, `v${catalog.version} · 活样例 `, h('code', null, catalog.asset), ` / ${story.id}`));
}

/** 品类样板间：收口 / 放开 / 变体矩阵（带活样例）/ 升格门槛。只投影声明与真实预览。 */
export function renderCategoryPage(category: CategoryDef, catalogs: readonly ShowcaseCatalogView[]): React.ReactElement {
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
    variantLiveSample(variant, catalogs))));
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
