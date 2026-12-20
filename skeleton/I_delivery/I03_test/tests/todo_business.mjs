// I03 业务夹具：一份"只认 DataSource 端口"的业务流程（模拟业务/用例代码）
// 证明"换 store 业务 0 改动"：本文件不 import 任何具体存储/HTTP/内存实现，换 store 只换外部注入的 source。
// 测试会比对执行前后本文件 sha256 必须完全一致，并检查本文件没有具体适配器引用。

/**
 * 跑一遍完整业务流程：新建 → 读取 → 列表 → 查询分页 → 匹配键 → 分组统计 → 比较写（含冲突）→ 删除。
 * @param {object} source 任何实现 D08 DataSource 端口的对象（内存 / SQL / remote 均可）
 */
export async function runBusinessFlow(source) {
  const out = {};

  // 1. 新建两条待办
  await source.save({ id: 'b1', title: '采购铜线', done: false, priority: 2, createdAt: 100 });
  await source.save({ id: 'b2', title: '安装开关', done: true, priority: 1, createdAt: 200 });
  out.created = await source.list({ orderBy: { field: 'createdAt', direction: 'asc' } });

  // 2. 读取单条
  out.got = await source.get('b1');

  // 3. list 简单过滤 + 排序
  out.filtered = await source.list({
    where: { done: false },
    orderBy: { field: 'createdAt', direction: 'desc' },
  });

  // 4. 结构化查询：过滤 + 排序 + 键集游标翻两页（业务不区分是下推还是内存求值）
  const spec = {
    filters: [{ field: 'done', op: 'eq', value: false }],
    sort: [{ field: 'priority', direction: 'desc' }],
    limit: 1,
  };
  const page1 = await source.select(spec);
  const page2 = page1.nextCursor ? await source.select({ ...spec, cursor: page1.nextCursor }) : { rows: [] };
  out.queryPages = {
    page1: page1.rows.map((r) => ({ id: r.id, title: r.title })),
    hasNext: !!page1.nextCursor,
    page2: page2.rows.map((r) => ({ id: r.id, title: r.title })),
  };

  // 5. 匹配键查询
  const keys = await source.selectKeys({ filters: [{ field: 'done', op: 'eq', value: false }], limit: 10 });
  out.keys = keys.ids;

  // 6. 聚合与分组查询
  out.aggregate = await source.aggregate({
    groupBy: ['done'],
    metrics: [{ kind: 'count' }, { kind: 'avg', field: 'priority' }],
  });
  const grouped = await source.selectGrouped({
    groupBy: ['done'],
    sort: [{ field: 'priority', direction: 'desc' }],
    metrics: [{ kind: 'count' }, { kind: 'sum', field: 'priority' }],
  });
  out.grouped = grouped.groups.map((g) => ({
    done: g.keys.done,
    count: g.count,
    metrics: g.metrics,
    rowIds: g.rows.map((r) => r.id),
  }));

  // 7. 比较写：正常更新成功；拿旧版本再写必须冲突（不静默覆盖）
  const fresh = await source.get('b1');
  await source.save({ ...fresh, title: '采购铜线 2.5 平方' }, { expectVersion: fresh.version });
  out.afterUpdate = await source.get('b1');
  let conflict = null;
  try {
    await source.save({ ...fresh, title: '用旧版本覆盖' }, { expectVersion: fresh.version });
  } catch (error) {
    conflict = { name: error.name, status: error.status };
  }
  out.conflict = conflict;
  out.afterConflict = await source.get('b1');

  // 8. 删除
  await source.remove('b2');
  out.finalList = await source.list({ orderBy: { field: 'id', direction: 'asc' } });
  return out;
}