import { PAGE_LAYOUT_SCHEMA_ID } from '../../../../public/contracts/page-layout/src/index.ts';
import type { PageLayoutDeclaration } from '../../../../public/contracts/page-layout/src/index.ts';

/**
 * 双栏（two-column）的声明数据。
 * 形状与校验归 contracts/page-layout；本资产只提供这一份声明，不含渲染。
 */
export const twoColumn: PageLayoutDeclaration = {
  schema: PAGE_LAYOUT_SCHEMA_ID,
  id: 'two-column',
  title: '双栏',
  description: '两个等宽区并排，各自滚动；适合一边是表单、一边是实时预览这类并列工作。',
  regions: [
    {
      id: 'primary',
      label: '左栏',
      role: 'primary',
      weight: 1,
      minWidth: 'medium',
      collapsible: false,
    },
    {
      id: 'secondary',
      label: '右栏',
      role: 'secondary',
      weight: 1,
      minWidth: 'medium',
      collapsible: false,
    },
  ],
  scroll: {
    owner: 'region',
    regions: {
      primary: 'scroll',
      secondary: 'scroll',
    },
  },
  insertionPoints: [
    {
      id: 'primary-content',
      region: 'primary',
      accepts: ['content', 'actions'],
    },
    {
      id: 'secondary-content',
      region: 'secondary',
      accepts: ['content'],
    },
  ],
  responsive: [
    {
      breakpoint: 'mobile',
      hiddenRegions: ['secondary'],
    },
  ],
  requires: ['second-column', 'independent-scrolling'],
};
