/** 本地 JSON 文件持久化：原子写 + 串行锁，承载 admin-scaffold 全部领域状态快照。 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const locks = new Map();

function withLock(file, run) {
  const prev = locks.get(file) ?? Promise.resolve();
  const current = prev.then(run, run);
  locks.set(file, current.then(() => undefined, () => undefined));
  return current;
}

export function createStore(dataFile) {
  return {
    kind: 'file',
    dataFile,
    read() {
      return withLock(dataFile, async () => {
        if (!existsSync(dataFile)) return null;
        try { return JSON.parse(await readFile(dataFile, 'utf8')); } catch { return null; }
      });
    },
    write(snapshot) {
      return withLock(dataFile, async () => {
        await mkdir(dirname(dataFile), { recursive: true });
        const tmp = `${dataFile}.${process.pid}.tmp`;
        await writeFile(tmp, `${JSON.stringify(snapshot)}\n`, 'utf8');
        await rename(tmp, dataFile);
      });
    },
  };
}
