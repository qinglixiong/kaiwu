/**
 * D09 监控日志套 · 等价证据（纯断言 harness，零 node: 依赖；时间由入参注入，确定性）。
 * control 规格＝scaffold-master MonitorStatsService 概览/趋势/热力/泳道＋日志查询过滤分页。
 */
import {
  parseTime, normalizePage, paginate, filterOperLogs, filterLoginLogs,
  operStats, loginStats, loginHeatmap, operTimeline, operLogsCsv, loginLogsCsv,
  MERGE_GAP_SECONDS,
} from '../src/log-query.mjs';

const failures = [];
const ok = (c, m) => { if (!c) failures.push(m); };
const eq = (a, b, m) => ok(Object.is(a, b), `${m}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);
const deepEq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);

const NOW = '2026-12-21 12:00:00';

// 时间解析（UTC 确定性）
eq(parseTime('1970-01-01 00:00:00'), 0, 'epoch 起点');
eq(parseTime('1970-01-02 00:00:00'), 86400, '一天秒数');
eq(parseTime('2026-12-21 12:00:00') - parseTime('2026-12-21 00:00:00'), 43200, '半天秒数');

// 分页规范化
deepEq(normalizePage({}), { pageNum: 1, pageSize: 10, offset: 0 }, '默认分页');
deepEq(normalizePage({ pageNum: 0, pageSize: 999 }), { pageNum: 1, pageSize: 100, offset: 0 }, '分页钳制');
deepEq(normalizePage({ pageNum: 3, pageSize: 20 }), { pageNum: 3, pageSize: 20, offset: 40 }, 'offset 计算');

const OPER = [
  { id: 1, module: '用户管理', action: '新增', requestMethod: 'POST', requestUrl: '/api/system/users', operName: 'admin', deptName: '平台架构部', ip: '10.0.0.1', location: '本地', cost: 30, result: 1, errorMsg: '', operTime: '2026-12-21 11:30:00' },
  { id: 2, module: '用户管理', action: '删除', requestMethod: 'DELETE', requestUrl: '/api/system/users/9', operName: 'admin', deptName: '平台架构部', ip: '10.0.0.1', location: '本地', cost: 50, result: 0, errorMsg: '内置管理员不允许删除', operTime: '2026-12-21 11:40:00' },
  { id: 3, module: '角色管理', action: '编辑', requestMethod: 'PUT', requestUrl: '/api/system/roles/2', operName: 'chensy', deptName: '平台架构部', ip: '10.0.0.2', location: '本地', cost: 20, result: 1, errorMsg: '', operTime: '2026-12-21 10:00:00' },
  { id: 4, module: '用户管理', action: '查询', requestMethod: 'GET', requestUrl: '/api/system/users', operName: 'admin', deptName: '平台架构部', ip: '10.0.0.1', location: '本地', cost: 10, result: 1, errorMsg: '', operTime: '2026-12-20 09:00:00' },
];
const LOGIN = [
  { id: 1, username: 'admin', ip: '10.0.0.1', location: '本地', browser: 'Chrome', os: 'macOS', status: 1, msg: '登录成功', loginTime: '2026-12-21 11:00:00' },
  { id: 2, username: 'wumin', ip: '10.0.0.3', location: '本地', browser: 'Safari', os: 'iOS', status: 0, msg: '密码错误', loginTime: '2026-12-21 11:10:00' },
  { id: 3, username: 'admin', ip: '10.0.0.1', location: '本地', browser: 'Chrome', os: 'macOS', status: 1, msg: '登录成功', loginTime: '2026-12-21 11:20:00' },
  { id: 4, username: 'chensy', ip: '10.0.0.2', location: '本地', browser: 'Chrome', os: 'Windows', status: 1, msg: '登录成功', loginTime: '2026-12-19 08:00:00' },
];

// 过滤
eq(filterOperLogs(OPER, {}).length, 4, '无过滤全量');
eq(filterOperLogs(OPER, { result: 0 }).length, 1, 'result=0 过滤');
eq(filterOperLogs(OPER, { keyword: '角色' }).length, 1, '关键词模块过滤');
eq(filterOperLogs(OPER, { keyword: 'admin' }).length, 3, '关键词操作人过滤');
eq(filterOperLogs(OPER, {})[0].id, 2, '按时间倒序最新在前（11:40>11:30）');
eq(filterLoginLogs(LOGIN, { status: 0 }).length, 1, '登录 status=0 过滤');
eq(filterLoginLogs(LOGIN, { keyword: 'wumin' }).length, 1, '登录账号过滤');

// 分页
const pg = paginate(filterOperLogs(OPER, {}), { pageNum: 1, pageSize: 2 });
eq(pg.total, 4, '分页 total');
eq(pg.rows.length, 2, '分页 rows');

// 操作概览（24h 窗口含 id1/2/3，id4 在 20 号 09:00 距 now>24h 排除）
const os = operStats(OPER, { range: '24h', now: NOW });
eq(os.total, 3, '24h 操作总数');
eq(os.failed, 1, '24h 失败数');
eq(os.successRate, 66.7, '成功率');
eq(os.activeUsers, 2, '活跃用户 admin/chensy');
ok(os.avgCost > 0, '平均耗时>0');
ok(Array.isArray(os.series) && os.series.length > 0, '趋势序列非空');
eq(os.series.reduce((a, b) => a + b.total, 0), 3, '趋势总数=窗口总数');

// 登录概览（24h 含 id1/2/3）
const ls = loginStats(LOGIN, { range: '24h', now: NOW });
eq(ls.total, 3, '24h 登录总数');
eq(ls.failed, 1, '24h 登录失败');
eq(ls.users, 2, '登录用户 admin/wumin');
eq(ls.ips, 2, '登录 IP 数');

// 7d 窗口含全部 4 条登录
eq(loginStats(LOGIN, { range: '7d', now: NOW }).total, 4, '7d 登录全量');

// 热力（7d）：cells 聚合＋失败告警（阈值1时 wumin 失败1次入告警）
const hm = loginHeatmap(LOGIN, { days: 7, now: NOW, threshold: 1 });
eq(hm.days, 7, '热力天数');
ok(hm.cells.length > 0, '热力格子非空');
eq(hm.cells.reduce((a, b) => a + b.total, 0), 4, '热力总数=窗口登录数');
ok(hm.anomalies.some((a) => a.kind === 'user' && a.key === 'wumin' && a.failed === 1), 'wumin 失败告警');
// 默认阈值5时无告警
eq(loginHeatmap(LOGIN, { days: 7, now: NOW }).anomalies.length, 0, '默认阈值5无告警');

// 泳道（当日）：用户管理 id1(11:30)/id2(11:40) 间隔10min<15min 合一块；角色管理 id3 单独
const tl = operTimeline(OPER, { now: NOW });
eq(tl.date, '2026-12-21', '泳道日期');
eq(tl.lanes.length, 2, '两条泳道');
const userLane = tl.lanes.find((l) => l.module === '用户管理');
eq(userLane.count, 2, '用户管理当日2条');
eq(userLane.blocks.length, 1, '用户管理合为一块（间隔<15min）');
eq(userLane.blocks[0].failed, 1, '块内失败1');
eq(tl.lanes[0].module, '用户管理', '按数量降序用户管理在前');
ok(tl.nowSec != null, '当日 nowSec 非空');
// 间隔>15min 分块
const spread = [
  { id: 1, module: '用户管理', result: 1, cost: 1, operTime: '2026-12-21 09:00:00' },
  { id: 2, module: '用户管理', result: 1, cost: 1, operTime: '2026-12-21 09:20:00' },
];
eq(operTimeline(spread, { now: NOW }).lanes[0].blocks.length, 2, '间隔20min>15min分两块');
eq(MERGE_GAP_SECONDS, 900, '合并间隔15min');

// CSV 导出
ok(operLogsCsv(OPER).split('\n')[0].includes('模块'), '操作CSV表头');
ok(operLogsCsv(OPER).includes('"内置管理员不允许删除"'), '操作CSV含错误信息');
ok(loginLogsCsv(LOGIN).split('\n')[0].includes('账号'), '登录CSV表头');

// 双跑确定性
deepEq(operStats(OPER, { range: '24h', now: NOW }), operStats(OPER, { range: '24h', now: NOW }), '操作概览双跑一致');
deepEq(loginHeatmap(LOGIN, { days: 7, now: NOW }), loginHeatmap(LOGIN, { days: 7, now: NOW }), '热力双跑一致');

if (failures.length) throw new Error(`D09 监控日志套测试失败 ${failures.length} 项：\n- ${failures.join('\n- ')}`);