/**
 * 工程组合实现层模型（PSM）：现有 profile.json、模板目录与构建预设包的真实状态。
 * 每个 ProfileRealization 以 implements 指向规范层 ProjectArchetypeSpec；不再按 templateRoot 合并去重。
 */
import fs from 'node:fs';
import path from 'node:path';
import { implementationEdge, modelRef, realizationNode, type ModelEdge, type ModelFragment, type ModelNode, type ModelStatus } from '../shared/index.ts';
import type { BuildPresetRealization, ProfileRealization } from './types.ts';

const PROFILE_TO_ARCHETYPE: Readonly<Record<string, string>> = {
  'full-stack-web-app': 'fullstack-web-app',
  'node-service': 'fullstack-web-app',
  custom: 'fullstack-web-app',
  'static-site': 'static-web-site',
  'browser-web-app': 'client-web-app',
  'cloudflare-worker': 'edge-worker-service',
  cli: 'cli-tool',
  library: 'component-library',
};

function readJson(file: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function loadCompositionRealizationFragment(repoRoot: string): ModelFragment {
  const nodes: ModelNode[] = [];
  const edges: ModelEdge[] = [];

  const profRoot = path.join(repoRoot, 'platform/scaffold-profiles');
  if (fs.existsSync(profRoot)) {
    for (const id of fs.readdirSync(profRoot).sort()) {
      const profilePath = path.join(profRoot, id, 'profile.json');
      if (!fs.existsSync(profilePath)) continue;
      const j = readJson(profilePath) ?? {};
      const profileId = String(j['id'] ?? id);
      const archetypeId = PROFILE_TO_ARCHETYPE[profileId] ?? 'fullstack-web-app';
      const templateDir = String(j['templateRoot'] ?? `templates/profiles/${id}`);
      const tplExists = fs.existsSync(path.join(repoRoot, templateDir)) && fs.statSync(path.join(repoRoot, templateDir)).isDirectory();
      const status: ModelStatus = tplExists ? 'available' : 'reserved';
      const relProfile = `platform/scaffold-profiles/${id}/profile.json`;
      const model: ProfileRealization = {
        profileId, version: String(j['version'] ?? ''), archetypeId, templateDir, status,
      };
      const ref = modelRef('composition', 'Profile', profileId);
      nodes.push(realizationNode({
        ref, label: `工程 Profile 实现 · ${profileId}`, summary: `映射到 ${archetypeId} 原型，模板目录 ${templateDir}`,
        businessMeaning: `平台创建项目时可选的一套预置工程配方（${profileId}），决定初始目录与脚本`,
        useWhen: status === 'available' ? `用户选择 ${profileId} 配方时直接生成初始工程` : '模板目录缺失，配方暂不可实例化',
        status, source: { path: relProfile },
      }, model));
      edges.push(implementationEdge(ref, modelRef('composition', 'ProjectArchetype', archetypeId)));
    }
  }

  const bpRoot = path.join(repoRoot, 'platform/public/build-presets');
  if (fs.existsSync(bpRoot)) {
    for (const dir of fs.readdirSync(bpRoot).sort()) {
      const manifestAbs = path.join(bpRoot, dir, 'manifest.json');
      const contractAbs = path.join(bpRoot, dir, 'contract.d.ts');
      if (!fs.existsSync(manifestAbs)) continue;
      const manifest = readJson(manifestAbs) ?? {};
      const publicSurface = Array.isArray(manifest['publicSurface']) ? manifest['publicSurface'] : [];
      const status: ModelStatus = fs.existsSync(contractAbs) && publicSurface.length > 0 ? 'available' : 'reserved';
      const model: BuildPresetRealization = { presetId: dir, version: String(manifest['version'] ?? ''), status };
      const ref = modelRef('composition', 'BuildPreset', dir);
      nodes.push(realizationNode({
        ref, label: `构建预设实现 · ${dir}`, summary: `构建工具预设，声明状态 ${status}`,
        businessMeaning: `把源代码编译/打包成可运行制品的工具链配置（${dir}）`,
        useWhen: status === 'available' ? '项目构建脚本按预设名引用以复用统一打包参数' : '预设实现未满足公开契约，仅预留位置',
        status, source: { path: `platform/public/build-presets/${dir}/manifest.json` },
      }, model));
    }
  }

  return { group: 'composition', nodes, edges };
}
