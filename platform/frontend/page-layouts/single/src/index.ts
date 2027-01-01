import { PAGE_LAYOUT_SCHEMA_ID } from '../../../../public/contracts/page-layout/src/index.ts';
import type { PageLayoutDeclaration } from '../../../../public/contracts/page-layout/src/index.ts';

/**
 * 单栏（single）的声明数据。
 * 形状与校验归 contracts/page-layout；本资产只提供这一份声明，不含渲染。
 */
export const single: PageLayoutDeclaration = {
  schema: PAGE_LAYOUT_SCHEMA_ID,
  id: 'single',
  title: '单栏',
  description: '内容区只有一个区：表格、看板、图纸都放在这里，整页滚动。',
  regions: [
    {
      id: 'primary',
      label: '主内容',
      role: 'primary',
      weight: 1,
      minWidth: 'wide',
      collapsible: false,
    },
  ],
  scroll: {
    owner: 'page',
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
  ],
  responsive: [],
  requires: [],
};
