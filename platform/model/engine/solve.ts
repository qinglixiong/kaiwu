/**
 * 约束求解形态推导引擎（Constraint-based Composition Solver）：
 * 输入不懂技术用户也能回答的 AppIntent，直接读取全模型图中的规范节点（PIM）特征做约束过滤与排序，
 * 再沿 implements 边检查实现节点（PSM）的 available/reserved 状态。
 * 铁律：用户显式指定了预留实现（如 preferredRenderer: 'vue'）时明确报冲突错误，绝不静默退回默认 React。
 */
import {
  createPlanItem, implementationsOf, modelRef, normalizePlanItems, type ModelGraph, type ModelNode, type ModelRef, type PlanItem,
} from '../shared/index.ts';
import type { RenderPipelineSpec, RuntimeTopologySpec } from '../runtime/types.ts';
import type { StorageCapability, StoragePortSpec } from '../backend/types.ts';
import type { DeploymentTargetRealization, HostingLocation, NetworkExposureSpec, ProcessModel } from '../runtime/types.ts';
import type {
  AppIntent, CompositionDiagnostic, CompositionSelection, CompositionSolution,
} from '../composition/types.ts';

function findSpec<T>(graph: ModelGraph, group: ModelRef['group'], kind: string, name: string): T | undefined {
  return graph.nodes.find((n) => n.meta.layer === 'specification' && n.meta.ref.group === group && n.meta.ref.kind === kind && n.meta.ref.name === name)?.model as T | undefined;
}

function listSpecs<T>(graph: ModelGraph, group: ModelRef['group'], kind: string): readonly T[] {
  return graph.nodes
    .filter((n) => n.meta.layer === 'specification' && n.meta.ref.group === group && n.meta.ref.kind === kind)
    .map((n) => n.model as T);
}

function specRef(group: ModelRef['group'], kind: string, name: string): ModelRef {
  return modelRef(group, kind, name);
}

function deploymentCandidates(graph: ModelGraph, processModel: ProcessModel, hostingLocation: HostingLocation): readonly { node: ModelNode; data: DeploymentTargetRealization }[] {
  return graph.nodes
    .filter((n) => n.meta.layer === 'realization' && n.meta.ref.group === 'runtime' && n.meta.ref.kind === 'DeploymentTarget')
    .map((node) => ({ node, data: node.model as DeploymentTargetRealization }))
    .filter(({ node, data }) =>
      node.meta.status === 'available' &&
      data.supportedProcessModels.includes(processModel) &&
      data.supportedHostingLocations.includes(hostingLocation),
    )
    .sort((a, b) => {
      const score = (d: DeploymentTargetRealization) => (d.maturityLevel === 'evidence-backed' ? 0 : 1);
      return score(a.data) - score(b.data);
    });
}

function selectNetworkExposure(intent: AppIntent, pipelinespec: RenderPipelineSpec | undefined, graph: ModelGraph, diagnostics: CompositionDiagnostic[]): NetworkExposureSpec | undefined {
  const exposures = listSpecs<NetworkExposureSpec>(graph, 'runtime', 'NetworkExposure');
  if (!intent.publicAccess) {
    return exposures.find((e) => e.reachability === 'loopback-only');
  }
  if (intent.hostingPreference === 'user-device') {
    diagnostics.push({
      code: 'PUBLIC_ON_USER_DEVICE_CONFLICT',
      severity: 'error',
      message: '你要求“开公网让外部访问”，但又指定“只跑在用户个人电脑上”。个人电脑通常在内网且关机即断线，直接对公网开放风险高；建议改选“自有服务器”或“云厂商”托管。',
    });
    return undefined;
  }
  if (intent.hostingPreference === 'self-hosted-server') {
    return exposures.find((e) => e.reachability === 'public-internet' && e.hostingLocation === 'self-hosted-server');
  }
  // cloud-provider 或 agnostic：静态预渲染站点优先用公开静态托管，否则云边缘/云服务。
  if (pipelinespec?.prerenderAtBuild) {
    return exposures.find((e) => e.exposureId === 'public-static-website');
  }
  return exposures.find((e) => e.exposureId === 'public-on-cloud-edge');
}

