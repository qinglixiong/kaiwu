// J10 验收台 · 派生视图注册表（唯一扩展点）
// 新增派生视图（组件展台、依赖图、应用地图等）只在这里登记元数据与渲染器：
//   p/t/layer  → 目录树节点与内容表；quick → 自动进入侧栏「重点视图」分组；
//   kind='workbench' → 由 build.mjs 按单壳投影 + 懒加载分片装配，不生成每组件独立 HTML。
// 壳模板与 shell.js 不写死任何视图路径。
import { tokensPage } from './tokens-page.mjs';
import { iconsPage } from './icons-page.mjs';
import { contractsPage } from './contracts-page.mjs';
import { viewLayerPage } from './view-layer-page.mjs';
import { interactionPage } from './interaction-page.mjs';
import { chineseMapPage } from './chinese-map-page.mjs';
import { deliveryPage } from './delivery-page.mjs';
import { startupPage, legendPage } from './reuse-page.mjs';
import { layerStandardPage } from './layer-standard-page.mjs';
import { appMapPage } from './app-map-page.mjs';
import { dependencyGraphPage } from './dependency-graph-page.mjs';
import {
  WORKBENCH_CATALOG_PATH,
  WORKBENCH_QUICK_LABEL,
} from '../../../../I_delivery/I01_build/generators/component-workbench/render.mjs';

export async function collectProjectionDescriptors(ctx) {
  const { skeleton, repoRoot, a10, a01, a02, fixtures, contracts, catalog, layerMap, cats, stdFile } = ctx;
  return [
    {
      p: 'skeleton/J_governance/J02_docs/~层内标准总览',
      t: '层内标准总览',
      layer: 'J02',
      html: layerStandardPage({ skeleton }),
    },
    {
      p: 'skeleton/J_governance/J02_docs/~中文架构地图',
      t: '中文架构地图',
      layer: 'J02',
      html: chineseMapPage({ skeleton, stdFile }),
    },
    {
      p: 'skeleton/I_delivery/I05_deploy/~交付与密钥',
      t: '交付与密钥',
      layer: 'I05',
      quick: { label: '交付与密钥', order: 60 },
      html: deliveryPage({ skeleton }),
    },
    {
      p: 'skeleton/A_client/A10_design_system/~设计系统亮色',
      t: '设计系统 · 亮色',
      layer: 'A10',
      html: tokensPage({ repoRoot, dark: false, fixtures, contracts, catalog }),
    },
    {
      p: 'skeleton/A_client/A10_design_system/~设计系统暗色',
      t: '设计系统 · 暗色',
      layer: 'A10',
      dark: true,
      html: tokensPage({ repoRoot, dark: true, fixtures, contracts, catalog }),
    },
    {
      p: 'skeleton/A_client/A10_design_system/~图标总览',
      t: '图标总览',
      layer: 'A10',
      html: iconsPage({ a10Dir: a10 }),
    },
    {
      p: 'skeleton/A_client/A10_design_system/~组件契约矩阵',
      t: '组件契约矩阵',
      layer: 'A10',
      html: contractsPage({ catalog, contracts }),
    },
    {
      p: 'skeleton/A_client/A01_view/~视图层外壳',
      t: '视图层 · 外壳',
      layer: 'A01',
      html: viewLayerPage({ a01Dir: a01 }),
    },
    {
      p: 'skeleton/A_client/A02_interaction/~交互契约矩阵',
      t: '交互契约矩阵',
      layer: 'A02',
      html: interactionPage({ a02Dir: a02 }),
    },
    {
      p: 'skeleton/J_governance/J02_docs/~应用地图',
      t: '应用地图',
      layer: 'J02',
      quick: { label: '应用地图 · 项目/剖面', order: 10 },
      html: await appMapPage({ repoRoot }),
    },
    {
      p: 'skeleton/J_governance/J02_docs/~新项目启动',
      t: '新项目启动',
      layer: 'J02',
      quick: { label: '新项目启动 · 内核/选型/业务', order: 20 },
      html: startupPage({ layerMap, cats }),
    },
    {
      p: 'skeleton/J_governance/J02_docs/~状态与类别解读',
      t: '状态与类别解读',
      layer: 'J02',
      quick: { label: '状态与类别解读', order: 30 },
      html: legendPage(),
    },
    {
      p: 'skeleton/J_governance/J02_docs/~依赖关系图',
      t: '依赖关系 · 实况图',
      layer: 'J02',
      quick: { label: '依赖关系 · 实况图', order: 40 },
      html: dependencyGraphPage({ skeleton, stdFile }),
    },
    {
      p: WORKBENCH_CATALOG_PATH,
      t: '组件展台',
      layer: 'A10',
      kind: 'workbench',
      quick: { label: WORKBENCH_QUICK_LABEL, order: 50 },
    },
  ];
}
