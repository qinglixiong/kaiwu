/** 工程组合领域纯投影：ProjectTemplate / Profile / BuildPreset / AssetRegistry。 */
import { modelRef, type ModelEdge, type ModelFragment, type ModelNode } from '../shared/index.ts';
import type { CompositionSourceData } from './types.ts';

export function projectCompositionModels(data: CompositionSourceData): ModelFragment {
  const nodes: ModelNode[] = [];
  const edges: ModelEdge[] = [];
  const templateRoots = new Set(data.templates.map((t) => t.templateRoot));

  for (const tpl of data.templates) {
    const name = tpl.templateRoot.split('/').pop()!;
    nodes.push({
      meta: {
        ref: modelRef('composition', 'ProjectTemplate', name),
        status: tpl.existsOnDisk ? 'available' : 'reserved',
        label: `项目模板 ${name}`,
        summary: '新产品从哪一份项目骨架起步的物理模板目录（多个 Profile 可共享同一模板根）。',
        source: { path: `${tpl.templateRoot}/package.json.tpl` },
      },
      model: { templateRoot: tpl.templateRoot, templateVersion: tpl.templateVersion, existsOnDisk: tpl.existsOnDisk },
    });
  }

  for (const p of data.profiles) {
    const ref = modelRef('composition', 'Profile', p.profileId);
    nodes.push({
      meta: {
        ref,
        status: 'available',
        label: `项目配置 Profile ${p.profileId}`,
        summary: p.renderMode
          ? `项目类型 ${p.projectKind}，默认渲染时机 ${p.renderMode}。`
          : `项目类型 ${p.projectKind}（非浏览器页面工程，无 renderMode 声明）。`,
        source: { path: p.sourcePath },
      },
      model: { profileId: p.profileId, version: p.version, projectKind: p.projectKind, kinds: p.kinds, renderMode: p.renderMode },
    });
    if (templateRoots.has(p.templateRoot)) {
      edges.push({ from: ref, to: modelRef('composition', 'ProjectTemplate', p.templateRoot.split('/').pop()!), relation: 'composes' });
    }
  }

  for (const bp of data.buildPresets) {
    nodes.push({
      meta: {
        ref: modelRef('composition', 'BuildPreset', bp.presetId),
        status: bp.status,
        label: `构建预设 ${bp.presetId}`,
        summary: '决定如何把源码打包或编译为产物的工程预设，与应用运行时解耦。',
        source: { path: bp.manifestPath },
      },
      model: { presetId: bp.presetId, publicSurface: bp.publicSurface },
    });
  }

  const byBucket: Record<string, number> = {};
  let reservedCount = 0;
  for (const a of data.assets) {
    byBucket[a.bucket] = (byBucket[a.bucket] ?? 0) + 1;
    if (a.status === 'reserved') reservedCount += 1;
  }
  nodes.push({
    meta: {
      ref: modelRef('composition', 'AssetRegistry', 'platform-asset-registry'),
      status: 'available',
      label: '平台资产注册总目',
      summary: `按 manifest 实时统计的资产注册总目：共 ${data.assets.length} 个资产包，其中保留 ${reservedCount} 个。`,
      source: { path: 'platform/releases/manifest.json', selector: 'assets' },
    },
    model: { totalCount: data.assets.length, byBucket, reservedCount, entries: data.assets },
  });

  return { group: 'composition', nodes, edges };
}
