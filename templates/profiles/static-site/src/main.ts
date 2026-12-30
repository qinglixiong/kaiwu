/** 浏览器入口：在构建期预渲染的静态标记上做 hydration，交互由 React 接管。 */
import * as React from 'react';
import { hydrateRoot } from 'react-dom/client';
import { App } from './app.ts';

const outlet = document.getElementById('app');
if (outlet) hydrateRoot(outlet, React.createElement(App));
