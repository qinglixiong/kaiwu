#!/usr/bin/env node
/**
 * Kaiwu 统一应用入口（第二层 composition root）。
 * `node kaiwu.ts app [--workspace <目录>] [--port 4319]`：只监听本机，无账号，五区 Shell 由 platform/frontend 资产提供。
 */
import '../../runtime-env.ts';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAppContext, resolveAppWorkspace } from '../../context.ts';
import { appNavigation, appRegistry, bottomStatus, defaultRouteId, loadOverlay, moduleForRoute, renderModulePageData, renderRoute } from '../../registry.ts';
import { DEFAULT_CLIENT_RUNTIME } from '../../clients/index.ts';
import { createAppDocumentHost } from '../../host.ts';
import { installConsoleModules } from '../../platform-modules.ts';
import { APP_CLIENT_ROUTE, PREVIEW_CLIENT_ROUTE, contextFingerprint, renderNavigationUpdate, renderShellDocument } from '../../render.ts';
import { memoized, memoizedAsync, trackReadText } from '../../fs-track.ts';
import { createHash } from 'node:crypto';
import { ASSET_ROUTES, FORM_LAYOUT_STYLESHEETS } from '../../assets.ts';
import type { AppContext, ModulePageEntry, RenderMode } from '../../types.ts';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ReactToast } from '../../renderers/react/ui.ts';
import { renderPageHtml } from '../../page-html.ts';
import { shellFormIds, loadShellLayout, readShellAlgorithms } from '../../shell.ts';
import { renderShowcasePreview } from '../../showcase/index.ts';
import { renderDiagnosisIndex, renderShellDiagnosis } from '../../showcase/diagnosis.ts';
import {
  approveStudioEntries,
  createStudioDraft,
  createStudioProjectFromDraft,
  draftPath,
  readStudioDraft,
  replaceDraftPlan,
  writeStudioDraft,
  type StudioPlan,
} from '../../../studio-core/core.ts';
/**
 * 可用布局清单 = 已注册实现 + 形态资产目录：每一套形态本身就是一套可切布局。
 * 值是该外壳登记的算法档 id 列表，宿主的 `?algorithm=` 只认这份清单——不另抄一份。
 */
const shellLayouts = (frontendDir: string): Readonly<Record<string, readonly string[]>> =>
  Object.fromEntries(shellFormIds(frontendDir).map((id) => [
    id,
    readShellAlgorithms(id, frontendDir).map((algorithm) => (algorithm as { id: string }).id),
  ] as const));

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(HERE, '../..');
const FRONTEND = path.resolve(HERE, '../../../frontend');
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

/** 已序列化 JSON 文本按不可变响应对象实例复用：上游 memoized 返回同一实例时免每次重跑 JSON.stringify，字节完全一致。 */
const jsonTextCache = new WeakMap<object, string>();

function sendJson(res: http.ServerResponse, status: number, value: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  if (value !== null && typeof value === 'object') {
    const cached = jsonTextCache.get(value);
    if (cached !== undefined) { res.end(cached); return; }
    const text = JSON.stringify(value);
    jsonTextCache.set(value, text);
    res.end(text);
    return;
  }
  res.end(JSON.stringify(value));
}

