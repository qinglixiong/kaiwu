/**
 * 页面声明：取数与视图分开写。
 *
 * 这一份声明同时被服务端首屏、构建期静态导出与客户端 hydration 消费，
 * 新增页面只加一条声明，不需要再改外壳、脚本与路由表三处（ADR-20261230 D2 / D9）。
 */
import * as React from 'react';
import { definePage, type PageDefinition } from '#kaiwu/page-definition';
import { App, type AppData } from './app.ts';
import { formatGreeting } from './shared.ts';

/** 首页数据：唯一来源，接口与页面都从这里取，避免两份数据漂移。 */
export function homeData(): AppData {
  return { title: '{{title}}', greeting: formatGreeting('{{title}}'), serviceOk: true };
}

export const homePage: PageDefinition<AppData> = {
  path: '/',
  load: () => homeData(),
  view: (data) => React.createElement(App, data),
  title: (data) => data.title,
  stylesheets: ['/components.css', '/styles.css'],
};

/** 站点路由表：顺序即匹配顺序，条目由 `definePage` 编好，类型各自收敛。 */
export const pages = [definePage(homePage)];
