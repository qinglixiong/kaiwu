/* 导航片：目录树（地基 skeleton + 项目 projects）——直接投影扫描结果，物理路径即唯一事实源。 */
export const manifest = { id: 'directory', title: '目录树', hint: '地基 skeleton + 项目 projects', order: 10, open: true };

export function build(ctx) {
  const hasSkeleton = ctx.nodes.some((n) => n.p === 'skeleton');
  return {
    ...manifest,
    entry: hasSkeleton ? 'skeleton' : (ctx.nodes.find((n) => n.d === 0)?.p ?? ''),
    nodes: ctx.nodes,
    contents: {},
  };
}