/** 静态样式表：正文走 fs-track 记忆（粗时钟窗口内比对摘要），ETag 取正文哈希强校验，命中回 304、正文变动必换 ETag。 */
function sendCss(req: http.IncomingMessage, res: http.ServerResponse, file: string): void {
  try {
    const asset = memoized(`css:body:${file}`, () => {
      const body = trackReadText(file);
      return { body, etag: `"sha256-${createHash('sha256').update(body).digest('hex').slice(0, 32)}"` };
    });
    const headers = {
      'content-type': 'text/css; charset=utf-8',
      'cache-control': 'no-cache',
      etag: asset.etag,
    };
    if (req.headers['if-none-match'] === asset.etag) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
    res.writeHead(200, headers);
    res.end(asset.body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('/* asset not found */');
  }
}

interface DevClientBundleCacheSlot {
  entry: string;
  inputs: readonly string[];
  signature: string;
  inFlight?: Promise<void>;
}

/** 开发态 bundle 缓存按产物绝对路径记录；只有打包输入未变化且入口一致时才复用磁盘产物。 */
const devClientBundleCache = new Map<string, DevClientBundleCacheSlot>();

async function ensureDevClientBundle(
  outfile: string,
  entry: string,
  rebuild: (options: { outfile: string; entry: string }) => Promise<{ file: string; inputs: readonly string[] }>,
  signatureOf: (inputs: readonly string[]) => string,
): Promise<string> {
  let slot = devClientBundleCache.get(outfile);
  if (slot === undefined || slot.entry !== entry) {
    slot = { entry, inputs: [], signature: '' };
    devClientBundleCache.set(outfile, slot);
  }
  for (;;) {
    if (slot.inFlight !== undefined) {
      await slot.inFlight;
      continue;
    }
    if (slot.inputs.length > 0 && fs.existsSync(outfile) && signatureOf(slot.inputs) === slot.signature) {
      return outfile;
    }
    const task = (async () => {
      const built = await rebuild({ outfile, entry });
      slot.inputs = built.inputs;
      slot.signature = signatureOf(built.inputs);
    })();
    slot.inFlight = task;
    try {
      await task;
    } finally {
      delete slot.inFlight;
    }
  }
}

/**
 * 客户端入口包（统一应用 / 资产预览）共用一条发送路径。
 *
 * 发布态优先直发预生成产物；开发态（fallback）按打包输入文件新鲜度失效重打，
 * 避免源码更新后服务端 SSR 已是新版、浏览器却仍被旧 `client.js` 覆盖回旧页面。
 */
export async function sendClientBundle(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  options: AppServerOptions,
  bundle: { resources: string; fallback: string; entry: string },
): Promise<void> {
  const published = options.resourcesRoot === undefined ? undefined : path.join(options.resourcesRoot, bundle.resources);
  const devOutfile = path.join(APP_ROOT, bundle.fallback);
  let file: string;
  if (published !== undefined && fs.existsSync(published)) {
    file = published;
  } else {
    // 仅开发态按需构建；发布包由打包阶段预生成，运行期不依赖 esbuild。
    const { buildAppClient, clientInputsSignature } = await import('../../../tools/build-app-client.ts');
    file = await ensureDevClientBundle(devOutfile, bundle.entry, buildAppClient, clientInputsSignature);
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
  // 组合根：控制台应用清单在这里安装；产品入口已经装配过自己的清单就不覆盖。
  installConsoleModules();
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
          view: url.searchParams.get('view'),
          theme: url.searchParams.get('theme'),
          end: url.searchParams.get('end'),
          themeFamily: url.searchParams.get('themeFamily'),
          case: url.searchParams.get('case'),
          algorithm: url.searchParams.get('algorithm'),
        }, frontendDir);
        sendHtml(res, result.status, result.html);
        return;
      }

      // 外壳诊断是预览之外的独立工具：预览只呈现真实界面，审计信息在另一张页面上。
      if (method === 'GET' && pathname === '/assets/diagnose') {
        const page = renderDiagnosisIndex(frontendDir);
        sendHtml(res, page.status, page.html);
        return;
      }

      const diagnoseMatch = /^\/assets\/diagnose\/([a-z0-9-]+)$/.exec(pathname);
      if (method === 'GET' && diagnoseMatch) {
        const page = renderShellDiagnosis(diagnoseMatch[1] as string, {
          algorithm: url.searchParams.get('algorithm'),
          end: url.searchParams.get('end'),
        }, frontendDir);
        sendHtml(res, page.status, page.html);
        return;
      }

      if (method === 'GET' && pathname === PREVIEW_CLIENT_ROUTE) {
        await sendClientBundle(req, res, options, { resources: 'app/preview-client.js', fallback: 'generated/preview-client.js', entry: DEFAULT_CLIENT_RUNTIME.previewEntry });
        return;
      }

      const assetRel = ASSET_ROUTES[pathname];
      if (method === 'GET' && assetRel !== undefined) { sendCss(req, res, path.resolve(frontendDir, assetRel)); return; }

      const ctx: AppContext = await loadAppContext({
        ...(workspaceRoot === undefined ? {} : { workspace: workspaceRoot }),
        ...(options.renderMode === undefined ? {} : { renderMode: options.renderMode }),
        cwd: options.cwd ?? process.cwd(),
        ...(options.resourcesRoot === undefined ? {} : { resourcesRoot: options.resourcesRoot }),
      });

      if (method === 'GET' && pathname === APP_CLIENT_ROUTE) {
        const clientFramework = ctx.renderer?.framework ?? DEFAULT_CLIENT_RUNTIME.framework;
        await sendClientBundle(req, res, options, {
          resources: clientFramework === 'react' ? 'app/client.js' : `app/client.${clientFramework}.js`,
          fallback: clientFramework === 'react' ? 'generated/client.js' : `generated/client.${clientFramework}.js`,
          entry: ctx.renderer?.clientEntry ?? DEFAULT_CLIENT_RUNTIME.consoleEntry,
        });
        return;
      }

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
          counts: { profiles: ctx.profiles.length, catalog: ctx.catalog.length, studioDrafts: ctx.studioDrafts.length, pendingStudioDrafts: ctx.pendingStudioDrafts.length, showcase: ctx.showcase.length, showcaseStories: ctx.showcase.reduce((sum, item) => sum + item.views.length, 0) },
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/navigation') {
        const routeId = url.searchParams.get('route') ?? defaultRouteId();
        if (!appRegistry().routes.has(routeId)) { sendJson(res, 404, { error: '没有找到这个路由：' + routeId }); return; }
        const layoutId = url.searchParams.get('layout') ?? 'region-5';
        const layout = loadShellLayout(layoutId, frontendDir);
        if (!layout.layout) { sendJson(res, 400, { error: '布局不可用：' + layoutId }); return; }
        const params: Record<string, string> = {};
        for (const [key, value] of url.searchParams.entries()) if (key !== 'route' && key !== 'layout') params[key] = value;
        try {
          sendJson(res, 200, await renderNavigationUpdate(ctx, layoutId, routeId, params, frontendDir));
        } catch (error) {
          sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) });
        }
        return;
      }

      if (method === 'GET' && pathname === '/api/data') {
        const pageEntry = (routeId: string): ModulePageEntry | undefined => moduleForRoute(routeId)?.pages[routeId];
        const routeId = url.searchParams.get('route') ?? defaultRouteId();
        if (!appRegistry().routes.has(routeId)) { sendJson(res, 404, { error: '没有找到这个路由：' + routeId }); return; }
        const layoutId = url.searchParams.get('layout') ?? 'region-5';
        if (loadShellLayout(layoutId, frontendDir).layout === null) { sendJson(res, 400, { error: '布局不可用：' + layoutId }); return; }
        const params: Record<string, string> = {};
        for (const [key, value] of url.searchParams.entries()) if (key !== 'route' && key !== 'layout') params[key] = value;
        const paramsKey = JSON.stringify(Object.entries(params).sort());
        const Page = pageEntry(routeId);
        if (Page === undefined) {
          sendJson(res, 409, { error: `路由 ${routeId} 没有页面登记，无法按数据渲染。`, route: routeId });
          return;
        }
        // 与文档缓存同一失效口径：contextFingerprint 兜住 ctx 派生变化，渲染期 track* 依赖由 fs-track 登记并上抛。
        const payload = await memoizedAsync(`api-data:${contextFingerprint(ctx)}:${rendererFramework(ctx)}:${layoutId}:${routeId}:${paramsKey}:${frontendDir}`, async () => {
          const loaded = await renderModulePageData(Page, ctx, params);
          const navigation = await renderNavigationUpdate(ctx, layoutId, routeId, params, frontendDir);
          return { route: routeId, title: loaded?.title ?? routeId, data: loaded?.data, navigation };
        });
        sendJson(res, 200, payload);
        return;
      }

      if (method === 'GET' && pathname === '/api/page') {
        const routeId = url.searchParams.get('route') ?? defaultRouteId();
        if (!appRegistry().routes.has(routeId)) {
          sendJson(res, 404, { error: '没有找到这个页面：' + routeId });
          return;
        }
        const layoutId = url.searchParams.get('layout') ?? 'region-5';
        const params: Record<string, string> = {};
        for (const [key, value] of url.searchParams.entries()) if (key !== 'route' && key !== 'layout') params[key] = value;
        const page = await renderRoute(ctx, routeId, params);
        try {
          const navigation = await renderNavigationUpdate(ctx, layoutId, routeId, params, frontendDir);
          sendJson(res, 200, { route: routeId, title: page.title, html: await renderPageHtml(ctx, page), navigation });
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

      // 文档路由（ADR-20261230 D4）：判定集中在宿主入口，服务端只做 http 适配。
      if (method === 'GET') {
        const outcome = await createAppDocumentHost(ctx, {
          frontendDir,
          layouts: shellLayouts(frontendDir),
          requireLayout: (layoutId: string) => loadShellLayout(layoutId, frontendDir).layout !== null,
        }).resolve(url);
        if (outcome.kind === 'redirect') {
          res.writeHead(301, { location: outcome.location, 'cache-control': 'no-store' });
          res.end();
          return;
        }
        sendHtml(res, outcome.status, outcome.html);
        return;
      }

      sendHtml(res, 404, await renderShellDocument(ctx, { frontendDir }));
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
function rendererFramework(ctx: { renderer?: { framework: string } }): string {
  return ctx.renderer?.framework ?? 'react';
}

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

