/* 模块提供者：验收与交付——层内标准、中文架构地图、新项目启动、状态解读、交付与密钥、部署矩阵、特性画像。 */
import { layerStandardPage } from '../pages/layer-standard-page.mjs';
import { chineseMapPage } from '../pages/chinese-map-page.mjs';
import { softwareCatalogPage } from '../pages/system-catalog-page.mjs';
import { startupPage, legendPage } from '../pages/reuse-page.mjs';
import { deliveryPage } from '../pages/delivery-page.mjs';
import { deployMatrixPage } from '../pages/deploy-matrix-page.mjs';
import { traitsProfilePage } from '../pages/traits-profile-page.mjs';

export function build(ctx) {
  const { skeleton, repoRoot, layerMap, cats, stdFile } = ctx;
  const nodes = [];
  const contents = {};
  const add = (p, t, layer, html) => {
    nodes.push({ p, t, d: 0, k: 'view', layer });
    contents[p] = { needs: 'design', html };
  };
  add('platform/governance/J02_docs/~层内标准总览', '层内标准总览', 'J02', layerStandardPage({ skeleton }));
  add('platform/governance/J02_docs/~中文架构地图', '中文架构地图', 'J02', chineseMapPage({ skeleton, stdFile }));
  add('platform/governance/J02_docs/~平台系统总览', '平台系统总览', 'J02', softwareCatalogPage({ skeleton, repoRoot }));
  add('platform/governance/J02_docs/~新项目启动', '新项目启动', 'J02', startupPage({ layerMap, cats }));
  add('platform/governance/J02_docs/~状态与类别解读', '状态与类别解读', 'J02', legendPage());
  add('platform/delivery/I05_deploy/~交付与密钥', '交付与密钥', 'I05', deliveryPage({ skeleton }));
  add('platform/governance/J02_docs/~部署特性矩阵', '部署特性矩阵', 'J02', deployMatrixPage({ skeleton }));
  add('platform/governance/J04_skills/~项目特性画像', '项目特性画像', 'J04', traitsProfilePage({ skeleton }));
  return { entry: nodes[0].p, nodes, contents };
}
