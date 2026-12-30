#!/usr/bin/env node
/**
 * Kaiwu 统一应用入口（第二层 composition root）。
 * `node kaiwu.ts app [--workspace <目录>] [--port 4319]`：只监听本机，无账号，五区 Shell 由 platform/frontend 资产提供。
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAppContext, resolveAppWorkspace } from './context.ts';
import { appNavigation, appRegistry, bottomStatus, defaultRouteId, loadOverlay, moduleForRoute, renderModulePageData, resolveRouteRequest, renderRoute } from './registry.ts';
import { routePath } from './links.ts';
import { APP_CLIENT_ROUTE, PREVIEW_CLIENT_ROUTE, renderNavigationUpdate, renderShellDocument } from './render.ts';
import { ASSET_ROUTES, LAYOUT_STYLESHEETS } from './assets.ts';
import type { ModulePageEntry, RenderMode } from './types.ts';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ReactToast } from './react-ui.ts';
import { modulePageHtml } from './react-page.ts';
import { loadShellLayout } from './shell.ts';
import { renderShowcasePreview } from './showcase/index.ts';
import {
  approveStudioEntries,
  createStudioDraft,
  createStudioProjectFromDraft,
  draftPath,
  readStudioDraft,
  replaceDraftPlan,
  writeStudioDraft,
  type StudioPlan,
} from '../studio/core.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = HERE;
const FRONTEND = path.resolve(HERE, '../frontend');
export interface AppServerOptions {
  workspace?: string;
  /** 应用实例声明的渲染时机；缺省 ssr。 */
  renderMode?: RenderMode;
  port?: number;
  host?: string;
  cwd?: string;
  /** 可选资源根（发布包 resources/）；缺省按仓库开发态定位前端资产与模板。 */
  resourcesRoot?: string;
}

export interface AppServerHandle {
  server: http.Server;
  url: string;
  workspaceRoot?: string;
}

function sendJson(res: http.ServerResponse, status: number, value: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
}

/** 已读入的样式表正文：按 (mtime, size) 复用，文件变动立即失效；只缓存资产路由命中的有限文件。 */
const cssBodyCache = new Map<string, { mtimeMs: number; size: number; body: string }>();

/** 静态样式表：带 ETag 的条件请求，命中时只回 304 不再读盘；本地开发改样式后刷新即生效。 */
function sendCss(req: http.IncomingMessage, res: http.ServerResponse, file: string): void {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(file);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('/* asset not found */');
    return;
  }
  const etag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  const headers = {
    'content-type': 'text/css; charset=utf-8',
    'cache-control': 'no-cache',
    etag,
  };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return;
  }
  const cached = cssBodyCache.get(file);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    res.writeHead(200, headers);
    res.end(cached.body);
    return;
  }
  try {
    const body = fs.readFileSync(file, 'utf8');
    cssBodyCache.set(file, { mtimeMs: stat.mtimeMs, size: stat.size, body });
    res.writeHead(200, headers);
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('/* asset not found */');
  }
}

/**
 * 客户端入口包（统一应用 / 资产预览）共用一条发送路径：优先用已构建产物，缺失时按需构建一次并缓存。
 *
 * `resources` 是发布包内的相对位置，`fallback` 是仓库开发态产物位置，`entry` 是缺省构建入口。
 */
async function sendClientBundle(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  options: AppServerOptions,
  bundle: { resources: string; fallback: string; entry: string },
): Promise<void> {
  const resourcesRoot = options.resourcesRoot;
  const candidates = [
    resourcesRoot === undefined ? undefined : path.join(resourcesRoot, bundle.resources),
    path.join(APP_ROOT, bundle.fallback),
  ].filter((candidate): candidate is string => candidate !== undefined);
  const existing = candidates.find((candidate) => fs.existsSync(candidate));
  let file = existing;
  if (file === undefined) {
    // 仅开发态按需构建；发布包由打包阶段预生成，运行期不依赖 esbuild。
    const { buildAppClient } = await import('../tools/build-app-client.ts');
    const built = await buildAppClient({ outfile: candidates[candidates.length - 1] as string, entry: bundle.entry });
    file = built.file;
  }
  const body = await fs.promises.readFile(file);
  const etag = `"${body.byteLength.toString(16)}-${body.subarray(0, 12).toString('hex')}"`;
  const headers = { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-cache', etag };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return;
  }
  res.writeHead(200, headers);
  res.end(body);
}

