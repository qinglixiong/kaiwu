/**
 * 模板库视图：案例缩略卡片 + 筛选，选中某套后加载到预览区。
 *
 * 与预览区职责分离：这里只做「选哪一套网站」，预览区负责在平台封闭维度内调整外壳、主题、端与明暗。
 * 商业资产通过 private-registry / hosted-catalog 保留位接入，此处只如实展示源适配器状态。
 */
import * as React from 'react';
import type { AssetPreviewTheme } from '../../../public/contracts/asset-preview/src/index.ts';
import { TEMPLATE_SOURCE_KINDS, type TemplateInstance } from '../../../public/contracts/template-instance/src/index.ts';
import type { AssetProjection } from '../model/projection.ts';
import type { ShowcaseCatalogView } from '../index.ts';
import type { CatalogHref } from './overview.ts';
import { DEFAULT_CATALOG_HREF } from '../model/catalog-href.ts';

const h = React.createElement;

function previewThumbUrl(
  showcase: readonly ShowcaseCatalogView[],
  instance: TemplateInstance,
  caseId: string,
  themeFamily: string,
): string {
  const catalog = showcase.find((item) => item.asset === instance.coordinates.shell);
  const story = catalog?.stories.find((item) => item.id === 'overview') ?? catalog?.stories[0];
  if (!story) return '';
  const base = story.previewUrls['light' as AssetPreviewTheme]?.['desktop'] ?? story.previewUrl;
  const params = [
    `themeFamily=${encodeURIComponent(themeFamily)}`,
    `case=${encodeURIComponent(caseId)}`,
  ];
  return `${base}${base.includes('?') ? '&' : '?'}${params.join('&')}`;
}

export function renderTemplateLibrary(
  projection: AssetProjection,
  showcase: readonly ShowcaseCatalogView[],
  instances: readonly TemplateInstance[],
  errors: readonly string[],
  catalogHref: CatalogHref = DEFAULT_CATALOG_HREF,
  params: Readonly<Record<string, string>> = {},
): React.ReactElement {
  const shellFilter = params.shell ?? '';
  const themeFilter = params.themeFamily ?? '';
  const selected = instances.filter((instance) =>
    (shellFilter === '' || instance.coordinates.shell === shellFilter)
    && (themeFilter === '' || instance.coordinates.theme === themeFilter));

  const cards = selected.flatMap((instance) => instance.content.cases.map((caseItem) => {
    const shellTitle = projection.shells.find((shell) => shell.id === instance.coordinates.shell)?.title ?? instance.coordinates.shell;
    const themeTitle = projection.themes.find((theme) => theme.id === instance.coordinates.theme)?.title ?? instance.coordinates.theme;
    const thumbSrc = previewThumbUrl(showcase, instance, caseItem.id, instance.coordinates.theme);
    const loadHref = catalogHref({
      view: 'overview', instance: instance.id, case: caseItem.id,
    });
    return h('a', {
      key: `${instance.id}:${caseItem.id}`,
      className: 'aw-lib-card', 'data-aw-lib-card': `${instance.id}:${caseItem.id}`,
      href: loadHref,
    },
      h('div', { className: 'aw-lib-thumb', 'aria-hidden': 'true' },
        thumbSrc === '' ? null : h('iframe', { src: thumbSrc, tabIndex: -1 })),
      h('div', { className: 'aw-lib-card-body' },
        h('div', { className: 'aw-lib-card-head' },
          h('strong', null, caseItem.title),
          h('span', { className: 'aw-lib-entitlement' }, instance.provenance.license.entitlement === 'preview' ? '可试玩' : '仅元数据')),
        h('div', { className: 'aw-lib-card-meta' },
          h('span', null, instance.title), h('span', { className: 'aw-ov-sep' }, '·'), h('span', null, caseItem.values['caseNote'] ?? '')),
        h('div', { className: 'aw-lib-tags' },
          h('span', null, shellTitle), h('span', null, themeTitle),
          h('span', null, instance.provenance.source))));
  }));

  const filters = h('aside', { className: 'aw-lib-filters', 'aria-label': '模板库筛选' },
    h('div', { className: 'aw-lib-filter-group' },
      h('strong', null, '来源'),
      ...TEMPLATE_SOURCE_KINDS.map((kind) => {
        const reserved = kind !== 'local-fs';
        return h('div', { key: kind, className: `aw-lib-filter-row${reserved ? ' is-reserved' : ''}` },
          h('span', null, kind),
          h('small', null, reserved ? '保留位' : '可用'));
      })),
    h('div', { className: 'aw-lib-filter-group' },
      h('strong', null, '外壳'),
      ...projection.shells.map((shell) => h('a', {
        key: shell.id, href: catalogHref({ view: 'library', shell: shellFilter === shell.id ? '' : shell.id, themeFamily: themeFilter }),
        className: `aw-lib-filter-row${shellFilter === shell.id ? ' is-active' : ''}`,
      }, shell.title))),
    h('div', { className: 'aw-lib-filter-group' },
      h('strong', null, '主题族'),
      ...projection.themes.map((theme) => h('a', {
        key: theme.id, href: catalogHref({ view: 'library', themeFamily: themeFilter === theme.id ? '' : theme.id, shell: shellFilter }),
        className: `aw-lib-filter-row${themeFilter === theme.id ? ' is-active' : ''}`,
      }, theme.title))));

  return h('section', { className: 'aw-lib', 'data-aw-lib': '' },
    h('div', { className: 'aw-lib-head' },
      h('strong', null, '模板库'),
      h('span', { className: 'aw-lib-sub' }, `${selected.length} 套实例 · ${cards.length} 个案例 · 点击卡片加载到预览区，之后可自由切换外壳、主题与端`),
      h('a', { className: 'aw-lib-back', href: catalogHref({ view: 'overview' }) }, '返回资产总览')),
    errors.length > 0 ? h('div', { className: 'aw-ov-instance-error' }, errors.join('；')) : null,
    h('div', { className: 'aw-lib-body' },
      filters,
      h('div', { className: 'aw-lib-grid' }, ...cards)));
}
