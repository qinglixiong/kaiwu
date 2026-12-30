/**
 * 受控骨架渲染器纯函数表：按 TargetConfig 解析结果渲染 `.kaiwu/generated/` 下的受控 `.ts` 文件。
 * 零 node:* / 框架依赖；只产字符串，不写盘，不读取外部状态。
 *
 * 执行阶段分层（不把构建/部署/服务端进程/浏览器自动挂载塞进同一个入口）：
 * - `target.ts`：配置事实、选中实现与接线能力声明（纯数据）；
 * - `view.ts` + `entry.ts`：框架视图与页面/文档渲染运行时（浏览器/Node 通用，无 node:*）；
 * - `storage.ts`：运行时存储工厂（统一 `createStore` 契约，无 id→导出名硬编码映射）；
 * - `client.ts`：浏览器客户端挂载（调用真实 React/Vue `mountKaiwuApp` / `mountVueApp`）；
 * - `server.ts`：服务端 Node HTTP Host 进程入口（不在 import 时自动监听）；
 * - `build.ts`：构建期工具（esbuild 打包 / Node TS 类型剥离编译 / 静态页面导出）；
 * - `deploy.ts`：部署期计划与宿主注入式执行（不自动部署、不含凭据）。
 *
 * 模块说明符默认指向项目内 `deps/app-runtime/entry/` 版本无关稳定锚点；调用方显式传
 * `moduleSpecifiers`（不含锚点字段）时回退到 `repoRoot + entrypoint`（纯规划测试用）。
 */
import type { ModelRealizationEntry, TargetConfig } from '../../../public/contracts/model-system/src/index.ts';
import { resolveTargetBindings } from './bindings.ts';

export const CONTROLLED_FILE_MARKER = '// @kaiwu-model-controlled';

export interface SkeletonModuleSpecifiers {
  /** 平台渲染器登记入口（含 `appRendererFor`）的可解析模块说明符。 */
  readonly renderers: string;
  /** 平台渲染形态登记入口（含 `RENDER_MODES`）的可解析模块说明符。 */
  readonly renderModes: string;
  /** 兼容回退基准目录（仅当未提供下方 deps 锚点字段时用于拼 `entrypoint`）。 */
  readonly repoRoot: string;
  /** deps 锚点目录：`deps/app-runtime/entry/storage`（内含 `<id>.ts`）。 */
  readonly storageDir?: string;
  /** deps 锚点文件：`deps/app-runtime/entry/storage-port.ts`。 */
  readonly storagePort?: string;
  /** deps 锚点文件：`deps/app-runtime/entry/shell.ts`（含 `resolveShellAdapter`）。 */
  readonly shellRegistry?: string;
  /** deps 锚点目录：`deps/app-runtime/entry/client`。 */
  readonly clientDir?: string;
  /** deps 锚点目录：`deps/app-runtime/entry/host`。 */
  readonly hostDir?: string;
  /** deps 锚点目录：`deps/app-runtime/entry/deploy`。 */
  readonly deployDir?: string;
  /** deps 锚点目录：`deps/app-runtime/entry/build`。 */
  readonly buildDir?: string;
}

export interface SkeletonRenderContext {
  readonly config: TargetConfig;
  readonly selected: Readonly<Record<string, ModelRealizationEntry>>;
  readonly imports: SkeletonModuleSpecifiers;
}

export type SkeletonRenderer = (context: SkeletonRenderContext) => string;

function posixJoin(base: string, rel: string): string {
  const cleanBase = base.replace(/\\/g, '/').replace(/\/+$/, '');
  const cleanRel = rel.replace(/\\/g, '/').replace(/^\/+/, '');
  return `${cleanBase}/${cleanRel}`;
}

function slotModuleSpec(imports: SkeletonModuleSpecifiers, slotDir: keyof SkeletonModuleSpecifiers, id: string, entry: ModelRealizationEntry): string {
  const dir = imports[slotDir];
  if (typeof dir === 'string' && dir.length > 0) return posixJoin(dir, `${id}.ts`);
  return posixJoin(imports.repoRoot, entry.entrypoint);
}

function header(): string {
  return `${CONTROLLED_FILE_MARKER}\n`;
}

