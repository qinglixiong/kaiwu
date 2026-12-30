/**
 * Transformation（模型差异与配置变更影响面规划）：
 * 比较前后两个模型图或两份 TargetConfig，解释清楚「改了什么、影响哪些模型、哪些是受控骨架变化、哪些手写业务代码不用动」，
 * 并复用统一的 PlanItem 契约输出有序迁移/修复项。
 *
 * 纯函数模块：不 import node:*，不修改任何输入。
 */
import {
  compareCodePoints,
  createPlanItem,
  modelRefKey,
  normalizePlanItems,
} from '../shared/index.ts';
import type { ModelEdge, ModelGraph, ModelNode, ModelRef, PlanItem, PlanActionKind } from '../shared/index.ts';
import type { TargetConfig } from '../../public/contracts/model-system/src/index.ts';
import { assessSchemaCompatibility } from './compatibility.ts';
import type { SchemaCompatibilityAssessment } from './compatibility.ts';

export { assessSchemaCompatibility } from './compatibility.ts';
export type { CompatibilityLevel, SchemaCompatibilityAssessment } from './compatibility.ts';
import { TARGET_CONFIG_DIMENSIONS } from '../../public/contracts/model-system/src/index.ts';

export interface ModelFieldChange {
  readonly ref: ModelRef;
  readonly changedFields: readonly string[];
}

export interface ModelGraphDiff {
  readonly added: readonly ModelRef[];
  readonly removed: readonly ModelRef[];
  readonly changed: readonly ModelFieldChange[];
  readonly addedEdges: readonly ModelEdge[];
  readonly removedEdges: readonly ModelEdge[];
}

function edgeKey(e: ModelEdge): string {
  return `${modelRefKey(e.from)}|${e.relation}|${modelRefKey(e.to)}`;
}

