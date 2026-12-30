/** Context Slice 的 Node 桥接：加载仓库真实全量模型图并生成最小上下文切片（纯计算逻辑在 ./index.ts）。 */
import { buildPlatformModelGraph } from '../graph.ts';
import type { ModelGraph } from '../shared/index.ts';
import { buildContextSlice, renderContextSliceMarkdown } from './index.ts';
import type { ContextSlice, ContextSliceOptions } from './index.ts';

export function loadPlatformModelGraph(repoRoot: string = process.cwd()): ModelGraph {
  return buildPlatformModelGraph(repoRoot);
}

export function buildContextSliceMarkdownFromRepo(
  repoRoot: string,
  options: ContextSliceOptions,
): { slice: ContextSlice; markdown: string } {
  const graph = buildPlatformModelGraph(repoRoot);
  const slice = buildContextSlice(graph, options);
  return { slice, markdown: renderContextSliceMarkdown(slice) };
}
