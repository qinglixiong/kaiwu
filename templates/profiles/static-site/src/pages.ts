/**
 * 静态站点的页面声明：`load` 在构建期求值，`view` 是纯组件。
 *
 * 这份声明同时被构建脚本（预渲染）与浏览器入口（接管交互）消费，
 * 站点形态是 `static`，所以文档由平台宿主按声明生成，不再有占位符替换。
 */
import * as React from 'react';
import { definePage, type PageDefinition } from '#kaiwu/page-definition';
import { App } from './app.ts';
import { TITLE } from './meta.ts';

export interface SiteData {
  readonly title: string;
}

export const sitePage: PageDefinition<SiteData> = {
  path: '/',
  load: () => ({ title: TITLE }),
  view: () => React.createElement(App),
  title: (data) => data.title,
  stylesheets: ['/components.css', '/styles.css'],
};

/** 站点路由表：静态构建期逐条求值，输出到对应路径。 */
export const pages = [definePage(sitePage)];