function resolveStoragePort(intent: AppIntent, graph: ModelGraph, needsServerStorage: boolean, planItems: PlanItem[], warnings: string[], reasons: string[]): string {
  const ports = listSpecs<StoragePortSpec>(graph, 'backend', 'StoragePort');
  const requiredCaps: readonly StorageCapability[] = (intent.concurrentWriters === 'multiple' || intent.usageScope === 'public-service')
    ? ['transactions', 'conditional-query']
    : needsServerStorage ? ['crud-get-save-remove', 'collection-list'] : ['crud-get-save-remove'];

  const matched = ports.find((p) => requiredCaps.every((cap) => p.capabilities.includes(cap)));
  const chosen = matched ?? ports[0]!;

  if (requiredCaps.includes('transactions')) {
    reasons.push('因为有多人同时写入（或对外公开服务）的需求，数据端口规范要求事务与条件查询能力，防止两人同时改一条数据互相覆盖');
  } else {
    reasons.push(`当前属于单人或本地使用场景，基础记录存取端口（${chosen.portId}）即可满足，无需引入复杂数据库中间件`);
  }

  if (needsServerStorage) {
    const impls = implementationsOf(graph, specRef('backend', 'StoragePort', chosen.portId));
    const ready = impls.filter((n) => {
      if (n.meta.status !== 'available') return false;
      const caps = (n.model as { capabilities?: readonly StorageCapability[] }).capabilities ?? [];
      return requiredCaps.every((c) => caps.includes(c));
    });
    if (ready.length === 0) {
      planItems.push(createPlanItem({
        id: `storage-capability:${chosen.portId}:${requiredCaps.join('+')}`,
        actionKind: 'implement-realization',
        priority: 'P1',
        targetRef: modelRef('backend', 'StoragePort', chosen.portId),
        title: `补齐存储端口 ${chosen.portId} 的事务与条件查询实现`,
        why: `规范要求具备 ${requiredCaps.join(' + ')} 的存储适配器实现，但当前可用实现只有基础 CRUD（现有适配器尚未声明/通过事务与条件查询契约），代码需向该规范补齐适配器或升级能力声明`,
      }));
      warnings.push('事务与条件查询存储在代码实现层尚未就绪：模型已选定正确目标规范，上线多人并发业务前需先补齐对应存储适配器实现');
    }
  }
  return chosen.portId;
}

function attachDeployment(
  intent: AppIntent, graph: ModelGraph, topologyId: string, networkId: string,
  warnings: string[], reasons: string[], planItems: PlanItem[],
): string | undefined {
  const topology = findSpec<RuntimeTopologySpec>(graph, 'runtime', 'RuntimeTopology', topologyId);
  const network = findSpec<NetworkExposureSpec>(graph, 'runtime', 'NetworkExposure', networkId);
  if (!topology || !network) return undefined;
  if (network.reachability !== 'public-internet') {
    reasons.push('当前网络暴露仅限本机回环（127.0.0.1），本机直接运行即可，不需要配置云部署适配器');
    return undefined;
  }

  const hosting = (network.hostingLocation === 'agnostic' ? intent.hostingPreference : network.hostingLocation) as HostingLocation;
  if (hosting !== 'self-hosted-server' && hosting !== 'cloud-provider' && hosting !== 'user-device') return undefined;

  const candidates = deploymentCandidates(graph, topology.processModel, hosting);
  if (candidates.length === 0) {
    const reservedMatch = graph.nodes.find((n) =>
      n.meta.layer === 'realization' && n.meta.ref.kind === 'DeploymentTarget' &&
      (n.model as DeploymentTargetRealization).supportedHostingLocations.includes(hosting) &&
      (n.model as DeploymentTargetRealization).supportedProcessModels.includes(topology.processModel),
    );
    const targetName = reservedMatch?.meta.ref.name ?? 'none';
    planItems.push(createPlanItem({
      id: `deployment-target:${hosting}:${topology.processModel}:${targetName}`,
      actionKind: 'implement-realization',
      priority: 'P1',
      targetRef: specRef('runtime', 'RuntimeTopology', topologyId),
      relatedRefs: reservedMatch ? [reservedMatch.meta.ref] : [],
      title: `落地 ${hosting}（${topology.processModel}）部署适配器实现`,
      why: `目标运行位置 ${hosting}（进程模型 ${topology.processModel}）当前没有可用的部署适配器；${reservedMatch ? `预留位 ${targetName} 尚未实现，需要先落地` : '需要先新增对应部署适配器'}`,
    }));
    reasons.push(`网络与拓扑在规范层成立，但对应部署适配器（${targetName}）还是预留位——这是代码实现要向模型靠拢的具体任务`);
    return undefined;
  }

  const chosen = candidates[0]!.data;
  reasons.push(`部署落点选 ${chosen.targetId}：它的能力描述支持 ${topology.processModel} 进程模型且托管位置为 ${hosting}`);
  if (chosen.maturityLevel !== 'evidence-backed') {
    warnings.push(`部署适配器 ${chosen.targetId} 当前成熟度等级为 ${chosen.maturityLevel}（模拟宿主验证通过，尚未在真实云账号/生产环境实测），正式发布前需做真实环境验证`);
  }
  return chosen.targetId;
}

