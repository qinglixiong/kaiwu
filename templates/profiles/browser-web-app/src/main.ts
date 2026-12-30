/** 浏览器入口：单页应用由 React 客户端渲染，不需要 Node 服务。 */
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { homeData, homePage } from './pages.ts';

const outlet = document.getElementById('app');
if (outlet) createRoot(outlet).render(homePage.view(homeData()) as React.ReactElement);
