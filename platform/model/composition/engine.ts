/**
 * Composition Engine（组合推导引擎）：直接读取 ModelGraph 上的节点事实做推导与冲突诊断。
 * 纯函数、无 fs、无框架依赖。不修改组合表，也不手抄状态值。
 */
import type { ModelGraph, ModelNode } from '../shared/index.ts';
import type { CompositionDiagnostic, CompositionResult, CompositionSpec } from './types.ts';
import type { AppShapeModel, DeploymentTargetModel, HostRuntimeModel } from '../runtime/types.ts';
import type { StorageAdapterModel } from '../backend/types.ts';

interface IndexedCatalogs {
  readonly renderModes: ReadonlyMap<string, ModelNode>;
  readonly renderers: ReadonlyMap<string, ModelNode>;
  readonly clients: ReadonlyMap<string, ModelNode>;
  readonly hosts: ReadonlyMap<string, ModelNode>;
  readonly appShapesByRenderMode: ReadonlyMap<string, AppShapeModel>;
  readonly storageAdapters: ReadonlyMap<string, StorageAdapterModel>;
  readonly deploymentTargets: ReadonlyMap<string, DeploymentTargetModel>;
  readonly storageAdapterNodes: ReadonlyMap<string, ModelNode>;
  readonly deploymentTargetNodes: ReadonlyMap<string, ModelNode>;
}

export function indexModelCatalogs(graph: ModelGraph): IndexedCatalogs {
  const byKind = (group: string, kind: string) => graph.nodes.filter((n) => n.meta.ref.group === group && n.meta.ref.kind === kind);
  const renderModes = new Map(byKind('frontend', 'RenderMode').map((n) => [n.meta.ref.name, n]));
  const renderers = new Map(byKind('frontend', 'Renderer').map((n) => [n.meta.ref.name, n]));
  const clients = new Map(byKind('frontend', 'ClientRuntime').map((n) => [n.meta.ref.name, n]));
  const hosts = new Map(byKind('runtime', 'HostRuntime').map((n) => [n.meta.ref.name, n]));
  const appShapesByRenderMode = new Map<string, AppShapeModel>();
  for (const n of byKind('runtime', 'AppShape')) {
    const m = n.model as AppShapeModel;
    appShapesByRenderMode.set(m.renderMode, m);
  }
  const storageAdapters = new Map<string, StorageAdapterModel>();
  const storageAdapterNodes = new Map<string, ModelNode>();
  for (const n of byKind('backend', 'StorageAdapter')) {
    const m = n.model as StorageAdapterModel;
    storageAdapters.set(m.adapterId, m);
    storageAdapterNodes.set(m.adapterId, n);
  }
  const deploymentTargets = new Map<string, DeploymentTargetModel>();
  const deploymentTargetNodes = new Map<string, ModelNode>();
  for (const n of byKind('runtime', 'DeploymentTarget')) {
    const m = n.model as DeploymentTargetModel;
    deploymentTargets.set(n.meta.ref.name, m);
    deploymentTargetNodes.set(n.meta.ref.name, n);
  }
  return { renderModes, renderers, clients, hosts, appShapesByRenderMode, storageAdapters, deploymentTargets, storageAdapterNodes, deploymentTargetNodes };
}

