/** 后端与数据领域纯投影引擎：不读文件，所有输入由 load.ts 注入。 */
import { modelRef, type ModelEdge, type ModelFragment, type ModelMeta, type ModelNode } from '../shared/index.ts';
import type { BackendSourceData } from './types.ts';

function makeMeta(kind: string, name: string, status: ModelMeta['status'], label: string, summary: string, path: string, selector?: string): ModelMeta {
  return {
    ref: modelRef('backend', kind, name),
    status,
    label,
    summary,
    source: selector === undefined ? { path } : { path, selector },
  };
}

export function projectBackendModels(data: BackendSourceData): ModelFragment {
  const nodes: ModelNode[] = [];
  const edges: ModelEdge[] = [];
  const portIds = new Set(data.ports.map((p) => p.portId));

  for (const port of data.ports) {
    nodes.push({
      meta: makeMeta('Port', port.portId, port.status, `后端端口 ${port.portId}`,
        port.status === 'available' ? '平台已有正式契约的能力端口。' : '目标架构允许替换的能力端口位置已预留，尚未编写独立契约包。',
        port.sourcePath, port.sourceSelector),
      model: { portId: port.portId, version: port.version, methods: port.methods },
    });
  }

  for (const adapter of data.storageAdapters) {
    nodes.push({
      meta: makeMeta('StorageAdapter', adapter.adapterId, 'available', `存储适配器 ${adapter.adapterId}`,
        `把存储端口接到 ${adapter.mechanism} 后端（运行环境 ${adapter.runtime}），进程退出后${adapter.mechanism === 'web-storage' ? '浏览器本地保留' : '磁盘文件保留'}。`,
        adapter.manifestPath),
      model: {
        adapterId: adapter.adapterId,
        version: adapter.version,
        portId: adapter.portId,
        mechanism: adapter.mechanism,
        runtime: adapter.runtime,
        survivesProcessExit: true,
        publicSurface: adapter.publicSurface,
      },
    });
    if (portIds.has(adapter.portId)) {
      edges.push({
        from: modelRef('backend', 'StorageAdapter', adapter.adapterId),
        to: modelRef('backend', 'Port', adapter.portId),
        relation: 'implements',
      });
    }
  }

  for (const api of data.httpApis) {
    nodes.push({
      meta: makeMeta('HttpApi', api.hostId, 'available', `HTTP 接口 ${api.hostId}`,
        `宿主对外暴露的 HTTP 路由边界（当前从路由源码抽取 ${api.routes.length} 条路由）。`, api.sourcePath),
      model: { hostId: api.hostId, version: api.version, routes: api.routes },
    });
  }

  for (const ac of data.accessControls) {
    nodes.push({
      meta: makeMeta('AccessControl', ac.id, ac.status, `访问控制 ${ac.mode}`, ac.summary, ac.sourcePath),
      model: { accessMode: ac.mode, authenticated: ac.authenticated, roles: ac.roles },
    });
  }

  for (const hc of data.hostCapabilities) {
    nodes.push({
      meta: makeMeta('HostCapability', hc.id, 'available', '宿主能力画像契约',
        `声明宿主可提供的资源键（当前 ${hc.capabilityKeys.length} 个能力键）与安全约束条数。`, hc.sourcePath),
      model: { capabilityKeys: hc.capabilityKeys, constraintCount: hc.constraintCount },
    });
  }

  nodes.push({
    meta: makeMeta('CapabilityContractFormat', data.capabilityFormat.id, 'available', '能力契约格式（Capability Contract）',
      '用结构化 schema 统一声明类型、操作、事件、错误、状态机、不变量与副作用的契约格式。', data.capabilityFormat.sourcePath),
    model: { schemaProperties: data.capabilityFormat.schemaProperties },
  });

  return { group: 'backend', nodes, edges };
}
