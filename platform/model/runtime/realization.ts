/**
 * 运行与部署实现层模型（PSM）：宿主运行时、部署适配器与发布清单的真实落地状态。
 * 部署状态严格按 manifest.maturity.level 与 adapter.json 描述读取，附带 knownGaps（如 fake-host-verified 未实测真实云账号）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { HOST_RUNTIMES } from '../../app/hosts/index.ts';
import { RENDER_MODES } from '../../app/render-modes/index.ts';
import { NETWORK_EXPOSURE_SPECS, RENDER_PIPELINE_SPECS } from './spec.ts';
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
    const specTopology = h.runtime === 'static-export' ? 'static-origin-files' : h.runtime === 'worker' ? 'edge-worker-isolate' : h.longRunning ? 'node-server-process' : 'edge-worker-isolate';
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

  // 渲染管线实现：平台渲染模式策略表（RENDER_MODES）真实落地静态预渲染、SSR 与纯客户端 SPA 三种管线。
  const modeToPipeline: Readonly<Record<string, string>> = { static: 'static-prerender', ssr: 'server-render-per-request', csr: 'client-only-spa' };
  const pipelineSpecNames = new Set(RENDER_PIPELINE_SPECS.map((p) => p.pipelineId));
  for (const modeKey of Object.keys(RENDER_MODES).sort()) {
    const pipelineId = modeToPipeline[modeKey];
    if (!pipelineId || !pipelineSpecNames.has(pipelineId)) continue;
    const mode = RENDER_MODES[modeKey as keyof typeof RENDER_MODES];
    const ref = modelRef('runtime', 'RenderModePipeline', mode.mode);
    nodes.push(realizationNode({
      ref, label: `渲染管线实现 · ${mode.mode}`, summary: `平台渲染模式策略表中的 ${mode.mode} 模式（输出标记 ${mode.emitsPageMarkup ? '是' : '否'}）`,
      businessMeaning: `按「${pipelineId}」规范把页面生成成 HTML 或浏览器挂载的正式渲染策略实现`,
      useWhen: `组合方案选择渲染管线 ${pipelineId} 时由该渲染模式执行`,
      status: 'available', source: { path: 'platform/app/render-modes/index.ts', selector: `RENDER_MODES.${modeKey}` },
    }, { mode: mode.mode, emitsPageMarkup: mode.emitsPageMarkup, usesStaticIndex: mode.usesStaticIndex }));
    edges.push(implementationEdge(ref, modelRef('runtime', 'RenderPipeline', pipelineId)));
  }

  // 网络暴露实现：node-http 宿主源码默认绑定 127.0.0.1（仅本机回环），真实证据满足 local-only-on-device 规范。
  const serverAbs = path.join(repoRoot, 'platform/app/hosts/node-http/server.ts');
  const serverSource = fs.existsSync(serverAbs) ? fs.readFileSync(serverAbs, 'utf8') : '';
  const loopbackOk = serverSource.includes("host ?? '127.0.0.1'");
  const loopbackRef = modelRef('runtime', 'NetworkBinding', 'node-http-loopback-bind');
  nodes.push(realizationNode({
    ref: loopbackRef, label: '网络绑定实现 · 本机回环监听', summary: `node-http 默认监听地址 ${loopbackOk ? "127.0.0.1（本机回环）" : '未匹配默认回环绑定'}`,
    businessMeaning: '只让自己这台电脑访问服务而不对局域网/公网开放的真实网络监听配置',
    useWhen: loopbackOk ? '个人电脑本地开发或自用、不开放公网时默认启用' : '绑定地址偏离回环时需重新核实公网风险',
    status: loopbackOk ? 'available' : 'reserved', source: { path: 'platform/app/hosts/node-http/server.ts', selector: 'options.host' },
  }, { bindAddress: '127.0.0.1', publicReachable: false }));
  if (NETWORK_EXPOSURE_SPECS.some((e) => e.exposureId === 'local-only-on-device')) {
    edges.push(implementationEdge(loopbackRef, modelRef('runtime', 'NetworkExposure', 'local-only-on-device')));
  }

  return { group: 'runtime', nodes, edges };
}
