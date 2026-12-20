/**
 * D03 实体层 · 实体基类（纯，零 IO / 零外部依赖）
 *
 * 行业依据：Evans《Domain-Driven Design》(2003) 实体「有身份、生命周期内可变」；
 * Vernon《Implementing DDD》实体身份不可变 + 乐观并发版本交给持久化比较写。
 * 契约锚：data-source.md（实体必须带字符串 id；version 列语义）、consistency.md（版本比较写 409）。
 *
 * 边界：
 *  - 身份（id）创建后不可改；相等只看「同具体类型 + 同 id」，不看字段；
 *  - 版本（version）与是否已落库（persisted）是持久化元数据：新建不预设 expectVersion，
 *    已落库对象保存时带 expectVersion，成功后由 markPersisted() 推进，时间戳不在此自动生成（Clock 归端口）。
 */
import { InvariantViolation, ensure } from '../../D06_invariant/src/invariant.mjs';
import { initialVersion, isValidVersion, nextVersion, VERSION_FIELD } from '../../D06_invariant/src/optimistic-concurrency.mjs';

/** 实体 id 必须是去除首尾空白后非空的字符串（data-source 契约：实体必须带字符串 id）。 */
export function assertEntityId(id) {
  ensure(typeof id === 'string' && id.trim().length > 0, 'ENTITY_ID_INVALID', '实体 id 必须是非空字符串');
  return id;
}

export class Entity {
  /**
   * @param {{ id: string, version?: number, persisted?: boolean }} options
   *   version：表声明 version 列时的版本号，缺省 1；persisted：是否已从存储加载/已落库。
   */
  constructor(options = {}) {
    if (options === null || typeof options !== 'object') throw new TypeError('Entity 需要以选项对象构造');
    const { id, version = initialVersion(), persisted = false } = options;
    assertEntityId(id);
    ensure(isValidVersion(version), 'ENTITY_VERSION_INVALID', `实体版本号必须为正整数：${String(version)}`);
    if (typeof persisted !== 'boolean') throw new TypeError('persisted 必须是布尔值');
    // id 是不可变身份：写成不可写、不可配置的自身可枚举属性（仍能随 JSON 序列化）
    Object.defineProperty(this, 'id', { value: id, enumerable: true, writable: false, configurable: false });
    this[VERSION_FIELD] = version;
    this.persisted = persisted;
  }

  /** 是否尚未落库（新建聚合为 true；从存储加载为 false）。 */
  get isNew() {
    return !this.persisted;
  }

  /** 身份相等：同具体类型 + 同 id。 */
  equals(other) {
    if (other === null || typeof other !== 'object') return false;
    return other.constructor === this.constructor && other.id === this.id;
  }

  /**
   * 标记一次成功落库并推进版本：
   *  - 新建行首次落库：persisted 置 true，版本保持库内初始值 1；
   *  - 已落库行再次落库：版本 +1（与适配器比较写成功后的库内版本一致）。
   */
  markPersisted() {
    if (!this.persisted) {
      this.persisted = true;
      this[VERSION_FIELD] = initialVersion();
    } else {
      this[VERSION_FIELD] = nextVersion(this[VERSION_FIELD]);
    }
    return this;
  }

  /** 供持久化比较写使用的期望版本：新建行不给 expectVersion（返回 undefined）。 */
  expectedVersion() {
    return this.persisted ? this[VERSION_FIELD] : undefined;
  }

  toJSON() {
    return { ...this };
  }
}

/** 断言对象是实体（有字符串 id），用于边界收口与错误早发现。 */
export function isEntity(value) {
  return value !== null && typeof value === 'object' && typeof value.id === 'string' && value.id.trim().length > 0;
}

/** 断言不是实体就抛 InvariantViolation。 */
export function assertEntity(value, subject = '对象') {
  if (!isEntity(value)) throw new InvariantViolation('NOT_AN_ENTITY', `${subject}不是合法实体（缺少字符串 id）`);
  return value;
}