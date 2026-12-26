/** 本地 JSON 文件持久化：原子写 + 同文件串行锁。 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const locks = new Map<string, Promise<unknown>>();

function withLock<T>(file: string, run: () => Promise<T>): Promise<T> {
  const prev = locks.get(file) ?? Promise.resolve();
  const current = prev.then(run, run);
  locks.set(file, current.then(() => undefined, () => undefined));
  return current;
}

export function createStore(dataFile: string) {
  return {
    kind: 'file',
    dataFile,
    read(): Promise<Record<string, unknown> | null> {
      return withLock(dataFile, async () => {
        if (!existsSync(dataFile)) return null;
        try { return JSON.parse(await readFile(dataFile, 'utf8')); } catch { return null; }
      });
    },
    write(snapshot: unknown): Promise<void> {
      return withLock(dataFile, async () => {
        await mkdir(dirname(dataFile), { recursive: true });
        const tmp = `${dataFile}.${process.pid}.tmp`;
        await writeFile(tmp, `${JSON.stringify(snapshot)}\n`, 'utf8');
        await rename(tmp, dataFile);
      });
    },
  };
}
