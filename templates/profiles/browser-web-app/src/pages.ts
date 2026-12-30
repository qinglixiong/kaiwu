/**
 * 浏览器单页应用的页面声明：纯客户端渲染（`renderMode: 'csr'`），首屏不预渲染标记，
 * 文档由平台渲染函数按声明生成（骨架统一走 Document Envelope），不再维护手写的 index.html 双轨；
 * 构建期把打包好的客户端脚本内联进文档，产物自包含，双击即可运行。
 */
import * as React from 'react';
import { definePage, type PageDefinition } from '#kaiwu/page-definition';
import { App } from './app.ts';
import { TITLE } from './meta.ts';

export type HomePageData = Record<string, never>;

export const homePage: PageDefinition<HomePageData> = {
  path: '/',
  load: () => ({}),
  view: () => React.createElement(App),
  title: TITLE,
  stylesheets: ['/components.css', '/styles.css'],
  renderMode: 'csr',
};

export const pages = [definePage(homePage)];
