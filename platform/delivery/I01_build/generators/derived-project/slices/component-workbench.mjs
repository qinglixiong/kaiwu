/* 模块提供者：组件展台——单壳视图 + 组件树归验收台侧栏（分类 → 组件虚拟入口）+ 详情懒加载分片，不生成每组件独立视图/HTML。
   文档主区不自带导航；侧栏点组件时用节点的 h（入口路由）让同一份展台视图直接打开该组件文档。 */
import { renderWorkbenchProjection, buildWorkbenchRoutes, composeWorkbenchViewFragment, WORKBENCH_CATALOG_PATH } from '../../component-workbench/render.mjs';
import { makeWorkbenchChunk } from '../../component-workbench/chunks.mjs';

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

  /* 侧栏组件树：组件总览 + 分类目录 + 组件入口（虚拟路径挂在总览视图下，入口路由经 h 交给展台运行时） */
  const nodes = [{ p: WORKBENCH_CATALOG_PATH, t: '组件总览', d: 0, k: 'view', layer: 'A10' }];
  for (const cat of projection.tree) {
    const catPath = `${WORKBENCH_CATALOG_PATH}/${cat.id}`;
    nodes.push({ p: catPath, t: cat.title, d: 1 });
    for (const c of cat.components) {
      nodes.push({
        /* 侧栏树只到「分类 › 组件」一层：节点路径用组件名（去掉配方段），入口路由 h 仍带完整 组件/配方 */
        p: `${catPath}/${c.key.split('/')[0]}`,
        t: c.en,
        cn: c.cn,
        en: c.en,
        d: 0,
        k: 'view',
        layer: 'A10',
        h: `component=${c.key}`,
      });
    }
  }

  return {
    entry: WORKBENCH_CATALOG_PATH,
    nodes,
    contents: { [WORKBENCH_CATALOG_PATH]: { needs: 'design', html } },
    extraChunks: chunks,
  };
}