/**
 * 平台依赖目录与锁文件（ADR-20261230 D6、ADR-0079）。
 *
 * 平台依赖在项目里占一个独立目录 `deps/`（`.kaiwu/` 已被工作区本地状态占用，不复用这个叫法），与项目自身依赖分开，按层落盘：
 *   deps/app-runtime/<version>/     宿主、渲染层、布局与外观、状态声明
 *   deps/contracts/<name>/<version>/ 公开契约与类型（按契约名分目录，多契约同版本互不覆盖）
 *   deps/assets/<asset-id>/<version>/  外壳、组件、主题、令牌、图标
 *   deps/adapters/<asset-id>/<version>/ 部署适配器（如 deploy-adapter-cloudflare），一家一套
 *   deps/tooling/<name>/<version>/     随项目走的平台工具（门禁、控制面），产品里不留源码副本
 *
 * 模板用 `kaiwu.platform-deps.json` 声明要哪几类依赖（名称 + 类别），
 * 落到什么写在 `kaiwu.deps.lock.json`（具体版本 + 落盘路径 + 逐文件摘要）。
 * 锁文件是唯一事实源：换分发渠道只换来源目录，落盘路径与摘要不变，产品代码不用改。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const DEPENDENCY_ROOT = 'deps';
export const LOCK_FILE = 'kaiwu.deps.lock.json';
export const LOCK_SCHEMA = 'kaiwu.platform-deps/1';

export type DependencyKind = 'app-runtime' | 'contracts' | 'assets' | 'adapters' | 'tooling';

export const DEPENDENCY_KINDS: readonly DependencyKind[] = ['app-runtime', 'contracts', 'assets', 'adapters', 'tooling'];

export interface LockedFile {
  readonly path: string;
  readonly sha256: string;
  readonly bytes: number;
}

export interface LockedDependency {
  readonly name: string;
  readonly kind: DependencyKind;
  readonly version: string;
  /** 项目内相对路径，始终用 `/` 分隔。 */
  readonly path: string;
  readonly files: readonly LockedFile[];
}

export interface PlatformDepsLock {
  readonly schema: typeof LOCK_SCHEMA;
  readonly root: string;
  readonly dependencies: readonly LockedDependency[];
}

export interface InstallInput {
  readonly projectDir: string;
  readonly name: string;
  readonly kind: DependencyKind;
  /** 已解析的具体版本（声明里的范围在这一步收敛）。 */
  readonly version: string;
  /** 来源目录：分发渠道的产物（运行时打包目录、资产包目录等）。 */
  readonly sourceDir: string;
}

/** 依赖在项目里的固定位置：只由「类别 + 名称 + 版本」决定，与分发渠道无关。 */
export function dependencyPath(kind: DependencyKind, name: string, version: string): string {
  switch (kind) {
    case 'app-runtime':
      return `${DEPENDENCY_ROOT}/app-runtime/${version}`;
    case 'contracts':
      return `${DEPENDENCY_ROOT}/contracts/${name}/${version}`;
    case 'assets':
      return `${DEPENDENCY_ROOT}/assets/${name}/${version}`;
    case 'adapters':
      return `${DEPENDENCY_ROOT}/adapters/${name}/${version}`;
    case 'tooling':
      return `${DEPENDENCY_ROOT}/tooling/${name}/${version}`;
    default: {
      const never: never = kind;
      throw new Error('未知依赖类别：' + String(never));
    }
  }
}

export function lockPath(projectDir: string): string {
  return path.join(projectDir, LOCK_FILE);
}

export function readLock(projectDir: string): PlatformDepsLock {
  const file = lockPath(projectDir);
  if (!fs.existsSync(file)) return { schema: LOCK_SCHEMA, root: DEPENDENCY_ROOT, dependencies: [] };
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as PlatformDepsLock;
  if (parsed.schema !== LOCK_SCHEMA) throw new Error(`锁文件 schema 必须是 ${LOCK_SCHEMA}：${file}`);
  return { schema: LOCK_SCHEMA, root: parsed.root ?? DEPENDENCY_ROOT, dependencies: parsed.dependencies ?? [] };
}

function writeLock(projectDir: string, lock: PlatformDepsLock): void {
  fs.writeFileSync(lockPath(projectDir), JSON.stringify(lock, null, 2) + '\n');
}

function walkFiles(root: string, relative = ''): string[] {
  const absolute = path.join(root, relative || '.');
  const out: string[] = [];
  for (const name of fs.readdirSync(absolute).sort()) {
    const child = relative === '' ? name : `${relative}/${name}`;
    const stat = fs.statSync(path.join(root, child));
    if (stat.isDirectory()) out.push(...walkFiles(root, child));
    else if (stat.isFile()) out.push(child);
  }
  return out;
}