function matchProfileId(graph: ModelGraph, archetypeId: string): string | undefined {
  const profile = implementationsOf(graph, specRef('composition', 'ProjectArchetype', archetypeId)).find((n) => n.meta.status === 'available');
  return profile?.meta.ref.name;
}

/** 主入口：由 AppIntent 约束求解出完整目标组合方案（含理由、风险提醒、实现差距与冲突诊断）。 */
export function solveComposition(intent: AppIntent, graph: ModelGraph): CompositionSolution {
  const reasons: string[] = [];
  const warnings: string[] = [];
  const planItems: PlanItem[] = [];
  const diagnostics: CompositionDiagnostic[] = [];

  // 1) 非 Web 交付物（CLI / 组件库）：使用非 Web 判别分支，结构上无 renderMode/renderer 字段。
  if (intent.deliveryForm === 'cli-tool' || intent.deliveryForm === 'library') {
    const kind = intent.deliveryForm === 'cli-tool' ? 'cli' : 'library';
    const archetypeId = kind === 'cli' ? 'cli-tool' : 'component-library';
    const buildPresets = graph.nodes.filter((n) => n.meta.layer === 'realization' && n.meta.ref.kind === 'BuildPreset' && n.meta.status === 'available');
    const preset = buildPresets.find((n) => n.meta.ref.name === 'esbuild') ?? buildPresets[0];
    if (!preset) {
      diagnostics.push({ code: 'NO_AVAILABLE_BUILD_PRESET', severity: 'error', message: '图中没有任何 available 状态的构建预设实现' });
      return { ok: false, intent, reasons, warnings, plan: normalizePlanItems(planItems), diagnostics };
    }
    reasons.push(kind === 'cli'
      ? 'CLI 工具在终端执行完就退出，不需要网页渲染管线、客户端运行时或公网部署服务器'
      : '组件库是供别的项目引用的代码包，交付物是编译后的库文件，不独立运行成网站');
    const selection: CompositionSelection = { kind, archetypeId, topologyId: 'build-tool-process', buildPresetId: preset.meta.ref.name };
    return { ok: true, intent, selection, reasons, warnings, plan: normalizePlanItems(planItems), diagnostics };
  }

  // 2) 接口服务（无网页 UI）：不选渲染器与渲染管线，直接选服务拓扑、网络、存储与部署。
  if (intent.deliveryForm === 'api-service') {
    const network = selectNetworkExposure(intent, undefined, graph, diagnostics);
    if (!network || diagnostics.some((d) => d.severity === 'error')) {
      return { ok: false, intent, reasons, warnings, plan: normalizePlanItems(planItems), diagnostics };
    }
    const topologyId = network.hostingLocation === 'self-hosted-server' ? 'node-server-process' : 'edge-worker-isolate';
    reasons.push('纯接口服务只对外提供 HTTP API，不需要选择 React/Vue 或页面渲染管线');
    const storagePortId = resolveStoragePort(intent, graph, true, planItems, warnings, reasons);
    const deploymentTargetId = attachDeployment(intent, graph, topologyId, network.exposureId, warnings, reasons, planItems);
    const selection: CompositionSelection = {
      kind: 'service', archetypeId: 'edge-worker-service', topologyId,
      networkExposureId: network.exposureId, storagePortId,
      ...(deploymentTargetId !== undefined ? { deploymentTargetId } : {}),
    };
    return { ok: true, intent, selection, reasons, warnings, plan: normalizePlanItems(planItems), diagnostics };
  }

  // 3) Web 类交付物：渲染框架实现必须可用（显式选择预留实现报错，不静默降级）。
  const preferredRenderer = intent.preferredRenderer ?? 'react';
  const rendererNode = graph.nodes.find((n) =>
    n.meta.layer === 'realization' && n.meta.ref.group === 'frontend' && n.meta.ref.kind === 'Renderer' && n.meta.ref.name === preferredRenderer,
  );
  if (!rendererNode || rendererNode.meta.status !== 'available') {
    diagnostics.push({
      code: 'RENDERER_IMPLEMENTATION_RESERVED',
      severity: 'error',
      message: `你指定的渲染框架 ${preferredRenderer} 在平台规范层是成立的，但它的整页渲染器实现当前状态为 ${rendererNode?.meta.status ?? 'missing'}（预留位未实现）。系统不会静默替你退回 ${preferredRenderer === 'react' ? 'vue' : 'react'}，请先补齐该渲染器实现或改为 available 的框架。`,
    });
    return { ok: false, intent, reasons, warnings, plan: normalizePlanItems(planItems), diagnostics };
  }
  reasons.push(`渲染框架选用 ${preferredRenderer}${intent.preferredRenderer ? '（按你的指定且该实现已 available）' : '（平台默认可用框架）'}`);

  if (intent.deliveryForm === 'client-web' && intent.seoRequired) {
    diagnostics.push({
      code: 'CLIENT_ONLY_SEO_CONFLICT',
      severity: 'error',
      message: '你同时选择了“纯前端渲染（client-web）”与“必须支持搜索引擎收录（seoRequired）”：纯前端空壳 HTML 不利于搜索引擎抓取正文。请把交付形态改为“静态网站（预渲染）”或“全栈 Web（SSR）”。',
    });
    return { ok: false, intent, reasons, warnings, plan: normalizePlanItems(planItems), diagnostics };
  }

  // 在规范层 RenderPipeline 节点上按特征约束筛选与打分。
  const allPipelines = listSpecs<RenderPipelineSpec>(graph, 'runtime', 'RenderPipeline');
  const ranked = [...allPipelines].map((p) => {
    let score = 0;
    const eliminable = intent.seoRequired && !p.seoIndexable;
    if (eliminable) return { p, score: -100 };
    if (intent.deliveryForm === 'static-web') score += p.prerenderAtBuild ? 100 : (p.clientRender ? 10 : 0);
    else if (intent.deliveryForm === 'client-web') score += !p.serverRenderAtRequest && !p.prerenderAtBuild ? 100 : 5;
    else if (intent.deliveryForm === 'fullstack-web') {
      if (intent.concurrentWriters === 'multiple' || intent.usageScope === 'public-service' || intent.seoRequired) {
        score += p.serverRenderAtRequest ? 100 : (p.prerenderAtBuild ? 30 : 10);
      } else {
        score += p.clientRender && !p.requiresLongRunningServer ? 80 : 40;
      }
    }
    if (p.streaming) score -= 5; // 同等条件下优先成熟管线，除非用户显式需要流式。
    return { p, score };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);

  const pipeline = ranked[0]?.p;
  if (!pipeline) {
    diagnostics.push({ code: 'NO_SATISFIED_RENDER_PIPELINE', severity: 'error', message: '没有任何渲染管线规范能同时满足当前约束组合' });
    return { ok: false, intent, reasons, warnings, plan: normalizePlanItems(planItems), diagnostics };
  }

  reasons.push(
    pipeline.pipelineId === 'static-prerender'
      ? '选中静态预渲染管线：页面提前生成 HTML，既满足搜索引擎收录又免维护常驻应用服务器'
      : pipeline.pipelineId === 'server-render-per-request'
        ? '选中请求时服务端渲染（SSR）管线：每次访问按最新数据现生成页面，兼顾个性化/SEO 与交互'
        : '选中纯客户端渲染管线：页面交互完全在浏览器内完成，适合不需要 SEO 的本地/个人工具',
  );
  if (intent.seoRequired) {
    const eliminated = allPipelines.filter((p) => !p.seoIndexable).map((p) => p.pipelineId);
    if (eliminated.length > 0) reasons.push(`因你要求 SEO 可收录，已排除不满足条件的渲染管线：${eliminated.join('、')}`);
  }
  if (intent.offlineNeed === 'offline-first') {
    warnings.push('你选择了离线优先（offline-first）：规范模型建议前端状态本地持久化 + 增量同步策略，当前离线冲突合并引擎属于后续代码对齐项');
    planItems.push(createPlanItem({ id: 'offline-sync:record-store', actionKind: 'implement-realization', priority: 'P2', targetRef: specRef('backend', 'StoragePort', 'record-store'), title: '实现离线优先本地缓存与冲突合并同步能力', why: 'offline-first 需要本地缓存与冲突合并同步规范实现，当前图中尚无对应离线同步实现节点' }));
  }

  const topologyId = pipeline.requiresLongRunningServer
    ? 'node-server-process'
    : pipeline.prerenderAtBuild ? 'static-origin-files' : 'browser-client-process';

  const network = selectNetworkExposure(intent, pipeline, graph, diagnostics);
  if (!network || diagnostics.some((d) => d.severity === 'error')) {
    return { ok: false, intent, reasons, warnings, plan: normalizePlanItems(planItems), diagnostics };
  }
  reasons.push(
    network.exposureId === 'public-on-self-hosted'
      ? '网络方案证明“开公网 ≠ 必须云厂商”：reachability=public-internet（公网可达）与 hostingLocation=self-hosted-server（自有服务器托管）正交组合成立'
      : network.reachability === 'loopback-only'
        ? '网络暴露为本机回环，只有你自己的电脑能访问'
        : `网络暴露为 ${network.reachability}，托管位置为 ${network.hostingLocation}`,
  );

  const archetypeId = intent.deliveryForm === 'static-web'
    ? 'static-web-site'
    : intent.deliveryForm === 'client-web'
      ? 'client-web-app'
      : 'fullstack-web-app';

  const needsServerStorage = archetypeId === 'fullstack-web-app' || intent.usageScope !== 'personal-local' || intent.concurrentWriters === 'multiple';
  const storagePortId = resolveStoragePort(intent, graph, needsServerStorage, planItems, warnings, reasons);
  const deploymentTargetId = attachDeployment(intent, graph, topologyId, network.exposureId, warnings, reasons, planItems);
  const profileId = matchProfileId(graph, archetypeId);

  const selection: CompositionSelection = {
    kind: 'web', archetypeId, renderer: preferredRenderer,
    renderPipelineId: pipeline.pipelineId, topologyId,
    networkExposureId: network.exposureId, storagePortId,
    ...(deploymentTargetId !== undefined ? { deploymentTargetId } : {}),
    ...(profileId !== undefined ? { profileRealizationId: profileId } : {}),
  };
  return { ok: true, intent, selection, reasons, warnings, plan: normalizePlanItems(planItems), diagnostics };
}
