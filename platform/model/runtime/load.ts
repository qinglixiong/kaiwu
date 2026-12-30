/** 运行域边界加载器：从登记表、APP_SHAPES、部署适配器描述符、发布清单与契约 schema 读事实。 */
import fs from 'node:fs';
import path from 'node:path';
import { HOST_RUNTIMES } from '../../app/hosts/index.ts';
import { APP_SHAPES } from '../../app/app-shapes/index.ts';
import { HOST_RUNTIMES as HR } from '../../app/hosts/index.ts';
import { CLIENT_RUNTIMES } from '../../app/clients/index.ts';
import { RENDERERS } from '../../app/renderers/index.ts';
import type { DeploymentTargetInput, RuntimeSourceData } from './types.ts';
import type { ModelFragment, ModelStatus } from '../shared/index.ts';
import { projectRuntimeModels } from './project.ts';

function readJson(file: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch { return null; }
}

export function classifyInfrastructure(hostKind: string): DeploymentTargetInput['infrastructureClass'] {
  if (hostKind.startsWith('cloudflare/')) return 'cloud-provider';
  if (hostKind.startsWith('node/')) return 'self-host-process';
  return 'other';
}

export function loadRuntimeSourceData(repoRoot: string): RuntimeSourceData {
  const hosts = Object.values(HOST_RUNTIMES).map((h) => ({
    runtime: h.runtime, status: h.status, longRunning: h.longRunning, documentHost: h.documentHost,
  }));

  const daRoot = path.join(repoRoot, 'platform/public/deploy-adapters');
  const deploymentTargets: DeploymentTargetInput[] = fs.readdirSync(daRoot)
    .filter((dir) => dir.startsWith('deploy-adapter-') && fs.existsSync(path.join(daRoot, dir, 'adapter.json')))
    .sort()
    .map((dir) => {
      const relDir = `platform/public/deploy-adapters/${dir}`;
      const adapter = readJson(path.join(repoRoot, relDir, 'adapter.json')) ?? {};
      const manifest = readJson(path.join(repoRoot, relDir, 'manifest.json')) ?? {};
      const hc = readJson(path.join(repoRoot, relDir, 'host-capability.json')) ?? {};
      const maturity = manifest.maturity && typeof manifest.maturity === 'object' ? manifest.maturity as Record<string, unknown> : null;
      const level = maturity && typeof maturity.level === 'string' ? maturity.level : 'available';
      const status: ModelStatus = level === 'reserved' ? 'reserved' : 'available';
      const hostKind = typeof adapter.hostKind === 'string' ? adapter.hostKind : '';
      const infrastructureClass = classifyInfrastructure(hostKind);
      const creds = Array.isArray(adapter.credentialRequirements) ? adapter.credentialRequirements : [];
      const credentialNames = creds.map((c) => (c && typeof c === 'object' && 'name' in c ? String((c as { name: unknown }).name) : '')).filter(Boolean);
      return {
        adapterId: String(adapter.adapterId ?? dir),
        targetId: dir.replace(/^deploy-adapter-/, ''),
        version: String(adapter.version ?? ''),
        status,
        hostKind,
        profileId: typeof hc.profileId === 'string' ? hc.profileId : '',
        infrastructureClass,
        publicByDefault: infrastructureClass === 'cloud-provider',
        acceptsArtifactKinds: Array.isArray(adapter.acceptsArtifactKinds) ? adapter.acceptsArtifactKinds.map(String) : [],
        supportsDryRun: adapter.supportsDryRun === true,
        supportsCancel: adapter.supportsCancel === true,
        credentialNames,
        permissionCount: Array.isArray(adapter.permissionCatalog) ? adapter.permissionCatalog.length : 0,
        manifestPath: `${relDir}/manifest.json`,
      };
    });

  const appShapes = Object.values(APP_SHAPES).map((s) => {
    const h = HR[s.host];
    const c = CLIENT_RUNTIMES[s.client];
    const r = RENDERERS[s.renderer];
    const ok = h?.status === 'available' && c?.status === 'available' && r?.status === 'available';
    return { name: s.renderMode, status: (ok ? 'available' : 'reserved') as ModelStatus, renderMode: s.renderMode, host: s.host, client: s.client, renderer: s.renderer };
  });

  const rel = readJson(path.join(repoRoot, 'platform/releases/manifest.json')) ?? {};
  const release = {
    version: String(rel.version ?? ''),
    cliVersion: String(rel.cliVersion ?? ''),
    assetCount: Array.isArray(rel.assets) ? rel.assets.length : 0,
    profileCount: Array.isArray(rel.profiles) ? rel.profiles.length : 0,
    resourceDigest: String(rel.resourceDigest ?? ''),
  };

  const fixturesDir = path.join(repoRoot, 'platform/public/contracts/deployment/fixtures/valid');
  const examples = new Set<string>();
  if (fs.existsSync(fixturesDir)) {
    for (const f of fs.readdirSync(fixturesDir).filter((n) => n.endsWith('.json'))) {
      const j = readJson(path.join(fixturesDir, f));
      if (j && typeof j.environment === 'string') examples.add(j.environment);
    }
  }

  return {
    hosts,
    deploymentTargets,
    appShapes,
    release,
    environment: { type: 'string', openEnum: true, examples: [...examples].sort() },
  };
}

export function loadRuntimeModelFragment(repoRoot: string): ModelFragment {
  return projectRuntimeModels(loadRuntimeSourceData(repoRoot));
}
