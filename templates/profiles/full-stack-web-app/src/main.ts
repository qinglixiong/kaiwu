/** 浏览器入口：在服务端渲染的标记上 hydration，读取服务端注入的同一份数据。 */
import * as React from 'react';
import { hydrateRoot } from 'react-dom/client';
import { App, type AppData } from './app.ts';

declare global {
  interface Window { __KAIWU_PRODUCT__?: AppData }
}

const outlet = document.getElementById('app');
const data = window.__KAIWU_PRODUCT__;
if (outlet && data) hydrateRoot(outlet, React.createElement(App, data));
