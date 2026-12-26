/** 本地 JSON 文件持久化（验收台阅读笔记）：原子写 + 串行锁。 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Notes } from '../contracts/types.d.ts';

const locks = new Map<string, Promise<unknown>>();

function withLock<T>(file: string, run: () => T | Promise<T>): Promise<T> {
  const prev = locks.get(file) ?? Promise.resolve();
  const current = prev.then(run, run);
  locks.set(file, current.then(() => undefined, () => undefined));
  return current;
}

export function createNotesStore(file: string) {
  return {
    read(): Promise<Notes> {
      return withLock(file, async () => {
        if (!existsSync(file)) return {};
        try { return JSON.parse(await readFile(file, 'utf8')) as Notes; } catch { return {}; }
      });
    },
    write(notes: Notes): Promise<void> {
      return withLock(file, async () => {
        await mkdir(dirname(file), { recursive: true });
        const tmp = `${file}.${process.pid}.tmp`;
        await writeFile(tmp, `${JSON.stringify(notes, null, 2)}\n`, 'utf8');
        await rename(tmp, file);
      });
    },
  };
}
