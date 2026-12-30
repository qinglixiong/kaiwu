/** 浏览器入口：在服务端渲染的标记上 hydration，读取服务端注入的同一份数据与页面声明。 */
import * as React from 'react';
import { hydrateRoot } from 'react-dom/client';
import type { AppData } from './app.ts';
import { homePage } from './pages.ts';

declare global {
  interface Window { __KAIWU_PRODUCT__?: AppData }
}

const outlet = document.getElementById('app');
const data = window.__KAIWU_PRODUCT__;
if (outlet && data) hydrateRoot(outlet, homePage.view(data) as React.ReactNode);
