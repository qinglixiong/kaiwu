/**
 * D01 CRUD 校验与写保护 · 等价证据（纯断言 harness，零 node: 依赖）。
 * control 规格＝scaffold-master validate.ts 规则＋SystemManagementService 写保护守卫。
 */
import {
  required, phone, email, maxLength, validate,
  guardPassword, guardUserStatus, guardUsernameUnique, guardBuiltinAdmin,
  guardRoleCodeUnique, guardBuiltinRole, guardRoleInUse, guardPostCodeUnique,
  guardDeptHasChildren, guardDeptInUse, guardDictTypeUnique, guardConfigKeyUnique,
} from '../src/crud-rules.mjs';

const failures = [];
const ok = (c, m) => { if (!c) failures.push(m); };
const eq = (a, b, m) => ok(Object.is(a, b), `${m}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);
const deepEq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);

// 表单规则
eq(required('请输入账号')(''), '请输入账号', 'required 空值报错');
eq(required('请输入账号')('admin'), undefined, 'required 有值通过');
eq(phone('138-0000-0000'), undefined, 'phone 合法');
eq(phone('abc'), '手机号格式不正确', 'phone 非法');
eq(phone(''), undefined, 'phone 空值跳过（选填）');
eq(email('a@b.com'), undefined, 'email 合法');
eq(email('abc'), '邮箱格式不正确', 'email 非法');
eq(maxLength(5)('123456'), '不能超过 5 个字符', 'maxLength 超限');

// validate 聚合
deepEq(validate({ username: '', nickname: '周' }, { username: [required('请输入登录账号')], nickname: [required('请输入姓名')] }),
  { username: '请输入登录账号' }, 'validate 只报失败字段');
deepEq(validate({ username: 'admin', nickname: '周' }, { username: [required('x')], nickname: [required('y')] }), {}, 'validate 全通过空对象');

// 密码守卫
eq(guardPassword('12345'), '密码长度必须在6到64位之间', '密码<6拒绝');
eq(guardPassword('123456'), null, '密码6位通过');
eq(guardPassword('a'.repeat(65)), '密码长度必须在6到64位之间', '密码>64拒绝');

// 用户状态守卫
eq(guardUserStatus(1), null, '状态1通过');
eq(guardUserStatus(0), null, '状态0通过');
eq(guardUserStatus(2), '用户状态只能为正常或停用', '状态2拒绝');

// 账号唯一
const users = [{ id: 1, username: 'admin' }, { id: 2, username: 'chensy' }];
eq(guardUsernameUnique(users, 'admin'), '登录账号已存在', '新增重名拒绝');
eq(guardUsernameUnique(users, 'admin', 1), null, '编辑排除自身');
eq(guardUsernameUnique(users, 'newuser'), null, '新账号通过');

// 内置管理员保护
eq(guardBuiltinAdmin({ id: 1 }, 'disable'), '内置管理员不允许停用', '内置管理员禁停用');
eq(guardBuiltinAdmin({ id: 1 }, 'remove'), '内置管理员不允许删除', '内置管理员禁删除');
eq(guardBuiltinAdmin({ id: 2 }, 'remove'), null, '普通用户可删');

// 角色守卫
const roles = [{ id: 1, code: 'super_admin', builtin: 1 }, { id: 2, code: 'sys_admin', builtin: 0 }];
eq(guardRoleCodeUnique(roles, 'sys_admin'), '角色编码已存在', '角色编码重复');
eq(guardRoleCodeUnique(roles, 'new_role'), null, '新编码通过');
eq(guardBuiltinRole(roles[0]), '角色不存在、已删除或为内置角色', '内置角色保护');
eq(guardBuiltinRole(roles[1]), null, '非内置可改');
eq(guardRoleInUse([{ userId: 2, roleId: 2 }], 2), '角色已分配用户，不能删除', '角色在用禁删');
eq(guardRoleInUse([{ userId: 2, roleId: 2 }], 3), null, '角色未用可删');

// 岗位/部门/字典/参数守卫
eq(guardPostCodeUnique([{ id: 1, code: 'dev' }], 'dev'), '岗位编码已存在', '岗位编码重复');
eq(guardDeptHasChildren([{ id: 2, parentId: 1 }], 1), '存在下级部门，不能删除', '部门有下级禁删');
eq(guardDeptHasChildren([{ id: 2, parentId: 1 }], 2), null, '叶子部门可删');
eq(guardDeptInUse([{ id: 1, deptId: 5 }], 5), '部门已关联用户，不能删除', '部门在用禁删');
eq(guardDictTypeUnique([{ id: 1, type: 'sys_user_sex' }], 'sys_user_sex'), '字典类型已存在', '字典类型重复');
eq(guardConfigKeyUnique([{ id: 1, key: 'sys.user.initPassword' }], 'sys.user.initPassword'), '参数键名已存在', '参数键名重复');

if (failures.length) throw new Error(`D01 CRUD 校验与写保护测试失败 ${failures.length} 项：\n- ${failures.join('\n- ')}`);