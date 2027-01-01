/**
 * 静态导出：按应用形态声明的 `renderMode: static`，在构建期把每个路由渲染成独立 HTML。
 *
 * 只产出「标记 + 样式」：不挂客户端入口、不序列化应用载荷，托管在任意静态主机即可。
 * 路由清单来自统一导航注册表，状态清单来自路由自己的 `states()` 声明，禁止另写页面清单。
 * 先算状态索引再渲染，页面里的链接才能直接指向已生成的状态目录。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSET_ROUTES } from '../../assets.ts';
import { PREVIEW_CLIENT_OUTPUT } from '../../../tools/build-app-client.ts';
import type { AssetPreviewEnd, AssetPreviewTheme } from '../../../public/contracts/asset-preview/src/index.ts';
import { loadAppContext } from '../../context.ts';
import { appRegistry, defaultRouteId, routeStates } from '../../registry.ts';
import { installConsoleModules } from '../../platform-modules.ts';
import { renderShellDocument } from '../../render.ts';
import { previewStateKey, staticStateKey } from '../../links.ts';
import { renderShowcasePreview } from '../../showcase/index.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const FRONTEND_ROOT = path.join(REPO_ROOT, 'platform/frontend');

interface ExportOptions {
  readonly workspace?: string;
  readonly out: string;
  readonly layout: string;
  readonly routes?: readonly string[];
}

function flagValue(argv: readonly string[], name: string): string | undefined {
  const key = `--${name}`;
  const eq = argv.find((item) => item.startsWith(`${key}=`));
  if (eq !== undefined) return eq.slice(key.length + 1);
  const index = argv.indexOf(key);
  const next = argv[index + 1];
  return index >= 0 && next !== undefined && !next.startsWith('--') ? next : undefined;
}

function routeList(argv: readonly string[]): string[] {
  const collected: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] !== '--route') continue;
    const value = argv[index + 1];
    if (value !== undefined && !value.startsWith('--')) collected.push(value);
  }
  const csv = flagValue(argv, 'routes');
  if (csv !== undefined) collected.push(...csv.split(',').map((item) => item.trim()).filter((item) => item !== ''));
  return collected;
}

/** 路由 id 映射到静态路径：`workbench.home` → `workbench/home/index.html`，默认路由同时落到根 `index.html`。 */
export function routeFilePath(routeId: string): string {
  const segments = routeId.split('.');
  return path.join(...segments, 'index.html');
}

