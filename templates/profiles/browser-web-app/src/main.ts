/** 浏览器入口：单页应用由 React 客户端渲染，与构建期消费同一页面声明。 */
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { homePage } from './pages.ts';

const outlet = document.getElementById('app');
if (outlet) createRoot(outlet).render(homePage.view({}) as React.ReactNode);
