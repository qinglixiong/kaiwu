/** D09 权限策略内核纯单测（node --test 直接跑，无 node 内置依赖）。 */
import {
  MODEL_RBAC,
  MODEL_RBAC_DOMAIN,
  WILDCARD,
  bindPolicy,
  bindRequest,
  builtinModel,
  checkPerm,
  createEnforcer,
  createPolicySet,
  enforceWith,
  validateModel,
} from '../src/index.mjs';

const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };
const eq = (a, b, msg) => ok(Object.is(a, b), `${msg}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);

// ── 1) 模型配置：内建模型、校验、绑定 ─────────────────────────────
ok(builtinModel('rbac') === MODEL_RBAC, '内建 rbac 模型可取');
ok(builtinModel('rbac-domain') === MODEL_RBAC_DOMAIN, '内建 domain 模型可取');
eq(builtinModel('ghost'), null, '未知模型返回 null');
eq(validateModel(MODEL_RBAC).ok, true, 'rbac 模型合法');
eq(validateModel(MODEL_RBAC_DOMAIN).ok, true, 'domain 模型合法');
eq(validateModel({ ...MODEL_RBAC, effect: 'deny' }).ok, false, '不支持的 effect 判非法');
eq(validateModel({ ...MODEL_RBAC, role: { arity: 2, domain: true } }).ok, false, 'arity/domain 不一致判非法');
eq(validateModel(null).ok, false, '空模型判非法');
const r = bindRequest(['sub', 'obj', 'act'], ['alice', 'data1', 'read']);
eq(r.sub, 'alice', 'bindRequest 按字段名组装');
eq(bindRequest(['sub'], ['a', 'b']), null, 'bindRequest 长度不符返回 null');
eq(bindPolicy(['sub', 'obj', 'act'], ['admin', 'data1', '*']).act, '*', 'bindPolicy 组装策略行');

// ── 2) 基础 RBAC：直接授权、角色继承、多级继承、拒绝 ───────────────
const ps = createPolicySet();
ps.addPolicy('admin', 'data1', 'read');
ps.addPolicy('viewer', 'data2', 'read');
ps.addRoleEdge('alice', 'admin');
ps.addRoleEdge('bob', 'alice'); // bob → alice → admin（多级）
const e = createEnforcer('rbac', ps);
eq(e.enforce('admin', 'data1', 'read'), true, '直接授权允许');
eq(e.enforce('alice', 'data1', 'read'), true, '角色继承允许');
eq(e.enforce('bob', 'data1', 'read'), true, '多级继承允许');
eq(e.enforce('alice', 'data2', 'read'), false, '未授权资源拒绝');
eq(e.enforce('alice', 'data1', 'write'), false, '未授权操作拒绝');
eq(e.enforce('ghost', 'data1', 'read'), false, '未知主体拒绝');
eq(e.enforce('alice', 'data1'), false, '参数个数不符失败关闭');

// ── 3) 通配：act='*' 与 obj='*' ───────────────────────────────────
const pw = createPolicySet();
pw.addPolicy('root', 'data9', WILDCARD);
pw.addPolicy('reader', WILDCARD, 'read');
const ew = createEnforcer('rbac', pw);
eq(ew.enforce('root', 'data9', 'delete'), true, 'act 通配匹配任意操作');
eq(ew.enforce('root', 'data8', 'read'), false, 'act 通配不越资源');
eq(ew.enforce('reader', 'any-obj', 'read'), true, 'obj 通配匹配任意资源');
eq(ew.enforce('reader', 'any-obj', 'write'), false, 'obj 通配不越操作');

// ── 4) 角色继承环安全 ──────────────────────────────────────────────
const pc = createPolicySet();
pc.addPolicy('roleA', 'data', 'read');
pc.addRoleEdge('roleA', 'roleB');
pc.addRoleEdge('roleB', 'roleA'); // 环
const ec = createEnforcer('rbac', pc);
eq(ec.enforce('roleB', 'data', 'read'), true, '环上仍能解析到权限');
eq(pc.rolesOf('roleB').length, 2, '环上角色闭包去重（自身+对端）');

// ── 5) domain 多租户隔离 ───────────────────────────────────────────
const pd = createPolicySet({ domain: true });
pd.addPolicy('admin', 't1', 'data1', 'read');
pd.addPolicy('admin', 't2', 'data2', 'read');
pd.addRoleEdge('alice', 'admin', 't1');
pd.addRoleEdge('carol', 'admin', 't2');
const ed = createEnforcer('rbac-domain', pd);
eq(ed.enforce('alice', 't1', 'data1', 'read'), true, '租户内继承授权允许');
eq(ed.enforce('alice', 't2', 'data2', 'read'), false, '跨租户角色不继承');
eq(ed.enforce('carol', 't2', 'data2', 'read'), true, '另一租户自身授权允许');
eq(ed.enforce('carol', 't1', 'data1', 'read'), false, '另一租户跨租户拒绝');
eq(ed.enforce('alice', 't1', 'data1', 'read', 'extra'), false, 'domain 模型参数个数不符失败关闭');

// ── 6) 策略数据操作：幂等、删除、快照防御性拷贝 ────────────────────
eq(ps.addPolicy('admin', 'data1', 'read'), false, '重复策略幂等（返回 false）');
eq(ps.hasPolicy('admin', 'data1', 'read'), true, 'hasPolicy 命中');
eq(ps.removePolicy('viewer', 'data2', 'read'), true, '删除策略成功');
eq(ps.removePolicy('viewer', 'data2', 'read'), false, '重复删除返回 false');
eq(ps.addRoleEdge('alice', 'admin'), false, '重复角色边幂等');
const snap = ps.snapshotPolicies();
snap[0].act = 'TAMPERED';
eq(ps.snapshotPolicies()[0].act, 'read', '快照是防御性拷贝，外部改不动内部');
eq(ps.size() >= 1, true, 'size 反映策略数');

// ── 7) permissionsOf 视图裁剪 ──────────────────────────────────────
const pv = createPolicySet();
pv.addPolicy('admin', 'data1', 'read');
pv.addPolicy('admin', 'data1', 'write');
pv.addRoleEdge('alice', 'admin');
const ev = createEnforcer('rbac', pv);
const acts = ev.permissionsOf('alice', 'data1').sort();
eq(acts.join(','), 'read,write', 'permissionsOf 列出角色在该资源的权限');
eq(ev.permissionsOf('ghost', 'data1').length, 0, '未知主体无权限点');

// ── 8) 一次性判定与失败关闭 ────────────────────────────────────────
eq(enforceWith('rbac', [['admin', 'd', 'read']], [['u', 'admin']], ['u', 'd', 'read']), true, 'enforceWith 继承判定允许');
eq(enforceWith('rbac', [['admin', 'd', 'read']], [], ['u', 'd', 'read']), false, 'enforceWith 未授权拒绝');
eq(enforceWith('ghost', [], [], ['u', 'd', 'read']), false, 'enforceWith 未知模型失败关闭');
eq(createEnforcer('ghost', ps), null, 'createEnforcer 非法模型返回 null');
eq(createEnforcer('rbac', null), null, 'createEnforcer 缺策略返回 null');

// ── 9) 组合权限判定 checkPerm（等价内化自 cool-admin checkPerm） ─────────────
const pset = createPolicySet();
pset.addPolicy('editor', 'post', 'read');
pset.addPolicy('editor', 'post', 'write');
const enfCheck = createEnforcer('rbac', pset);
const can = (perm) => enfCheck.enforce('editor', 'post', perm);
eq(checkPerm(can, 'read'), true, 'checkPerm 单权限命中');
eq(checkPerm(can, 'delete'), false, 'checkPerm 单权限未命中');
eq(checkPerm(can, { or: ['delete', 'write'] }), true, 'checkPerm or 任一满足');
eq(checkPerm(can, { or: ['delete', 'ban'] }), false, 'checkPerm or 全不满足');
eq(checkPerm(can, { and: ['read', 'write'] }), true, 'checkPerm and 全满足');
eq(checkPerm(can, { and: ['read', 'delete'] }), false, 'checkPerm and 有一个不满足');
eq(checkPerm(can, ''), false, 'checkPerm 空值失败关闭');
eq(checkPerm(can, null), false, 'checkPerm null 失败关闭');

if (failures.length) throw new Error(`D09 权限内核测试失败 ${failures.length} 项：\n- ${failures.join('\n- ')}`);
