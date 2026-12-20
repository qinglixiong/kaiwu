/**
 * C01 应用服务纯单测：假端口（内存 DataSource / 顺序 Id / 记录 Logger）跑通编排。
 * 不启数据库、不 import 框架；node --test 直接跑。
 *
 * 测试里的 LedgerAccount 是「模拟业务域」（演示用），规则全部写在领域对象里；
 * C01 只做编排：本文件同时验证「换一套 DataSource 适配器，业务对象与用例零改动」。
 */
import { ApplicationService, defineService } from '../src/application-service.mjs';
import { AggregateUseCase } from '../src/aggregate-use-case.mjs';
import { NotFoundError, isNotFound } from '../src/errors.mjs';
import { AggregateRoot } from '../../../D_domain/D02_aggregate/src/aggregate-root.mjs';
import { ValueObject } from '../../../D_domain/D04_value_object/src/value-object.mjs';
import { InvariantViolation, invariant } from '../../../D_domain/D06_invariant/src/invariant.mjs';
import { assertTransition } from '../../../D_domain/D06_invariant/src/state-machine.mjs';
import { ConflictError, nextVersion } from '../../../D_domain/D06_invariant/src/optimistic-concurrency.mjs';

const failures = [];
const ok = (cond, msg) => { if (!cond) failures.push(msg); };
const eq = (a, b, msg) => ok(Object.is(a, b), `${msg}（期望 ${JSON.stringify(b)}，实得 ${JSON.stringify(a)}）`);
const throws = (fn, type, msg) => {
  try { fn(); failures.push(`${msg}（应抛错但未抛）`); }
  catch (e) { if (type && !(e instanceof type)) failures.push(`${msg}（错误类型不符：${e?.name}: ${e?.message}）`); }
};
const throwsAsync = async (fn, type, msg) => {
  try { await fn(); failures.push(`${msg}（应抛错但未抛）`); }
  catch (e) { if (type && !(e instanceof type)) failures.push(`${msg}（错误类型不符：${e?.name}: ${e?.message}）`); }
};

// ---------- 模拟业务域（规则纯在 D_domain 基类上表达；非 C01 代码） ----------
class Money extends ValueObject {
  constructor(amount, currency = 'CNY') { super({ amount, currency }); }
}
const CURRENCIES = new Set(['CNY', 'USD']);
const OWNER_OK = invariant('OWNER_REQUIRED', '户主不能为空', (a) => typeof a.owner === 'string' && a.owner.trim().length > 0);
const MONEY_OK = invariant('BALANCE_INVALID', '余额必须是非负合法货币', (a) => a.money instanceof Money && a.money.amount >= 0 && CURRENCIES.has(a.money.currency));
const TRANSITIONS = { open: ['closed'], closed: [] };

class LedgerAccount extends AggregateRoot {
  constructor({ id, owner, money = new Money(0, 'CNY'), status = 'open', version, persisted }) {
    super({ id, version, persisted });
    this.owner = owner;
    this.money = money;
    this.status = status;
    this.assertInvariants();
  }
  invariants() { return [OWNER_OK, MONEY_OK]; }
  deposit(amount) {
    if (!Number.isInteger(amount) || amount <= 0) throw new InvariantViolation('AMOUNT_INVALID', '存入金额必须是正整数分');
    this.money = new Money(this.money.amount + amount, this.money.currency);
    this.assertInvariants();
    this.raise({ type: 'account.deposited', amount });
    return this.money.amount;
  }
  withdraw(amount) {
    if (!Number.isInteger(amount) || amount <= 0) throw new InvariantViolation('AMOUNT_INVALID', '取出金额必须是正整数分');
    const next = new Money(this.money.amount - amount, this.money.currency); // Money 构造前先校验候选值（失败不改状态）
    if (next.amount < 0) throw new InvariantViolation('BALANCE_NEGATIVE', '余额不足，不能透支');
    this.money = next;
    this.assertInvariants();
    this.raise({ type: 'account.withdrawn', amount });
    return this.money.amount;
  }
  close() {
    assertTransition(TRANSITIONS, this.status, 'closed', '账户');
    this.status = 'closed';
    this.raise({ type: 'account.closed' });
    return this.status;
  }
}

