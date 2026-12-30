/**
 * 应用形态登记：把「渲染时机 + 宿主运行时 + 客户端运行时 + 渲染框架」声明成一个组合，三种形态各一行。
 *
 * 四个维度各自有并列位（`render-modes/` `hosts/` `clients/` `renderers/`），这里只表达「哪几个位能一起用」，
 * 并在解析时校验不变量——形态与宿主、客户端与渲染框架不得各说一套。组合不成立即抛错，不静默降级。
 *
 * 加一种形态＝在 `render-modes/` 加目录 + 在这里加一行组合；装配点只按名字取，不各写一套 if。
 */
import type { RenderMode } from '../types.ts';
import { RENDER_MODES, type RenderModeStrategy } from '../render-modes/index.ts';
import { HOST_RUNTIMES, type HostRuntime } from '../hosts/index.ts';
import { CLIENT_RUNTIMES, type ClientRuntime } from '../clients/index.ts';
import { RENDERERS, type RendererEntry } from '../renderers/index.ts';

/** 一行形态组合：四个维度都用登记表里的名字。 */
export interface AppShapeDeclaration {
  readonly renderMode: RenderMode;
  readonly host: string;
  readonly client: string;
  readonly renderer: string;
}

/** 解析后的形态：四个维度换成各自的登记条目，可直接取用。 */
export interface AppShape {
  readonly renderMode: RenderMode;
  readonly strategy: RenderModeStrategy;
  readonly host: HostRuntime;
  readonly client: ClientRuntime;
  readonly renderer: RendererEntry;
}

export const APP_SHAPES: Readonly<Record<RenderMode, AppShapeDeclaration>> = {
  ssr: { renderMode: 'ssr', host: 'node-http', client: 'react', renderer: 'react' },
  static: { renderMode: 'static', host: 'static-export', client: 'react', renderer: 'react' },
  csr: { renderMode: 'csr', host: 'node-http', client: 'react', renderer: 'react' },
};

/** 校验一套组合成立：形态与宿主同频、客户端与渲染框架同一家、只用已实现的位。 */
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

/** 按渲染形态取整套组合；名字不存在或组合不成立即抛错，由调用方决定是否终止装配。 */
export function resolveAppShape(renderMode: RenderMode): AppShape {
  const declaration = APP_SHAPES[renderMode];
  if (declaration === undefined) {
    throw new Error(`未知的应用形态 ${renderMode}：可选 ${Object.keys(APP_SHAPES).join(' / ')}`);
  }
  const strategy = RENDER_MODES[renderMode];
  if (strategy === undefined) {
    throw new Error(`应用形态 ${renderMode} 在 render-modes/ 没有登记`);
  }
  const host = HOST_RUNTIMES[declaration.host];
  if (host === undefined) {
    throw new Error(`应用形态 ${renderMode} 声明的宿主 ${declaration.host} 在 hosts/ 没有登记`);
  }
  const client = CLIENT_RUNTIMES[declaration.client];
  if (client === undefined) {
    throw new Error(`应用形态 ${renderMode} 声明的客户端 ${declaration.client} 在 clients/ 没有登记`);
  }
  const renderer = RENDERERS[declaration.renderer];
  if (renderer === undefined) {
    throw new Error(`应用形态 ${renderMode} 声明的渲染器 ${declaration.renderer} 在 renderers/ 没有登记`);
  }
  const shape: AppShape = { renderMode, strategy, host, client, renderer };
  assertAppShape(shape);
  return shape;
}

/** 已成立的形态组合：装配点与工具只认这一组。 */
export function availableAppShapes(): readonly AppShape[] {
  return (Object.keys(APP_SHAPES) as RenderMode[]).map((renderMode) => resolveAppShape(renderMode));
}