function writeAssets(outDir: string): number {
  const assetsDir = path.join(outDir, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });
  let copied = 0;
  for (const [route, relative] of Object.entries(ASSET_ROUTES)) {
    const source = path.join(FRONTEND_ROOT, relative);
    if (!fs.existsSync(source)) throw new Error(`资产样式缺失：${route} → ${relative}`);
    const target = path.join(outDir, route.replace(/^\//, ''));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(source, target);
    copied += 1;
  }
  return copied;
}

export async function exportStatic(options: ExportOptions): Promise<{ files: string[]; assets: number; out: string }> {
  // 组合根：静态导出同样是「按某份应用清单展开」，未装配时安装控制台清单。
  installConsoleModules();
  const ctx = await loadAppContext({ ...(options.workspace === undefined ? {} : { workspace: options.workspace }), renderMode: 'static' });
  const registry = appRegistry();
  const requested = (options.routes ?? []).length > 0 ? (options.routes ?? []) : [...registry.routes.keys()];
  const unknown = requested.filter((routeId) => !registry.routes.has(routeId));
  if (unknown.length > 0) throw new Error(`未知路由：${unknown.join('、')}`);
  const outDir = path.resolve(options.out);
  fs.mkdirSync(outDir, { recursive: true });
  const files: string[] = [];
  const home = defaultRouteId();
  // 第一遍：算状态清单与索引（键 = 路由 + 规范化查询，值 = 状态页相对路径）。
  const planned = requested.map((routeId) => ({ routeId, states: routeStates(ctx, routeId) }));
  const index = new Map<string, string>();
  for (const { routeId, states } of planned) {
    for (const state of states) {
      const relative = path.join(routeFilePath(routeId), '..', state.id, 'index.html');
      index.set(staticStateKey(routeId, state.params), relative);
    }
  }
  ctx.staticStates = index;
  // 预览状态：资产中心的内容是活样例，静态形态必须把他们也落成页面，否则详情页里的 iframe 指向需要服务端的宿主路由。
  const previewIndex = new Map<string, string>();
  const previews: { asset: string; view: string; theme: AssetPreviewTheme; end: AssetPreviewEnd; relative: string }[] = [];
  for (const catalog of ctx.showcase) {
    if (!catalog.renderable) continue;
    for (const assetView of catalog.views) {
      for (const theme of assetView.themes) {
        for (const end of assetView.ends) {
          const relative = path.join('assets', 'preview', catalog.asset, `view-${assetView.id}-${theme}-${end.id}`, 'index.html');
          previewIndex.set(previewStateKey(catalog.asset, assetView.id, { theme, end: end.id }), relative);
          previews.push({ asset: catalog.asset, view: assetView.id, theme, end: end.id, relative });
        }
      }
    }
  }
  ctx.staticPreviews = previewIndex;
  const write = (relative: string, html: string): void => {
    const target = path.join(outDir, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, html);
    files.push(relative);
  };
  // 第二遍：默认态 + 每个声明状态各一页；页面里的链接已按索引落到状态目录。
  for (const { routeId, states } of planned) {
    const relative = routeFilePath(routeId);
    write(relative, await renderShellDocument(ctx, { routeId, layoutId: options.layout, clientScript: false }));
    if (routeId === home) {
      fs.copyFileSync(path.join(outDir, relative), path.join(outDir, 'index.html'));
      files.push('index.html');
    }
    for (const state of states) {
      const stateRelative = path.join(routeFilePath(routeId), '..', state.id, 'index.html');
      write(stateRelative, await renderShellDocument(ctx, { routeId, layoutId: options.layout, clientScript: false, params: state.params }));
    }
  }
  for (const preview of previews) {
    const rendered = renderShowcasePreview(preview.asset, { view: preview.view, theme: preview.theme, end: preview.end }, FRONTEND_ROOT);
    if (rendered.status !== 200) throw new Error(`预览状态渲染失败：${preview.asset} · ${preview.view} · ${preview.theme} · ${preview.end}`);
    write(preview.relative, rendered.html);
  }
  const assets = writeAssets(outDir);
  const previewClient = path.join(REPO_ROOT, PREVIEW_CLIENT_OUTPUT);
  // 预览页与首页共用同一个预览客户端；静态站点不带服务端，只能靠这个已构建的包接管交互。
  // 产物是构建物、不入库：缺失时在导出这一步构建（导出本身就是构建任务），构建失败直接报错，
  // 不静默导出一个没有交互能力的站点。
  if (!fs.existsSync(previewClient)) {
    const { buildAppClient, PREVIEW_CLIENT_ENTRY } = await import('../../../tools/build-app-client.ts');
    await buildAppClient({ entry: PREVIEW_CLIENT_ENTRY, outfile: previewClient });
  }
  fs.copyFileSync(previewClient, path.join(outDir, 'preview-client.js'));
  files.push('preview-client.js');
  return { files, assets, out: outDir };
}

async function main(argv: readonly string[]): Promise<number> {
  const out = flagValue(argv, 'out') ?? path.join(REPO_ROOT, 'dist/static');
  const layout = flagValue(argv, 'layout') ?? 'console';
  if (layout !== 'console' && layout !== 'topnav') throw new Error(`--layout 必须是 console 或 topnav，实际 ${layout}`);
  const workspace = flagValue(argv, 'workspace');
  const result = await exportStatic({
    ...(workspace === undefined ? {} : { workspace }),
    out,
    layout,
    routes: routeList(argv),
  });
  console.log(`[export] 静态页面 ${result.files.length} 个 · 样式 ${result.assets} 个 → ${result.out}`);
  for (const file of result.files) console.log(`[export] ${file}`);
  return 0;
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code)).catch((error: unknown) => {
    console.error(`[export] 失败：${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}
