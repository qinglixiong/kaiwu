/**
 * 模型注册表纯桥接层：把各能力包共址声明的 `realizations.json` 投影成现有 `platform/model` 的 PSM 节点与 implements 边。
 * 不另造节点结构、不存第二份实现清单；纯函数，零 node:* / 框架依赖。
 */
import { buildRealizationCatalog, resolveTargetConfig, assertTargetResolved } from '../../public/contracts/model-system/src/index.ts';
import type { ModelRealizationEntry, TargetConfig } from '../../public/contracts/model-system/src/index.ts';
import type { ModelEdge, ModelGroup, ModelNode, ModelRef } from '../shared/index.ts';
import { implementationEdge, modelRefKey, realizationNode } from '../shared/index.ts';

export {
  buildRealizationCatalog,
  resolveTargetConfig,
  assertTargetResolved,
};
export {
  CONTROLLED_DIR,
  CONTROLLED_FILE_MARKER,
  CONTROLLED_MANIFEST_REL_PATH,
  MODEL_CONTROLLED_MANIFEST_SCHEMA,
  TargetSwitchError,
  assertSafeControlledPath,
  createAppShapeCombinationChecker,
  createControlledManifest,
  parseControlledManifest,
  planTargetSwitch,
} from './switch.ts';
export type {
  ModelControlledManifest,
  ModelControlledManifestFile,
  PlanTargetSwitchInput,
  PlannedControlledFile,
  SwitchFailureCode,
  SwitchIssue,
  TargetSwitchPlan,
} from './switch.ts';
export type { ModelRealizationEntry, TargetConfig };

export interface RealizationGraphProjection {
  readonly nodes: readonly ModelNode<ModelRealizationEntry>[];
  readonly edges: readonly ModelEdge[];
}

/**
 * 共址槽位 -> 全量模型图既有 PSM 节点的规范 `(group, kind)` 映射。
 * 侧车是代码旁声明，必须落回平台模型已有的 PSM 节点身份，不为同一实现另造一套平行 PSM kind。
 */
export const CANONICAL_SLOT_PSM: Readonly<Record<string, { readonly group: ModelGroup; readonly kind: string }>> = {
  framework: { group: 'frontend', kind: 'Renderer' },
  renderMode: { group: 'runtime', kind: 'RenderModePipeline' },
  storage: { group: 'backend', kind: 'StorageAdapter' },
  deployTarget: { group: 'runtime', kind: 'DeploymentTarget' },
  host: { group: 'runtime', kind: 'HostRuntime' },
  client: { group: 'frontend', kind: 'ClientRuntime' },
  shellAdapter: { group: 'frontend', kind: 'ShellAdapter' },
  buildPreset: { group: 'composition', kind: 'BuildPreset' },
};

/** 把 `group/Kind/name` 形式的 implements 目标解析回 ModelRef（格式已在 Schema 层校验）。 */
export function parseSpecRefKey(key: string): ModelRef {
  const [group = '', kind = '', name = ''] = key.split('/');
  if (group !== 'frontend' && group !== 'backend' && group !== 'runtime' && group !== 'composition') {
    throw new Error(`Invalid specification group in ref key: ${key}`);
  }
  return { group, kind, name };
}

function safeRefName(input: string): string {
  const cleaned = input.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[^a-z0-9]+/, '');
  return cleaned.length > 0 ? cleaned : 'realization';
}

/** 给共址实现分配在 PSM 图中的 ModelRef：已知 8 个槽位对齐既有规范 PSM 节点身份（名字取 entry.id）。 */
export function realizationGraphRef(ownerPackage: string, entry: ModelRealizationEntry): ModelRef {
  const canonical = CANONICAL_SLOT_PSM[entry.slot];
  if (canonical) return { group: canonical.group, kind: canonical.kind, name: safeRefName(entry.id) };
  const firstSpec = entry.implements[0];
  const group: ModelGroup = firstSpec ? parseSpecRefKey(firstSpec).group : 'runtime';
  return { group, kind: 'ExternalRealization', name: safeRefName(`${ownerPackage}-${entry.id}`) };
}

/**
 * 将能力包来源（ownerPackage + realizations 列表）投影为 PSM 节点与 implements 边。
 * 输出的节点与边符合 ModelRef 命名与跨层不变量，可直接与 `platform/model` 领域片段合成后跑 `validateModelGraph`。
 */
export function projectRealizationsToPsm(input: readonly { ownerPackage: string; entry: ModelRealizationEntry }[]): RealizationGraphProjection {
  const nodes: ModelNode<ModelRealizationEntry>[] = [];
  const edges: ModelEdge[] = [];
  const seenNodes = new Set<string>();
  const seenEdges = new Set<string>();
  for (const { ownerPackage, entry } of input) {
    const ref = realizationGraphRef(ownerPackage, entry);
    const nodeKey = modelRefKey(ref);
    const node = realizationNode<ModelRealizationEntry>(
      {
        ref,
        status: entry.status,
        label: `${entry.slot}:${entry.id}`,
        summary: entry.summary,
        businessMeaning: `可按配置切换的实现：${entry.summary}`,
        useWhen: `当目标配置在 ${entry.slot} 维度选择 ${entry.id} 时使用`,
        source: { path: entry.entrypoint },
      },
      entry,
    );
    if (!seenNodes.has(nodeKey)) {
      seenNodes.add(nodeKey);
      nodes.push(node);
    }
    for (const specKey of entry.implements) {
      const edge = implementationEdge(ref, parseSpecRefKey(specKey));
      const edgeKey = `${nodeKey}|${edge.relation}|${modelRefKey(edge.to)}`;
      if (!seenEdges.has(edgeKey)) {
        seenEdges.add(edgeKey);
        edges.push(edge);
      }
    }
  }
  return { nodes, edges };
}
