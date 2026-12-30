/** 运行、云端与部署领域纯投影引擎。 */
import { modelRef, type ModelEdge, type ModelFragment, type ModelMeta, type ModelNode } from '../shared/index.ts';
import type { RuntimeSourceData } from './types.ts';

function makeMeta(kind: string, name: string, status: ModelMeta['status'], label: string, summary: string, path: string, selector?: string): ModelMeta {
  return { ref: modelRef('runtime', kind, name), status, label, summary, source: selector === undefined ? { path } : { path, selector } };
}

export function projectRuntimeModels(data: RuntimeSourceData): ModelFragment {
  const nodes: ModelNode[] = [];
  const edges: ModelEdge[] = [];

  for (const host of data.hosts) {
    nodes.push({
      meta: makeMeta('HostRuntime', host.runtime, host.status, `宿主运行时 ${host.runtime}`,
        host.longRunning ? '长驻请求服务进程：需要一直开着才能持续接收请求。' : '短生命周期产物处理：在构建期生成结果，不要求进程 24 小时常驻。',
        'platform/app/hosts/index.ts', `HOST_RUNTIMES.${host.runtime}`),
      model: { runtime: host.runtime, longRunning: host.longRunning, documentHost: host.documentHost },
    });
  }

  for (const t of data.deploymentTargets) {
    const publicText = t.publicByDefault
      ? '部署完成后默认就在公网可被访问（云厂商边缘托管），运行在云厂商基础设施上。'
      : '是否公网可访问取决于这台主机绑定的网络地址与反向代理/隧道配置；即便开公网让别人访问，也不等于必须放在云厂商服务器上。';
    nodes.push({
      meta: makeMeta('DeploymentTarget', t.targetId, t.status, `部署目标 ${t.targetId}`,
        `宿主形态 ${t.hostKind}。${publicText}`, t.manifestPath),
      model: {
        adapterId: t.adapterId,
        hostKind: t.hostKind,
        profileId: t.profileId,
        infrastructureClass: t.infrastructureClass,
        publicByDefault: t.publicByDefault,
        acceptsArtifactKinds: t.acceptsArtifactKinds,
        supportsDryRun: t.supportsDryRun,
        supportsCancel: t.supportsCancel,
        credentialNames: t.credentialNames,
        permissionCount: t.permissionCount,
      },
    });
  }

  for (const shape of data.appShapes) {
    const ref = modelRef('runtime', 'AppShape', shape.name);
    nodes.push({
      meta: makeMeta('AppShape', shape.name, shape.status, `应用形态 ${shape.name}`,
        '由渲染时机、宿主运行时、客户端运行时与页面渲染框架四个维度组成的合法组合。', 'platform/app/app-shapes/index.ts', `APP_SHAPES.${shape.name}`),
      model: { renderMode: shape.renderMode, host: shape.host, client: shape.client, renderer: shape.renderer },
    });
    edges.push({ from: ref, to: modelRef('runtime', 'HostRuntime', shape.host), relation: 'composes' });
  }

  nodes.push({
    meta: makeMeta('Release', 'platform-release', 'available', '平台发布物清单',
      '记录一次发布的平台版本、进发布的资产版本清单、Profile 清单与资源摘要。', 'platform/releases/manifest.json'),
    model: data.release,
  });

  nodes.push({
    meta: makeMeta('Environment', 'deployment-environment', 'available', '部署环境标签契约',
      '部署契约里的 environment 是开放字符串标签（用于区分不同部署环境及其授权范围），平台不锁死固定枚举。', 'platform/public/contracts/deployment/types/records.ts'),
    model: { field: 'environment', type: data.environment.type, openEnum: data.environment.openEnum, examples: data.environment.examples },
  });

  return { group: 'runtime', nodes, edges };
}
