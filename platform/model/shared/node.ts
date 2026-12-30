/** 规范节点（PIM）与实现节点（PSM）的标准构造器：保证元数据口径唯一、层语义不可能写反。 */
import type { ModelEdge, ModelLayer, ModelMeta, ModelNode, ModelRef, ModelStatus, RelationKind, SourceRef } from './types.ts';

export interface SpecNodeInput {
  readonly ref: ModelRef;
  readonly label: string;
  readonly summary: string;
  readonly businessMeaning: string;
  readonly useWhen: string;
  readonly source: SourceRef;
}

export interface RealizationNodeInput extends SpecNodeInput {
  readonly status: ModelStatus;
}

/** 规范模型（PIM）：layer 固定 specification，status 固定 available（规范本身立住；实现好不好看 realization 节点）。 */
export function specNode<T>(input: SpecNodeInput, model: T): ModelNode<T> {
  const meta: ModelMeta = {
    ...input,
    layer: 'specification',
    status: 'available',
  };
  return { meta, model };
}

/** 实现模型（PSM）：layer 固定 realization，status 表达该具体实现的成熟度。 */
export function realizationNode<T>(input: RealizationNodeInput, model: T): ModelNode<T> {
  const meta: ModelMeta = {
    ...input,
    layer: 'realization',
  };
  return { meta, model };
}

/** 同层关系边（不可用于 implements；跨层只走 implementationEdge）。 */
export function modelEdge(from: ModelRef, relation: Exclude<RelationKind, 'implements'>, to: ModelRef): ModelEdge {
  return { from, to, relation };
}

/** 唯一合法的跨层关系：实现节点 implements 规范节点。 */
export function implementationEdge(realization: ModelRef, specification: ModelRef): ModelEdge {
  return { from: realization, to: specification, relation: 'implements' };
}

export function isLayer(meta: { readonly layer: ModelLayer }, layer: ModelLayer): boolean {
  return meta.layer === layer;
}
