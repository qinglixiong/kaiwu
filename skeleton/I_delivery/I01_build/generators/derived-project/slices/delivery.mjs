/* 导航片：验收与交付——层内标准、中文架构地图、新项目启动、状态解读、交付与密钥。 */
import { layerStandardPage } from '../pages/layer-standard-page.mjs';
import { chineseMapPage } from '../pages/chinese-map-page.mjs';
import { startupPage, legendPage } from '../pages/reuse-page.mjs';
import { deliveryPage } from '../pages/delivery-page.mjs';

export const manifest = { id: 'delivery', title: '验收与交付', hint: '层标准 / 中文地图 / 启动 / 交付', order: 60 };

export function build(ctx) {
  const { skeleton, layerMap, cats, stdFile } = ctx;
  const nodes = [];
  const contents = {};
  const add = (p, t, layer, html) => {
    nodes.push({ p, t, d: 0, k: 'view', layer });
    contents[p] = { needs: 'design', html };
  };
  add('skeleton/J_governance/J02_docs/~层内标准总览', '层内标准总览', 'J02', layerStandardPage({ skeleton }));
  add('skeleton/J_governance/J02_docs/~中文架构地图', '中文架构地图', 'J02', chineseMapPage({ skeleton, stdFile }));
  add('skeleton/J_governance/J02_docs/~新项目启动', '新项目启动', 'J02', startupPage({ layerMap, cats }));
  add('skeleton/J_governance/J02_docs/~状态与类别解读', '状态与类别解读', 'J02', legendPage());
  add('skeleton/I_delivery/I05_deploy/~交付与密钥', '交付与密钥', 'I05', deliveryPage({ skeleton }));
  return { ...manifest, entry: nodes[0].p, nodes, contents };
}
