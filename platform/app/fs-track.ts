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
/** 容量需覆盖「上下文各子派生 + 多路由/多布局文档与导航片段」并存，避免路由间来回访问挤爆大派生表造成反复重算。 */
const MAX_ENTRIES = 256;
const recorders: Dep[][] = [];
/** 异步计算期间收集依赖；每次计算独立一袋，避免并发请求互相串依赖。 */
const asyncDeps = new AsyncLocalStorage<Dep[]>();

function pushDep(dep: Dep): void {
  // 同步 memo 在最内层优先记账，异步袋只在不在任何同步 memo 内时接收；
  // 内层 memo 结束时再把去重后的依赖上抛给直接父层，保证每一层自己的 deps 都是完整闭集。
  const syncTop = recorders[recorders.length - 1];
  if (syncTop !== undefined) { syncTop.push(dep); return; }
  const asyncTop = asyncDeps.getStore();
  if (asyncTop !== undefined) asyncTop.push(dep);
}

function propagateToParent(deps: Deps): void {
  const syncParent = recorders[recorders.length - 1];
  if (syncParent !== undefined) { for (const dep of deps) syncParent.push(dep); return; }
  const asyncParent = asyncDeps.getStore();
  if (asyncParent !== undefined) { for (const dep of deps) asyncParent.push(dep); }
}

function record(file: string): void {
  // 签名必须在读取/登记当下拍下：若计算期间文件又变了，写入缓存前会发现签名不一致而不缓存，
  // 避免把“按旧内容算出的结果”配上“新签名”永久钉在缓存里。
  pushDep([file, signatureOf(file)]);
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
    const stat = fs.statSync(file);
    return `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}:${stat.ino}`;
  } catch {
    return 'missing';
  }
}

function fresh(hit: MemoEntry): boolean {
  return (hit.deps as Deps).every(([file, signature]) => signatureOf(file) === signature);
}

function dedupDeps(deps: readonly Dep[]): Deps | null {
  const seen = new Map<string, string>();
  for (const [file, signature] of deps) {
    const previous = seen.get(file);
    if (previous !== undefined && previous !== signature) return null;
    seen.set(file, signature);
  }
  return [...seen].map(([file, signature]) => [file, signature] as const);
}

function put(key: string, value: unknown, normalized: Deps): void {
  for (const [file, signature] of normalized) {
    if (signatureOf(file) !== signature) return;
  }
  store.delete(key);
  store.set(key, { value, deps: normalized });
  if (store.size > MAX_ENTRIES) store.delete(store.keys().next().value as string);
}

/** 命中（所有已登记路径签名未变）直接返回上次结果；否则重算并重建依赖清单。 */
export function memoized<T>(key: string, compute: () => T): T {
  const hit = store.get(key);
  if (hit !== undefined && fresh(hit)) {
    propagateToParent(hit.deps);
    store.delete(key);
    store.set(key, hit);
    return hit.value as T;
  }
  const recorder: Dep[] = [];
  recorders.push(recorder);
  let value: T;
  try {
    value = compute();
  } finally {
    recorders.pop();
  }
  const normalized = dedupDeps(recorder);
  if (normalized !== null) put(key, value, normalized);
  // 无论本层是否落库（例如计算中途文件变动未落库），都把读过的依赖如实交给父层判定。
  propagateToParent(normalized ?? recorder);
  return value;
}

/** 异步版：计算期间经 trackReadText / trackReadDir / trackPath 登记的依赖各自归属本次计算；失败不缓存。 */
export async function memoizedAsync<T>(key: string, compute: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit !== undefined && fresh(hit)) {
    propagateToParent(hit.deps);
    store.delete(key);
    store.set(key, hit);
    return hit.value as T;
  }
  const deps: Dep[] = [];
  const value = await asyncDeps.run(deps, compute);
  const normalized = dedupDeps(deps);
  if (normalized !== null) put(key, value, normalized);
  propagateToParent(normalized ?? deps);
  return value;
}
