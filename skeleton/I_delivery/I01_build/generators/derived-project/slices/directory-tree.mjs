/* 模块提供者：目录树（地基 skeleton + 项目 projects）——只投影物理结构元数据，不拥有文件正文。
   metadataOnly 契约为真：节点可点击查看路径/类型/大小/行数元信息，不加载任何页面内容；
   Markdown 正文由文档树拥有，生成视图由各自模块拥有。 */
export function build(ctx) {
  const hasSkeleton = ctx.nodes.some((n) => n.p === 'skeleton');
  return {
    metadataOnly: true,
    entry: hasSkeleton ? 'skeleton' : (ctx.nodes.find((n) => n.d === 0)?.p ?? ''),
    nodes: ctx.nodes,
    contents: {},
  };
}