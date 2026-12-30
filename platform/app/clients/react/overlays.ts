/**
 * 客户端浮层登记：按 `kind` 登记与模块同一份浮层视图，数据由 `/api/overlay` 提供。
 *
 * 约束与页面登记一致：这里只能引用浏览器可用的模块，视图只吃可序列化数据。
 */
import type { ModuleRouteView } from '../../types.ts';
import { projectInspector } from '../../../modules/projects/overlay.ts';

export const CLIENT_OVERLAYS: Record<string, ModuleRouteView<never>> = {
  inspector: projectInspector as unknown as ModuleRouteView<never>,
};