function extensionString(config: TargetConfig, key: string): string | undefined {
  const ext = config.extensions;
  if (!ext) return undefined;
  const value = ext[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function renderTarget(context: SkeletonRenderContext): string {
  const { config, selected } = context;
  const summary: Record<string, unknown> = {};
  for (const [slot, entry] of Object.entries(selected).sort(([a], [b]) => a.localeCompare(b))) {
    summary[slot] = {
      id: entry.id,
      slot: entry.slot,
      status: entry.status,
      entrypoint: entry.entrypoint,
      summary: entry.summary,
      implements: [...entry.implements],
      conformance: entry.conformance ? [...entry.conformance] : [],
    };
  }
  const dimensions: Record<string, string | null> = {
    framework: config.framework ?? null,
    renderMode: config.renderMode ?? null,
    storage: config.storage ?? null,
    deployTarget: config.deployTarget ?? null,
    host: config.host ?? null,
    client: config.client ?? null,
    shellAdapter: config.shellAdapter ?? null,
    buildPreset: config.buildPreset ?? null,
  };
  const bindings = resolveTargetBindings(selected);
  return `${header()}
export const targetConfig = ${JSON.stringify(config, null, 2)} as const;

/** 各配置维度选中的真实共址实现（未配置的可选维度不在其中）。 */
export const selectedRealizations = ${JSON.stringify(summary, null, 2)} as const;

export const targetDimensions = ${JSON.stringify(dimensions, null, 2)} as const;

/** 每个已选维度的执行阶段与接线成熟度；wired 不等于部署已执行或业务免测。 */
export const targetBindings = ${JSON.stringify(bindings, null, 2)} as const;

/** 骨架标题等展示默认值（来自 targetConfig.extensions，仅用于预览/理解骨架，不约束业务代码）。 */
export const skeletonPresentation = {
  title: ${JSON.stringify(extensionString(config, 'title') ?? 'Kaiwu Target Preview')},
  body: ${JSON.stringify(extensionString(config, 'body') ?? 'Configuration-driven skeleton')},
} as const;
`;
}

function renderView(context: SkeletonRenderContext): string {
  const { config } = context;
  const mode = config.renderMode ?? null;
  const title = extensionString(config, 'title') ?? 'Kaiwu Target Preview';
  const body = extensionString(config, 'body') ?? 'Configuration-driven skeleton';
  const commonTypes = `export interface TargetViewProps {
  readonly title?: string;
  readonly body?: string;
}
`;
  if (config.framework === 'react') {
    return `${header()}
import * as React from 'react';
${commonTypes}
/** 由当前 framework 配置绑定的 React 视图；业务组件可在业务目录自行组合或替换预览参数。 */
export function createTargetView(props: TargetViewProps = {}): React.ReactElement {
  const title = props.title ?? ${JSON.stringify(title)};
  const body = props.body ?? ${JSON.stringify(body)};
  return React.createElement(
    'section',
    { className: 'kw-target-preview', 'data-framework': 'react', 'data-render-mode': ${JSON.stringify(mode ?? '')} },
    React.createElement('h1', { className: 'kw-target-title' }, title),
    React.createElement('p', { className: 'kw-target-body' }, body),
  );
}
`;
  }
  if (config.framework === 'vue') {
    return `${header()}
import { h, type VNode } from 'vue';
${commonTypes}
/** 由当前 framework 配置绑定的 Vue 3 视图（h 函数，无 SFC 编译负担）。 */
export function createTargetView(props: TargetViewProps = {}): VNode {
  const title = props.title ?? ${JSON.stringify(title)};
  const body = props.body ?? ${JSON.stringify(body)};
  return h(
    'section',
    { class: 'kw-target-preview', 'data-framework': 'vue', 'data-render-mode': ${JSON.stringify(mode ?? '')} },
    [h('h1', { class: 'kw-target-title' }, title), h('p', { class: 'kw-target-body' }, body)],
  );
}
`;
  }
  return `${header()}
${commonTypes}
/** 未在 TargetConfig 指定 framework 时不猜测默认框架，调用即显式报错。 */
export function createTargetView(_props: TargetViewProps = {}): unknown {
  throw new Error('TargetConfig.framework is not configured; refusing to fall back to a default framework.');
}
`;
}

function renderEntry(context: SkeletonRenderContext): string {
  const { config, imports, selected } = context;
  const renderersSpec = JSON.stringify(imports.renderers);
  const renderModesSpec = JSON.stringify(imports.renderModes);
  const shellSpec = JSON.stringify(imports.shellRegistry ?? posixJoin(imports.repoRoot, 'platform/app/shell-adapters/index.ts'));
  const framework = config.framework ?? '';
  const mode = config.renderMode ?? '';
  const hasFramework = framework !== '' && selected.framework !== undefined;
  const hasMode = mode !== '' && selected.renderMode !== undefined;
  const hasShell = selected.shellAdapter !== undefined;
  const bindingRows = Object.entries(selected)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([slot, entry]) => ({ slot, id: entry.id, entrypoint: entry.entrypoint }));

  return `${header()}
import { appRendererFor } from ${renderersSpec};
import { RENDER_MODES } from ${renderModesSpec};
import { resolveShellAdapter } from ${shellSpec};
import { createTargetView } from './view.ts';
import { targetConfig, skeletonPresentation } from './target.ts';

export interface RenderTargetOptions {
  readonly title?: string;
  readonly body?: string;
}

/** 装配绑定清单（配置事实快照，供业务代码读取；真实运行接线见各导出函数）。 */
export const assemblyBindings = ${JSON.stringify({ dimensions: { framework: framework || null, renderMode: mode || null, host: config.host ?? null, client: config.client ?? null, shellAdapter: config.shellAdapter ?? null, deployTarget: config.deployTarget ?? null, buildPreset: config.buildPreset ?? null, storage: config.storage ?? null }, realizations: bindingRows }, null, 2)} as const;

/** 当前选中的外壳适配器解析结果（调用真实 resolveShellAdapter；未配置 shellAdapter 时为 null）。 */
export const targetShellAdapter = ${hasShell
    ? 'resolveShellAdapter(targetConfig.shellAdapter)'
    : 'null'};

/** 用选中的真实渲染器渲染当前视图（React renderToStaticMarkup / Vue server-renderer）。 */
export async function renderTargetPage(options: RenderTargetOptions = {}): Promise<string> {
  if (!${JSON.stringify(hasFramework)}) {
    throw new Error('TargetConfig.framework is not configured; cannot render target page.');
  }
  const renderer = appRendererFor(targetConfig.framework);
  const view = createTargetView({
    title: options.title ?? skeletonPresentation.title,
    body: options.body ?? skeletonPresentation.body,
  });
  return String(await renderer.render(view));
}

/** 按 renderMode 产出文档：ssr/static 首屏含页面标记；csr 输出挂载容器与 JSON 数据岛（不含首屏 h1）。 */
export async function renderTargetDocument(options: RenderTargetOptions = {}): Promise<string> {
  if (!${JSON.stringify(hasMode)}) {
    throw new Error('TargetConfig.renderMode is not configured; cannot render target document.');
  }
  const mode = ${JSON.stringify(mode)} as keyof typeof RENDER_MODES;
  const strategy = RENDER_MODES[mode];
  if (!strategy) throw new Error('Unknown renderMode: ' + mode);
  const title = options.title ?? skeletonPresentation.title;
  const safeTitle = title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const body = strategy.emitsPageMarkup ? await renderTargetPage(options) : '';
  const shellAttr = targetShellAdapter ? ' data-shell-adapter="' + targetShellAdapter.kind + '" data-shell-host-shape="' + targetShellAdapter.hostShape + '"' : '';
  const bootstrap = JSON.stringify({ title, body: options.body ?? skeletonPresentation.body, renderMode: mode })
    .replace(/</g, '\\\\u003c');
  return '<!doctype html><html><head><meta charset="utf-8"><title>' + safeTitle + '</title></head><body>'
    + (body !== '' ? '<div id="app"' + shellAttr + '>' + body + '</div>' : '<div id="app" data-mount-only="true"' + shellAttr + '></div>')
    + '<script type="application/json" id="kaiwu-target-data">' + bootstrap + '</script></body></html>';
}
`;
}

function renderStorage(context: SkeletonRenderContext): string {
  const { config, selected, imports } = context;
  const storageId = config.storage;
  const storageEntry = selected.storage;
  const storagePortSpec = JSON.stringify(imports.storagePort ?? posixJoin(imports.repoRoot, 'platform/public/contracts/storage-port/src/index.ts'));

  if (storageId && storageEntry) {
    const adapterSpec = JSON.stringify(slotModuleSpec(imports, 'storageDir', storageId, storageEntry));
    return `${header()}
import { createStore } from ${adapterSpec};
import type { RecordStore, StoreOptions, StorageAdapterEnvironment, WebStorageLike } from ${storagePortSpec};

export const storageAdapterId = ${JSON.stringify(storageId)} as const;
export const storageAdapterEntrypoint = ${JSON.stringify(storageEntry.entrypoint)} as const;

export type TargetStorageOptions = StoreOptions & { storage?: WebStorageLike };
export type { StorageAdapterEnvironment };

/** 按统一 StorageAdapterFactory 契约实例化当前选中的存储适配器（导出契约由 TS 编译期保证）。 */
export function createTargetStorage(options?: TargetStorageOptions, environment?: StorageAdapterEnvironment): RecordStore {
  return createStore(options, environment);
}
`;
  }

  return `${header()}
import type { RecordStore, StoreOptions, StorageAdapterEnvironment, WebStorageLike } from ${storagePortSpec};

export type { StorageAdapterEnvironment };

export const storageAdapterId = null;
export const storageAdapterEntrypoint = null;
export type TargetStorageOptions = StoreOptions & { storage?: WebStorageLike };

/** 未配置 storage 时不静默选默认存储，调用即显式报错。 */
export function createTargetStorage(_options?: TargetStorageOptions, _environment?: StorageAdapterEnvironment): RecordStore {
  throw new Error('TargetConfig.storage is not configured; refusing to fall back to a default storage adapter.');
}
`;
}

function renderClient(context: SkeletonRenderContext): string {
  const { config, selected, imports } = context;
  const clientId = config.client;
  const clientEntry = selected.client;
  if (clientId && clientEntry && (clientId === 'react' || clientId === 'vue')) {
    const fnName = clientId === 'react' ? 'mountKaiwuApp' : 'mountVueApp';
    const spec = JSON.stringify(slotModuleSpec(imports, 'clientDir', clientId, clientEntry));
    return `${header()}
import { ${fnName} as mountFrameworkApp } from ${spec};

export const targetClientFramework = ${JSON.stringify(clientId)} as const;
export type TargetClientOptions = Parameters<typeof mountFrameworkApp>[0];

/** 浏览器运行时客户端挂载（调用真实 React/Vue 客户端绑定；不在模块加载时自动执行）。 */
export function mountTargetClient(options: TargetClientOptions): void {
  mountFrameworkApp(options);
}
`;
  }
  return `${header()}
export const targetClientFramework = null;
export interface TargetClientOptions {
  readonly pages?: Record<string, unknown>;
  readonly overlays?: Record<string, unknown>;
}

/** 未配置可用 client 时明确抛错，不静默退回其他框架。 */
export function mountTargetClient(_options?: TargetClientOptions): void {
  throw new Error('TargetConfig.client is not configured with an available react/vue client; refusing to mount.');
}
`;
}

function renderServer(context: SkeletonRenderContext): string {
  const { config, selected, imports } = context;
  if (config.host === 'node-http' && selected.host) {
    const spec = JSON.stringify(slotModuleSpec(imports, 'hostDir', 'node-http', selected.host));
    return `${header()}
import { startNodeHttpHost } from ${spec};
import { renderTargetDocument } from './entry.ts';

export const serverHostKind = 'node-http' as const;

export interface TargetServerOptions {
  readonly port?: number;
  readonly hostname?: string;
  readonly title?: string;
  readonly body?: string;
}

/** 启动基于 Node HTTP Host 的产品服务器（仅在显式调用时监听端口），响应目标页面 HTML。 */
export async function startTargetServer(options: TargetServerOptions = {}): Promise<{ address: string; close(): Promise<void> }> {
  return startNodeHttpHost(
    {
      handle: async () => new Response(
        await renderTargetDocument({ title: options.title, body: options.body }),
        { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } },
      ),
    },
    { ...(options.port !== undefined ? { port: options.port } : {}), ...(options.hostname !== undefined ? { hostname: options.hostname } : {}) },
  );
}
`;
  }
  const reason = config.host === 'static-export'
    ? 'host=static-export is a build-time static host without a server process; call exportTargetStatic from ./build.ts instead.'
    : 'TargetConfig.host is not configured with node-http; refusing to start a default server.';
  return `${header()}
export const serverHostKind = ${config.host === 'static-export' ? "'static-export'" : 'null'} as const;

export interface TargetServerOptions {
  readonly port?: number;
  readonly hostname?: string;
}

export async function startTargetServer(_options: TargetServerOptions = {}): Promise<{ address: string; close(): Promise<void> }> {
  throw new Error(${JSON.stringify(reason)});
}
`;
}

function renderBuild(context: SkeletonRenderContext): string {
  const { config, selected, imports } = context;
  const bp = config.buildPreset;
  const bpEntry = selected.buildPreset;
  const parts: string[] = [header()];

  if (bp === 'esbuild' && bpEntry) {
    const spec = JSON.stringify(slotModuleSpec(imports, 'buildDir', 'esbuild', bpEntry));
    parts.push(`import { bundleEntry } from ${spec};\n`);
  } else if (bp === 'ts-node' && bpEntry) {
    const spec = JSON.stringify(slotModuleSpec(imports, 'buildDir', 'ts-node', bpEntry));
    parts.push(`import { compileSources } from ${spec};\n`);
  }

  if (config.host === 'static-export' && selected.host) {
    const hostSpec = JSON.stringify(slotModuleSpec(imports, 'hostDir', 'static-export', selected.host));
    parts.push(`import { exportStaticPages } from ${hostSpec};\nimport { renderTargetDocument } from './entry.ts';\n`);
  }

  parts.push(`export const buildPresetId = ${bp && bpEntry ? JSON.stringify(bp) : 'null'} as const;\n`);

  if (bp === 'esbuild' && bpEntry) {
    parts.push(`
/** 调用当前 buildPreset（esbuild）真实打包入口文件。仅在构建期调用，不进页面运行时。 */
export async function runTargetBuild(...args: Parameters<typeof bundleEntry>): Promise<Awaited<ReturnType<typeof bundleEntry>>> {
  return bundleEntry(...args);
}
`);
  } else if (bp === 'ts-node' && bpEntry) {
    parts.push(`
/** 调用当前 buildPreset（Node 原生 TS 类型剥离）编译源文件。仅在构建期调用，不进页面运行时。 */
export function compileTargetSources(...args: Parameters<typeof compileSources>): ReturnType<typeof compileSources> {
  return compileSources(...args);
}
`);
  } else {
    parts.push(`
export async function runTargetBuild(_input: { entry: string; outfile: string }): Promise<{ outfile: string; bytes: number }> {
  throw new Error('TargetConfig.buildPreset is not configured with an available build preset (esbuild).');
}
`);
  }

  if (config.host === 'static-export' && selected.host) {
    parts.push(`
export interface ExportTargetStaticOptions {
  readonly outDir: string;
  readonly relativePath?: string;
  readonly title?: string;
  readonly body?: string;
}

/** 将当前 renderTargetDocument 渲染结果写入静态站点目录（真实调用通用静态页面导出器）。 */
export async function exportTargetStatic(options: ExportTargetStaticOptions): Promise<{ files: readonly string[]; out: string }> {
  const html = await renderTargetDocument({ title: options.title, body: options.body });
  return exportStaticPages([{ path: options.relativePath ?? 'index.html', html }], options.outDir);
}
`);
  }
  return parts.join('');
}

function renderDeploy(context: SkeletonRenderContext): string {
  const { config, selected, imports } = context;
  const dt = config.deployTarget;
  const dtEntry = selected.deployTarget;
  if (dt === 'cloudflare' && dtEntry) {
    const spec = JSON.stringify(slotModuleSpec(imports, 'deployDir', 'cloudflare', dtEntry));
    return `${header()}
import { plan as cloudflarePlan, executeStep as cloudflareExecuteStep } from ${spec};

export const deployTargetId = 'cloudflare' as const;

/** 构造真实 Cloudflare 部署计划（纯计划计算，不触碰云端）。 */
export function createTargetDeploymentPlan(...args: Parameters<typeof cloudflarePlan>): ReturnType<typeof cloudflarePlan> {
  return cloudflarePlan(...args);
}

/** 在调用方显式注入授权 Host 与凭据上下文后才执行单个部署步骤；骨架绝不自动执行部署。 */
export async function executeTargetDeploymentStep(...args: Parameters<typeof cloudflareExecuteStep>): ReturnType<typeof cloudflareExecuteStep> {
  return cloudflareExecuteStep(...args);
}
`;
  }
  return `${header()}
export const deployTargetId = null;

export interface TargetDeploymentPlanInput {
  readonly target?: string;
}

export function createTargetDeploymentPlan(_input?: TargetDeploymentPlanInput): never {
  throw new Error('TargetConfig.deployTarget is not configured with an available deploy adapter; refusing to plan a default target.');
}
`;
}

/** 按名称注册的受控骨架生成器表；文件名约定为 `<name>.ts`。 */
export const skeletonRenderers: Readonly<Record<string, SkeletonRenderer>> = {
  target: renderTarget,
  view: renderView,
  entry: renderEntry,
  storage: renderStorage,
  client: renderClient,
  server: renderServer,
  build: renderBuild,
  deploy: renderDeploy,
};
