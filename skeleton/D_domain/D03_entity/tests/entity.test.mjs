/** D03 实体基类纯单测（node --test 直接跑，无 node 内置依赖）。 */
import { Entity, assertEntity, assertEntityId, isEntity } from '../src/entity.mjs';
import { InvariantViolation } from '../../D06_invariant/src/invariant.mjs';

const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };
const eq = (a, b, msg) => ok(Object.is(a, b), `${msg}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);
const throws = (fn, type, msg) => {
  try { fn(); failures.push(`${msg}（应抛错但未抛）`); }
  catch (e) { if (type && !(e instanceof type)) failures.push(`${msg}（错误类型不符：${e?.name}）`); }
};

class User extends Entity {
  constructor(options) { super(options); this.name = options.name ?? ''; }
}
class Project extends Entity {}

// 1) 构造校验：id 必须是非空字符串；版本必须合法
throws(() => new Entity({}), InvariantViolation, '缺 id 应抛 InvariantViolation');
throws(() => new Entity({ id: '' }), InvariantViolation, '空 id 应拒绝');
throws(() => new Entity({ id: '   ' }), InvariantViolation, '纯空白 id 应拒绝');
throws(() => new Entity({ id: 123 }), InvariantViolation, '非字符串 id 应拒绝');
throws(() => new Entity({ id: 'u1', version: 0 }), InvariantViolation, '版本 0 应拒绝');
throws(() => new Entity({ id: 'u1', version: 1.5 }), InvariantViolation, '小数版本应拒绝');
throws(() => new Entity({ id: 'u1', persisted: 'yes' }), TypeError, 'persisted 非布尔应报 TypeError');
eq(assertEntityId('u1'), 'u1', '合法 id 原样返回');

// 2) 身份不可变，且参与序列化
const u1 = new User({ id: 'u1', name: '小明' });
let mutateIdFailed = false;
try { u1.id = 'u2'; } catch { mutateIdFailed = true; }
ok(mutateIdFailed && u1.id === 'u1', 'id 创建后不可修改');
eq(Object.getOwnPropertyDescriptor(u1, 'id').writable, false, 'id 属性不可写');
eq(u1.version, 1, '缺省版本为 1');
eq(u1.persisted, false, '缺省为新对象');
eq(u1.isNew, true, '新对象 isNew=true');
const json = JSON.parse(JSON.stringify(u1));
eq(json.id, 'u1', '序列化带 id');
eq(json.version, 1, '序列化带 version');
eq(json.persisted, false, '序列化带 persisted');

// 3) 相等只看「同具体类型 + 同 id」
eq(u1.equals(new User({ id: 'u1', name: '另一个名字' })), true, '同类型同 id 相等（字段不同也相等）');
eq(u1.equals(new User({ id: 'u9' })), false, '同类型不同 id 不等');
eq(u1.equals(new Project({ id: 'u1' })), false, '不同具体类型即使 id 相同也不等');
eq(u1.equals(null), false, '与 null 不等');
eq(u1.equals({ id: 'u1' }), false, '与普通对象不等');

// 4) 版本推进：新建首次落库版本保持 1；已落库再落库 +1；期望版本只对已落库给
const fresh = new User({ id: 'u2' });
eq(fresh.expectedVersion(), undefined, '新建对象保存时不带 expectVersion');
fresh.markPersisted();
eq(fresh.persisted, true, '首次落库后 persisted=true');
eq(fresh.version, 1, '新行落库版本保持初始值 1');
eq(fresh.expectedVersion(), 1, '落库后更新时带 expectVersion=1');
fresh.markPersisted();
eq(fresh.version, 2, '更新落库后版本 +1');
eq(fresh.expectedVersion(), 2, '再次更新带 expectVersion=2');

const loaded = new User({ id: 'u3', version: 3, persisted: true });
eq(loaded.isNew, false, '从存储加载 isNew=false');
eq(loaded.expectedVersion(), 3, '加载对象带库内版本');
loaded.markPersisted();
eq(loaded.version, 4, '加载对象保存后版本 +1');

// 5) 实体守卫
eq(isEntity(u1), true, '真实体判真');
eq(isEntity({ id: '' }), false, '空 id 不算实体');
eq(isEntity(null), false, 'null 不算实体');
eq(assertEntity(u1), u1, 'assertEntity 通过原样返回');
throws(() => assertEntity({ name: 'x' }), InvariantViolation, 'assertEntity 非实体抛错');

if (failures.length) throw new Error(`D03 实体测试失败 ${failures.length} 项：\n- ${failures.join('\n- ')}`);