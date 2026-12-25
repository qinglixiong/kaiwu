/**
 * E04 持久化引擎层 · 逐适配器跑同一套 DataSource 契约
 * 运行：node --test data/E04_persistence/tests/data-source-contract.test.mjs
 *
 * 本地可演练的真实代码路径：memory、sqlite（node:sqlite）、sql 通用执行器、kv（热铁盒形状替身）、
 * local（原生 IndexedDB 逻辑＋伪造 indexedDB）、remote（B07 wire＋服务端替身）、
 * turso（Hrana v2 管线/baton 事务逻辑＋协议替身）、postgres（方言 SQL/占位符翻译逻辑＋$n→? 替身）。
 * 说明：turso/postgres 为测试替身演练，不冒充实库联网集成（见层内标准「未尽项」）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  defineDataSourceContractTests,
  defineCollectionStoreContractTests,
  exercisedCapabilityIds,
  contractTable,
  createContractTable,
} from './contract-suite.mjs';
import {
  ADAPTER_IDS,
  createHttpDataSource,
  createJsonFileStore,
  createKvDataSource,
  createLocalDataSource,
  createMemoryDataSource,
  createPostgresStore,
  createSqlDataSource,
  createSqliteFileStore,
  createSqliteStore,
  createTursoStore,
  getCapability,
} from '../src/index.mjs';
import {
  createFakeHranaServer,
  createFakeHotboxDb,
  createFakeIndexedDB,
  createFakePostgresQuery,
  createFakeRemoteFetch,
} from './fakes.mjs';

defineDataSourceContractTests({
  capability: 'memory',
  name: 'memory（内存假面）',
  expectedEngine: 'memory',
  supports: { transaction: true, versionedWrites: true },
  createSource: async () => ({ source: createMemoryDataSource({ table: contractTable }) }),
});

defineDataSourceContractTests({
  capability: 'sqlite',
  name: 'sqlite（node:sqlite 真引擎）',
  expectedEngine: 'sql',
  supports: { transaction: true, versionedWrites: true },
  createSource: async () => {
    const sql = createSqliteStore();
    await createContractTable(sql);
    return { source: createSqlDataSource({ sql, table: contractTable }), close: () => sql.close() };
  },
});

defineDataSourceContractTests({
  capability: 'sql',
  name: 'sql 通用执行器（只给 exec，无事务时不得假装原子）',
  expectedEngine: 'sql',
  supports: { transaction: false, versionedWrites: true },
  createSource: async () => {
    const raw = createSqliteStore();
    const sql = { dialect: 'sqlite', exec: (text, params) => raw.exec(text, params) };
    await createContractTable(sql);
    return { source: createSqlDataSource({ sql, table: contractTable }), close: () => raw.close() };
  },
});

defineDataSourceContractTests({
  capability: 'postgres',
  name: 'postgres（方言 SQL＋占位符翻译，SQLite 替身演练）',
  expectedEngine: 'sql',
  supports: { transaction: false, versionedWrites: true },
  createSource: async () => {
    const shim = createFakePostgresQuery();
    const store = createPostgresStore({ query: shim.query });
    await createContractTable(store);
    return { source: createSqlDataSource({ sql: store, table: contractTable }), close: () => shim.close() };
  },
});

defineDataSourceContractTests({
  capability: 'turso',
  name: 'turso（Hrana v2 管线＋baton 事务，协议替身演练）',
  expectedEngine: 'sql',
  supports: { transaction: true, versionedWrites: true },
  createSource: async () => {
    const fetchImpl = createFakeHranaServer({ token: 'test-token' });
    const store = createTursoStore({ url: 'libsql://fake-turso.test', token: 'test-token', fetch: fetchImpl });
    await createContractTable(store);
    return { source: createSqlDataSource({ sql: store, table: contractTable }), close: () => fetchImpl.close() };
  },
});

defineDataSourceContractTests({
  capability: 'kv',
  name: 'kv（热铁盒 Database 形状替身）',
  expectedEngine: 'memory',
  supports: { transaction: false, versionedWrites: true },
  createSource: async () => ({
    source: createKvDataSource({ db: createFakeHotboxDb(), collection: 'notes', table: contractTable }),
  }),
});

defineDataSourceContractTests({
  capability: 'local',
  name: 'local（原生 IndexedDB 逻辑＋注入伪造 indexedDB 工厂）',
  expectedEngine: 'memory',
  supports: { transaction: false, versionedWrites: true },
  createSource: async () => ({
    source: createLocalDataSource({
      dbName: 'contract-test',
      store: 'rows',
      indexedDB: createFakeIndexedDB(),
      table: contractTable,
    }),
  }),
});

defineDataSourceContractTests({
  capability: 'remote',
  name: 'remote（B07 wire REST＋查询端点，服务端替身）',
  expectedEngine: 'memory',
  supports: { transaction: false, versionedWrites: false },
  createSource: async () => {
    const serverSource = createMemoryDataSource({ table: contractTable });
    const fetchImpl = createFakeRemoteFetch(serverSource, { resource: 'notes' });
    const source = createHttpDataSource({ baseUrl: 'http://fake.test/', resource: 'notes', fetchImpl });
    return { source };
  },
});

defineCollectionStoreContractTests({
  capability: 'json_file',
  name: 'json_file（Node 内置 fs，原子改名写入）',
  createStore: (dir) => createJsonFileStore({ dir }),
});

defineCollectionStoreContractTests({
  capability: 'sqlite_file',
  name: 'sqlite_file（node:sqlite 文件库，集合级 CRUD）',
  createStore: (dir) => createSqliteFileStore({ dir }),
});

test('能力声明注册表：已实现适配器全部被契约套件覆盖；planned 项显式跳过、不静默混入', () => {
  const exercised = new Set(exercisedCapabilityIds());
  for (const id of ADAPTER_IDS) {
    const cap = getCapability(id);
    if (cap.status === 'planned') {
      assert.ok(!exercised.has(id), `planned 适配器 ${id} 不得静默跑进契约套件`);
      continue;
    }
    assert.ok(exercised.has(id), `已实现适配器 ${id} 必须被契约套件覆盖（${cap.contractTest.suite}）`);
  }
});
