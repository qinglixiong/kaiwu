/* 模块提供者：目录树（地基 skeleton + 项目 projects）——直接投影扫描结果，物理路径即唯一事实源。 */
export function build(ctx) {
  const hasSkeleton = ctx.nodes.some((n) => n.p === 'skeleton');
  return {
    entry: hasSkeleton ? 'skeleton' : (ctx.nodes.find((n) => n.d === 0)?.p ?? ''),
    nodes: ctx.nodes,
    contents: {},
  };
}
