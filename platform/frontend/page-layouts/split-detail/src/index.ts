import { PAGE_LAYOUT_SCHEMA_ID } from '../../../../public/contracts/page-layout/src/index.ts';
import type { PageLayoutDeclaration } from '../../../../public/contracts/page-layout/src/index.ts';

/**
 * 主从（split-detail）的声明数据。
 * 形状与校验归 contracts/page-layout；本资产只提供这一份声明，不含渲染。
 */
export const splitDetail: PageLayoutDeclaration = {
  schema: PAGE_LAYOUT_SCHEMA_ID,
  id: 'split-detail',
  title: '主从',
  description: '主内容与上下文化详情并排，两区各自滚动；窄屏时详情退出排布，转由外壳的浮层承载。',
  regions: [
    {
      id: 'primary',
      label: '主内容',
      role: 'primary',
      weight: 2,
      minWidth: 'wide',
      collapsible: false,
    },
    {
      id: 'detail',
      label: '上下文详情',
      role: 'secondary',
      weight: 1,
      minWidth: 'medium',
      collapsible: true,
    },
  ],
  scroll: {
    owner: 'region',
    regions: {
      primary: 'scroll',
      detail: 'scroll',
    },
  },
  insertionPoints: [
    {
      id: 'primary-content',
      region: 'primary',
      accepts: ['content'],
    },
    {
      id: 'page-actions',
      region: 'primary',
      accepts: ['actions'],
    },
    {
      id: 'contextual-detail',
      region: 'detail',
      accepts: ['detail'],
    },
  ],
  responsive: [
    {
      breakpoint: 'tablet',
      hiddenRegions: ['detail'],
    },
    {
      breakpoint: 'mobile',
      hiddenRegions: ['detail'],
    },
  ],
  requires: ['second-column', 'independent-scrolling', 'floating-layer'],
};
