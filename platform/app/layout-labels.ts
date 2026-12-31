/** 分区在界面上的说法：行业通用名，不自创。单独成文件：界面代码要用它，不能连带引入读盘逻辑。 */
import type { PageLayoutId } from '../public/contracts/page-layout/src/index.ts';

export const LAYOUT_LABELS: Readonly<Record<PageLayoutId, string>> = {
  single: '单栏',
  'split-detail': '主从',
  'two-column': '双栏',
};
