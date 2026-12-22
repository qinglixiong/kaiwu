/**
 * E01 仓储层 · Repository（领域眼里的数据仓库 = 聚合集合抽象）
 *
 * 层内标准：J_governance/J02_docs/层内结构/E01_仓储层层内结构标准.md
 * 契约：D_domain/D08_port/contracts/data-source.md（实现同一 DataSource 端口形状，可选能力判空透出）
 * 迁移源：foundation/backends/memory/facade.ts（旧内存假面；新标准升级为按聚合绑 store＋可换装）
 */

export class RepositoryError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'RepositoryError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** 透出的可选能力：底层源确有该函数才挂键，不假装具备。 */
const OPTIONAL_READ_METHODS = Object.freeze(['select', 'selectGrouped', 'selectKeys', 'aggregate']);

export function isDataSourceLike(value) {
  return value !== null && typeof value === 'object'
    && typeof value.get === 'function'
    && typeof value.list === 'function'
    && typeof value.save === 'function'
    && typeof value.remove === 'function';
}

function assertAggregate(aggregate) {
  if (typeof aggregate !== 'string' || !IDENT.test(aggregate)) {
    throw new RepositoryError('AGGREGATE_INVALID', `聚合名不合法：${String(aggregate)}（只允许字母/数字/下划线且不以数字开头）`);
  }
  return aggregate;
}

function normalizeFields(fields) {
  if (fields === undefined || fields === null) return undefined;
  return Object.freeze([...new Set(fields)]);
}

function attachOptionalRead(repo, source) {
  for (const method of OPTIONAL_READ_METHODS) {
    if (typeof source[method] === 'function') repo[method] = (spec) => source[method](spec);
  }
}

/**
 * 创建单源仓储：一个聚合 → 一个 DataSource（E04 适配器或 E03 缓存装饰器皆可）。
 * @param {{ aggregate: string, source: object, fields?: string[] }} params
 */
export function createRepository({ aggregate, source, fields } = {}) {
  assertAggregate(aggregate);
  if (!isDataSourceLike(source)) throw new RepositoryError('SOURCE_INVALID', `聚合 ${aggregate} 的 source 不符合 DataSource 端口（缺 get/list/save/remove）`);
  const effectiveFields = normalizeFields(source.fields ?? fields);

  const build = (src, repoFields) => {
    const repo = {
      aggregateName: aggregate,
      ...(repoFields ? { fields: repoFields } : {}),
      get: (id) => src.get(id),
      list: (query) => src.list(query),
      save: (entity, options) => src.save(entity, options),
      remove: (id) => src.remove(id),
    };
    attachOptionalRead(repo, src);
    if (typeof src.transaction === 'function') {
      repo.transaction = async (work) => {
        if (typeof work !== 'function') throw new TypeError('transaction 需要回调 work(repository)');
        return src.transaction((tx) => work(build(tx, repoFields)));
      };
    }
    return Object.freeze(repo);
  };
  return build(source, effectiveFields);
}

/**
 * 读写分离仓储：读走 readSource、写走 writeSource；写源有事务时，事务内读写都切到写源事务（读己之写）。
 * 跨库读源可见性为最终一致（不做分布式事务）。
 */
export function createSplitRepository({ aggregate, readSource, writeSource, fields } = {}) {
  assertAggregate(aggregate);
  if (!isDataSourceLike(readSource)) throw new RepositoryError('SOURCE_INVALID', `聚合 ${aggregate} 的 readSource 不符合 DataSource 端口`);
  if (!isDataSourceLike(writeSource)) throw new RepositoryError('SOURCE_INVALID', `聚合 ${aggregate} 的 writeSource 不符合 DataSource 端口`);
  const effectiveFields = normalizeFields(readSource.fields ?? writeSource.fields ?? fields);

  const build = (read, write, repoFields) => {
    const repo = {
      aggregateName: aggregate,
      ...(repoFields ? { fields: repoFields } : {}),
      get: (id) => read.get(id),
      list: (query) => read.list(query),
      save: (entity, options) => write.save(entity, options),
      remove: (id) => write.remove(id),
    };
    attachOptionalRead(repo, read);
    if (typeof write.transaction === 'function') {
      repo.transaction = async (work) => {
        if (typeof work !== 'function') throw new TypeError('transaction 需要回调 work(repository)');
        return write.transaction((tx) => work(build(tx, tx, repoFields)));
      };
    }
    return Object.freeze(repo);
  };
  return build(readSource, writeSource, effectiveFields);
}