function sha256(file: string): string {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

/** 计算镜像文件到目标模块的相对导入说明符（镜像位于子目录时自动补 `../`，始终带 `./`/`../` 前缀）。 */
function relativeModulePath(fromFile: string, toFile: string): string {
  const rel = path.relative(path.dirname(fromFile), toFile).split(path.sep).join('/');
  return rel.startsWith('.') ? rel : `./${rel}`;
}

/** 把一个来源目录装成平台依赖：落到 `deps/` 固定位置，并写进锁文件。 */
export function installDependency(input: InstallInput): LockedDependency {
  const projectDir = path.resolve(input.projectDir);
  const source = path.resolve(input.sourceDir);
  if (!fs.existsSync(source)) throw new Error('依赖来源不存在：' + source);
  if (path.resolve(source) === projectDir || projectDir.startsWith(source + path.sep)) {
    throw new Error('依赖来源不能是项目自身或其祖先目录：' + source);
  }
  const relative = dependencyPath(input.kind, input.name, input.version);
  const target = path.join(projectDir, relative);
  if (input.kind === 'contracts') {
    // 契约稳定入口镜像放在版本目录同级，重装同名契约时先清旧镜像与旧版本目录，避免残留。
    fs.rmSync(path.dirname(target), { recursive: true, force: true });
  }
  fs.rmSync(target, { recursive: true, force: true });
  const files: LockedFile[] = [];
  for (const file of walkFiles(source)) {
    const from = path.join(source, file);
    const to = path.join(target, file);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    files.push({ path: file, sha256: sha256(to), bytes: fs.statSync(to).size });
  }
  // 运行时包按自身 exports 生成稳定入口镜像：产品引用 `deps/app-runtime/entry/<name>`，升级不改产品代码。
  if (input.kind === 'app-runtime') {
    const pkgFile = path.join(target, 'package.json');
    if (fs.existsSync(pkgFile)) {
      const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8')) as { exports?: Record<string, string> };
      const mirror = path.join(projectDir, DEPENDENCY_ROOT, 'app-runtime', 'entry');
      fs.mkdirSync(mirror, { recursive: true });
      for (const [specifier, relative] of Object.entries(pkg.exports ?? {})) {
        if (specifier === './*' || specifier === './runtime.json' || !relative.endsWith('.ts')) continue;
        const name = specifier.replace(/^\.\//, '');
        const file = path.join(mirror, `${name}.ts`);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, `export * from '${relativeModulePath(file, path.join(target, relative))}';\n`);
      }
    }
  }
  // 资产依赖生成两个稳定入口：entry.json 解析版本，index.ts 指向当前版本的公开入口。
  if (input.kind === 'assets') {
    const assetRoot = path.join(projectDir, DEPENDENCY_ROOT, 'assets', input.name);
    fs.mkdirSync(assetRoot, { recursive: true });
    fs.writeFileSync(
      path.join(assetRoot, 'entry.json'),
      JSON.stringify({ schema: 'kaiwu.asset-entry/1', name: input.name, version: input.version }, null, 2) + '\n',
    );
    if (files.some((file) => file.path === 'index.ts')) {
      fs.writeFileSync(path.join(assetRoot, 'index.ts'), `export * from './${input.version}/index.ts';\n`);
    }
  }
  // 契约按 src/ 下的子路径生成稳定入口镜像：产品用 `#kaiwu/<name>` 与 `#kaiwu/<name>/<subpath>` 消费，
  // 升级契约版本只换镜像指向，不改适配器与契约消费方代码。
  if (input.kind === 'contracts') {
    const contractRoot = path.join(projectDir, DEPENDENCY_ROOT, 'contracts', input.name);
    const srcDir = path.join(target, 'src');
    fs.mkdirSync(contractRoot, { recursive: true });
    fs.writeFileSync(
      path.join(contractRoot, 'entry.json'),
      JSON.stringify({ schema: 'kaiwu.contract-entry/1', name: input.name, version: input.version }, null, 2) + '\n',
    );
    if (fs.existsSync(srcDir) && fs.statSync(srcDir).isDirectory()) {
      for (const rel of walkFiles(srcDir)) {
        if (!rel.endsWith('.ts')) continue;
        const mirrorFile = path.join(contractRoot, rel);
        fs.mkdirSync(path.dirname(mirrorFile), { recursive: true });
        fs.writeFileSync(mirrorFile, `export * from '${relativeModulePath(mirrorFile, path.join(srcDir, rel))}';\n`);
      }
    }
  }
  const entry: LockedDependency = { name: input.name, kind: input.kind, version: input.version, path: relative, files };
  const lock = readLock(projectDir);
  const kept = lock.dependencies.filter((dep) => !(dep.name === entry.name && dep.kind === entry.kind));
  writeLock(projectDir, { schema: LOCK_SCHEMA, root: DEPENDENCY_ROOT, dependencies: [...kept, entry] });
  return entry;
}

/** 扫描源码里以 `#kaiwu/` 开头的平台入口说明符（含 `export ... from` 与动态 import）。 */
export function listKaiwuSpecifiers(source: string): string[] {
  const out: string[] = [];
  for (const match of source.matchAll(/(?:from|import)\s*\(?\s*['"](#kaiwu\/[a-z0-9-]+(?:\/[a-z0-9._/-]+)?)['"]/g)) {
    out.push(match[1] as string);
  }
  return out;
}

/** 判断 `#kaiwu/...` 说明符是否已被 imports 的精确键或通配键（`*`）覆盖。 */
export function specifierCoveredByImports(specifier: string, imports: Record<string, string>): boolean {
  if (specifier in imports) return true;
  return Object.keys(imports).some((key) => {
    const star = key.indexOf('*');
    if (star === -1) return false;
    return specifier.startsWith(key.slice(0, star)) && specifier.endsWith(key.slice(star + 1));
  });
}

/**
 * 按契约源码里实际的 `#kaiwu/<name>` 引用计算契约传递依赖闭包，返回拓扑序（先依赖后本体）。
 * resolveSource(name) 返回契约包源目录（需含 src/ 子目录）；解析不到的 `#kaiwu/...`（如前端资产）不视为契约依赖，
 * 交由生成期的 imports 覆盖检查兜底。`shared` 这类无 manifest 的基础契约同样按源码引用自动纳入闭包。
 */
export function collectContractClosure(
  initialNames: readonly string[],
  resolveSource: (name: string) => string | undefined,
): string[] {
  const ordered: string[] = [];
  const visited = new Set<string>();
  const visit = (name: string): void => {
    if (visited.has(name)) return;
    visited.add(name);
    const sourceDir = resolveSource(name);
    if (sourceDir) {
      const srcDir = path.join(sourceDir, 'src');
      if (fs.existsSync(srcDir) && fs.statSync(srcDir).isDirectory()) {
        for (const file of walkFiles(srcDir)) {
          if (!file.endsWith('.ts')) continue;
          const code = fs.readFileSync(path.join(srcDir, file), 'utf8');
          for (const specifier of listKaiwuSpecifiers(code)) {
            const depName = specifier.slice('#kaiwu/'.length).split('/')[0] as string;
            if (depName === name || visited.has(depName)) continue;
            const depSource = resolveSource(depName);
            if (depSource && fs.existsSync(path.join(depSource, 'src'))) visit(depName);
          }
        }
      }
    }
    ordered.push(name);
  };
  for (const name of initialNames) visit(name);
  return ordered;
}

/** 校验落盘与锁文件一致：缺件、摘要不符、夹带多余文件都会说出来。 */
export function verifyDependencies(projectDir: string): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  const lock = readLock(projectDir);
  for (const dep of lock.dependencies) {
    const root = path.join(projectDir, dep.path);
    if (!fs.existsSync(root)) {
      problems.push(`缺少依赖目录：${dep.path}`);
      continue;
    }
    const expected = new Set<string>();
    for (const file of dep.files) {
      expected.add(file.path);
      const target = path.join(root, file.path);
      if (!fs.existsSync(target)) {
        problems.push(`缺文件：${dep.path}/${file.path}`);
        continue;
      }
      if (sha256(target) !== file.sha256) problems.push(`摘要不一致：${dep.path}/${file.path}`);
    }
    for (const file of walkFiles(root)) {
      if (!expected.has(file)) problems.push(`多出文件：${dep.path}/${file}`);
    }
  }
  return { ok: problems.length === 0, problems };
}

export function listDependencies(projectDir: string): Array<Omit<LockedDependency, 'files'> & { files: number; bytes: number }> {
  return readLock(projectDir).dependencies.map((dep) => ({
    name: dep.name,
    kind: dep.kind,
    version: dep.version,
    path: dep.path,
    files: dep.files.length,
    bytes: dep.files.reduce((sum, file) => sum + file.bytes, 0),
  }));
}

function parseArgs(argv: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i] as string;
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = 'true';
    else {
      out[key] = next;
      i += 1;
    }
  }
  return out;
}

export function main(argv: readonly string[]): number {
  const [command, ...rest] = argv;
  const options = parseArgs(rest);
  const projectDir = options.project;
  if (!projectDir) {
    console.error('缺少 --project <项目目录>');
    return 2;
  }
  if (command === 'install') {
    const { name, kind, version, source } = options;
    if (!name || !kind || !version || !source) {
      console.error('install 需要 --name --kind --version --source');
      return 2;
    }
    if (!DEPENDENCY_KINDS.includes(kind as DependencyKind)) {
      console.error(`--kind 必须是 ${DEPENDENCY_KINDS.join(' / ')}`);
      return 2;
    }
    const entry = installDependency({ projectDir, name, kind: kind as DependencyKind, version, sourceDir: source });
    console.log(JSON.stringify({ ok: true, dependency: { ...entry, files: entry.files.length } }));
    return 0;
  }
  if (command === 'verify') {
    const result = verifyDependencies(projectDir);
    console.log(JSON.stringify(result, null, 2));
    return result.ok ? 0 : 1;
  }
  if (command === 'list') {
    console.log(JSON.stringify({ ok: true, dependencies: listDependencies(projectDir) }, null, 2));
    return 0;
  }
  console.error('用法：platform-deps <install|verify|list> --project <项目目录>');
  return 2;
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exit(main(process.argv.slice(2)));
  } catch (error) {
    process.stderr.write('[platform-deps] ' + (error instanceof Error ? error.message : String(error)) + '\n');
    process.exit(1);
  }
}
