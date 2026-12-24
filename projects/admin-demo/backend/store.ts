/** 本地 JSON 文件持久化：原子写 + 同文件串行锁，零外部依赖。 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { StoredUser } from '../contracts/types.d.ts';
import type { Store } from './types.d.ts';

interface PersistedState {
  users: StoredUser[];
  seq: number;
}

const locks = new Map<string, Promise<void>>();

function withLock<T>(file: string, run: () => Promise<T>): Promise<T> {
  const prev = locks.get(file) ?? Promise.resolve();
  const current = prev.then(run, run);
  locks.set(file, current.then(() => undefined, () => undefined));
  return current;
}

async function readState(file: string): Promise<PersistedState | null> {
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8')) as Partial<PersistedState>;
    return { users: Array.isArray(parsed.users) ? structuredClone(parsed.users) : [], seq: Number(parsed.seq) || 0 };
  } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return null;
    throw error;
  }
}

async function writeState(file: string, state: PersistedState): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  await rename(tmp, file);
}

export function createStore(dataFile: string): Store {
  const store: Store = {
    users: [],
    seq: 0,
    kind: 'file',
    dataFile,
    async init(seedUsers: StoredUser[]): Promise<void> {
      const loaded = await withLock(dataFile, async () => {
        const existing = await readState(dataFile);
        if (existing) return existing;
        const seed = { users: structuredClone(seedUsers), seq: seedUsers.length };
        await writeState(dataFile, seed);
        return seed;
      });
      store.users = loaded.users;
      store.seq = loaded.seq;
    },
    async load(): Promise<{ users: StoredUser[]; seq: number }> {
      const loaded = await withLock(dataFile, async () => (await readState(dataFile)) ?? { users: [], seq: 0 });
      store.users = loaded.users;
      store.seq = loaded.seq;
      return loaded;
    },
    save(): Promise<void> {
      const snapshot: PersistedState = { users: structuredClone(store.users), seq: store.seq };
      return withLock(dataFile, () => writeState(dataFile, snapshot));
    },
  };
  return store;
}
