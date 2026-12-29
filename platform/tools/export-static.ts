/**
 * 静态导出：按应用形态声明的 `renderMode: static`，在构建期把每个路由渲染成独立 HTML。
 *
 * 只产出「标记 + 样式」：不挂客户端入口、不序列化应用载荷，托管在任意静态主机即可。
 * 路由清单来自统一导航注册表，禁止另写一份页面清单。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ASSET_ROUTES } from '../app/assets.ts';
import { loadAppContext } from '../app/context.ts';
import { appRegistry, defaultRouteId } from '../app/registry.ts';
import { renderShellDocument } from '../app/render.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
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
  const ctx = await loadAppContext({ ...(options.workspace === undefined ? {} : { workspace: options.workspace }), renderMode: 'static' });
  const registry = appRegistry();
  const requested = (options.routes ?? []).length > 0 ? (options.routes ?? []) : [...registry.routes.keys()];
  const unknown = requested.filter((routeId) => !registry.routes.has(routeId));
  if (unknown.length > 0) throw new Error(`未知路由：${unknown.join('、')}`);
  const outDir = path.resolve(options.out);
  fs.mkdirSync(outDir, { recursive: true });
  const files: string[] = [];
  const home = defaultRouteId();
  for (const routeId of requested) {
    const html = renderShellDocument(ctx, { routeId, layoutId: options.layout, clientScript: false });
    const relative = routeFilePath(routeId);
    const target = path.join(outDir, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, html);
    files.push(relative);
    if (routeId === home) {
      fs.writeFileSync(path.join(outDir, 'index.html'), html);
      files.push('index.html');
    }
  }
  const assets = writeAssets(outDir);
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
