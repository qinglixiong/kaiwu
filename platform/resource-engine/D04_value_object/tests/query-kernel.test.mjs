/**
 * D04 查询内核纯单测（零 IO、零 node 内置依赖；node --test 直接跑）。
 * 对照：D08 contracts/data-source.md 的口径逐条验证。
 */
import {
  QueryError,
  clampLimit,
  compareValues,
  decodeCursor,
  encodeCursor,
  matchesFilter,
  metricName,
  paginateCursor,
  paginateOffset,
  queryKeysSource,
  querySource,
  runAggregateInMemory,
  runGroupedQueryInMemory,
  runKeyQueryInMemory,
  runQueryInMemory,
} from '../src/query-kernel.mjs';

const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };
const eq = (a, b, msg) => ok(Object.is(a, b), `${msg}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);
const throws = (fn, type, msg) => {
  try { fn(); failures.push(`${msg}（应抛错但未抛）`); }
  catch (e) { if (type && !(e instanceof type)) failures.push(`${msg}（错误类型不符：${e?.name}）`); }
};

const rows = [
  { id: 'a1', name: 'Alpha', dept: 'eng', score: 30, tag: null },
  { id: 'a2', name: 'beta_100%', dept: 'eng', score: 10, tag: 'x' },
  { id: 'b1', name: 'Gamma', dept: 'ops', score: 20, tag: 'y' },
  { id: 'b2', name: 'Delta', dept: null, score: 50, tag: '' },
];

// 1) compareValues：NULL 最小；数字按数值；其余按字符串
eq(compareValues(null, 0), -1, 'NULL 小于数字');
eq(compareValues(undefined, null), 0, 'undefined 与 null 同等');
eq(compareValues(2, 10), -1, '数字按数值比较');
eq(compareValues('10', '2'), -1, '字符串按字典序比较');
eq(compareValues('a', 'a'), 0, '相同值相等');

// 2) matchesFilter 全操作
eq(matchesFilter(rows[0], { field: 'dept', op: 'eq', value: 'eng' }), true, 'eq 命中');
eq(matchesFilter(rows[0], { field: 'dept', op: 'ne', value: 'ops' }), true, 'ne 命中');
eq(matchesFilter(rows[0], { field: 'score', op: 'gt', value: 29 }), true, 'gt 命中');
eq(matchesFilter(rows[0], { field: 'score', op: 'gte', value: 30 }), true, 'gte 命中');
eq(matchesFilter(rows[0], { field: 'score', op: 'lt', value: 30 }), false, 'lt 不命中');
eq(matchesFilter(rows[0], { field: 'score', op: 'lte', value: 30 }), true, 'lte 命中');
eq(matchesFilter(rows[0], { field: 'dept', op: 'in', value: ['ops', 'eng'] }), true, 'in 命中');
eq(matchesFilter(rows[0], { field: 'score', op: 'between', value: [10, 30] }), true, 'between 命中');
eq(matchesFilter(rows[1], { field: 'name', op: 'like', value: '_100%' }), true, 'like 的 _ 与 % 按字面匹配');
eq(matchesFilter(rows[1], { field: 'name', op: 'notLike', value: 'zzz' }), true, 'notLike 命中');
eq(matchesFilter(rows[0], { field: 'name', op: 'prefix', value: 'al' }), true, 'prefix 大小写不敏感');
eq(matchesFilter(rows[0], { field: 'tag', op: 'isNull', value: null }), true, 'isNull 命中');
eq(matchesFilter(rows[0], { field: 'tag', op: 'notNull' }), false, 'notNull 不命中');
eq(matchesFilter(rows[3], { field: 'tag', op: 'isEmpty' }), true, 'isEmpty 命中空串与 NULL');
eq(matchesFilter(rows[0], { field: 'tag', op: 'isNotEmpty' }), false, 'isNotEmpty 不命中 NULL');
throws(() => matchesFilter(rows[0], { field: 'x', op: 'bad' }), QueryError, '未知过滤操作应抛 QueryError');

// 3) 查询：过滤 + 排序（自动 id 兜底）+ 偏移 + 限制
const q1 = runQueryInMemory(rows, { filters: [{ field: 'score', op: 'gte', value: 20 }], sort: [{ field: 'score', direction: 'desc' }], limit: 2 });
eq(q1.engine, 'memory', '内存路径标 engine=memory');
eq(q1.rows.map((r) => r.id).join(','), 'b2,a1', '按 score 降序取前 2');
ok(typeof q1.nextCursor === 'string', '还有下一行时应给 nextCursor');
const q2 = runQueryInMemory(rows, { filters: [{ field: 'score', op: 'gte', value: 20 }], sort: [{ field: 'score', direction: 'desc' }], limit: 2, cursor: q1.nextCursor });
eq(q2.rows.map((r) => r.id).join(','), 'b1', '翻下一页接上且不重不漏');
eq(q2.nextCursor, undefined, '最后一页无 nextCursor');
const q3 = runQueryInMemory(rows, { sort: [{ field: 'score', direction: 'asc' }], offset: 1, limit: 2 });
eq(q3.rows.map((r) => r.id).join(','), 'b1,a1', '偏移分页与排序一致');
eq(paginateOffset([1, 2, 3, 4], 2).join(','), '3,4', 'paginateOffset 纯函数');
eq(paginateOffset([1, 2], -5).join(','), '1,2', '偏移为负按 0 处理');

// 4) OR 条件与关键字匹配
const q4 = runQueryInMemory(rows, { orFilters: [{ field: 'dept', op: 'eq', value: 'ops' }, { field: 'dept', op: 'eq', value: 'nope' }] });
eq(q4.rows.map((r) => r.id).join(','), 'b1', 'orFilters 任一命中即通过');
const q5 = runQueryInMemory(rows, { match: { fields: ['name', 'dept'], term: 'ENG' } });
eq(q5.rows.map((r) => r.id).join(','), 'a1,a2', 'match 多字段大小写不敏感包含');

// 5) 字段白名单：声明后未声明字段一律报错
throws(() => runQueryInMemory(rows, { filters: [{ field: 'secret', op: 'eq', value: 1 }] }, { fields: ['id', 'name'] }), QueryError, '未声明字段过滤应报错');
throws(() => runQueryInMemory(rows, { sort: [{ field: 'secret', direction: 'asc' }] }, { fields: ['id', 'name'] }), QueryError, '未声明字段排序应报错');
eq(runQueryInMemory(rows, { filters: [{ field: 'name', op: 'eq', value: 'Alpha' }] }, { fields: ['id', 'name'] }).rows.length, 1, '声明字段内正常查询');

// 6) 游标编解码与不匹配报错
const cur = encodeCursor(['a', 2, null]);
eq(decodeCursor(cur).join(','), 'a,2,', '游标编码解码往返（null 保留）');
eq(decodeCursor(null), null, '空游标解码为 null');
throws(() => decodeCursor('!!!not-base64!!!'), QueryError, '非法游标报错');
throws(() => paginateCursor(rows, [{ field: 'id', direction: 'asc' }], encodeCursor(['a', 'b']), 2), QueryError, '游标长度与排序不匹配报错');
throws(() => runQueryInMemory(rows, { sort: [{ field: 'id', direction: 'asc' }], cursor: encodeCursor(['a', 'b']) }), QueryError, '查询游标不匹配报错');

// 7) limit 收敛
eq(clampLimit(undefined), 100, '默认 limit=100');
eq(clampLimit(5000), 1000, '上限 1000');
eq(clampLimit(0), 1, '下限 1');
eq(clampLimit(2.9), 2, '小数截断');

// 8) 聚合纯函数：组间按组键升序（NULL 最小），统计口径一致
const agg = runAggregateInMemory(rows, { groupBy: ['dept'], metrics: [{ kind: 'count' }, { kind: 'sum', field: 'score' }, { kind: 'avg', field: 'score' }, { kind: 'min', field: 'score' }, { kind: 'max', field: 'score' }] });
eq(agg.map((r) => String(r.keys.dept)).join(','), 'null,eng,ops', '分组键升序且 NULL 最小');
eq(agg[0].metrics.count_all, 1, 'count 缺省列名 count_all');
eq(agg[1].metrics.sum_score, 40, 'sum 统计正确');
eq(agg[1].metrics.avg_score, 20, 'avg 统计正确');
eq(agg[1].metrics.min_score, 10, 'min 统计正确');
eq(agg[1].metrics.max_score, 30, 'max 统计正确');
eq(metricName({ kind: 'count' }), 'count_all', 'count 无字段缺省列名');
const aggEmpty = runAggregateInMemory(rows, { filters: [{ field: 'id', op: 'eq', value: 'none' }], metrics: [{ kind: 'count' }] });
eq(aggEmpty.length, 1, '无 groupBy 时没有命中行也返回一行统计');
eq(aggEmpty[0].metrics.count_all, 0, '空分组 count=0');

// 9) 分组查询：组间键升序、组内排序 + id 兜底、组游标不拆组
const g1 = runGroupedQueryInMemory(rows, { groupBy: ['dept'], sort: [{ field: 'score', direction: 'desc' }], limit: 2 });
eq(g1.engine, 'memory', '分组查询标 engine=memory');
eq(g1.groups.map((g) => String(g.keys.dept)).join(','), 'null,eng', '组间按组键升序取前 2 组');
eq(g1.groups[1].rows.map((r) => r.id).join(','), 'a1,a2', '组内按 score 降序');
ok(typeof g1.nextCursor === 'string', '还有组时应给组游标');
const g2 = runGroupedQueryInMemory(rows, { groupBy: ['dept'], limit: 2, cursor: g1.nextCursor });
eq(g2.groups.map((g) => String(g.keys.dept)).join(','), 'ops', '组游标翻页接上（不拆组）');
throws(() => runGroupedQueryInMemory(rows, { groupBy: [] }), QueryError, 'groupBy 为空报错');
throws(() => runGroupedQueryInMemory(rows, { groupBy: ['dept', 'tag'], cursor: encodeCursor(['x']) }), QueryError, '组游标长度不匹配报错');

// 10) 键查询：只返回 id，按 id 升序键集分页
const k1 = runKeyQueryInMemory(rows, { filters: [{ field: 'dept', op: 'eq', value: 'eng' }], limit: 1 });
eq(k1.engine, 'memory', '键查询标 engine=memory');
eq(k1.ids.join(','), 'a1', '键查询取首条 id');
const k2 = runKeyQueryInMemory(rows, { filters: [{ field: 'dept', op: 'eq', value: 'eng' }], limit: 1, cursor: k1.nextCursor });
eq(k2.ids.join(','), 'a2', '键查询游标前进');
eq(k2.nextCursor, undefined, '最后一条无游标');
throws(() => runKeyQueryInMemory(rows, { cursor: encodeCursor(['a', 'b']) }), QueryError, '键游标长度不匹配报错');

// 11) 统一入口：有下推走适配器（engine 由适配器声明），没有则等价内存求值
const memorySource = {
  fields: ['id', 'name', 'dept', 'score'],
  async list() { return { rows }; },
};
const viaFallback = await querySource(memorySource, { filters: [{ field: 'dept', op: 'eq', value: 'eng' }] });
eq(viaFallback.engine, 'memory', '无 select 能力时回退内存求值');
eq(viaFallback.rows.length, 2, '回退求值结果正确');
const pushedSource = {
  ...memorySource,
  async select() { return { rows: [rows[2]], engine: 'sql' }; },
  async selectKeys() { return { ids: ['b1'], engine: 'sql' }; },
};
const viaPush = await querySource(pushedSource, {});
eq(viaPush.engine, 'sql', '适配器有 select 时优先下推');
eq((await queryKeysSource(pushedSource)).engine, 'sql', '适配器有 selectKeys 时优先下推');
eq((await queryKeysSource(memorySource, { limit: 2 })).ids.join(','), 'a1,a2', '无 selectKeys 时回退内存键查询');

if (failures.length) throw new Error(`D04 查询内核测试失败 ${failures.length} 项：\n- ${failures.join('\n- ')}`);