function sendHtml(res: http.ServerResponse, status: number, html: string): void {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(html);
}

/** 动作反馈轻提示：结构由 Toast 组件公开入口序列化，统一应用宿主只负责插入与自动消失。 */
function toastFor(tone: 'success' | 'danger', title: string, message: string): string {
  return renderToStaticMarkup(React.createElement(ReactToast, {
    tone, title, icon: tone === 'success' ? 'circle-check' : 'circle-alert',
  }, message));
}

/** 动作失败响应：error 给调用方与表单错误位，toast 给页面级轻提示，两处同一文案。 */
function sendActionError(res: http.ServerResponse, status: number, message: string): void {
  sendJson(res, status, { error: message, toast: toastFor('danger', '操作失败', message) });
}

function readTextBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 1024 * 1024) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function readFormBody(req: http.IncomingMessage): Promise<URLSearchParams> {
  return readTextBody(req).then((text) => new URLSearchParams(text));
}

async function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  const text = await readTextBody(req);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('请求体必须是合法 JSON');
  }
}

export function createAppServer(options: AppServerOptions = {}): AppServerHandle {
  const port = options.port ?? 4319;
  const host = options.host ?? '127.0.0.1';
  const workspaceRoot = resolveAppWorkspace(options.workspace, options.cwd ?? process.cwd());
  const frontendDir = options.resourcesRoot === undefined ? FRONTEND : path.join(options.resourcesRoot, 'platform/frontend');
  const source = options.resourcesRoot === undefined ? undefined : { root: options.resourcesRoot };

  const server = http.createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? '/', `http://${host}:${port}`);
      const pathname = decodeURIComponent(url.pathname);
      const method = req.method ?? 'GET';

      // 静态资产与预览不依赖工作区上下文：先处理，避免为每个样式表请求重算整套应用上下文。
      if (method === 'GET' && pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }

      const previewMatch = /^\/assets\/preview\/([a-z0-9-]+)$/.exec(pathname);
      if (method === 'GET' && previewMatch) {
        const result = renderShowcasePreview(previewMatch[1] as string, {
          story: url.searchParams.get('story'),
          theme: url.searchParams.get('theme'),
          end: url.searchParams.get('end'),
        }, frontendDir);
        sendHtml(res, result.status, result.html);
        return;
      }

      if (method === 'GET' && pathname === APP_CLIENT_ROUTE) {
        await sendClientBundle(req, res, options, { resources: 'app/client.js', fallback: 'generated/client.js', entry: 'platform/app/client/index.ts' });
        return;
      }
      if (method === 'GET' && pathname === PREVIEW_CLIENT_ROUTE) {
        await sendClientBundle(req, res, options, { resources: 'app/preview-client.js', fallback: 'generated/preview-client.js', entry: 'platform/app/client/preview.ts' });
        return;
      }

      const assetRel = ASSET_ROUTES[pathname];
      if (method === 'GET' && assetRel !== undefined) { sendCss(req, res, path.resolve(frontendDir, assetRel)); return; }

      const ctx = await loadAppContext({
        ...(workspaceRoot === undefined ? {} : { workspace: workspaceRoot }),
        ...(options.renderMode === undefined ? {} : { renderMode: options.renderMode }),
        cwd: options.cwd ?? process.cwd(),
        ...(options.resourcesRoot === undefined ? {} : { resourcesRoot: options.resourcesRoot }),
      });

      if (method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, {
          ok: true,
          product: 'kaiwu-app',
          embedded: true,
          mode: ctx.mode,
          workspaceRoot: ctx.workspace?.rootPath ?? null,
          modules: appRegistry().modules.map((mod) => mod.id),
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/context') {
        const navView = appNavigation(ctx, { routeId: defaultRouteId() });
        const rail = navView.sections
          .filter((section) => section.role === 'primary')
          .flatMap((section) => section.items)
          .filter((item) => item.target !== undefined)
          .map((item) => ({ id: item.id, routeId: item.target!.routeId, label: item.labelKey }));
        sendJson(res, 200, {
          mode: ctx.mode,
          workspace: ctx.workspace ? { name: ctx.workspace.name, rootPath: ctx.workspace.rootPath, workspaceId: ctx.workspace.workspaceId, members: ctx.workspace.members.length, projects: ctx.workspace.members.filter((m) => m.kind === 'project').length } : null,
          nav: { rail, root: navView.root.mode },
          status: bottomStatus(ctx),
          counts: { profiles: ctx.profiles.length, catalog: ctx.catalog.length, studioDrafts: ctx.studioDrafts.length, pendingStudioDrafts: ctx.pendingStudioDrafts.length, showcase: ctx.showcase.length, showcaseStories: ctx.showcase.reduce((sum, item) => sum + item.stories.length, 0) },
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/navigation') {
        const routeId = url.searchParams.get('route') ?? defaultRouteId();
        if (!appRegistry().routes.has(routeId)) { sendJson(res, 404, { error: '没有找到这个路由：' + routeId }); return; }
        const layoutId = url.searchParams.get('layout') ?? 'console';
        const layout = loadShellLayout(layoutId, frontendDir);
        if (!layout.layout) { sendJson(res, 400, { error: '布局不可用：' + layoutId }); return; }
        const params: Record<string, string> = {};
        for (const [key, value] of url.searchParams.entries()) if (key !== 'route' && key !== 'layout') params[key] = value;
        try {
          sendJson(res, 200, renderNavigationUpdate(ctx, layoutId, routeId, params, frontendDir));
        } catch (error) {
          sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) });
        }
        return;
      }

      if (method === 'GET' && pathname === '/api/data') {
        const pageEntry = (routeId: string): ModulePageEntry | undefined => moduleForRoute(routeId)?.pages[routeId];
        const routeId = url.searchParams.get('route') ?? defaultRouteId();
        if (!appRegistry().routes.has(routeId)) { sendJson(res, 404, { error: '没有找到这个路由：' + routeId }); return; }
        const layoutId = url.searchParams.get('layout') ?? 'console';
        if (loadShellLayout(layoutId, frontendDir).layout === null) { sendJson(res, 400, { error: '布局不可用：' + layoutId }); return; }
        const params: Record<string, string> = {};
        for (const [key, value] of url.searchParams.entries()) if (key !== 'route' && key !== 'layout') params[key] = value;
        const Page = pageEntry(routeId);
        const loaded = Page === undefined ? null : renderModulePageData(Page, ctx, params);
        if (loaded === null) {
          sendJson(res, 409, { error: `路由 ${routeId} 没有页面登记，无法按数据渲染。`, route: routeId });
          return;
        }
        sendJson(res, 200, { route: routeId, title: loaded.title, data: loaded.data, navigation: renderNavigationUpdate(ctx, layoutId, routeId, params, frontendDir) });
        return;
      }

      if (method === 'GET' && pathname === '/api/page') {
        const routeId = url.searchParams.get('route') ?? defaultRouteId();
        if (!appRegistry().routes.has(routeId)) {
          sendJson(res, 404, { error: '没有找到这个页面：' + routeId });
          return;
        }
        const layoutId = url.searchParams.get('layout') ?? 'console';
        const params: Record<string, string> = {};
        for (const [key, value] of url.searchParams.entries()) if (key !== 'route' && key !== 'layout') params[key] = value;
        const page = renderRoute(ctx, routeId, params);
        try {
          const navigation = renderNavigationUpdate(ctx, layoutId, routeId, params, frontendDir);
          sendJson(res, 200, { route: routeId, title: page.title, html: modulePageHtml(page), navigation });
        } catch (error) {
          sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) });
        }
        return;
      }

      if (method === 'POST' && pathname === '/api/studio/drafts') {
        if (!ctx.workspace) { sendActionError(res, 400, '尚未打开本地工作区，请用 --workspace 指定已初始化的工作区。'); return; }
        const body = await readFormBody(req);
        const requirement = (body.get('requirement') ?? '').trim();
        const requestedTemplate = (body.get('template') ?? '').trim();
        const template = requestedTemplate && ctx.profiles.some((profile) => profile.kind === requestedTemplate) ? requestedTemplate : undefined;
        try {
          const draft = createStudioDraft(requirement, {
            ...(body.get('name')?.trim() ? { name: body.get('name')!.trim() } : {}),
            ...(template === undefined ? {} : { template }),
          });
          writeStudioDraft(draftPath(ctx.workspace.rootPath, draft.name), draft);
          sendJson(res, 200, { ok: true, route: `studio.start?draft=${encodeURIComponent(draft.name)}`, toast: toastFor('success', '已生成规划草案', '下一步：勾选认可的产品决策并填写批准人。') });
        } catch (error) {
          sendActionError(res, 400, error instanceof Error ? error.message : String(error));
        }
        return;
      }

      const appDraftPlan = /^\/api\/studio\/drafts\/([a-z0-9-]+)\/plan$/.exec(pathname);
      if (method === 'POST' && appDraftPlan) {
        if (!ctx.workspace) { sendActionError(res, 400, '尚未打开本地工作区，请用 --workspace 指定已初始化的工作区。'); return; }
        const name = appDraftPlan[1] as string;
        const draft = readStudioDraft(draftPath(ctx.workspace.rootPath, name), source);
        if (!draft) { sendActionError(res, 404, '草稿不存在或已失效：' + name); return; }
        try {
          const payload = await readJsonBody(req) as { plan?: unknown } | null;
          const candidate = payload?.plan;
          if (candidate === undefined) { sendActionError(res, 400, '请求体必须形如 {"plan": {...}}'); return; }
          const next = replaceDraftPlan(draft, candidate as StudioPlan);
          writeStudioDraft(draftPath(ctx.workspace.rootPath, name), next);
          sendJson(res, 200, { ok: true, route: `studio.start?draft=${encodeURIComponent(name)}`, source: next.plan.source, milestones: next.plan.milestones.length, toast: toastFor('success', '技术规划已更新', `共 ${next.plan.milestones.length} 个里程碑，已写回草稿。`) });
        } catch (error) {
          sendActionError(res, 400, error instanceof Error ? error.message : String(error));
        }
        return;
      }

      const appDraftApprove = /^\/api\/studio\/drafts\/([a-z0-9-]+)\/approve$/.exec(pathname);
      if (method === 'POST' && appDraftApprove) {
        if (!ctx.workspace) { sendActionError(res, 400, '尚未打开本地工作区，请用 --workspace 指定已初始化的工作区。'); return; }
        const name = appDraftApprove[1] as string;
        const draft = readStudioDraft(draftPath(ctx.workspace.rootPath, name), source);
        if (!draft) { sendActionError(res, 404, '草稿不存在或已失效：' + name); return; }
        const body = await readFormBody(req);
        const ids = body.getAll('ids');
        try {
          const approved = approveStudioEntries(draft.context, ids, body.get('approvedBy') ?? '');
          const next = { ...draft, context: approved, updatedAt: new Date().toISOString() };
          writeStudioDraft(draftPath(ctx.workspace.rootPath, name), next);
          sendJson(res, 200, { ok: true, route: `studio.start?draft=${encodeURIComponent(name)}`, toast: toastFor('success', '已记录你的批准', `已批准 ${ids.length} 条产品决策，现在可以按规划创建项目。`) });
        } catch (error) {
          sendActionError(res, 400, error instanceof Error ? error.message : String(error));
        }
        return;
      }

      const appDraftCreate = /^\/api\/studio\/drafts\/([a-z0-9-]+)\/create$/.exec(pathname);
      if (method === 'POST' && appDraftCreate) {
        if (!ctx.workspace) { sendActionError(res, 400, '尚未打开本地工作区，请用 --workspace 指定已初始化的工作区。'); return; }
        const name = appDraftCreate[1] as string;
        const draft = readStudioDraft(draftPath(ctx.workspace.rootPath, name), source);
        if (!draft) { sendActionError(res, 404, '草稿不存在或已失效：' + name); return; }
        try {
          const created = await createStudioProjectFromDraft({
            workspaceRoot: ctx.workspace.rootPath,
            draft,
            ...(source === undefined ? {} : { source }),
          });
          sendJson(res, 200, { ok: true, route: 'projects.list', projectId: created.project.manifest.projectId, memberId: created.project.memberId, toast: toastFor('success', '项目已创建', `${created.project.memberId} 已加入项目列表。`) });
        } catch (error) {
          sendActionError(res, 400, error instanceof Error ? error.message : String(error));
        }
        return;
      }

      if (method === 'GET' && pathname === '/api/overlay') {
        const kind = url.searchParams.get('kind') ?? 'inspector';
        const resourceId = url.searchParams.get('resourceId') ?? '';
        const overlay = loadOverlay(ctx, kind, resourceId);
        if (overlay === null) { sendJson(res, 404, { error: `没有找到资源 ${resourceId} 的 ${kind} 内容。` }); return; }
        sendJson(res, 200, { kind, resourceId, title: overlay.title, data: overlay.data });
        return;
      }

      // 文档路由（ADR-20261230 D4）：一个路由一个目录路径，`/` 与 `/<route 目录>/` 出同一份文档。
      if (method === 'GET') {
        const requestedLayout = url.searchParams.get('layout') ?? 'console';
        const loadedLayout = loadShellLayout(requestedLayout, frontendDir);
        if (!loadedLayout.layout || !Object.prototype.hasOwnProperty.call(LAYOUT_STYLESHEETS, requestedLayout)) {
          sendHtml(res, 400, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>布局不可用</title></head><body><main><h1>布局不可用</h1><p>不支持的布局：${requestedLayout.replace(/[<>&"]/g, '')}。可用布局：${Object.keys(LAYOUT_STYLESHEETS).join('、')}。</p></main></body></html>`);
          return;
        }
        const legacyRoute = url.searchParams.get('route');
        const resolved = legacyRoute !== null && appRegistry().routes.has(legacyRoute)
          ? { routeId: legacyRoute, params: {} }
          : resolveRouteRequest(ctx, pathname, url.searchParams);
        if (resolved !== null) {
          // 目录路径是唯一地址：缺尾斜杠先重定向，避免同一页两个地址。
          if (pathname !== '/' && !pathname.endsWith('/')) {
            const query = url.searchParams.toString();
            res.writeHead(301, { location: `${routePath(resolved.routeId)}${query === '' ? '' : `?${query}`}`, 'cache-control': 'no-store' });
            res.end();
            return;
          }
          try {
            sendHtml(res, 200, renderShellDocument(ctx, { frontendDir, layoutId: requestedLayout, routeId: resolved.routeId, params: resolved.params }));
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            sendHtml(res, 500, `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>布局无法承载当前导航</title></head><body><main><h1>布局无法承载当前导航</h1><p>${message.replace(/[<>&"]/g, '')}</p></main></body></html>`);
          }
          return;
        }
      }

      sendHtml(res, 404, renderShellDocument(ctx, { frontendDir }));
    })().catch((error: unknown) => {
      if (!res.headersSent) sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) });
      else res.end();
    });
  });

  return {
    server,
    url: `http://${host}:${port}/`,
    ...(workspaceRoot === undefined ? {} : { workspaceRoot }),
  };
}

