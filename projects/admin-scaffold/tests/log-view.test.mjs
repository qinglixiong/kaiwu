/**
 * 端侧日志视图 · 等价证据（分页规范化＋CSV 序列化）。
 * control 规格＝scaffold-master 日志分页（pageNum/pageSize 钳制）＋CSV 导出表头/转义。
 */
import { normalizePage, paginate, operLogsCsv, loginLogsCsv } from '../shared/log-view.mjs';
import { domainService } from '#platform/resource-engine';
const { filterOperLogs } = domainService;

const failures = [];
const ok = (c, m) => { if (!c) failures.push(m); };
const eq = (a, b, m) => ok(Object.is(a, b), `${m}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);
const deepEq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);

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
];

// 分页（接 D01 过滤结果）
const pg = paginate(filterOperLogs(OPER, {}), { pageNum: 1, pageSize: 2 });
eq(pg.total, 4, '分页 total');
eq(pg.rows.length, 2, '分页 rows');

// CSV 导出
ok(operLogsCsv(OPER).split('\n')[0].includes('模块'), '操作CSV表头');
ok(operLogsCsv(OPER).includes('"内置管理员不允许删除"'), '操作CSV含错误信息');
ok(loginLogsCsv(LOGIN).split('\n')[0].includes('账号'), '登录CSV表头');
eq(operLogsCsv(OPER).split('\n').length, OPER.length + 1, '操作CSV行数=数据+表头');

if (failures.length) throw new Error(`端侧日志视图测试失败 ${failures.length} 项：\n- ${failures.join('\n- ')}`);
