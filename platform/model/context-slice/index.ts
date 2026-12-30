/**
 * Context Slice（AI 最小上下文切片）：
 * 从完整平台/产品模型图中，按起点节点、最大深度和关系类型截取一个自洽的小图，
 * 同时输出给外部编程 AI 可直接阅读的中文 Markdown 简报。
 *
 * 用途：外部编程工具里的 AI 不需要吞下整个平台模型，只拿与当前任务相关的规范、可用实现、预留位和缺口清单。
 * 纯函数模块：不 import node:*，不写文件、不发请求。
 */
import {
  compareCodePoints,
  modelRefKey,
  normalizePlanItems,
} from '../shared/index.ts';
import { evaluateConformance } from '../engine/conformance.ts';
import type {
  ModelEdge,
  ModelGraph,
  ModelMeta,
  ModelNode,
  ModelRef,
  PlanItem,
  RelationKind,
} from '../shared/index.ts';

export const CONTEXT_SLICE_SCHEMA = 'kaiwu.context-slice/1' as const;

export interface ContextSliceOptions {
  readonly roots: readonly ModelRef[];
  readonly maxDepth?: number;
  readonly relations?: readonly RelationKind[];
  /** 边遍历方向：both 同时沿正向与反向（能从一个规范找到它的实现），默认 both。 */
  readonly followDirection?: 'both' | 'outgoing';
  readonly planItems?: readonly PlanItem[];
  /** 是否自动纳入全图 evaluateConformance 中与切片节点相关的 PlanItem（默认 true）。 */
  readonly includeConformancePlan?: boolean;
  /** 单个节点 model 负载序列化摘要的最大字符数（默认 1600）。 */
  readonly maxPayloadChars?: number;
}

export interface CompactRealizationInfo {
  readonly ref: ModelRef;
  readonly label: string;
  readonly summary: string;
  readonly businessMeaning: string;
  readonly source: ModelMeta['source'];
}

export interface ExternalReference {
  readonly relation: RelationKind;
  readonly direction: 'incoming' | 'outgoing';
  readonly ref: ModelRef;
}

export interface ContextSliceNode {
  readonly ref: ModelRef;
  readonly meta: ModelMeta;
  readonly modelSummary: string;
}

export interface ContextSlice {
  readonly schema: typeof CONTEXT_SLICE_SCHEMA;
  readonly roots: readonly ModelRef[];
  readonly maxDepth: number;
  readonly nodes: readonly ContextSliceNode[];
  readonly edges: readonly ModelEdge[];
  readonly externalReferences: readonly ExternalReference[];
  readonly missingRefs: readonly ModelRef[];
  readonly availableImplementations: readonly CompactRealizationInfo[];
  readonly reservedImplementations: readonly CompactRealizationInfo[];
  readonly openPlanItems: readonly PlanItem[];
}

function compactRealization(meta: ModelMeta): CompactRealizationInfo {
  return {
    ref: meta.ref,
    label: meta.label,
    summary: meta.summary,
    businessMeaning: meta.businessMeaning,
    source: meta.source,
  };
}

