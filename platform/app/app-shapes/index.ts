/**
 * 应用形态登记：把「渲染时机 + 宿主运行时 + 客户端运行时 + 渲染框架」声明成一个组合。
 *
 * 维度位：renderMode × framework。框架维度不再是写死的 `react` 常量——`resolveAppShape(renderMode, framework)`
 * 按二维键取组合行；未登记的组合抛错，保留位组合由 `assertAppShape` 当场拦下。
 */
import type { RenderMode } from '../types.ts';
import { RENDER_MODES, type RenderModeStrategy } from '../render-modes/index.ts';
import { HOST_RUNTIMES, type HostRuntime } from '../hosts/index.ts';
import { CLIENT_RUNTIMES, type ClientRuntime } from '../clients/index.ts';
import { RENDERERS, type RendererEntry } from '../renderers/index.ts';

export interface AppShapeDeclaration {
  readonly renderMode: RenderMode;
  readonly host: string;
  readonly client: string;
  readonly renderer: string;
}

export interface AppShape {
  readonly renderMode: RenderMode;
  readonly strategy: RenderModeStrategy;
  readonly host: HostRuntime;
  readonly client: ClientRuntime;
  readonly renderer: RendererEntry;
}

export const APP_SHAPES: Readonly<Record<string, AppShapeDeclaration>> = {
  'ssr-react': { renderMode: 'ssr', host: 'node-http', client: 'react', renderer: 'react' },
  'static-react': { renderMode: 'static', host: 'static-export', client: 'react', renderer: 'react' },
  'csr-react': { renderMode: 'csr', host: 'node-http', client: 'react', renderer: 'react' },
  'ssr-vue': { renderMode: 'ssr', host: 'node-http', client: 'vue', renderer: 'vue' },
  'static-vue': { renderMode: 'static', host: 'static-export', client: 'vue', renderer: 'vue' },
  'csr-vue': { renderMode: 'csr', host: 'node-http', client: 'vue', renderer: 'vue' },
};

export function appShapeKey(renderMode: RenderMode, framework = 'react'): string {
  return `${renderMode}-${framework}`;
}

export function assertAppShape(shape: AppShape): void {
  const { renderMode, strategy, host, client, renderer } = shape;
  const staticExport = renderMode === 'static';
  if (staticExport && host.longRunning) {
    throw new Error(`应用形态 static 必须配非长驻宿主，登记的是 ${host.runtime}`);
  }
  if (!staticExport && !host.longRunning) {
    throw new Error(`应用形态 ${renderMode} 必须配长驻宿主，登记的是 ${host.runtime}`);
  }
  if (strategy.mode !== renderMode) {
    throw new Error(`渲染形态登记自相矛盾：${renderMode} 取到 ${strategy.mode}`);
  }
  if (client.framework !== renderer.framework) {
    throw new Error(
      `应用形态 ${renderMode} 的客户端运行时（${client.framework}）与渲染框架（${renderer.framework}）不是同一家`,
    );
  }
  const reserved = [
    host.status === 'reserved' ? `宿主 ${host.runtime}` : '',
    client.status === 'reserved' ? `客户端 ${client.framework}` : '',
    renderer.status === 'reserved' ? `渲染器 ${renderer.framework}` : '',
  ].filter((entry) => entry !== '');
  if (reserved.length > 0) {
    throw new Error(`应用形态 ${renderMode} 用了保留位：${reserved.join('、')}`);
  }
}

export function resolveAppShape(renderMode: RenderMode, framework = 'react'): AppShape {
  const key = appShapeKey(renderMode, framework);
  const declaration = APP_SHAPES[key];
  if (declaration === undefined) {
    throw new Error(`未知的应用形态 ${renderMode}（框架 ${framework}，组合键 ${key}）：可选 ${Object.keys(APP_SHAPES).join(' / ')}`);
  }
  const strategy = RENDER_MODES[declaration.renderMode];
  if (strategy === undefined) {
    throw new Error(`应用形态 ${renderMode} 在 render-modes/ 没有登记`);
  }
  const host = HOST_RUNTIMES[declaration.host];
  if (host === undefined) throw new Error(`应用形态 ${renderMode} 声明的宿主 ${declaration.host} 在 hosts/ 没有登记`);
  const client = CLIENT_RUNTIMES[declaration.client];
  if (client === undefined) throw new Error(`应用形态 ${renderMode} 声明的客户端 ${declaration.client} 在 clients/ 没有登记`);
  const renderer = RENDERERS[declaration.renderer];
  if (renderer === undefined) throw new Error(`应用形态 ${renderMode} 声明的渲染器 ${declaration.renderer} 在 renderers/ 没有登记`);
  const shape: AppShape = { renderMode: declaration.renderMode, strategy, host, client, renderer };
  assertAppShape(shape);
  return shape;
}

export function availableAppShapes(): readonly AppShape[] {
  return Object.keys(APP_SHAPES).map((key) => {
    const decl = APP_SHAPES[key] as AppShapeDeclaration;
    return resolveAppShape(decl.renderMode, decl.renderer);
  });
}
