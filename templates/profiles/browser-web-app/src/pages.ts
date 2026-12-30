/**
 * 浏览器应用的页面声明：形态是 `csr`，求值发生在浏览器，构建期只产出文档骨架与客户端脚本。
 *
 * 标题与视图都来自这一份声明：构建期取标题生成文档，浏览器取视图渲染根节点。
 */
import * as React from 'react';
import { definePage, type PageDefinition } from '#kaiwu/page-definition';
import { App, TITLE } from './app.ts';

export interface HomeData {
  readonly title: string;
}

/** 首页数据：唯一来源，构建期与浏览器读同一份。 */
export function homeData(): HomeData {
  return { title: TITLE };
}

export const homePage: PageDefinition<HomeData> = {
  path: '/',
  load: () => homeData(),
  view: () => React.createElement(App),
  title: (data) => data.title,
  stylesheets: ['/components.css', '/styles.css'],
};

export const pages = [definePage(homePage)];
