/** 把一份已推导的 CompositionResult 落成 ModelGraph 上的 CompositionSpec 实例节点与选型关系边（纯函数）。 */
import { modelRef, modelRefKey, type ModelEdge, type ModelFragment, type ModelGraph, type ModelRef } from '../shared/index.ts';
import type { CompositionResult } from './types.ts';

export function materializeCompositionSpec(result: CompositionResult, graph: ModelGraph): ModelFragment {
  const spec = result.spec;
  const existing = new Set(graph.nodes.map((n) => modelRefKey(n.meta.ref)));
  const selfRef = modelRef('composition', 'CompositionSpec', spec.name);

  const node = {
    meta: {
      ref: selfRef,
      status: 'available' as const,
      label: `应用组合规格 ${spec.name}`,
      summary: result.ok
        ? `已选定的组合：渲染时机 ${spec.renderMode}、渲染框架 ${spec.renderer}，当前组合校验通过。`
        : `已选定的组合存在冲突诊断（${result.diagnostics.filter((d) => d.severity === 'error').length} 个错误），详见组合推导结果。`,
      source: { path: 'platform/model/composition/types.ts', selector: 'CompositionSpec' },
    },
    model: spec,
  };

  const edges: ModelEdge[] = [];
  const link = (target: ModelRef, relation: ModelEdge['relation']): void => {
    if (target.kind === selfRef.kind && target.group === selfRef.group && target.name === selfRef.name) return;
    if (existing.has(modelRefKey(target))) edges.push({ from: selfRef, to: target, relation });
  };

  if (result.resolved) link(modelRef('runtime', 'AppShape', result.resolved.renderMode), 'composes');
  link(modelRef('frontend', 'Renderer', spec.renderer), 'rendersWith');
  if (spec.storageAdapterId !== undefined) link(modelRef('backend', 'StorageAdapter', spec.storageAdapterId), 'storesIn');
  if (spec.deploymentTargetId !== undefined) link(modelRef('runtime', 'DeploymentTarget', spec.deploymentTargetId), 'deploysTo');
  if (spec.themeId !== undefined) link(modelRef('frontend', 'Theme', spec.themeId), 'binds');
  if (spec.shellId !== undefined) link(modelRef('frontend', 'Shell', spec.shellId), 'binds');

  return { group: 'composition', nodes: [node], edges };
}
