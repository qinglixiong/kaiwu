/**
 * C01 应用服务层 · 聚合用例编排（纯编排，零 IO / 零外部依赖）
 *
 * 只做四件事（按顺序，无业务判定）：
 *   create    取 ID（IdGenerator 端口）→ 交给领域工厂造聚合 → 聚合自检不变量 → 经 DataSource 端口保存 → 标记落库
 *   perform   读聚合（经 DataSource 端口）→ 执行领域动作（规则在 D_domain）→ 聚合自检 → 带期望版本保存 → 推进版本
 *   load/list/remove  透传端口读写并统一 NotFound 语义
 * 业务规则一律不在本层：不变量/状态机/余额等判定都由领域对象抛，错误原样上抛给调用方（接口层再映射状态码）。
 * 事件：聚合产生的事件只留在聚合缓冲里；与业务行同事务落 Outbox 属 C03/F01（见 consistency.md，禁 dual-write）。
 */
import { assertAggregateRoot } from '../../../D_domain/D02_aggregate/src/aggregate-root.mjs';
import { NotFoundError } from './errors.mjs';

function assertDataSource(source, label) {
  if (!source || typeof source !== 'object') throw new TypeError(`${label} 需要经端口注入 DataSource`);
  for (const method of ['get', 'list', 'save', 'remove']) {
    if (typeof source[method] !== 'function') throw new TypeError(`DataSource 端口缺少方法 ${method}`);
  }
  return source;
}

export class AggregateUseCase {
  /**
   * @param {object} deps
   * @param {object} deps.source  已按集合取好的 DataSource 端口（由 C05 装配根的 source(collection, hint) 提供）
   * @param {object} deps.ids     IdGenerator 端口：{ newId(): string }
   * @param {object} [deps.logger] Logger 端口：{ info/warn/error }
   * @param {string} [deps.collection] 集合名（只用于日志字段与错误信息，不参与路由）
   */
  constructor({ source, ids, logger, collection = 'unknown' } = {}) {
    this.source = assertDataSource(source, 'AggregateUseCase');
    if (!ids || typeof ids.newId !== 'function') throw new TypeError('AggregateUseCase 需要经端口注入 IdGenerator');
    this.ids = ids;
    this.logger = logger;
    this.collection = collection;
  }

  #log(level, message, fields) {
    const fn = this.logger && this.logger[level];
    if (typeof fn === 'function') fn.call(this.logger, message, fields);
  }

  /** 读聚合；不存在统一抛 NotFoundError（404）。 */
  async load(id) {
    const aggregate = await this.source.get(id);
    if (aggregate == null) throw new NotFoundError(this.collection, id);
    return aggregate;
  }

  async list(query) {
    return this.source.list(query);
  }

  /**
   * 新建聚合：build(id) 是领域工厂（只做规则构造，不做 IO）。
   * 保存前跑聚合自检，违规直接抛（不会写库）。
   */
  async create(build) {
    if (typeof build !== 'function') throw new TypeError('create 需要领域工厂 build(id)');
    const id = this.ids.newId();
    const aggregate = assertAggregateRoot(build(id));
    if (typeof aggregate.assertInvariants === 'function') aggregate.assertInvariants();
    await this.source.save(aggregate);
    aggregate.markPersisted();
    this.#log('info', 'aggregate.created', { collection: this.collection, id });
    return aggregate;
  }

  /**
   * 执行一次领域动作：operation(aggregate) 返回领域结果或 undefined。
   * 保存带 expectVersion（仅已落库对象），版本冲突由数据适配器按契约抛 ConflictError(409)，本层不吞不重试。
   */
  async perform(id, operation) {
    if (typeof operation !== 'function') throw new TypeError('perform 需要领域动作 operation(aggregate)');
    const aggregate = assertAggregateRoot(await this.load(id));
    const result = operation(aggregate);
    if (result && typeof result.then === 'function') {
      throw new TypeError('领域动作必须是同步纯函数（禁止在领域内做 IO）');
    }
    if (typeof aggregate.assertInvariants === 'function') aggregate.assertInvariants();
    const expected = aggregate.expectedVersion();
    await this.source.save(aggregate, expected === undefined ? undefined : { expectVersion: expected });
    aggregate.markPersisted();
    this.#log('info', 'aggregate.updated', { collection: this.collection, id, version: aggregate.version });
    return result === undefined ? aggregate : result;
  }

  /** 删除聚合：先确认存在（统一 404 语义），再经端口删除。 */
  async remove(id) {
    await this.load(id);
    await this.source.remove(id);
    this.#log('info', 'aggregate.removed', { collection: this.collection, id });
  }
}