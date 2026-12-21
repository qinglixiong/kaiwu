/* 导航片：契约与依赖——组件/交互/视图契约、依赖实况图、应用地图。 */
import { contractsPage } from '../pages/contracts-page.mjs';
import { interactionPage } from '../pages/interaction-page.mjs';
import { viewLayerPage } from '../pages/view-layer-page.mjs';
import { dependencyGraphPage } from '../pages/dependency-graph-page.mjs';
import { appMapPage } from '../pages/app-map-page.mjs';

export const manifest = { id: 'contracts', title: '契约与依赖', hint: '组件 / 交互 / 视图 · 依赖 · 应用地图', order: 50 };

export async function build(ctx) {
  const { skeleton, repoRoot, a01, a02, contracts, catalog, stdFile } = ctx;
  const nodes = [];
  const contents = {};
  const add = (p, t, layer, html) => {
    nodes.push({ p, t, d: 0, k: 'view', layer });
    contents[p] = { needs: 'design', html };
  };
  add('skeleton/A_client/A10_design_system/~组件契约矩阵', '组件契约矩阵', 'A10', contractsPage({ catalog, contracts }));
  add('skeleton/A_client/A02_interaction/~交互契约矩阵', '交互契约矩阵', 'A02', interactionPage({ a02Dir: a02 }));
  add('skeleton/A_client/A01_view/~视图层外壳', '视图层 · 外壳', 'A01', viewLayerPage({ a01Dir: a01 }));
  add('skeleton/J_governance/J02_docs/~依赖关系图', '依赖关系 · 实况图', 'J02', dependencyGraphPage({ skeleton, stdFile }));
  add('skeleton/J_governance/J02_docs/~应用地图', '应用地图', 'J02', await appMapPage({ repoRoot }));
  return { ...manifest, entry: nodes[0].p, nodes, contents };
}