export function runCompositionEngine(spec: CompositionSpec, graph: ModelGraph): CompositionResult {
  const c = indexModelCatalogs(graph);
  const diagnostics: CompositionDiagnostic[] = [];
  const err = (code: CompositionDiagnostic['code'], message: string): void => { diagnostics.push({ code, severity: 'error', message }); };
  const warn = (code: CompositionDiagnostic['code'], message: string): void => { diagnostics.push({ code, severity: 'warning', message }); };

  if (!c.renderModes.has(spec.renderMode)) {
    err('UNKNOWN_RENDER_MODE', `未登记的渲染时机 ${spec.renderMode}（可用：${[...c.renderModes.keys()].join('、')}）`);
  }

  const rendererNode = c.renderers.get(spec.renderer);
  if (!rendererNode) {
    err('RENDERER_NOT_REGISTERED', `未登记的渲染框架 ${spec.renderer}`);
  } else if (rendererNode.meta.status !== 'available') {
    err('RENDERER_RESERVED', `渲染框架 ${spec.renderer} 当前是保留位（页面级渲染器尚未实现），不能用于本次组合`);
  }

  const clientNode = c.clients.get(spec.renderer);
  if (clientNode && clientNode.meta.status !== 'available') {
    err('CLIENT_RUNTIME_RESERVED', `客户端运行时 ${spec.renderer} 是保留位，尚未实现浏览器端接管`);
  }

  const baseShape = c.appShapesByRenderMode.get(spec.renderMode);
  let resolved: CompositionResult['resolved'] = null;
  let hostLongRunning: boolean | null = null;
  if (baseShape) {
    resolved = { renderMode: baseShape.renderMode, host: baseShape.host, client: baseShape.client, renderer: baseShape.renderer };
    if (baseShape.client !== baseShape.renderer) {
      err('CLIENT_RENDERER_MISMATCH', `组合表中客户端 ${baseShape.client} 与渲染框架 ${baseShape.renderer} 不一致`);
    }
    const hostNode = c.hosts.get(baseShape.host);
    if (hostNode) {
      hostLongRunning = (hostNode.model as HostRuntimeModel).longRunning;
    }
  }

  if (spec.renderMode === 'static' && spec.multiUserWrite === true) {
    err('STATIC_MULTI_USER_WRITE_CONFLICT', '选择了纯静态导出（static）却要求多人实时写入数据：纯静态产物不挂服务端进程，无法承接并发写入，应改用 ssr 或明确只读静态页面');
  }

  let storageMechanism: string | null = null;
  if (spec.storageAdapterId !== undefined) {
    const st = c.storageAdapters.get(spec.storageAdapterId);
    const stNode = c.storageAdapterNodes.get(spec.storageAdapterId);
    if (!st || !stNode) {
      err('STORAGE_ADAPTER_NOT_FOUND', `未登记的存储适配器 ${spec.storageAdapterId}`);
    } else {
      storageMechanism = st.mechanism;
      if (stNode.meta.status !== 'available') err('STORAGE_ADAPTER_RESERVED', `存储适配器 ${spec.storageAdapterId} 当前是保留位`);
    }
  }

  let deploymentPublicByDefault: boolean | null = null;
  if (spec.deploymentTargetId !== undefined) {
    const dt = c.deploymentTargets.get(spec.deploymentTargetId);
    const dtNode = c.deploymentTargetNodes.get(spec.deploymentTargetId);
    if (!dt || !dtNode) {
      err('DEPLOYMENT_TARGET_NOT_FOUND', `未登记的部署目标 ${spec.deploymentTargetId}`);
    } else {
      deploymentPublicByDefault = dt.publicByDefault;
      if (dtNode.meta.status !== 'available') {
        err('DEPLOYMENT_TARGET_RESERVED', `部署目标 ${spec.deploymentTargetId} 当前是保留位（部署适配器实现未完成），不能作为已可用的发布目标`);
      }
      if (spec.publicAccess === true && dt.publicByDefault === false) {
        warn('PUBLIC_ACCESS_NETWORK_CONFIG', `你要求公网可访问：${spec.deploymentTargetId} 不是云厂商默认公网托管，需要在这台主机上绑定公网地址或配置反向代理/隧道。注意：能公网访问不等于必须买云厂商服务器。`);
      }
    }
  }

  const ok = diagnostics.every((d) => d.severity !== 'error');
  const replaceability = [
    '换外观（主题/令牌）：只换 Theme 与 DesignToken 引用，组件核心模型与页面声明不变',
    '换渲染框架：只换 Renderer / ClientRuntime 与组件绑定的框架接线，组件无头核心不动',
    '换数据存储：只换 StorageAdapter（同样 implements 存储端口 kaiwu.storage-port），上层接口契约不变',
    '换部署位置：换 DeploymentTarget 与宿主配置，页面与外壳声明不随之重写',
  ];

  return {
    spec,
    ok,
    resolved,
    hostLongRunning,
    storageMechanism,
    deploymentPublicByDefault,
    diagnostics,
    replaceability,
  };
}