/** 解析 `--render-mode`：null 表示取值非法（调用方据此返回用法错误）。 */
function parseRenderMode(value: string | undefined): RenderMode | null {
  return value === 'static' || value === 'ssr' || value === 'csr' ? value : null;
}

function usage(): string {
  return [
    'Kaiwu 统一应用（五区 Shell · 本地模式）',
    '',
    '用法：node kaiwu.ts app [--workspace <工作区目录>] [--port <端口>] [--host <地址>]',
    '',
    '  --workspace  指定本地工作区（默认：KAIWU_APP_WORKSPACE → 当前目录向上查找 → ../Kaiwu）',
    '  --port       本地端口（默认 4319）',
    '  --host       监听地址（默认 127.0.0.1，仅本机）',
    '  --render-mode 渲染时机：ssr（默认，首屏服务端渲染）| csr（首屏只出壳，数据由客户端拉取）| static（构建期出静态页）',
    '',
    '统一应用消费 platform/frontend 资产与 platform/modules 业务模块；不登录、不建账号。',
  ].join('\n');
}

/** 运行统一应用命令行（监听本机回环地址直到进程结束）；开发入口与发布包 bin 共用。 */
export async function runAppCli(argv: readonly string[], options: { resourcesRoot?: string } = {}): Promise<number> {
  let workspace: string | undefined;
  let port = Number(process.env.KAIWU_APP_PORT || 4319);
  let host = '127.0.0.1';
  let renderMode: RenderMode | null | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] as string;
    if (arg === '--help' || arg === '-h') { console.log(usage()); return 0; }
    if (arg === '--workspace') { workspace = argv[index + 1]; index += 1; continue; }
    if (arg.startsWith('--workspace=')) { workspace = arg.slice('--workspace='.length); continue; }
    if (arg === '--port') { port = Number(argv[index + 1]); index += 1; continue; }
    if (arg.startsWith('--port=')) { port = Number(arg.slice('--port='.length)); continue; }
    if (arg === '--host') { host = argv[index + 1] ?? host; index += 1; continue; }
    if (arg.startsWith('--host=')) { host = arg.slice('--host='.length); continue; }
    if (arg === '--render-mode') { renderMode = parseRenderMode(argv[index + 1]); index += 1; continue; }
    if (arg.startsWith('--render-mode=')) { renderMode = parseRenderMode(arg.slice('--render-mode='.length)); continue; }
    console.error('未知参数：' + arg + '\n\n' + usage());
    return 2;
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error('--port 必须是 1-65535 的整数'); return 2; }
  if (renderMode === null) { console.error('--render-mode 只接受 static / ssr / csr'); return 2; }
  const declared = renderMode ?? undefined;
  const handle = createAppServer({
    ...(workspace === undefined ? {} : { workspace }),
    ...(declared === undefined ? {} : { renderMode: declared }),
    ...(options.resourcesRoot === undefined ? {} : { resourcesRoot: options.resourcesRoot }),
    port,
    host,
  });
  await new Promise<void>((resolve, reject) => {
    handle.server.once('error', reject);
    handle.server.listen(port, host, () => resolve());
  });
  console.log(`[app] 已启动：http://${host}:${port}/`);
  console.log(`[app] 渲染时机：${declared ?? 'ssr'}`);
  console.log(`[app] 工作区：${handle.workspaceRoot ?? '（未打开，可在页面提示中初始化后通过 --workspace 指定）'}`);
  console.log('[app] 仅监听本机回环地址；Ctrl+C 停止。');
  const shutdown = (): void => { handle.server.close(() => process.exit(0)); };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  return 0;
}

