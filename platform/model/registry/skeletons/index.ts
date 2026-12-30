/**
 * 受控骨架渲染器纯函数表：按 TargetConfig 解析结果渲染 `.kaiwu/generated/` 下的受控 `.ts` 文件。
 * 零 node:* / 框架依赖；只产字符串，不写盘，不读取外部状态。
 *
 * 受控约定：
 * - 生成目录固定 `<project>/.kaiwu/generated/`，首行固定标记 `// @kaiwu-model-controlled`；
 * - 业务代码放在业务目录（如 `src/business/`、`src/domain/`），引擎永不读写未登记的受控目录外文件。
 */
import type { ModelRealizationEntry, TargetConfig } from '../../../public/contracts/model-system/src/index.ts';

export const CONTROLLED_FILE_MARKER = '// @kaiwu-model-controlled';

export interface SkeletonModuleSpecifiers {
  /** 平台渲染器登记入口（含 `appRendererFor`）的可解析模块说明符。 */
  readonly renderers: string;
  /** 平台渲染形态登记入口（含 `RENDER_MODES`）的可解析模块说明符。 */
  readonly renderModes: string;
  /** 仓库根绝对/基准路径（正斜杠、无尾斜杠），用于拼接收址适配器 entrypoint。 */
  readonly repoRoot: string;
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

function header(): string {
  return `${CONTROLLED_FILE_MARKER}\n`;
}

/** 骨架展示参数来自 `TargetConfig.extensions` 的可选字符串字段，仅作展示默认值。 */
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
  return `${header()}
export const targetConfig = ${JSON.stringify(config, null, 2)} as const;

/** 各配置维度选中的真实共址实现（未配置的可选维度不在其中）。 */
export const selectedRealizations = ${JSON.stringify(summary, null, 2)} as const;

export const targetDimensions = ${JSON.stringify(dimensions, null, 2)} as const;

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
  const framework = config.framework ?? '';
  const mode = config.renderMode ?? '';
  const hasFramework = framework !== '' && selected.framework !== undefined;
  const hasMode = mode !== '' && selected.renderMode !== undefined;
  const bindingRows = Object.entries(selected)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([slot, entry]) => ({ slot, id: entry.id, entrypoint: entry.entrypoint }));

  return `${header()}
import { appRendererFor } from ${renderersSpec};
import { RENDER_MODES } from ${renderModesSpec};
import { createTargetView } from './view.ts';
import { targetConfig, skeletonPresentation } from './target.ts';

export interface RenderTargetOptions {
  readonly title?: string;
  readonly body?: string;
}

/** 完整装配绑定快照：外部 AI 的业务代码可直接读取该配置，不必改写业务源码。 */
export const assemblyBindings = ${JSON.stringify({ dimensions: { framework: framework || null, renderMode: mode || null, host: config.host ?? null, client: config.client ?? null, shellAdapter: config.shellAdapter ?? null, deployTarget: config.deployTarget ?? null, buildPreset: config.buildPreset ?? null, storage: config.storage ?? null }, realizations: bindingRows }, null, 2)} as const;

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
  const bootstrap = JSON.stringify({ title, body: options.body ?? skeletonPresentation.body, renderMode: mode })
    .replace(/</g, '\\\\u003c');
  return '<!doctype html><html><head><meta charset="utf-8"><title>' + safeTitle + '</title></head><body>'
    + (body !== '' ? '<div id="app">' + body + '</div>' : '<div id="app" data-mount-only="true"></div>')
    + '<script type="application/json" id="kaiwu-target-data">' + bootstrap + '</script></body></html>';
}
`;
}

const STORAGE_FACTORY_EXPORT: Readonly<Record<string, string>> = {
  'file-store': 'createJsonFileStore',
  'sqlite-store': 'createSqliteFileStore',
  'web-store': 'createWebStorageStore',
};

function renderStorage(context: SkeletonRenderContext): string {
  const { config, selected, imports } = context;
  const storageId = config.storage;
  const storageEntry = selected.storage;
  const storagePortTypes = JSON.stringify(posixJoin(imports.repoRoot, 'platform/public/contracts/storage-port/src/index.ts'));

  if (storageId && storageEntry) {
    const factoryName = STORAGE_FACTORY_EXPORT[storageId];
    if (!factoryName) {
      throw new Error(`No controlled storage binding known for storage id "${storageId}"; refusing to emit an unbound adapter.`);
    }
    const adapterSpec = JSON.stringify(posixJoin(imports.repoRoot, storageEntry.entrypoint));
      return `${header()}
import { ${factoryName} } from ${adapterSpec};
import type { RecordStore, StoreOptions } from ${storagePortTypes};

export const storageAdapterId = ${JSON.stringify(storageId)} as const;
export const storageAdapterEntrypoint = ${JSON.stringify(storageEntry.entrypoint)} as const;

export type TargetStorageOptions = Partial<StoreOptions> & Record<string, unknown>;

/** 按 TargetConfig.storage 实例化对应真实存储适配器；数据目录由调用方显式传入。 */
export function createTargetStorage(options: TargetStorageOptions): RecordStore {
  return ${factoryName}(options as unknown as Parameters<typeof ${factoryName}>[0]) as RecordStore;
}
`;
  }

  return `${header()}
import type { RecordStore } from ${storagePortTypes};

export const storageAdapterId = null;
export const storageAdapterEntrypoint = null;
export type TargetStorageOptions = Record<string, unknown>;

/** 未配置 storage 时不静默选默认存储，调用即显式报错。 */
export function createTargetStorage(_options: TargetStorageOptions): RecordStore {
  throw new Error('TargetConfig.storage is not configured; refusing to fall back to a default storage adapter.');
}
`;
}

/** 按名称注册的受控骨架生成器表；文件名约定为 `<name>.ts`。 */
export const skeletonRenderers: Readonly<Record<string, SkeletonRenderer>> = {
  target: renderTarget,
  view: renderView,
  entry: renderEntry,
  storage: renderStorage,
};
