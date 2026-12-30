/**
 * 运行与部署实现层模型（PSM）：宿主运行时、部署适配器与发布清单的真实落地状态。
 * 部署状态严格按 manifest.maturity.level 与 adapter.json 描述读取，附带 knownGaps（如 fake-host-verified 未实测真实云账号）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { HOST_RUNTIMES } from '../../app/hosts/index.ts';
import { implementationEdge, modelRef, realizationNode, type ModelEdge, type ModelFragment, type ModelNode, type ModelRef, type ModelStatus } from '../shared/index.ts';
import type { DeploymentTargetRealization, HostingLocation, HostRuntimeRealization, ProcessModel, ReleaseRealization } from './types.ts';

function readJson(file: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function strArray(v: unknown): string[] {
  return Array.isArray(v) ? v.map((x) => String(x)) : [];
}

export function loadRuntimeRealizationFragment(repoRoot: string): ModelFragment {
  const nodes: ModelNode[] = [];
  const edges: ModelEdge[] = [];

  for (const key of Object.keys(HOST_RUNTIMES).sort()) {
    const h = HOST_RUNTIMES[key]!;
    const ref = modelRef('runtime', 'HostRuntime', h.runtime);
    const model: HostRuntimeRealization = { runtime: h.runtime, longRunning: h.longRunning, documentHost: h.documentHost, status: h.status };
    nodes.push(realizationNode({
      ref, label: `宿主运行时实现 · ${h.runtime}`, summary: `${h.longRunning ? '长驻进程' : '非长驻/构建期'}宿主，登记表状态 ${h.status}`,
      businessMeaning: '承载应用页面与接口运行的真实宿主程序入口',
      useWhen: h.status === 'available' ? `需要${h.longRunning ? '长驻 HTTP 服务' : '构建期静态导出'}时选用` : '该宿主实现处于预留位，不可选中',
      status: h.status, source: { path: 'platform/app/hosts/index.ts', selector: `HOST_RUNTIMES.${key}` },
    }, model));
    const specTopology = h.runtime === 'static-export' ? 'static-origin-files' : h.longRunning ? 'node-server-process' : 'edge-worker-isolate';
    edges.push(implementationEdge(ref, modelRef('runtime', 'RuntimeTopology', specTopology)));
  }

  const daRoot = path.join(repoRoot, 'platform/public/deploy-adapters');
  if (fs.existsSync(daRoot)) {
    for (const dir of fs.readdirSync(daRoot).filter((d) => d.startsWith('deploy-adapter-')).sort()) {
      const relDir = `platform/public/deploy-adapters/${dir}`;
      const adapter = readJson(path.join(daRoot, dir, 'adapter.json'));
      if (!adapter) continue;
      const manifest = readJson(path.join(daRoot, dir, 'manifest.json')) ?? {};
      const maturityObj = manifest['maturity'] && typeof manifest['maturity'] === 'object' ? manifest['maturity'] as Record<string, unknown> : {};
      const level = typeof maturityObj['level'] === 'string' ? maturityObj['level'] : 'reserved';
      const knownGaps = strArray(maturityObj['knownGaps']);
      const status: ModelStatus = level === 'reserved' ? 'reserved' : 'available';

      const hostKind = typeof adapter['hostKind'] === 'string' ? adapter['hostKind'] : '';
      const artifactKinds = strArray(adapter['acceptsArtifactKinds']);
      const hostingLocations: HostingLocation[] = hostKind.startsWith('cloudflare/') ? ['cloud-provider'] : ['self-hosted-server'];
      const processModels: ProcessModel[] = [
        ...(artifactKinds.includes('static-bundle') ? ['build-time' as const] : []),
        ...(artifactKinds.includes('worker-bundle') ? ['on-demand' as const] : []),
        ...(hostKind.startsWith('node/') ? ['long-running' as const] : []),
      ];

      const credsRaw = Array.isArray(adapter['credentialRequirements']) ? adapter['credentialRequirements'] : [];
      const credentialNames = credsRaw
        .map((c) => (c && typeof c === 'object' && 'name' in c ? String((c as Record<string, unknown>)['name']) : ''))
        .filter(Boolean);

      const targetId = dir.replace(/^deploy-adapter-/, '');
      const ref = modelRef('runtime', 'DeploymentTarget', targetId);
      const model: DeploymentTargetRealization = {
        adapterId: String(adapter['adapterId'] ?? dir),
        targetId,
        version: String(adapter['version'] ?? ''),
        hostKind,
        maturityLevel: level,
        knownGaps,
        acceptsArtifactKinds: artifactKinds,
        supportedProcessModels: processModels,
        supportedHostingLocations: hostingLocations,
        supportsDryRun: adapter['supportsDryRun'] === true,
        supportsCancel: adapter['supportsCancel'] === true,
        credentialNames,
        status,
      };
      nodes.push(realizationNode({
        ref, label: `部署适配器实现 · ${targetId}`, summary: `成熟度等级 ${level}（${hostingLocations[0]}）`,
        businessMeaning: `把打包好的应用制品发布到 ${targetId} 目标的自动化工具`,
        useWhen: status === 'available' ? `目标运行位置匹配 ${hostingLocations.join('/')} 时作为部署候选` : '保留位实现，选中会直接报错（不静默降级）',
        status, source: { path: `${relDir}/adapter.json` },
      }, model));

      if (artifactKinds.includes('worker-bundle')) edges.push(implementationEdge(ref, modelRef('runtime', 'DeploymentTargetSpec', 'edge-worker-runtime')));
      if (artifactKinds.includes('static-bundle')) edges.push(implementationEdge(ref, modelRef('runtime', 'DeploymentTargetSpec', 'static-cdn-origin')));
      if (hostKind.startsWith('node/')) edges.push(implementationEdge(ref, modelRef('runtime', 'DeploymentTargetSpec', 'vm-server-process')));
    }
  }

  const releaseManifestRel = 'platform/releases/manifest.json';
  const releaseAbs = path.join(repoRoot, releaseManifestRel);
  if (fs.existsSync(releaseAbs)) {
    const manifest = readJson(releaseAbs) ?? {};
    const assets = Array.isArray(manifest['assets']) ? manifest['assets'] : [];
    const profiles = Array.isArray(manifest['profiles']) ? manifest['profiles'] : [];
    const ref = modelRef('runtime', 'Release', 'platform-release');
    const model: ReleaseRealization = { releaseManifestPath: releaseManifestRel, assetCount: assets.length, profileCount: profiles.length, status: 'available' };
    nodes.push(realizationNode({
      ref, label: '发布清单实现 · platform/releases/manifest.json', summary: `发布物 ${assets.length} 项 / profile ${profiles.length} 项`,
      businessMeaning: '平台每次发版对外交付的文件清单与完整性指纹',
      useWhen: '安装器或部署工具核对本次发布应包含哪些文件时',
      status: 'available', source: { path: releaseManifestRel },
    }, model));
  }

  return { group: 'runtime', nodes, edges };
}
