/**
 * Vue 客户端页面登记：只有以 Vue 节点编写的业务模块页面视图在这里登记；
 * 未在此登记的控制台模块页面由 `htmlFallback` 走 `/api/page` 服务端片段装载。
 */
import type { ClientViewEntry } from '../shell-controller.ts';

export const VUE_CONSOLE_PAGES: Record<string, ClientViewEntry> = {};