// 假账本适配器 1：Map 存储 + JSON 行快照（模拟跨存储边界重新水合）
function createMapDataSource() {
  const rows = new Map();
  const hydrate = (r) => new LedgerAccount({ id: r.id, owner: r.owner, money: new Money(r.money.amount, r.money.currency), status: r.status, version: r.version, persisted: r.persisted });
  const snapshot = (entity) => JSON.parse(JSON.stringify(entity));
  const port = {
    fields: ['id', 'owner', 'status', 'money'],
    async get(id) { const r = rows.get(id); return r ? hydrate(r) : null; },
    async list(query = {}) {
      let out = [...rows.values()].map(hydrate);
      for (const [k, v] of Object.entries(query.where ?? {})) out = out.filter((r) => r[k] === v);
      if (query.orderBy) {
        const { field, direction } = query.orderBy;
        out.sort((a, b) => (a[field] < b[field] ? -1 : a[field] > b[field] ? 1 : 0) * (direction === 'desc' ? -1 : 1));
      }
      const offset = query.offset ?? 0;
      out = out.slice(offset, query.limit != null ? offset + query.limit : undefined);
      return { rows: out };
    },
    async save(entity, options) {
      const existing = rows.get(entity.id);
      if (!existing) {
        const row = snapshot(entity);
        row.version = 1;
        row.persisted = true;
        rows.set(entity.id, row);
        return;
      }
      if (options?.expectVersion !== undefined && existing.version !== options.expectVersion) {
        throw new ConflictError(`${entity.id} 已被其他写入更新`, options.expectVersion, existing.version);
      }
      const row = snapshot(entity);
      row.version = nextVersion(existing.version);
      row.persisted = true;
      rows.set(entity.id, row);
    },
    async remove(id) { rows.delete(id); },
    async transaction(work) {
      const backup = new Map(rows);
      try { return await work(port); } catch (e) { rows.clear(); for (const [k, v] of backup) rows.set(k, v); throw e; }
    },
    __rows: rows,
  };
  return port;
}

// 假账本适配器 2：数组存储（另一套独立实现，验证换适配器业务 0 改动）
function createArrayDataSource() {
  const rows = [];
  const hydrate = (r) => new LedgerAccount({ id: r.id, owner: r.owner, money: new Money(r.money.amount, r.money.currency), status: r.status, version: r.version, persisted: r.persisted });
  const snapshot = (entity) => JSON.parse(JSON.stringify(entity));
  return {
    fields: ['id', 'owner', 'status', 'money'],
    async get(id) { const r = rows.find((x) => x.id === id); return r ? hydrate(r) : null; },
    async list(query = {}) {
      let out = rows.map(hydrate);
      for (const [k, v] of Object.entries(query.where ?? {})) out = out.filter((r) => r[k] === v);
      const offset = query.offset ?? 0;
      out = out.slice(offset, query.limit != null ? offset + query.limit : undefined);
      return { rows: out };
    },
    async save(entity, options) {
      const idx = rows.findIndex((x) => x.id === entity.id);
      if (idx < 0) {
        const row = snapshot(entity); row.version = 1; row.persisted = true; rows.push(row); return;
      }
      const existing = rows[idx];
      if (options?.expectVersion !== undefined && existing.version !== options.expectVersion) {
        throw new ConflictError(`${entity.id} 已被其他写入更新`, options.expectVersion, existing.version);
      }
      const row = snapshot(entity); row.version = nextVersion(existing.version); row.persisted = true; rows[idx] = row;
    },
    async remove(id) { const i = rows.findIndex((x) => x.id === id); if (i >= 0) rows.splice(i, 1); },
  };
}

function createIds(prefix = 'acc') {
  let n = 0;
  return { newId: () => `${prefix}-${++n}` };
}
function createLogger() {
  const entries = [];
  return { entries, info(m, f) { entries.push({ level: 'info', m, f }); }, warn(m, f) { entries.push({ level: 'warn', m, f }); }, error(m, f) { entries.push({ level: 'error', m, f }); } };
}
const makeUseCase = (source, logger = createLogger()) => new AggregateUseCase({ source, ids: createIds(), logger, collection: 'accounts' });

// 1) ApplicationService 基类与函数式写法
const base = new ApplicationService({ source: 'x' }, 'DemoService');
ok(Object.isFrozen(base.deps), '依赖注入后冻结，防止用例偷换适配器');
await throwsAsync(() => base.execute({}), Error, '基类 execute 未实现应报错');
const fnSvc = defineService('SumService', { factor: 2 }, (input, deps) => input * deps.factor);
eq(await fnSvc.execute(21), 42, '函数式用例按注入依赖执行');
ok(Object.isFrozen(fnSvc.deps), '函数式用例依赖也被冻结');

// 2) 新建聚合：ID 来自端口、规则来自领域、保存不带 expectVersion、事件留在聚合缓冲
const ds = createMapDataSource();
const logger = createLogger();
const useCase = makeUseCase(ds, logger);
const created = await useCase.create((id) => new LedgerAccount({ id, owner: '张三' }));
eq(created.id, 'acc-1', 'ID 由 IdGenerator 端口生成');
eq(created.version, 1, '新建后版本 1');
eq(created.persisted, true, '新建保存后 persisted=true');
eq(created.money.amount, 0, '初始余额 0');
eq(ds.__rows.get('acc-1').version, 1, '库内新行版本 1');
eq(logger.entries[0].m, 'aggregate.created', '编排层记结构化日志');
eq(logger.entries[0].f.collection, 'accounts', '日志带集合名');
ok(await useCase.load('acc-1') !== created, '读取返回重新水合的新实例（跨存储边界）');

