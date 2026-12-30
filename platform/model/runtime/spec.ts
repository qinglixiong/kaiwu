/** 运行、网络与部署目标态规范模型（PIM）：正交维度建模 + 面向小白的业务含义解释。 */
import { modelEdge, modelRef, specNode, type ModelEdge, type ModelFragment, type ModelNode, type ModelRef } from '../shared/index.ts';
import type { DeploymentTargetSpec, NetworkExposureSpec, RenderPipelineSpec, RuntimeTopologySpec } from './types.ts';

const SPEC_FILE = 'platform/model/runtime/spec.ts';

export const RENDER_PIPELINE_SPECS: readonly RenderPipelineSpec[] = [
  {
    pipelineId: 'static-prerender', serverRenderAtRequest: false, prerenderAtBuild: true, clientRender: true,
    streaming: false, hydration: 'full', requiresLongRunningServer: false, seoIndexable: true,
    businessMeaning: '构建时把每个页面提前生成好 HTML 文件（像印好的传单），打开秒开、不怕服务器挂，用户交互靠浏览器端接管',
    useWhen: '内容变化不频繁、可被搜索引擎收录的官网、文档、产品介绍页或固定数据页面',
  },
  {
    pipelineId: 'server-render-per-request', serverRenderAtRequest: true, prerenderAtBuild: false, clientRender: true,
    streaming: false, hydration: 'full', requiresLongRunningServer: true, seoIndexable: true,
    businessMeaning: '每次有人访问时，服务器现根据最新数据库内容现拼好页面 HTML 发过去（像现点现炒的餐厅）',
    useWhen: '页面内容因人而异（登录后台、个性化看板）或数据每次访问都变、同时要求 SEO 可收录',
  },
  {
    pipelineId: 'client-only-spa', serverRenderAtRequest: false, prerenderAtBuild: false, clientRender: true,
    streaming: false, hydration: 'none', requiresLongRunningServer: false, seoIndexable: false,
    businessMeaning: '服务器只发一个空壳 HTML 和 JS 包，打开后完全在浏览器里拉数据画界面（传统前后端分离 SPA）',
    useWhen: '登录后的内部工作台、纯工具类应用、对搜索引擎收录无要求的后台系统',
  },
  {
    pipelineId: 'streaming-islands', serverRenderAtRequest: true, prerenderAtBuild: false, clientRender: true,
    streaming: true, hydration: 'partial-islands', requiresLongRunningServer: true, seoIndexable: true,
    businessMeaning: '流式分段推送 HTML 先到先显示，页面只有交互的小块（岛屿）才下载 JS 激活，其余全是静态 HTML',
    useWhen: '内容部分个性化但交互较少的内容型产品、电商详情页（行业前沿目标态规范，当前平台实现尚未覆盖）',
  },
];

export const RUNTIME_TOPOLOGY_SPECS: readonly RuntimeTopologySpec[] = [
  {
    topologyId: 'node-server-process', processModel: 'long-running', runtimeEnv: 'node', statePersistence: 'embedded-file',
    businessMeaning: '一台机器上一直开着的 Node.js 服务进程（跑 Node HTTP 服务），可以随时读写本机文件或数据库',
    useWhen: '需要长连接、后台定时任务、本地文件存储或自托管后端时',
  },
  {
    topologyId: 'edge-worker-isolate', processModel: 'on-demand', runtimeEnv: 'worker', statePersistence: 'external-service',
    businessMeaning: '全球边缘机房按需拉起的轻量运行沙箱（如 Cloudflare Workers），没人访问不占机器，冷启动快但不能依赖本地磁盘',
    useWhen: '全球低延迟访问、弹性流量且数据存外部云数据库/KV 的应用',
  },
  {
    topologyId: 'browser-client-process', processModel: 'browser-only', runtimeEnv: 'browser', statePersistence: 'external-service',
    businessMeaning: '只跑在用户浏览器里的纯前端程序（数据通过 HTTP 接口找后端要）',
    useWhen: '纯前端工具、SPA 或静态站点客户端逻辑',
  },
  {
    topologyId: 'build-tool-process', processModel: 'build-time', runtimeEnv: 'node', statePersistence: 'embedded-file',
    businessMeaning: '在用户电脑终端执行命令时临时启动的进程（CLI 命令、打包工具），干完活就退出',
    useWhen: '命令行工具、脚手架、代码生成器或不需要常驻后台的构建脚本',
  },
  {
    topologyId: 'static-origin-files', processModel: 'build-time', runtimeEnv: 'static-files', statePersistence: 'none',
    businessMeaning: '部署时只有一堆现成静态 HTML/CSS/JS 文件，放在任何静态服务器或 CDN 上都能跑，不需要常驻应用服务器',
    useWhen: '纯静态网站、文档站、预渲染落地页',
  },
];

