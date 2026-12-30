/**
 * 以「本次计算实际读到的文件/目录」为依赖的进程内结果记忆。
 * 缓存两类派生结果：一是仓库静态资产投影（组件清单、故事、令牌、契约等），
 * 二是统一应用的工作区视图（项目、Studio 草稿与 git 边界探测结果）。
 * 命中判定分两条路径：静置路径只看 stat 签名（mtime/ctime/size/ino）不重读内容；
 * 最近 16ms 内变动的路径处于文件系统粗时钟（如 1ms/10ms 一跳）竞争窗口内，同一跳内等长改写可能签名不变，
 * 需额外比对内容摘要以保证「改完即生效」且不牺牲未改路径的命中复用。
 */
import fs from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';

type DepKind = 'text' | 'dir' | 'path';
interface Dep { file: string; kind: DepKind; sig: string; ctimeMs: number; digest: string }
type Deps = ReadonlyArray<Dep>;
interface MemoEntry { value: unknown; deps: Deps }

const store = new Map<string, MemoEntry>();
/** 容量需覆盖「上下文各子派生 + 多路由/多布局文档与导航片段」并存，避免路由间来回访问挤爆大派生表造成反复重算。 */
const MAX_ENTRIES = 256;
/** 大于常见内核粗时钟节拍（HZ=100 为 10ms、HZ=250 为 4ms），同时覆盖 mtime 未来漂移。 */
const RACY_WINDOW_MS = 16;
const recorders: Dep[][] = [];
/** 异步计算期间收集依赖；每次计算独立一袋，避免并发请求互相串依赖。 */
const asyncDeps = new AsyncLocalStorage<Dep[]>();
/** 同键在途异步计算（Single-flight）：并发请求共享一次底层求值，各自再把依赖传播给外层父缓存。 */
const inflight = new Map<string, Promise<{ value: unknown; deps: Deps }>>();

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

/** FNV-1a 64 位（两段 32 位乘法）非加密快摘要，用于窗口内内容等价判定。 */
function contentHash(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ((code << 5) | (i & 31)), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(36)}:${h2.toString(36)}:${text.length}`;
}

function dirListing(entries: fs.Dirent[]): string {
  return entries.map((entry) => `${entry.name}${entry.isDirectory() ? '/' : ''}`).sort().join('\0');
}

function statInfo(file: string): { sig: string; ctimeMs: number } | null {
  try {
    const stat = fs.statSync(file, { bigint: true });
    return {
      sig: `${stat.mtimeNs}:${stat.ctimeNs}:${stat.size}:${stat.ino}`,
      ctimeMs: Number(stat.ctimeNs) / 1_000_000,
    };
  } catch {
    return null;
  }
}

/** 读取文本并登记依赖（签名与摘要在读取后一并拍下）；读失败由调用方照常捕获。 */
export function trackReadText(file: string): string {
  const text = fs.readFileSync(file, 'utf8');
  const info = statInfo(file);
  pushDep({ file, kind: 'text', sig: info?.sig ?? 'missing', ctimeMs: info?.ctimeMs ?? 0, digest: contentHash(text) });
  return text;
}

/** 读取目录项并登记依赖；目录新增/删除文件即因签名或目录项清单变化而重算。 */
export function trackReadDir(dir: string): fs.Dirent[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const info = statInfo(dir);
  pushDep({ file: dir, kind: 'dir', sig: info?.sig ?? 'missing', ctimeMs: info?.ctimeMs ?? 0, digest: contentHash(dirListing(entries)) });
  return entries;
}

/** 只登记路径依赖、不读取内容：用于由外部读取器读取、但结果依赖其存在性与签名的路径。 */
export function trackPath(file: string): void {
  const info = statInfo(file);
  pushDep({ file, kind: 'path', sig: info?.sig ?? 'missing', ctimeMs: info?.ctimeMs ?? 0, digest: '' });
}

function isFreshDep(dep: Dep, nowMs: number): boolean {
  const current = statInfo(dep.file);
  const sig = current?.sig ?? 'missing';
  if (sig !== dep.sig) return false;
  if (dep.kind === 'path' || nowMs - dep.ctimeMs >= RACY_WINDOW_MS) return true;
  try {
    const live = dep.kind === 'text'
      ? contentHash(fs.readFileSync(dep.file, 'utf8'))
      : contentHash(dirListing(fs.readdirSync(dep.file, { withFileTypes: true })));
    return live === dep.digest;
  } catch {
    return false;
  }
}

function fresh(hit: MemoEntry): boolean {
  const nowMs = Date.now();
  return hit.deps.every((dep) => isFreshDep(dep, nowMs));
}

function dedupDeps(deps: readonly Dep[]): Deps | null {
  const seen = new Map<string, Dep>();
  for (const dep of deps) {
    const previous = seen.get(dep.file);
    if (previous !== undefined) {
      if (previous.sig !== dep.sig) return null;
      // 同一路径既有 trackPath 又有 trackReadText/Dir 时，保留带内容摘要的强依赖，避免弱签名覆盖强校验。
      if (previous.kind !== 'path' && dep.kind === 'path') continue;
    }
    seen.set(dep.file, dep);
  }
  return [...seen.values()];
}

function put(key: string, value: unknown, normalized: Deps): void {
  for (const dep of normalized) {
    const current = statInfo(dep.file);
    if ((current?.sig ?? 'missing') !== dep.sig) return;
  }
  store.delete(key);
  store.set(key, { value, deps: normalized });
  if (store.size > MAX_ENTRIES) store.delete(store.keys().next().value as string);
}

/** 命中（依赖签名未变且竞争窗口内内容摘要一致）直接返回上次结果；否则重算并重建依赖清单。 */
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

/**
 * 异步版：计算期间经 trackReadText / trackReadDir / trackPath 登记的依赖各自归属本次计算；
 * 同键并发在途时合并为一次计算（Single-flight），全部失败不缓存。
 */
export async function memoizedAsync<T>(key: string, compute: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit !== undefined && fresh(hit)) {
    propagateToParent(hit.deps);
    store.delete(key);
    store.set(key, hit);
    return hit.value as T;
  }
  let pending = inflight.get(key);
  if (pending === undefined) {
    pending = (async (): Promise<{ value: unknown; deps: Deps }> => {
      const deps: Dep[] = [];
      const value = await asyncDeps.run(deps, compute);
      const normalized = dedupDeps(deps);
      const finalDeps = normalized ?? deps;
      if (normalized !== null) put(key, value, normalized);
      return { value, deps: finalDeps };
    })().finally(() => { inflight.delete(key); });
    inflight.set(key, pending);
  }
  const settled = await pending;
  propagateToParent(settled.deps);
  return settled.value as T;
}
