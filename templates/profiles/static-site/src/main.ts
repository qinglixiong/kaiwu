/** 浏览器入口：在构建期预渲染的静态标记上做 hydration，与构建期消费同一页面声明。 */
import * as React from 'react';
import { hydrateRoot } from 'react-dom/client';
import { TITLE } from './meta.ts';
import { sitePage } from './pages.ts';

const outlet = document.getElementById('app');
if (outlet) hydrateRoot(outlet, sitePage.view({ title: TITLE }) as React.ReactNode);
