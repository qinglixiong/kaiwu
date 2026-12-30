/**
 * 控制台应用入口（平台自身应用）：把控制台的页面视图、浮层视图与页内宿主注入应用壳运行时。
 *
 * 壳运行时在 `app.ts`，不认任何控制台业务模块；产品项目的客户端入口按同一份 `mountKaiwuApp`
 * 注入自己的页面登记即可，不需要另写一份应用壳。
 */
import { mountKaiwuApp } from './app.ts';
import { PageHost } from './page-host.ts';
import { AssetOverviewHost, AssetWorkbenchHost } from './previews.ts';
import { RuntimeConfigCanvasHost } from './runtime-config.ts';
import { CLIENT_PAGES } from './pages.ts';
import { CLIENT_OVERLAYS } from './overlays.ts';

mountKaiwuApp({
  pages: CLIENT_PAGES,
  overlays: CLIENT_OVERLAYS,
  hosts: [PageHost, AssetWorkbenchHost, AssetOverviewHost, RuntimeConfigCanvasHost],
});