// 3) 业务动作编排：领域规则抛错则不落库；成功则版本推进、事件保留待 Outbox
await throwsAsync(() => useCase.create((id) => new LedgerAccount({ id, owner: '   ' })), InvariantViolation, '领域构造违规时 create 原样上抛');
eq(ds.__rows.size, 1, '违规新建没有写库');

const balAfterDeposit = await useCase.perform('acc-1', (acc) => acc.deposit(500));
eq(balAfterDeposit, 500, 'perform 返回领域动作结果');
eq((await useCase.load('acc-1')).money.amount, 500, '存入已落库');
eq((await useCase.load('acc-1')).version, 2, '更新后版本推进到 2');
eq(ds.__rows.get('acc-1').version, 2, '库内版本与实体版本一致');

await throwsAsync(() => useCase.perform('acc-1', (acc) => acc.withdraw(600)), InvariantViolation, '透支由领域规则拒绝');
eq((await useCase.load('acc-1')).money.amount, 500, '规则拒绝后余额不变');
eq(ds.__rows.get('acc-1').version, 2, '规则拒绝后库内版本不变');

const accAfterDeposit = await useCase.load('acc-1');
await useCase.perform('acc-1', (acc) => acc.deposit(100));
const eventsAgg = await useCase.load('acc-1');
// 取一份执行后的聚合事件（用 perform 返回值直接看缓冲）
const aggWithEvents = await useCase.perform('acc-1', (acc) => { acc.deposit(50); });
ok(aggWithEvents instanceof LedgerAccount, '领域动作无返回值时 perform 返回聚合');
eq(aggWithEvents.hasPendingEvents(), true, '业务动作事件留在聚合缓冲');
eq(aggWithEvents.pendingEvents()[0].type, 'account.deposited', '事件类型正确');
eq(aggWithEvents.pendingEvents()[0].amount, 50, '事件载荷正确');
eq(accAfterDeposit.money.amount, 500, '先前读到的实例不受后续写入影响（重新水合隔离）');
eq(eventsAgg.money.amount, 600, '中间一步落库正确');

// 4) 不存在：统一 404 语义
let nf = null;
try { await useCase.perform('missing', (a) => a); } catch (e) { nf = e; }
ok(isNotFound(nf), 'isNotFound 识别 404');
eq(nf.status, 404, 'NotFoundError 带 404');
await throwsAsync(() => useCase.load('missing'), NotFoundError, 'load 不存在抛 NotFoundError');

// 5) 乐观并发：过期聚合保存抛 ConflictError(409)，编排层不吞不重试
const stale = await ds.get('acc-1'); // 版本 5
await ds.save(await ds.get('acc-1'), { expectVersion: stale.version }); // 另一个写入者先改了 → 库内版本 +1
const staleSource = { ...ds, get: async () => stale };
const staleUseCase = new AggregateUseCase({ source: staleSource, ids: createIds('stale'), collection: 'accounts' });
let conflict = null;
try { await staleUseCase.perform('acc-1', (acc) => acc.deposit(1)); } catch (e) { conflict = e; }
ok(conflict instanceof ConflictError, '过期聚合写入抛 ConflictError');
eq(conflict.status, 409, '冲突状态码 409');
eq(conflict.expected, stale.version, '冲突带期望版本');
eq(conflict.actual, stale.version + 1, '冲突带当前实际版本');

// 6) 换适配器业务 0 改动：同一份 LedgerAccount + AggregateUseCase 换数组存储跑出同样结果
const arrayDs = createArrayDataSource();
const arrayUseCase = makeUseCase(arrayDs);
await arrayUseCase.create((id) => new LedgerAccount({ id, owner: '李四' }));
await arrayUseCase.perform('acc-1', (acc) => acc.deposit(500));
await arrayUseCase.perform('acc-1', (acc) => acc.withdraw(200));
const fromArray = await arrayUseCase.load('acc-1');
eq(fromArray.owner, '李四', '换存储后业务读取正常');
eq(fromArray.money.amount, 300, '换存储后余额计算一致');
eq(fromArray.version, 3, '换存储后版本口径一致');
await arrayUseCase.perform('acc-1', (acc) => acc.close());
eq((await arrayUseCase.load('acc-1')).status, 'closed', '领域状态机在新适配器下同样生效');

// 7) 删除与列表
eq((await useCase.list({ where: { owner: '张三' } })).rows.length, 1, '列表透传端口过滤');
await useCase.remove('acc-1');
await throwsAsync(() => useCase.load('acc-1'), NotFoundError, '删除后再读 404');

if (failures.length) throw new Error(`C01 应用服务测试失败 ${failures.length} 项：\n- ${failures.join('\n- ')}`);