#!/usr/bin/env node
/**
 * Kaiwu Studio — platform-embedded local visual workspace.
 * Runs with `node kaiwu.ts studio`; no account, no cloud database, no separate project.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listProductProfiles } from '../tools/create-product.ts';
import { installPlatformPorts } from '../../tooling/workspace/manager/adapters/platform.ts';
import { initializeWorkspace, findWorkspaceRoot, loadWorkspace } from '../../tooling/workspace/manager/workspace.ts';

installPlatformPorts();
import {
  approveStudioEntries,
  createStudioProject,
  draftPath,
  loadStudioProjects,
  planStudioContext,
  readStudioContext,
  slugify,
  validateStudioContext,
  writeStudioContext,
  type StudioContext,
  type StudioProject,
} from './core.ts';
import {
  renderCapabilities,
  renderDashboard,
  renderDraft,
  renderError,
  renderProject,
  renderWorkspace,
  renderWorkspaceSetup,
  type CatalogEntry,
} from './ui.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CATALOG_FILE = path.resolve(HERE, '../governance/standards/能力资产目录.json');
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

export interface StudioServerOptions {
  workspace?: string;
  port?: number;
  host?: string;
}

export interface StudioServerHandle {
  server: http.Server;
  url: string;
  workspaceRoot?: string;
}

function isWorkspaceRoot(candidate: string): string | undefined {
  const resolved = path.resolve(candidate);
  if (!fs.existsSync(path.join(resolved, 'kaiwu.workspace.json')) && !fs.existsSync(path.join(resolved, '.kaiwu', 'workspace.local.json'))) return undefined;
  try {
    return fs.realpathSync(resolved);
  } catch {
    return undefined;
  }
}

function resolveInitialWorkspace(explicit: string | undefined): string | undefined {
  if (explicit) return isWorkspaceRoot(explicit) ?? path.resolve(explicit);
  const fromEnv = process.env.KAIWU_STUDIO_WORKSPACE;
  if (fromEnv) return isWorkspaceRoot(fromEnv) ?? path.resolve(fromEnv);
  const found = findWorkspaceRoot(process.cwd());
  if (found) return found;
  const sibling = path.resolve(process.cwd(), '../Kaiwu');
  return isWorkspaceRoot(sibling);
}

function readCatalog(): CatalogEntry[] {
  try {
    const raw = JSON.parse(fs.readFileSync(CATALOG_FILE, 'utf8')) as { entries?: CatalogEntry[] };
    return Array.isArray(raw.entries) ? raw.entries : [];
  } catch {
    return [];
  }
}

function sendHtml(res: http.ServerResponse, status: number, html: string): void {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(html);
}

function sendJson(res: http.ServerResponse, status: number, value: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value, null, 2));
}

function redirect(res: http.ServerResponse, location: string): void {
  res.writeHead(303, { location });
  res.end();
}

function readBody(req: http.IncomingMessage): Promise<URLSearchParams> {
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
    req.on('end', () => resolve(new URLSearchParams(Buffer.concat(chunks).toString('utf8'))));
    req.on('error', reject);
  });
}

function readDraft(workspaceRoot: string, name: string): StudioContext | undefined {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) return undefined;
  const file = draftPath(workspaceRoot, name);
  if (!fs.existsSync(file)) return undefined;
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
    return validateStudioContext(value).length === 0 ? value as StudioContext : undefined;
  } catch {
    return undefined;
  }
}

function servePreview(req: http.IncomingMessage, res: http.ServerResponse, project: StudioProject, relative: string): void {
  const dist = path.join(project.rootPath, 'dist');
  let realDist: string;
  try {
    realDist = fs.realpathSync(dist);
  } catch {
    sendHtml(res, 404, renderError('暂无预览', '这个项目还没有 dist/ 构建产物。', project.rootPath));
    return;
  }
  const candidate = path.resolve(realDist, relative === '' ? 'index.html' : relative);
  if (candidate !== realDist && !candidate.startsWith(realDist + path.sep)) {
    sendHtml(res, 403, renderError('禁止访问', '预览路径越界。', project.rootPath));
    return;
  }
  let realFile: string;
  try {
    realFile = fs.realpathSync(candidate);
  } catch {
    sendHtml(res, 404, renderError('文件不存在', '预览文件不存在。', project.rootPath));
    return;
  }
  if (!realFile.startsWith(realDist + path.sep) && realFile !== realDist) {
    sendHtml(res, 403, renderError('禁止访问', '预览路径越界。', project.rootPath));
    return;
  }
  const stat = fs.statSync(realFile);
  if (!stat.isFile()) {
    sendHtml(res, 404, renderError('文件不存在', '预览路径不是文件。', project.rootPath));
    return;
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(realFile)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(realFile).pipe(res);
}

export function createStudioServer(options: StudioServerOptions = {}): StudioServerHandle {
  const port = options.port ?? 4317;
  const host = options.host ?? '127.0.0.1';
  let workspaceRoot: string | undefined = resolveInitialWorkspace(options.workspace);
  const profiles = listProductProfiles();

  const projects = async (): Promise<StudioProject[]> => {
    if (!workspaceRoot) return [];
    try {
      return await loadStudioProjects(workspaceRoot);
    } catch {
      return [];
    }
  };

  const server = http.createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? '/', `http://${host}:${port}`);
      const pathname = decodeURIComponent(url.pathname);
      const method = req.method ?? 'GET';

      if (method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, { ok: true, product: 'kaiwu-studio', embedded: true, workspaceRoot: workspaceRoot ?? null, projects: (await projects()).length });
        return;
      }

      if (method === 'GET' && pathname === '/') {
        if (!workspaceRoot) { sendHtml(res, 200, renderWorkspaceSetup()); return; }
        try {
          const list = await projects();
          sendHtml(res, 200, renderDashboard(workspaceRoot, list, profiles));
        } catch (error) {
          sendHtml(res, 200, renderWorkspaceSetup(error instanceof Error ? error.message : String(error)));
        }
        return;
      }

      if (method === 'POST' && pathname === '/workspace/init') {
        const body = await readBody(req);
        const dir = (body.get('path') ?? '').trim();
        if (!dir) { sendHtml(res, 400, renderWorkspaceSetup('请填写工作区目录')); return; }
        try {
          const result = await initializeWorkspace({ dir, ...(body.get('name')?.trim() ? { name: body.get('name')!.trim() } : {}), cwd: process.cwd() });
          workspaceRoot = result.rootPath;
          redirect(res, '/');
        } catch (error) {
          sendHtml(res, 400, renderWorkspaceSetup(error instanceof Error ? error.message : String(error)));
        }
        return;
      }

      if (method === 'POST' && pathname === '/workspace/open') {
        const body = await readBody(req);
        const dir = (body.get('path') ?? '').trim();
        const root = dir ? isWorkspaceRoot(dir) : undefined;
        if (!root) { sendHtml(res, 400, renderWorkspaceSetup('目录不是已初始化的 Kaiwu 工作区：' + dir)); return; }
        try {
          await loadWorkspace(root);
          workspaceRoot = root;
          redirect(res, '/');
        } catch (error) {
          sendHtml(res, 400, renderWorkspaceSetup(error instanceof Error ? error.message : String(error)));
        }
        return;
      }

      if (method === 'GET' && pathname === '/workspace') {
        if (!workspaceRoot) { sendHtml(res, 200, renderWorkspaceSetup()); return; }
        sendHtml(res, 200, renderWorkspace(workspaceRoot, await projects()));
        return;
      }

      if (method === 'GET' && pathname === '/capabilities') {
        const q = url.searchParams.get('q') ?? '';
        sendHtml(res, 200, renderCapabilities(readCatalog(), q));
        return;
      }

      if (method === 'POST' && pathname === '/plan') {
        if (!workspaceRoot) { sendHtml(res, 400, renderWorkspaceSetup('请先选择工作区')); return; }
        const body = await readBody(req);
        const requirement = (body.get('requirement') ?? '').trim();
        const name = slugify(body.get('name')?.trim() || requirement);
        try {
          const context = planStudioContext(requirement, { name });
          const chosenTemplate = body.get('template')?.trim();
          if (chosenTemplate && profiles.some((profile) => profile.kind === chosenTemplate)) {
            const entry = context.entries.find((item) => item.id === 'suggestion-template');
            if (entry) entry.statement = `建议模板：${chosenTemplate}（用户在创建表单中选择的模板提示；需显式批准）`;
          }
          writeStudioContext(draftPath(workspaceRoot, name), context);
          redirect(res, `/drafts/${encodeURIComponent(name)}`);
        } catch (error) {
          sendHtml(res, 400, renderError('无法生成上下文', error instanceof Error ? error.message : String(error), workspaceRoot));
        }
        return;
      }

      const draftMatch = /^\/drafts\/([a-z0-9-]+)$/.exec(pathname);
      if (method === 'GET' && draftMatch) {
        if (!workspaceRoot) { sendHtml(res, 400, renderWorkspaceSetup()); return; }
        const name = draftMatch[1] as string;
        const draft = readDraft(workspaceRoot, name);
        if (!draft) { sendHtml(res, 404, renderError('草稿不存在', '草稿可能已被创建或删除。', workspaceRoot)); return; }
        sendHtml(res, 200, renderDraft(name, draft, profiles));
        return;
      }

      const draftApproveMatch = /^\/drafts\/([a-z0-9-]+)\/approve$/.exec(pathname);
      if (method === 'POST' && draftApproveMatch) {
        if (!workspaceRoot) { sendHtml(res, 400, renderWorkspaceSetup()); return; }
        const name = draftApproveMatch[1] as string;
        const draft = readDraft(workspaceRoot, name);
        if (!draft) { sendHtml(res, 404, renderError('草稿不存在', '草稿可能已被创建或删除。', workspaceRoot)); return; }
        const body = await readBody(req);
        try {
          const approved = approveStudioEntries(draft, body.getAll('ids'), body.get('approvedBy') ?? '');
          const template = body.get('template')?.trim();
          const created = await createStudioProject({ workspaceRoot, context: approved, name, ...(template ? { template } : {}) });
          fs.rmSync(draftPath(workspaceRoot, name), { force: true });
          redirect(res, `/projects/${encodeURIComponent(created.project.memberId)}`);
        } catch (error) {
          sendHtml(res, 400, renderDraft(name, draft, profiles, error instanceof Error ? error.message : String(error)));
        }
        return;
      }

      const projectApproveMatch = /^\/projects\/([A-Za-z0-9._:-]+)\/approve$/.exec(pathname);
      if (method === 'POST' && projectApproveMatch) {
        if (!workspaceRoot) { sendHtml(res, 400, renderWorkspaceSetup()); return; }
        const memberId = projectApproveMatch[1] as string;
        const list = await projects();
        const project = list.find((item) => item.memberId === memberId);
        if (!project?.context) { sendHtml(res, 404, renderError('项目不存在', '找不到该项目或上下文。', workspaceRoot)); return; }
        const body = await readBody(req);
        try {
          const approved = approveStudioEntries(project.context, body.getAll('ids'), body.get('approvedBy') ?? '');
          writeStudioContext(project.contextPath, approved);
          redirect(res, `/projects/${encodeURIComponent(memberId)}`);
        } catch (error) {
          const previewAvailable = fs.existsSync(path.join(project.rootPath, 'dist', 'index.html'));
          sendHtml(res, 400, renderProject(project, previewAvailable, error instanceof Error ? error.message : String(error)));
        }
        return;
      }

      const projectMatch = /^\/projects\/([A-Za-z0-9._:-]+)$/.exec(pathname);
      if (method === 'GET' && projectMatch) {
        if (!workspaceRoot) { sendHtml(res, 400, renderWorkspaceSetup()); return; }
        const memberId = projectMatch[1] as string;
        const project = (await projects()).find((item) => item.memberId === memberId);
        if (!project) { sendHtml(res, 404, renderError('项目不存在', '工作区中没有这个项目。', workspaceRoot)); return; }
        const previewAvailable = fs.existsSync(path.join(project.rootPath, 'dist', 'index.html'));
        sendHtml(res, 200, renderProject(project, previewAvailable));
        return;
      }

      const previewMatch = /^\/preview\/([A-Za-z0-9._:-]+)(?:\/(.*))?$/.exec(pathname);
      if (method === 'GET' && previewMatch) {
        if (!workspaceRoot) { sendHtml(res, 400, renderWorkspaceSetup()); return; }
        const memberId = previewMatch[1] as string;
        const relative = previewMatch[2] ?? '';
        const project = (await projects()).find((item) => item.memberId === memberId);
        if (!project) { sendHtml(res, 404, renderError('项目不存在', '工作区中没有这个项目。', workspaceRoot)); return; }
        servePreview(req, res, project, relative);
        return;
      }

      sendHtml(res, 404, renderError('页面不存在', '没有找到这个页面。', workspaceRoot));
    })().catch((error) => {
      if (!res.headersSent) sendHtml(res, 500, renderError('Studio 内部错误', error instanceof Error ? error.message : String(error), workspaceRoot));
      else res.end();
    });
  });

  return {
    server,
    url: `http://${host}:${port}/`,
    ...(workspaceRoot === undefined ? {} : { workspaceRoot }),
  };
}

function usage(): string {
  return [
    'Kaiwu Studio（平台内嵌本地工作区）',
    '',
    '用法：node kaiwu.ts studio [--workspace <工作区目录>] [--port <端口>] [--host <地址>]',
    '',
    '  --workspace  指定本地工作区（默认：当前目录向上查找，或 ../Kaiwu）',
    '  --port       本地端口（默认 4317）',
    '  --host       监听地址（默认 127.0.0.1，仅本机）',
    '',
    'Studio 不登录、不建账号、不独立成库；项目、决策与证据写回工作区/项目文件。',
  ].join('\n');
}

async function main(argv: readonly string[]): Promise<number> {
  let workspace: string | undefined;
  let port = Number(process.env.KAIWU_STUDIO_PORT || 4317);
  let host = '127.0.0.1';
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] as string;
    if (arg === '--help' || arg === '-h') { console.log(usage()); return 0; }
    if (arg === '--workspace') { workspace = argv[index + 1]; index += 1; continue; }
    if (arg.startsWith('--workspace=')) { workspace = arg.slice('--workspace='.length); continue; }
    if (arg === '--port') { port = Number(argv[index + 1]); index += 1; continue; }
    if (arg.startsWith('--port=')) { port = Number(arg.slice('--port='.length)); continue; }
    if (arg === '--host') { host = argv[index + 1] ?? host; index += 1; continue; }
    if (arg.startsWith('--host=')) { host = arg.slice('--host='.length); continue; }
    console.error('未知参数：' + arg + '\n\n' + usage());
    return 2;
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error('--port 必须是 1-65535 的整数'); return 2; }
  const handle = createStudioServer({ ...(workspace === undefined ? {} : { workspace }), port, host });
  await new Promise<void>((resolve, reject) => {
    handle.server.once('error', reject);
    handle.server.listen(port, host, () => resolve());
  });
  console.log(`[studio] 已启动：http://${host}:${port}/`);
  console.log(`[studio] 工作区：${handle.workspaceRoot ?? '（未选择，可在页面中初始化或打开）'}`);
  console.log('[studio] 仅监听本机回环地址；Ctrl+C 停止。');
  const shutdown = (): void => { handle.server.close(() => process.exit(0)); };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  return 0;
}

const invokedDirectly = process.argv[1] !== undefined && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  main(process.argv.slice(2)).catch((error) => {
    console.error('[studio] ' + (error instanceof Error ? error.message : String(error)));
    process.exitCode = 1;
  });
}

export { main as runStudioServer };
