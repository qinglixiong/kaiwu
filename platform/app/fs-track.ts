/**
 * 以「本次计算实际读到的文件/目录签名」作为失效条件的进程内结果记忆。
 * 缓存两类派生结果：一是仓库静态资产投影（组件清单、故事、令牌、契约等），
 * 二是统一应用的工作区视图（项目、Studio 草稿与 git 边界探测结果）。
 * 改文件、增删目录或新增/移除 .git 即因 mtime/size/ino/存在性变化而重算；
 * 计算结果依赖的所有路径在一次计算中记录，校验时只看 stat，不重新读盘或解析。
 */
import fs from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';

type Dep = readonly [string, string];
type Deps = ReadonlyArray<Dep>;
interface MemoEntry { value: unknown; deps: Deps }

const store = new Map<string, MemoEntry>();
const MAX_ENTRIES = 32;
const recorders: Dep[][] = [];
/** 异步计算期间收集依赖；每次计算独立一袋，避免并发请求互相串依赖。 */
const asyncDeps = new AsyncLocalStorage<Dep[]>();

function record(file: string): void {
  // 签名必须在读取/登记当下拍下：若计算期间文件又变了，写入缓存前会发现签名不一致而不缓存，
  // 避免把“按旧内容算出的结果”配上“新签名”永久钉在缓存里。
  const dep: Dep = [file, signatureOf(file)];
  const current = asyncDeps.getStore();
  if (current !== undefined) { current.push(dep); return; }
  for (const list of recorders) list.push(dep);
}

/** 读取文本并登记依赖；读失败由调用方照常捕获。 */
export function trackReadText(file: string): string {
  record(file);
  return fs.readFileSync(file, 'utf8');
}

/** 读取目录项并登记依赖；目录新增/删除文件会改变目录 mtime，从而触发重算。 */
export function trackReadDir(dir: string): fs.Dirent[] {
  record(dir);
  return fs.readdirSync(dir, { withFileTypes: true });
}

/** 只登记路径依赖、不读取内容：用于由外部读取器读取、但结果依赖其存在性与签名的路径。 */
export function trackPath(file: string): void {
  record(file);
}

function signatureOf(file: string): string {
  try {
    const stat = fs.statSync(file, { bigint: true });
    return `${stat.mtimeNs}:${stat.ctimeNs}:${stat.size}:${stat.ino}`;
  } catch {
    return 'missing';
  }
}

function fresh(hit: MemoEntry): boolean {
  return (hit.deps as Deps).every(([file, signature]) => signatureOf(file) === signature);
}

function put(key: string, value: unknown, deps: readonly Dep[]): void {
  const seen = new Map<string, string>();
  for (const [file, signature] of deps) {
    const previous = seen.get(file);
    if (previous !== undefined && previous !== signature) return;
    seen.set(file, signature);
  }
  for (const [file, signature] of seen) {
    if (signatureOf(file) !== signature) return;
  }
  store.delete(key);
  store.set(key, { value, deps: [...seen].map(([file, signature]) => [file, signature] as const) });
  if (store.size > MAX_ENTRIES) store.delete(store.keys().next().value as string);
}

/** 命中（所有已登记路径签名未变）直接返回上次结果；否则重算并重建依赖清单。 */
export function memoized<T>(key: string, compute: () => T): T {
  const hit = store.get(key);
  if (hit !== undefined && fresh(hit)) {
    store.delete(key);
    store.set(key, hit);
    return hit.value as T;
  }
  const recorder: Dep[] = [];
  recorders.push(recorder);
  try {
    const value = compute();
    put(key, value, recorder);
    return value;
  } finally {
    recorders.pop();
  }
}

/** 异步版：计算期间经 trackReadText / trackReadDir / trackPath 登记的依赖各自归属本次计算；失败不缓存。 */
export async function memoizedAsync<T>(key: string, compute: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit !== undefined && fresh(hit)) {
    store.delete(key);
    store.set(key, hit);
    return hit.value as T;
  }
  const deps: Dep[] = [];
  const value = await asyncDeps.run(deps, compute);
  put(key, value, deps);
  return value;
}