export const NETWORK_EXPOSURE_SPECS: readonly NetworkExposureSpec[] = [
  {
    exposureId: 'local-only-on-device', reachability: 'loopback-only', hostingLocation: 'user-device',
    requiresTls: false, requiresPublicAuthz: false,
    businessMeaning: '只有你自己这台电脑能打开（127.0.0.1），外网和别人电脑完全访问不到',
    useWhen: '个人本地工具、本机原型调试；一旦要给别人访问就必须改网络暴露',
  },
  {
    exposureId: 'public-on-self-hosted', reachability: 'public-internet', hostingLocation: 'self-hosted-server',
    requiresTls: true, requiresPublicAuthz: true,
    businessMeaning: '任何人通过公网域名都能访问，但服务跑在你自己买/租的物理机或公司机房服务器上（不用云厂商托管平台）',
    useWhen: '想开公网让客户访问，又希望数据与机器完全掌握在自己手里、自有服务器有公网 IP 时',
  },
  {
    exposureId: 'public-on-cloud-edge', reachability: 'public-internet', hostingLocation: 'cloud-provider',
    requiresTls: true, requiresPublicAuthz: true,
    businessMeaning: '公网可访问，且运行平台托管在云厂商的全球网络上（自动扩容、平台管机器）',
    useWhen: '希望免运维服务器、全球快速访问、流量弹性伸缩时',
  },
  {
    exposureId: 'public-static-website', reachability: 'public-internet', hostingLocation: 'cloud-provider',
    requiresTls: true, requiresPublicAuthz: false,
    businessMeaning: '对全世界公开的纯静态网站（官网、帮助文档），内容人人可见所以无需登录，但传输必须 HTTPS 加密',
    useWhen: '公开官网、营销页、公开文档站点',
  },
];

/** 网络安全铁律校验：公网暴露必须启用 TLS（HTTPS）；纯 loopback 允许无 TLS。 */
export function validateNetworkExposure(exposure: Pick<NetworkExposureSpec, 'reachability' | 'requiresTls' | 'requiresPublicAuthz'>): string[] {
  const errors: string[] = [];
  if (exposure.reachability === 'public-internet' && !exposure.requiresTls) {
    errors.push('公网可达（public-internet）必须开启 TLS/HTTPS 加密传输');
  }
  return errors;
}

export const DEPLOYMENT_TARGET_SPECS: readonly DeploymentTargetSpec[] = [
  {
    targetKind: 'static-cdn-origin', supportsProcessModels: ['build-time'], supportedHostingLocations: ['cloud-provider', 'self-hosted-server'],
    businessMeaning: '只负责分发静态文件的托管地（CDN 对象存储或 Nginx 静态目录）',
    useWhen: '渲染管线为构建期预渲染（static-prerender）时最省钱省心',
  },
  {
    targetKind: 'edge-worker-runtime', supportsProcessModels: ['on-demand'], supportedHostingLocations: ['cloud-provider'],
    businessMeaning: '云厂商提供的全球边缘函数运行环境（按调用次数计费、免管服务器）',
    useWhen: '选择云边缘按需运行拓扑（edge-worker-isolate）时',
  },
  {
    targetKind: 'vm-server-process', supportsProcessModels: ['long-running'], supportedHostingLocations: ['self-hosted-server', 'cloud-provider'],
    businessMeaning: '一台持续运行的主机/云服务器（VPS、物理机、云主机）上的进程托管方式',
    useWhen: '长驻 Node 进程、自托管数据文件或自有服务器开公网时',
  },
];

function topologyRef(id: string): ModelRef { return modelRef('runtime', 'RuntimeTopology', id); }

export function loadRuntimeSpecificationFragment(): ModelFragment {
  const nodes: ModelNode[] = [];
  const edges: ModelEdge[] = [];

  for (const rp of RENDER_PIPELINE_SPECS) {
    nodes.push(specNode({
      ref: modelRef('runtime', 'RenderPipeline', rp.pipelineId), label: `渲染管线规范 · ${rp.pipelineId}`, summary: `构建预渲染=${rp.prerenderAtBuild} 请求SSR=${rp.serverRenderAtRequest} 水合=${rp.hydration}`,
      businessMeaning: rp.businessMeaning, useWhen: rp.useWhen,
      source: { path: SPEC_FILE, selector: `RenderPipeline:${rp.pipelineId}` },
    }, rp));
  }

  for (const tp of RUNTIME_TOPOLOGY_SPECS) {
    nodes.push(specNode({
      ref: topologyRef(tp.topologyId), label: `运行拓扑规范 · ${tp.topologyId}`, summary: `${tp.processModel} / ${tp.runtimeEnv}`,
      businessMeaning: tp.businessMeaning, useWhen: tp.useWhen,
      source: { path: SPEC_FILE, selector: `RuntimeTopology:${tp.topologyId}` },
    }, tp));
  }

  for (const nx of NETWORK_EXPOSURE_SPECS) {
    nodes.push(specNode({
      ref: modelRef('runtime', 'NetworkExposure', nx.exposureId), label: `网络暴露规范 · ${nx.exposureId}`, summary: `可达性 ${nx.reachability} × 托管地 ${nx.hostingLocation}`,
      businessMeaning: nx.businessMeaning, useWhen: nx.useWhen,
      source: { path: SPEC_FILE, selector: `NetworkExposure:${nx.exposureId}` },
    }, nx));
  }

  for (const dt of DEPLOYMENT_TARGET_SPECS) {
    nodes.push(specNode({
      ref: modelRef('runtime', 'DeploymentTargetSpec', dt.targetKind), label: `部署目标能力规范 · ${dt.targetKind}`, summary: `支持进程模型 ${dt.supportsProcessModels.join('/')}`,
      businessMeaning: dt.businessMeaning, useWhen: dt.useWhen,
      source: { path: SPEC_FILE, selector: `DeploymentTargetSpec:${dt.targetKind}` },
    }, dt));
  }

  // 同层规范依赖：常驻服务器型渲染管线 requires 长驻进程拓扑（同 specification 层，requires 两端组合同为 runtime 合法）。
  for (const rp of RENDER_PIPELINE_SPECS) {
    if (rp.requiresLongRunningServer) {
      edges.push(modelEdge(modelRef('runtime', 'RenderPipeline', rp.pipelineId), 'requires', topologyRef('node-server-process')));
    }
  }

  return { group: 'runtime', nodes, edges };
}
