import type { RecordStore, StoreOptions } from '../contract.d.ts';

export const STORAGE_PORT_CONFORMANCE_SCHEMA = 'kaiwu.storage-port-conformance/1';
export const STORAGE_PORT_CONFORMANCE_VERSION = '1.0.0';

export interface ConformanceEnvironment {
  /** Create a fresh store instance for the given options. */
  createStore(options: StoreOptions): RecordStore;
  /** Allocate an empty, isolated directory for one check. */
  makeTempDir(label: string): string;
  /** Remove the directory and all data created by the check. */
  removeTempDir(dir: string): void;
}

export interface ConformanceCheckResult {
  readonly id: string;
  readonly title: string;
  readonly ok: boolean;
  readonly message?: string;
}

export interface ConformanceReport {
  readonly schema: typeof STORAGE_PORT_CONFORMANCE_SCHEMA;
  readonly suiteVersion: string;
  readonly adapter: string;
  readonly ok: boolean;
  readonly total: number;
  readonly passed: number;
  readonly failed: number;
  readonly checks: readonly ConformanceCheckResult[];
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertEqual(actual: unknown, expected: unknown, message: string): void {
  if (actual !== expected) throw new Error(message + '（实际 ' + JSON.stringify(actual) + '，期望 ' + JSON.stringify(expected) + '）');
}

function assertDeepEqual(actual: unknown, expected: unknown, message: string): void {
  const left = JSON.stringify(actual);
  const right = JSON.stringify(expected);
  if (left !== right) throw new Error(message + '（实际 ' + left + '，期望 ' + right + '）');
}

function assertThrows(fn: () => unknown, message: string): void {
  let threw = false;
  try {
    fn();
  } catch {
    threw = true;
  }
  assert(threw, message);
}

interface CheckContext {
  readonly dir: string;
  readonly makeStore: (options?: Partial<Omit<StoreOptions, 'dir'>>) => RecordStore;
}

interface CheckDefinition {
  readonly id: string;
  readonly title: string;
  readonly run: (context: CheckContext) => void;
}

const CHECKS: readonly CheckDefinition[] = [
  {
    id: 'crud-basic',
    title: 'list/get/save/remove 基本 CRUD 与自动 ID',
    run: ({ makeStore }) => {
      const store = makeStore();
      assertDeepEqual(store.list('notes'), [], '新集合应为空');
      const created = store.save('notes', { title: 'first' });
      assert(typeof created.id === 'string' && created.id.length > 0, 'save 应自动生成非空 id');
      assertEqual(store.get('notes', created.id as string)?.title, 'first', 'get 应返回已保存行');
      assertEqual(store.list('notes').length, 1, 'list 应包含新行');
      const updated = store.save('notes', { ...created, title: 'updated' });
      assertEqual(updated.id, created.id, '更新不应改变 id');
      assertEqual(store.get('notes', created.id as string)?.title, 'updated', '更新应覆盖字段');
      assertEqual(store.list('notes').length, 1, '更新不应新增行');
      assertEqual(store.remove('notes', created.id as string), true, '删除已存在行应返回 true');
      assertEqual(store.get('notes', created.id as string), null, '删除后 get 应为 null');
    },
  },
  {
    id: 'seed-and-collection-isolation',
    title: 'seed 初始化与集合隔离',
    run: ({ makeStore }) => {
      const store = makeStore({
        seed: {
          notes: [{ id: 'n1', title: 'seed-note' }],
          tasks: [{ id: 't1', title: 'seed-task' }],
        },
      });
      assertEqual(store.list('notes').length, 1, 'notes 应有 1 条 seed');
      assertEqual(store.get('notes', 'n1')?.title, 'seed-note', 'notes seed 内容应可读');
      assertEqual(store.list('tasks').length, 1, 'tasks 应有 1 条 seed');
      assertDeepEqual(store.list('missing'), [], '未声明集合应为空数组');
      store.save('notes', { id: 'n2', title: 'second' });
      assertEqual(store.list('tasks').length, 1, '写入 notes 不应影响 tasks');
      assertEqual(store.get('tasks', 'n2'), null, 'notes 的行不应出现在 tasks');
    },
  },
  {
    id: 'timestamps',
    title: 'createdAt 保持、updatedAt 随 save 更新',
    run: ({ makeStore }) => {
      let clock = '2026-01-01T00:00:00.000Z';
      const store = makeStore({ now: () => clock });
      const created = store.save('notes', { id: 'n1', title: 'first' });
      assertEqual(created.createdAt, '2026-01-01T00:00:00.000Z', '首次保存应写入 createdAt');
      assertEqual(created.updatedAt, '2026-01-01T00:00:00.000Z', '首次保存应写入 updatedAt');
      clock = '2026-01-01T00:00:05.000Z';
      const updated = store.save('notes', { ...created, title: 'second' });
      assertEqual(updated.createdAt, '2026-01-01T00:00:00.000Z', '更新应保留 createdAt');
      assertEqual(updated.updatedAt, '2026-01-01T00:00:05.000Z', '更新应刷新 updatedAt');
    },
  },
  {
    id: 'defensive-copies',
    title: 'list/get/save 返回值不泄漏内部行引用（顶层字段）',
    run: ({ makeStore }) => {
      const store = makeStore();
      const saved = store.save('notes', { id: 'n1', title: 'original' });
      saved.title = 'mutated-save';
      assertEqual(store.get('notes', 'n1')?.title, 'original', '修改 save 返回值不应改变已存行');
      const got = store.get('notes', 'n1');
      assert(got !== null, 'get 应返回行');
      (got as { title?: string }).title = 'mutated-get';
      assertEqual(store.get('notes', 'n1')?.title, 'original', '修改 get 返回值不应改变已存行');
      const listed = store.list('notes');
      (listed[0] as { title?: string }).title = 'mutated-list';
      assertEqual(store.get('notes', 'n1')?.title, 'original', '修改 list 返回值不应改变已存行');
    },
  },
  {
    id: 'replace-and-aliases',
    title: 'replace/write 原子替换与 read/list 别名一致',
    run: ({ makeStore }) => {
      const store = makeStore();
      store.save('notes', { id: 'old', title: 'old' });
      const replaced = store.replace('notes', [{ id: 'x', title: 'replaced' }]);
      assertDeepEqual(replaced, [{ id: 'x', title: 'replaced' }], 'replace 应返回替换后的行');
      assertDeepEqual(store.list('notes'), [{ id: 'x', title: 'replaced' }], 'replace 后 list 应为新行');
      assertDeepEqual(store.read('notes'), store.list('notes'), 'read 应与 list 一致');
      const written = store.write('notes', [{ id: 'y', title: 'written' }]);
      assertDeepEqual(written, [{ id: 'y', title: 'written' }], 'write 应返回替换后的行');
      assertDeepEqual(store.read('notes'), [{ id: 'y', title: 'written' }], 'write 后 read 应为新行');
      assertDeepEqual(store.replace('notes', []), [], 'replace 空数组应清空集合');
    },
  },
  {
    id: 'remove-semantics',
    title: 'remove 仅对存在行返回 true 且不存在的行安全',
    run: ({ makeStore }) => {
      const store = makeStore();
      assertEqual(store.remove('notes', 'missing'), false, '删除不存在的行应返回 false');
      store.save('notes', { id: 'n1', title: 'one' });
      assertEqual(store.remove('notes', 'n1'), true, '删除存在行应返回 true');
      assertEqual(store.remove('notes', 'n1'), false, '重复删除应返回 false');
      assertDeepEqual(store.list('notes'), [], '删除后集合应为空');
    },
  },
  {
    id: 'persistence',
    title: '同一数据目录重建 store 后数据仍可读',
    run: ({ dir, makeStore }) => {
      const first = makeStore();
      first.save('notes', { id: 'persisted', title: 'survives' });
      const second = makeStore();
      assertEqual(second.get('notes', 'persisted')?.title, 'survives', '重建 store 应读取已持久化行');
      assertEqual(second.list('notes').length, 1, '重建 store 后行数应保持');
    },
  },
  {
    id: 'invalid-collection',
    title: '非法集合名被拒绝（路径穿越/大写/斜杠/空名）',
    run: ({ makeStore }) => {
      const store = makeStore();
      for (const name of ['../evil', 'Upper', 'bad/name', '', 'with space']) {
        assertThrows(() => store.list(name), 'list 应拒绝非法集合名：' + JSON.stringify(name));
        assertThrows(() => store.save(name, { id: 'x', title: 'bad' }), 'save 应拒绝非法集合名：' + JSON.stringify(name));
        assertThrows(() => store.get(name, 'x'), 'get 应拒绝非法集合名：' + JSON.stringify(name));
      }
    },
  },
  {
    id: 'replace-requires-array',
    title: 'replace/write 拒绝非数组输入',
    run: ({ makeStore }) => {
      const store = makeStore();
      assertThrows(() => store.replace('notes', {} as never), 'replace 应拒绝非数组');
      assertThrows(() => store.write('notes', 'not-array' as never), 'write 应拒绝非数组');
    },
  },
  {
    id: 'seed-input-not-mutated',
    title: 'seed 输入数组与行对象不被 store 修改',
    run: ({ makeStore }) => {
      const seed = { notes: [{ id: 'n1', title: 'seed' }] };
      const store = makeStore({ seed });
      store.save('notes', { id: 'n1', title: 'changed' });
      assertEqual(seed.notes.length, 1, 'seed 数组长度不应变化');
      assertEqual(seed.notes[0]?.title, 'seed', 'seed 行对象不应被修改');
    },
  },
];

/**
 * Run the same Storage Port conformance suite against any adapter implementation.
 * Pure orchestration: filesystem and cleanup are supplied by the caller through `environment`.
 */
export function runStoragePortConformance(adapter: string, environment: ConformanceEnvironment): ConformanceReport {
  const checks: ConformanceCheckResult[] = [];
  for (const definition of CHECKS) {
    const dir = environment.makeTempDir(definition.id);
    try {
      const context: CheckContext = {
        dir,
        makeStore: (options = {}) => environment.createStore({ dir, ...options }),
      };
      definition.run(context);
      checks.push({ id: definition.id, title: definition.title, ok: true });
    } catch (error) {
      checks.push({ id: definition.id, title: definition.title, ok: false, message: describe(error) });
    } finally {
      try {
        environment.removeTempDir(dir);
      } catch {
        // Cleanup failure must not mask the check result.
      }
    }
  }
  const failed = checks.filter((check) => !check.ok).length;
  const passed = checks.length - failed;
  return {
    schema: STORAGE_PORT_CONFORMANCE_SCHEMA,
    suiteVersion: STORAGE_PORT_CONFORMANCE_VERSION,
    adapter,
    ok: failed === 0,
    total: checks.length,
    passed,
    failed,
    checks,
  };
}
