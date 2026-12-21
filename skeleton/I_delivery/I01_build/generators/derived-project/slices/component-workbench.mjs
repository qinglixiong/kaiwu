/* 导航片：组件展台——单壳 + 客户端组件路由 + 详情懒加载分片，不生成每组件独立视图/HTML。 */
import { renderWorkbenchProjection, buildWorkbenchRoutes, composeWorkbenchViewFragment, WORKBENCH_CATALOG_PATH } from '../../component-workbench/render.mjs';
import { makeWorkbenchChunk } from '../../component-workbench/chunks.mjs';

export const manifest = { id: 'workbench', title: '组件展台', hint: '组件清单 / 预览', order: 30 };

export async function build(ctx) {
  const projection = await renderWorkbenchProjection({ skeleton: ctx.skeleton });
  const chunks = new Map();
  const chunkIdByKey = new Map();
  for (const component of projection.components) {
    const chunk = makeWorkbenchChunk(component.key, component.html);
    if (chunks.has(chunk.id)) throw new Error(`组件展台详情分片 ID 冲突：${chunk.id}`);
    chunks.set(chunk.id, chunk);
    chunkIdByKey.set(component.key, chunk.id);
  }
  const routes = buildWorkbenchRoutes(projection.components, chunkIdByKey);
  const html = composeWorkbenchViewFragment(projection, { routes, base: 'chunks/' });
  return {
    ...manifest,
    entry: WORKBENCH_CATALOG_PATH,
    nodes: [{ p: WORKBENCH_CATALOG_PATH, t: '组件目录与预览', d: 0, k: 'view', layer: 'A10' }],
    contents: { [WORKBENCH_CATALOG_PATH]: { needs: 'design', html } },
    extraChunks: chunks,
  };
}
