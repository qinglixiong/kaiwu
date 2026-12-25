/**
 * E04 持久化引擎层 · Postgres 驱动（query 函数注入，零第三方依赖）
 *
 * 层内标准：governance/J02_docs/层内结构/E04_持久化引擎层层内结构标准.md
 * SqlStore 形状：contracts/B07_contract/contracts/server.md；SQL 统一写 `?` 占位符（与 sqlite/turso 可互换），
 * 本驱动在单引号字符串之外把第 n 个 `?` 翻成 `$n` 再交给注入的 query(text, params)。
 * 迁移源：foundation/backends/postgres/data.ts
 * 事务：仅当调用方注入 transact 时提供（transact 负责把同一连接上的 txQuery 交给回调）。
 */

/** 把 `?` 占位符翻成 Postgres 的 `$1..$n`（跳过单引号字符串，支持 '' 转义）。 */
export function translatePlaceholders(sqlText) {
  let out = '';
  let index = 0;
  let inString = false;
  for (let i = 0; i < sqlText.length; i += 1) {
    const ch = sqlText[i];
    if (ch === "'") {
      out += ch;
      if (inString && sqlText[i + 1] === "'") {
        out += "'";
        i += 1;
      } else {
        inString = !inString;
      }
      continue;
    }
    if (ch === '?' && !inString) {
      index += 1;
      out += `$${index}`;
      continue;
    }
    out += ch;
  }
  return out;
}

/**
 * @param {{ query: (text: string, params?: unknown[]) => Promise<object[]>, transact?: (work: (txQuery: Function) => Promise<any>) => Promise<any> }} deps
 */
export function createPostgresStore(deps = {}) {
  const { query, transact } = deps;
  if (typeof query !== 'function') throw new TypeError('createPostgresStore 需要注入 query(text, params)');
  const store = {
    dialect: 'postgres',

    async exec(text, params = []) {
      const rows = await query(translatePlaceholders(text), params);
      return rows ?? [];
    },

    async batch(statements) {
      for (const item of statements) {
        if (Array.isArray(item)) await store.exec(item[0], item[1] ?? []);
        else if (typeof item === 'string') await store.exec(item, []);
        else await store.exec(item.text ?? item.sql, item.params ?? []);
      }
    },
  };
  if (typeof transact === 'function') {
    store.transaction = async (work) => {
      if (typeof work !== 'function') throw new TypeError('transaction 需要回调 work(store)');
      return transact((txQuery) => work(createPostgresStore({ query: txQuery })));
    };
  }
  return store;
}