/** 键按码点排序的规范化 JSON 序列化：对象属性插入顺序不同但内容相同，不产生假差异。 */
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v === undefined ? null : v)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => compareCodePoints(a, b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

function nodeSignature(node: ModelNode): string {
  return canonicalJson({ meta: node.meta, model: node.model ?? null });
}

function metaChangedFields(before: ModelNode, after: ModelNode): string[] {
  const fields: string[] = [];
  const bMeta = before.meta as unknown as Record<string, unknown>;
  const aMeta = after.meta as unknown as Record<string, unknown>;
  for (const key of new Set([...Object.keys(bMeta), ...Object.keys(aMeta)]).values()) {
    if (canonicalJson(bMeta[key]) !== canonicalJson(aMeta[key])) fields.push(`meta.${key}`);
  }
  if (canonicalJson(before.model ?? null) !== canonicalJson(after.model ?? null)) fields.push('model');
  return fields.sort(compareCodePoints);
}

export function diffModelGraphs(before: ModelGraph, after: ModelGraph): ModelGraphDiff {
  const bMap = new Map<string, ModelNode>();
  const aMap = new Map<string, ModelNode>();
  for (const n of before.nodes) bMap.set(modelRefKey(n.meta.ref), n);
  for (const n of after.nodes) aMap.set(modelRefKey(n.meta.ref), n);

  const added: ModelRef[] = [];
  const removed: ModelRef[] = [];
  const changed: ModelFieldChange[] = [];
  for (const [k, aNode] of aMap) {
    const bNode = bMap.get(k);
    if (!bNode) added.push(aNode.meta.ref);
    else if (nodeSignature(bNode) !== nodeSignature(aNode)) {
      changed.push({ ref: aNode.meta.ref, changedFields: metaChangedFields(bNode, aNode) });
    }
  }
  for (const [k, bNode] of bMap) {
    if (!aMap.has(k)) removed.push(bNode.meta.ref);
  }

  const bEdges = new Map<string, ModelEdge>();
  const aEdges = new Map<string, ModelEdge>();
  for (const e of before.edges) bEdges.set(edgeKey(e), e);
  for (const e of after.edges) aEdges.set(edgeKey(e), e);

  const addedEdges: ModelEdge[] = [];
  const removedEdges: ModelEdge[] = [];
  for (const [k, e] of aEdges) if (!bEdges.has(k)) addedEdges.push(e);
  for (const [k, e] of bEdges) if (!aEdges.has(k)) removedEdges.push(e);

  const sortRefs = (refs: ModelRef[]): ModelRef[] =>
    [...refs].sort((x, y) => compareCodePoints(modelRefKey(x), modelRefKey(y)));
  return {
    added: sortRefs(added),
    removed: sortRefs(removed),
    changed: changed.sort((x, y) => compareCodePoints(modelRefKey(x.ref), modelRefKey(y.ref))),
    addedEdges: addedEdges.sort((x, y) => compareCodePoints(edgeKey(x), edgeKey(y))),
    removedEdges: removedEdges.sort((x, y) => compareCodePoints(edgeKey(x), edgeKey(y))),
  };
}

const SLOT_TO_SPEC_KINDS: Record<string, readonly string[]> = {
  framework: ['RenderFramework', 'ComponentFramework'],
  renderMode: ['RenderPipeline', 'RenderMode', 'RenderTiming'],
  storage: ['StoragePort', 'StorageSpec', 'RecordStoreSpec', 'StorageAdapterSpec'],
  deployTarget: ['DeploymentTargetSpec', 'DeploymentTarget'],
  host: ['RuntimeTopology', 'HostRuntimeSpec', 'HostSpec'],
  client: ['ClientRuntimeSpec', 'ClientRuntime'],
  shellAdapter: ['ShellSlot', 'ShellEmbedding', 'ShellAdapterSpec'],
  buildPreset: ['BuildPreset', 'ProjectArchetype', 'BuildPresetSpec', 'RuntimeTopology'],
};

/** 在真实图里按 TargetConfig 维度和选中的 id 找最贴切的规范节点（找不到则退回同槽位第一个规范）。 */
export function findSpecForDimension(graph: ModelGraph, dimension: string, value?: string): ModelRef | undefined {
  const specNodes = graph.nodes
    .filter((n) => n.meta.layer === 'specification')
    .sort((a, b) => compareCodePoints(modelRefKey(a.meta.ref), modelRefKey(b.meta.ref)));
  const kinds = SLOT_TO_SPEC_KINDS[dimension] ?? [];
  const candidates = kinds.length > 0
    ? specNodes.filter((n) => kinds.some((k) => n.meta.ref.kind.toLowerCase().includes(k.toLowerCase())))
    : specNodes.filter((n) => n.meta.ref.kind.toLowerCase().includes(dimension.toLowerCase()));
  if (candidates.length === 0) return undefined;
  if (value) {
    const normalized = value.toLowerCase().replace(/[^a-z0-9]/g, '');
    const exact = candidates.find((n) => n.meta.ref.name.toLowerCase().replace(/[^a-z0-9]/g, '').includes(normalized));
    if (exact) return exact.meta.ref;
    // 名字不直接出现在规范节点上时，顺着选中实现 PSM 节点的真实 implements 边找它声明实现的 PIM 规范（如 buildPreset）
    const psms = graph.nodes.filter((n) => n.meta.layer === 'realization' && n.meta.ref.name.toLowerCase().replace(/[^a-z0-9]/g, '') === normalized);
    const psmKeys = new Set(psms.map((n) => modelRefKey(n.meta.ref)));
    const implSpecKeys = new Set(graph.edges.filter((e) => e.relation === 'implements' && psmKeys.has(modelRefKey(e.from))).map((e) => modelRefKey(e.to)));
    const viaImplements = candidates.find((n) => implSpecKeys.has(modelRefKey(n.meta.ref)));
    if (viaImplements) return viaImplements.meta.ref;
  }
  return candidates[0]?.meta.ref;
}

export interface TargetConfigChange {
  readonly from: TargetConfig;
  readonly to: TargetConfig;
}

export interface TransformationPlanResult {
  readonly breaking: boolean;
  /** 当调用方传入 schemaChange 时给出轻量 Schema 兼容性分级与理由（纯结构判定，复杂组合返回 unknown）。 */
  readonly compatibility?: SchemaCompatibilityAssessment;
  readonly affectedRefs: readonly ModelRef[];
  readonly controlledChanges: readonly string[];
  readonly protectedUnaffected: readonly string[];
  readonly plan: readonly PlanItem[];
}

export interface PlanModelTransformationInput {
  readonly graph: ModelGraph;
  readonly diff?: ModelGraphDiff;
  readonly targetConfigChange?: TargetConfigChange;
  readonly protectedPaths?: readonly string[];
  /** 可选：前后两份 Schema 原文，传入后附带 `assessSchemaCompatibility` 分级结果，且 breaking 级别会并入 `breaking`。 */
  readonly schemaChange?: { readonly previous: unknown; readonly next: unknown };
}

function planKindForChange(action: string): PlanActionKind {
  if (action === 'removed-available') return 'implement-realization';
  return 'resolve-known-gap';
}

export function planModelTransformation(input: PlanModelTransformationInput): TransformationPlanResult {
  const { graph } = input;
  const diff = input.diff;
  const planItems: PlanItem[] = [];
  const affectedMap = new Map<string, ModelRef>();
  const controlledChanges: string[] = [];
  const addAffected = (ref: ModelRef): void => {
    affectedMap.set(modelRefKey(ref), ref);
  };
  const compatibility = input.schemaChange
    ? assessSchemaCompatibility(input.schemaChange.previous, input.schemaChange.next)
    : undefined;
  const breaking = Boolean(diff && (diff.removed.length > 0 || diff.removedEdges.some((e) => e.relation === 'requires' || e.relation === 'implements')))
    || compatibility?.level === 'breaking';

  if (diff) {
    for (const ref of diff.removed) {
      addAffected(ref);
      controlledChanges.push(`移除模型节点 ${modelRefKey(ref)}`);
    }
    for (const c of diff.changed) {
      addAffected(c.ref);
      controlledChanges.push(`更新模型节点 ${modelRefKey(c.ref)} 的字段：${c.changedFields.join('、')}`);
      if (c.changedFields.includes('model') || c.changedFields.includes('meta.status')) {
        planItems.push(createPlanItem({
          id: `transform-sync-realization:${modelRefKey(c.ref)}`,
          actionKind: planKindForChange('model-changed'),
          priority: 'P2',
          targetRef: c.ref,
          title: `同步受控骨架与消费方适配：${c.ref.name}`,
          why: `模型 ${modelRefKey(c.ref)} 的契约结构或状态发生变更，需重新生成受控骨架/适配层；手写业务逻辑保持不动，仅检查与新契约的调用接口是否一致。`,
        }));
      }
    }
    for (const ref of diff.added) {
      addAffected(ref);
      controlledChanges.push(`新增模型节点 ${modelRefKey(ref)}`);
    }
    for (const e of diff.removedEdges) {
      controlledChanges.push(`解除关系 ${modelRefKey(e.from)} --${e.relation}--> ${modelRefKey(e.to)}`);
      planItems.push(createPlanItem({
        id: `transform-rel-remove:${modelRefKey(e.from)}:${e.relation}:${modelRefKey(e.to)}`,
        actionKind: 'resolve-known-gap',
        priority: 'P2',
        targetRef: e.from,
        relatedRefs: [e.to],
        title: `检查解除绑定后的装配引用：${e.relation}`,
        why: `关系 ${modelRefKey(e.from)} 到 ${modelRefKey(e.to)} 被移除，受控装配层将按新配置重生成，外部 AI 手写的业务代码不会被强制改动，但需确认其未依赖旧绑定。`,
      }));
    }
    // 移除的实现若曾有消费者，属于影响可用性的变更：标 breaking 并生成补齐实现或改选可用实现的整改项
    for (const ref of diff.removed) {
      planItems.push(createPlanItem({
        id: `transform-removed-node:${modelRefKey(ref)}`,
        actionKind: 'implement-realization',
        priority: 'P1',
        targetRef: ref,
        title: `处理模型移除带来的绑定缺口：${ref.name}`,
        why: `模型节点 ${modelRefKey(ref)} 从目标状态中移除。若有实现声明或消费者仍引用它，必须切换到其他 available 实现或补齐该实现，禁止静默回退到预留位。`,
      }));
    }
  }

  const protectedPaths = input.protectedPaths ?? ['src/business/', 'src/domain/', 'delivery.protectedPaths 声明的手写代码'];
  if (input.targetConfigChange) {
    const { from, to } = input.targetConfigChange;
    for (const dim of TARGET_CONFIG_DIMENSIONS) {
      const beforeVal = from[dim];
      const afterVal = to[dim];
      if (beforeVal === afterVal) continue;
      const label = `${beforeVal ?? '未指定'} → ${afterVal ?? '未指定'}`;
      controlledChanges.push(`维度 ${dim} 配置切换：${label}`);
      const specRef = findSpecForDimension(graph, dim, afterVal) ?? findSpecForDimension(graph, dim);
      const targetRef = specRef ?? graph.nodes[0]?.meta.ref ?? { group: 'composition', kind: 'TargetConfig', name: 'target-config' };
      addAffected(targetRef);
      planItems.push(createPlanItem({
        id: `target-switch:${dim}:${beforeVal ?? 'none'}->${afterVal ?? 'none'}`,
        actionKind: 'resolve-known-gap',
        priority: 'P1',
        targetRef,
        title: `按配置切换 ${dim} 并重新生成受控骨架/适配层`,
        why: `目标配置从 ${beforeVal ?? '未指定'} 切换为 ${afterVal ?? '未指定'}。只需重生成该维度对应的受控骨架与绑定（入口、渲染接线、存储/部署适配配置），AI 或人手写的业务代码文件（${protectedPaths.join('、')}）不覆盖、保持哈希不变。`,
      }));
      controlledChanges.push(`重生成受控骨架与适配绑定（${dim}），保留受保护业务路径：${protectedPaths.join(', ')}`);
    }
  }

  const uniqueControlled = [...new Set(controlledChanges)].sort(compareCodePoints);
  return {
    breaking,
    ...(compatibility ? { compatibility } : {}),
    affectedRefs: [...affectedMap.values()].sort((a, b) => compareCodePoints(modelRefKey(a), modelRefKey(b))),
    controlledChanges: uniqueControlled,
    protectedUnaffected: [...protectedPaths],
    plan: normalizePlanItems(planItems),
  };
}
