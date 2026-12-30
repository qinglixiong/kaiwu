/** 开发主线视图：只消费 `projectLearningJourney` 投影出的纯数据，通过 `catalogHref` 跳转既有资产详情。 */
import * as React from 'react';
import type { LearningJourney, LearningJourneyItem } from '../../model/learning-journey.ts';

const h = React.createElement;

export type JourneyHref = (params: Readonly<Record<string, string>>) => string;

/** 把模型节点映射回资产中心已有的详情 URL 参数；没有独立详情页的模型回到对应分类目录或主线锚点。 */
export function journeyItemHref(item: LearningJourneyItem, catalogHref: JourneyHref): string {
  switch (item.kind) {
    case 'Component': return catalogHref({ component: item.name });
    case 'Theme': return item.themeId ? catalogHref({ 'theme-id': item.themeId }) : `#journey-stage-${item.kind}`;
    case 'Shell': return catalogHref({ shell: item.name });
    case 'ShellSlot': return catalogHref({ slot: item.name });
    default: return `#journey-stage-${item.kind}`;
  }
}

export function renderLearningJourney(journey: LearningJourney, catalogHref: JourneyHref): React.ReactElement {
  return h('section', { className: 'kw-stack', style: { display: 'grid', gap: 'var(--kw-space-4, 16px)', padding: 'var(--kw-space-4, 16px)' }, 'data-aw-journey': '' },
    h('header', null,
      h('h2', { className: 'kw-section-title' }, journey.title),
      h('p', { className: 'kw-muted' }, journey.subtitle)),
    h('nav', { 'aria-label': '开发主线步骤' },
      h('ol', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', listStyle: 'none', padding: 0 } },
        journey.stages.map((stage) => h('li', { key: stage.id },
          h('a', {
            href: catalogHref({ view: 'journey', step: stage.id }),
            className: 'kw-badge',
            style: { textDecoration: 'none', padding: '4px 10px', border: '1px solid var(--kw-color-border, #d0d5dd)' },
          }, `${stage.step}. ${stage.title}`))))),
    ...journey.stages.map((stage) => h('article', {
      key: stage.id, id: `journey-stage-${stage.id}`, 'data-journey-stage': stage.id, 'data-step': String(stage.step),
      style: { border: '1px solid var(--kw-color-border, #d0d5dd)', borderRadius: 'var(--kw-radius-md, 8px)', padding: '16px', display: 'grid', gap: '10px' },
    },
      h('h3', { className: 'kw-section-title' }, `第 ${stage.step} 步 · ${stage.title}`),
      h('p', null, h('strong', null, stage.question)),
      h('p', null, stage.teaching),
      h('p', { className: 'kw-muted' }, `以后能不能换：${stage.changeLater}`),
      h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px' } },
        stage.items.map((item) => h('a', {
          key: `${item.ref.group}/${item.ref.kind}/${item.ref.name}`,
          href: journeyItemHref(item, catalogHref),
          title: item.summary,
          style: { textDecoration: 'none', border: '1px solid var(--kw-color-border, #d0d5dd)', borderRadius: '6px', padding: '6px 10px' },
        },
          h('strong', null, item.label),
          h('span', { className: 'kw-muted', style: { marginLeft: '6px', fontSize: '12px' }, title: item.businessMeaning },
            item.implementationNote)))),
    )));
}
