/** 工程组合领域边界加载器：从 profile.json、模板目录、构建预设源码与资产 manifest 读事实。 */
import fs from 'node:fs';
import path from 'node:path';
import type { AssetRegistryEntry, CompositionSourceData, ProjectTemplateInput } from './types.ts';
import type { ModelFragment, ModelStatus } from '../shared/index.ts';
import { projectCompositionModels } from './project.ts';

const EXPORT_RE = /\bexport\s+(?:async\s+)?(?:function|const|class)\b/;

function readJson(file: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch { return null; }
}

export function loadCompositionSourceData(repoRoot: string): CompositionSourceData {
  const profRoot = path.join(repoRoot, 'platform/profiles');
  const profiles = fs.readdirSync(profRoot)
    .filter((id) => fs.existsSync(path.join(profRoot, id, 'profile.json')))
    .sort()
    .map((id) => {
      const j = readJson(path.join(profRoot, id, 'profile.json')) ?? {};
      return {
        profileId: String(j.id ?? id),
        version: String(j.version ?? ''),
        templateRoot: String(j.templateRoot ?? `templates/profiles/${id}`),
        projectKind: String(j.projectKind ?? ''),
        kinds: Array.isArray(j.kinds) ? j.kinds.map(String) : [],
        renderMode: typeof j.renderMode === 'string' ? j.renderMode : null,
        sourcePath: `platform/profiles/${id}/profile.json`,
      };
    });

  const tplMap = new Map<string, ProjectTemplateInput>();
  for (const p of profiles) {
    if (tplMap.has(p.templateRoot)) continue;
    const abs = path.join(repoRoot, p.templateRoot);
    const meta = readJson(path.join(abs, 'template.json'));
    tplMap.set(p.templateRoot, {
      templateRoot: p.templateRoot,
      templateVersion: typeof meta?.version === 'string' ? meta.version : (p.templateRoot === 'templates/standalone' ? '2.4.0' : ''),
      existsOnDisk: fs.existsSync(abs) && fs.statSync(abs).isDirectory(),
    });
  }

  const bpRoot = path.join(repoRoot, 'platform/public/build-presets');
  const buildPresets = fs.readdirSync(bpRoot)
    .filter((id) => fs.existsSync(path.join(bpRoot, id, 'manifest.json')))
    .sort()
    .map((id) => {
      const manifest = readJson(path.join(bpRoot, id, 'manifest.json')) ?? {};
      const srcIdx = path.join(bpRoot, id, 'src/index.ts');
      const hasImpl = fs.existsSync(srcIdx) && EXPORT_RE.test(fs.readFileSync(srcIdx, 'utf8'));
      const publicSurface = Array.isArray(manifest.publicSurface) ? manifest.publicSurface.map(String) : [];
      return {
        presetId: id,
        version: String(manifest.version ?? ''),
        status: (hasImpl ? 'available' : 'reserved') as ModelStatus,
        publicSurface,
        manifestPath: `platform/public/build-presets/${id}/manifest.json`,
      };
    });

  const assets: AssetRegistryEntry[] = [];
  const skip = new Set(['node_modules', 'evidence', 'tests', 'stories', 'appearance', 'data', 'src', 'schemas', 'fixtures']);
  const walk = (dir: string, depth: number): void => {
    if (depth > 3) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || skip.has(entry.name)) continue;
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(abs, depth + 1); continue; }
      if (entry.isFile() && entry.name === 'manifest.json') {
        const j = readJson(abs);
        if (!j || typeof j.kind !== 'string' || typeof j.version !== 'string' || typeof j.bucket !== 'string') continue;
        const maturity = j.maturity && typeof j.maturity === 'object' ? j.maturity as Record<string, unknown> : null;
        const status: ModelStatus = maturity?.level === 'reserved' ? 'reserved' : 'available';
        assets.push({
          assetId: path.basename(path.dirname(abs)),
          version: j.version,
          bucket: j.bucket,
          kind: j.kind,
          status,
        });
      }
    }
  };
  walk(path.join(repoRoot, 'platform'), 0);
  assets.sort((a, b) => a.assetId.localeCompare(b.assetId));

  return { templates: [...tplMap.values()], profiles, buildPresets, assets };
}

export function loadCompositionModelFragment(repoRoot: string): ModelFragment {
  return projectCompositionModels(loadCompositionSourceData(repoRoot));
}