/** 将任意 model 负载压成确定性、有长度上限的 JSON 摘要（保留字段结构，超长截断并注明省略字符数）。 */
export function summarizeModelPayload(model: unknown, maxChars = 1600): string {
  let text: string;
  try {
    text = JSON.stringify(model, (_key, value: unknown) => {
      if (typeof value === 'string' && value.length > 240) {
        return `${value.slice(0, 240)}…(共${value.length}字)`;
      }
      return value;
    }) ?? String(model);
  } catch {
    text = String(model);
  }
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}…(截断，共${text.length}字符)`;
}

function edgeKey(e: ModelEdge): string {
  return `${modelRefKey(e.from)}|${e.relation}|${modelRefKey(e.to)}`;
}

export function buildContextSlice(graph: ModelGraph, options: ContextSliceOptions): ContextSlice {
  const maxDepth = options.maxDepth ?? 3;
  const follow = options.followDirection ?? 'both';
  const maxPayloadChars = options.maxPayloadChars ?? 1600;
  const allowedRelations = options.relations ? new Set<RelationKind>(options.relations) : undefined;

  const byKey = new Map<string, ModelNode>();
  for (const n of graph.nodes) byKey.set(modelRefKey(n.meta.ref), n);

  const adjacency = new Map<string, string[]>();
  const pushAdj = (from: string, to: string): void => {
    const arr = adjacency.get(from) ?? [];
    arr.push(to);
    adjacency.set(from, arr);
  };
  for (const e of graph.edges) {
    if (allowedRelations && !allowedRelations.has(e.relation)) continue;
    const f = modelRefKey(e.from);
    const t = modelRefKey(e.to);
    pushAdj(f, t);
    if (follow === 'both') pushAdj(t, f);
  }

  const depthByKey = new Map<string, number>();
  const queue: string[] = [];
  const rootsSorted = [...options.roots].sort((a, b) => compareCodePoints(modelRefKey(a), modelRefKey(b)));
  for (const r of rootsSorted) {
    const k = modelRefKey(r);
    if (byKey.has(k) && !depthByKey.has(k)) {
      depthByKey.set(k, 0);
      queue.push(k);
    }
  }

  for (let qi = 0; qi < queue.length; qi++) {
    const cur = queue[qi];
    if (cur === undefined) continue;
    const depth = depthByKey.get(cur) ?? 0;
    if (depth >= maxDepth) continue;
    const neighbors = (adjacency.get(cur) ?? []).slice().sort(compareCodePoints);
    for (const nb of neighbors) {
      if (!byKey.has(nb)) continue; // 悬空边指向不存在的节点：跳过，不让非空断言崩溃
      if (!depthByKey.has(nb)) {
        depthByKey.set(nb, depth + 1);
        queue.push(nb);
      }
    }
  }

  const sortedKeys = [...depthByKey.keys()].sort(compareCodePoints);
  const keySet = new Set(sortedKeys);
  const nodes: ContextSliceNode[] = sortedKeys.map((k) => {
    const n = byKey.get(k)!;
    return { ref: n.meta.ref, meta: n.meta, modelSummary: summarizeModelPayload(n.model, maxPayloadChars) };
  });

  const edges = graph.edges
    .filter((e) =>
      keySet.has(modelRefKey(e.from)) &&
      keySet.has(modelRefKey(e.to)) &&
      (!allowedRelations || allowedRelations.has(e.relation)))
    .slice()
    .sort((a, b) => compareCodePoints(edgeKey(a), edgeKey(b)));

  const seenExt = new Set<string>();
  const externalReferences: ExternalReference[] = [];
  for (const e of graph.edges) {
    if (allowedRelations && !allowedRelations.has(e.relation)) continue;
    const fk = modelRefKey(e.from);
    const tk = modelRefKey(e.to);
    const fIn = keySet.has(fk);
    const tIn = keySet.has(tk);
    if (fIn === tIn) continue;
    const otherRef = fIn ? e.to : e.from;
    const refKey = modelRefKey(otherRef);
    if (!byKey.has(refKey)) continue;
    const direction = fIn ? 'outgoing' : 'incoming';
    const k = `${refKey}|${e.relation}|${direction}`;
    if (seenExt.has(k)) continue;
    seenExt.add(k);
    externalReferences.push({ relation: e.relation, direction, ref: otherRef });
  }
  externalReferences.sort((a, b) => compareCodePoints(`${modelRefKey(a.ref)}|${a.relation}|${a.direction}`, `${modelRefKey(b.ref)}|${b.relation}|${b.direction}`));

  const missingByKey = new Map<string, ModelRef>();
  for (const r of rootsSorted) {
    if (!byKey.has(modelRefKey(r))) missingByKey.set(modelRefKey(r), r);
  }
  // 切片内节点通过允许关系指向不存在的节点时，把悬空引用如实报告进 missingRefs
  for (const e of graph.edges) {
    if (allowedRelations && !allowedRelations.has(e.relation)) continue;
    const fk = modelRefKey(e.from);
    const tk = modelRefKey(e.to);
    if (keySet.has(fk) && !byKey.has(tk)) missingByKey.set(tk, e.to);
    if (keySet.has(tk) && !byKey.has(fk) && follow === 'both') missingByKey.set(fk, e.from);
  }

  const sliceNodeRefs = new Set(nodes.map((n) => modelRefKey(n.ref)));
  const relatesToSlice = (p: PlanItem): boolean =>
    sliceNodeRefs.has(modelRefKey(p.targetRef)) ||
    p.relatedRefs.some((r) => sliceNodeRefs.has(modelRefKey(r)));

  const rawPlans: PlanItem[] = (options.planItems ?? []).filter(relatesToSlice);
  if (options.includeConformancePlan !== false) {
    for (const p of evaluateConformance(graph).plan) {
      if (relatesToSlice(p)) rawPlans.push(p);
    }
  }

  const available: CompactRealizationInfo[] = [];
  const reserved: CompactRealizationInfo[] = [];
  for (const n of nodes) {
    if (n.meta.layer === 'realization') {
      if (n.meta.status === 'available') available.push(compactRealization(n.meta));
      else reserved.push(compactRealization(n.meta));
    }
  }

  return {
    schema: CONTEXT_SLICE_SCHEMA,
    roots: rootsSorted.map((r) => ({ ...r })),
    maxDepth,
    nodes,
    edges,
    externalReferences,
    missingRefs: [...missingByKey.values()].sort((a, b) => compareCodePoints(modelRefKey(a), modelRefKey(b))),
    availableImplementations: available.sort((a, b) => compareCodePoints(modelRefKey(a.ref), modelRefKey(b.ref))),
    reservedImplementations: reserved.sort((a, b) => compareCodePoints(modelRefKey(a.ref), modelRefKey(b.ref))),
    openPlanItems: normalizePlanItems(rawPlans),
  };
}

/** 输出可直接交给外部编程工具的紧凑中文 Markdown 上下文简报（不绑死命令，供外部 AI 自主阅读）。 */
export function renderContextSliceMarkdown(slice: ContextSlice): string {
  const lines: string[] = [];
  const rootNames = slice.roots.map((r) => modelRefKey(r)).join(', ');
  lines.push(`# Kaiwu 模型上下文切片（${slice.schema}）`);
  lines.push('');
  lines.push(`起点：${rootNames || '（无有效起点）'}；最大扩展深度 ${slice.maxDepth}；共 ${slice.nodes.length} 个模型节点、${slice.edges.length} 条内部关系。`);
  lines.push('用法：以下契约与源码位置供你理解平台地基与已有能力；你可以直接阅读源码并在业务层写代码，不必按本模型重写业务。');
  lines.push('');

  const specs = slice.nodes.filter((n) => n.meta.layer === 'specification');
  if (specs.length > 0) {
    lines.push('## 相关规范（契约与设计约束）');
    for (const s of specs) {
      lines.push(`- **${s.meta.label}**（\`${modelRefKey(s.ref)}\`）：${s.meta.businessMeaning}。适用时机：${s.meta.useWhen}`);
      lines.push(`  - 契约来源：\`${s.meta.source.path}\`${s.meta.source.selector ? `（${s.meta.source.selector}）` : ''}`);
      if (s.modelSummary && s.modelSummary !== '{}') lines.push(`  - 结构摘要：\`${s.modelSummary.replace(/`/g, "'")}\``);
    }
    lines.push('');
  }

  lines.push(`## 可直接使用的实现（available，共 ${slice.availableImplementations.length} 个）`);
  if (slice.availableImplementations.length === 0) {
    lines.push('- （本切片内暂无已立住的 available 实现，不要假装已有现成实现可调。）');
  } else {
    for (const r of slice.availableImplementations) {
      lines.push(`- **${r.label}**：${r.businessMeaning}。实现源码：\`${r.source.path}\`${r.source.selector ? `（\`${r.source.selector}\`）` : ''}。说明：${r.summary}`);
    }
  }
  lines.push('');

  lines.push(`## 已预留但尚未实现到位的结构位（reserved，共 ${slice.reservedImplementations.length} 个）`);
  if (slice.reservedImplementations.length === 0) {
    lines.push('- （无）');
  } else {
    lines.push('> 警示：以下位置只预留了结构槽位，**没有可用实现**。不要直接 import 调用它们，也不要假设它们已经生效；如确实需要，先补齐实现或改选上面的 available 实现。');
    for (const r of slice.reservedImplementations) {
      lines.push(`- **${r.label}**（预留位）：${r.businessMeaning}。声明位置：\`${r.source.path}\``);
    }
  }
  lines.push('');

  if (slice.openPlanItems.length > 0) {
    lines.push(`## 与本次任务相关的已知差距（PlanItem，共 ${slice.openPlanItems.length} 项）`);
    for (const p of slice.openPlanItems) {
      lines.push(`- [${p.priority} · ${p.actionKind}] **${p.title}**（目标 \`${modelRefKey(p.targetRef)}\`）：${p.why}`);
    }
    lines.push('');
  }

  if (slice.missingRefs.length > 0) {
    lines.push('## 未在模型图中找到的起点引用');
    for (const m of slice.missingRefs) lines.push(`- \`${modelRefKey(m)}\``);
    lines.push('');
  }

  if (slice.externalReferences.length > 0) {
    lines.push(`## 切片边界外的相邻引用（未展开，共 ${slice.externalReferences.length} 个）`);
    for (const ext of slice.externalReferences.slice(0, 20)) {
      lines.push(`- \`${modelRefKey(ext.ref)}\`（${ext.relation}，${ext.direction === 'outgoing' ? '切片指向它' : '它指向切片'}）`);
    }
    if (slice.externalReferences.length > 20) {
      lines.push(`- …另有 ${slice.externalReferences.length - 20} 个相邻引用未列出`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
