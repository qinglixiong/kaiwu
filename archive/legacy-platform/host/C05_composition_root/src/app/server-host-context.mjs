// C05 应用宿主 · 宿主上下文装配与动作/页面处理助手（由 server.mjs 拆分）
// buildHostContext 完成发现/剖面/认证/项目 server 与 store 加载/雪碧图/CSS，并把各处理函数绑定到上下文 h。
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createLogger } from '#h01';
import { h } from '#a01';
import { discoverProjects, applyMount, SECTIONS } from './discover.mjs';
import { createAuthSelector } from './server-auth-selector.mjs';
import { createProjectStore } from './server-project-store.mjs';
import { buildIconSprite, readCss, setSpriteTagCache, HostError, httpError, send, redirect, withFlash, documentHtml } from './server-http.mjs';
import { renderShellWithPort, renderShellMainWithPort, normalizePageModel, buildNoticePageModel, ShellContractError } from './shell-port.mjs';
import { pageIconHref } from './shell.mjs';
import { buildSettingsView, resolveSettingsProject } from './settings-center.mjs';
import { ActionError, toActionError, toActionErrorBody } from './action-errors.mjs';

/* 设置中心保存偏好后的回跳地址：当前路径 + 当前查询串（去掉空值）。 */
function pageReturnTo(pathname, query = {}) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  const s = qs.toString();
  return s ? `${pathname}?${s}` : pathname;
}

export function resolveProfile(config, projects, profileName, { onlyExisting = false } = {}) {
  if (!profileName || profileName === 'dev') {
    return { profileName: 'dev', title: config.apps?.dev?.title ?? '开发入口', projects: projects.map((p) => ({ ...p, sections: SECTIONS })) };
  }
  const profile = config.apps?.[profileName];
  if (!profile) throw new Error(`未知装配剖面：${profileName}（可用：dev、${Object.keys(config.apps ?? {}).filter((k) => k !== 'dev').join('、')}）`);
  let mount = profile.mount ?? [];
  if (onlyExisting) mount = mount.filter((m) => projects.some((p) => p.id === m.project));
  const mounted = applyMount(projects, mount);
  if (!mounted.length) throw new Error(`剖面 ${profileName} 没有可挂载的项目`);
  return { profileName, title: profile.title ?? profileName, projects: mounted };
}

async function loadProjectServersAndStores(h) {
  for (const project of h.mounted) {
    const serverPath = project.serverFile;
    let mod = {};
    if (serverPath) {
      try {
        mod = (await import(pathToFileURL(serverPath).href)).default ?? {};
      } catch (e) {
        throw new Error(`项目 ${project.id} 的 server.mjs 加载失败：${e.message}`);
      }
    }
    h.servers.set(project.id, mod);
    const storeDir = h.projectDataRoot ? path.join(h.projectDataRoot, project.id) : project.dataDir;
    h.stores.set(project.id, createProjectStore(h.config?.backends?.data, { dir: storeDir, seed: mod.seed ?? {} }));
  }
}

async function loadView(h, page) {
  if (h.viewCache.has(page.viewFile)) return h.viewCache.get(page.viewFile);
  const mod = await import(pathToFileURL(page.viewFile).href);
  const fn = mod.default ?? mod.view;
  if (typeof fn !== 'function') throw new Error(`页面未导出默认视图函数：${page.viewFile}`);
  h.viewCache.set(page.viewFile, fn);
  return fn;
}

function baseCtx(h, { session, project, page, query = {}, extra = [], pathname, requestId = '', ip = '' }) {
  const db = h.stores.get(project.id);
  const section = page?.section ?? 'business';
  // 语义边界（R-SEM）：business 面只给能力与最小用户视图，不给 role/session/auth/config；
  // manage 面（系统管理）才暴露完整管理面。业务想读实现事实，先拿不到。
  const manage = section === 'manage';
  const ctx = {
    project,
    projects: h.mounted,
    page,
    module: page ? project.modules.find((m) => m.id === page.moduleId) : null,
    section,
    user: session.user,
    csrf: session.csrf,
    db,
    query,
    extra,
    path: pathname,
    requestId,
    ip,
    ...(manage ? { session, auth: h.auth, config: h.config } : {}),
    profile: h.profile.profileName,
    can: (act, sec = section) => h.auth.can(session, sec, act),
    require: (act, sec = section) => {
      if (!h.auth.can(session, sec, act)) throw httpError(403, '无权执行该操作');
    },
    // 统一审计出口：字段口径由宿主固定（actor/role/project/action/result/ip/requestId），项目只传动作与描述。
    audit: (action, detail, extraAudit = {}) => {
      h.auth.audit({
        actor: session.user.username,
        role: session.role?.id ?? session.user.role ?? '',
        project: project.id,
        action: `${project.id}.${action}`,
        detail: String(detail ?? ''),
        result: 'ok',
        ip,
        requestId,
        ...extraAudit,
      });
    },
    flash: { message: query.flash ?? '', error: query.error ?? '' },
  };
  return ctx;
}

/** 动作访问策略（默认拒绝）：必须显式声明 require:[动作,分区] 或 self:true（仅认证即可）。 */
function assertActionGuard(h, def, actionName, session) {
  if (def.self === true) return;
  if (Array.isArray(def.require) && def.require.length === 2) {
    const [act, sec] = def.require;
    if (typeof act === 'string' && typeof sec === 'string' && h.auth.can(session, sec, act)) return;
    throw httpError(403, '无权执行该操作', 'FORBIDDEN');
  }
  throw httpError(403, `动作未声明访问策略：${actionName}`, 'FORBIDDEN');
}

function resolveAction(h, project, actionName) {
  const server = h.servers.get(project.id);
  const raw = server.actions?.[actionName];
  if (typeof raw === 'function') return { run: raw };
  if (raw && typeof raw === 'object' && typeof raw.run === 'function') return raw;
  return null;
}

function auditFailure(h, { session, project, actionName, aerr, ip, requestId }) {
  h.auth.audit({
    actor: session?.user?.username ?? 'system',
    role: session?.role?.id ?? '',
    project: project?.id ?? '',
    action: `${project?.id ?? ''}.${actionName || 'unknown'}`,
    detail: aerr.message,
    result: aerr.status === 403 || aerr.status === 401 ? 'denied' : 'fail',
    code: aerr.code,
    ip,
    requestId,
  });
}

function visibleMounted(h, session) {
  return h.mounted.map((p) => {
    const modules = p.modules
      .filter((m) => h.auth.can(session, m.section, 'view'))
      .map((m) => ({ ...m, pages: m.pages.filter((pg) => !pg.hidden) }))
      .filter((m) => m.pages.length > 0);
    return { ...p, modules, pages: modules.flatMap((m) => m.pages) };
  });
}

function sendPartialPage(h, { res, shellRequest, settings, appearanceProject, pageModel, page, shellTitle, pathname, query, project }) {
  let fragment;
  try {
    fragment = renderShellMainWithPort(shellRequest);
  } catch (e) {
    if (e instanceof ShellContractError) { send(res, 500, 'text/plain; charset=utf-8', `壳契约错误：${e.message}`); return; }
    throw e;
  }
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  const qstr = qs.toString();
  const brand = settings?.preferences?.theme ?? appearanceProject?.theme ?? h.config.design?.theme ?? 'standard';
  const payload = {
    protocol: 'kaiwu-shell-navigation@1',
    url: qstr ? `${pathname}?${qstr}` : pathname,
    title: `${shellTitle} · ${h.config.name ?? '开物'}`,
    pageTitle: shellTitle,
    pageIcon: pageIconHref(pageModel.icon ?? page.icon),
    shell: fragment.shellKind,
    projectId: project.id,
    brand,
    fallback: fragment.fallback,
    navigation: fragment.navigation,
    regions: { main: fragment.mainHtml, overlay: fragment.overlayHtml },
  };
  send(res, 200, 'application/json; charset=utf-8', JSON.stringify(payload), { Vary: 'X-Kaiwu-Partial' });
}

async function renderPage(h, { req = null, res, session, project, page, query, extra, pathname, flashOverride, status = 200 }) {
  const view = await loadView(h, page);
  const ctx = baseCtx(h, { session, project, page, query, extra, pathname });
  if (flashOverride) ctx.flash = flashOverride;
  let content;
  try {
    content = await view(ctx);
  } catch (e) {
    if (e instanceof HostError) {
      const noticeModel = buildNoticePageModel({ page, title: '无权访问', content: h('div', { class: 'app-card' }, e.message) });
      const noticeSettings = buildSettingsView({ platformDir: h.platformDir, session, returnTo: pageReturnTo(pathname, query) });
      const noticeProject = resolveSettingsProject(h.platformDir, project, noticeSettings.preferences);
      const noticeBody = renderShellWithPort({ platformDir: h.platformDir, mounted: visibleMounted(h, session), currentProject: noticeProject, currentPage: page, title: '无权访问', session, settings: noticeSettings, profileName: h.profile.profileName, flash: { error: e.message }, pageModel: noticeModel });
      send(res, e.status, 'text/html; charset=utf-8', documentHtml({ title: '无权访问', config: h.config, project: noticeProject, body: noticeBody, sprite: h.sprite, settings: noticeSettings }));
      return;
    }
    if (e instanceof ShellContractError) { send(res, 500, 'text/plain; charset=utf-8', `壳契约错误：${e.message}`); return; }
    throw e;
  }
  let pageModel;
  try { pageModel = normalizePageModel(page, content); } catch (e) {
    if (e instanceof ShellContractError) { send(res, 500, 'text/plain; charset=utf-8', `页面模型错误：${e.message}`); return; }
    throw e;
  }
  const shellMounted = visibleMounted(h, session);
  const currentProject = shellMounted.find((p) => p.id === project.id) ?? project;
  const shellTitle = pageModel.title || page.title;
  // 设置中心：账号投影 + 账号偏好（外壳/主题套）解析出的有效外观；壳与文档 <html data-brand> 共用同一份
  const returnTo = pageReturnTo(pathname, query);
  const settings = buildSettingsView({ platformDir: h.platformDir, session, returnTo });
  const appearanceProject = resolveSettingsProject(h.platformDir, currentProject, settings.preferences);
  const shellRequest = {
    platformDir: h.platformDir,
    mounted: shellMounted,
    currentProject: appearanceProject,
    currentPage: page,
    title: shellTitle,
    session,
    settings,
    returnTo,
    profileName: h.profile.profileName,
    flash: ctx.flash,
    query,
    pageModel,
  };
  if (String(req?.headers?.['x-kaiwu-partial'] ?? '') === '1') {
    sendPartialPage(h, { res, shellRequest, settings, appearanceProject, pageModel, page, shellTitle, pathname, query, project });
    return;
  }
  let body;
  try {
    body = renderShellWithPort(shellRequest);
  } catch (e) {
    if (e instanceof ShellContractError) { send(res, 500, 'text/plain; charset=utf-8', `壳契约错误：${e.message}`); return; }
    throw e;
  }
  send(res, status, 'text/html; charset=utf-8', documentHtml({ title: shellTitle, config: h.config, body, sprite: h.sprite, project: appearanceProject, settings }));
}

async function handleAction(h, { req, res, session, project, page, input, query, pathname, extra, requestId, ip }) {
  const actionName = String(input._action ?? '');
  const def = resolveAction(h, project, actionName);
  if (!def) {
    const aerr = toActionError(httpError(404, `项目 ${project.id} 未登记动作：${actionName}`));
    auditFailure(h, { session, project, actionName, aerr, ip, requestId });
    throw new ActionError(aerr.code, aerr.message);
  }
  const ctx = baseCtx(h, { session, project, page, query, extra, pathname, requestId, ip });
  let result;
  try {
    assertActionGuard(h, def, actionName, session);
    result = await def.run({ ctx, input, query });
  } catch (e) {
    const aerr = toActionError(e);
    auditFailure(h, { session, project, actionName, aerr, ip, requestId });
    if (String(req.headers.accept ?? '').includes('application/json')) {
      send(res, aerr.status, 'application/json; charset=utf-8', JSON.stringify(toActionErrorBody(aerr, { requestId })));
      return;
    }
    redirect(res, withFlash(input._next || pathname, 'error', aerr.message));
    return;
  }
  if (result && result.redirect) {
    redirect(res, result.redirect);
    return;
  }
  const message = result?.message ?? '已保存';
  if (result?.ok === false) {
    redirect(res, withFlash(input._next || pathname, 'error', result.error ?? '操作失败'));
    return;
  }
  redirect(res, withFlash(input._next || pathname, 'flash', message));
}

async function handleApi(h, { req, res, session, project, actionName, input, query, requestId, ip }) {
  const def = resolveAction(h, project, actionName);
  if (!def) {
    const aerr = { code: 'NOT_FOUND', status: 404, message: `未登记动作：${actionName}` };
    auditFailure(h, { session, project, actionName, aerr, ip, requestId });
    send(res, 404, 'application/json; charset=utf-8', JSON.stringify(toActionErrorBody(aerr, { requestId })));
    return;
  }
  if (req.method === 'POST') {
    const token = req.headers['x-csrf-token'] ?? input._csrf;
    if (!token || token !== session.csrf) {
      const aerr = { code: 'FORBIDDEN', status: 403, message: 'CSRF 校验失败' };
      auditFailure(h, { session, project, actionName, aerr, ip, requestId });
      send(res, 403, 'application/json; charset=utf-8', JSON.stringify(toActionErrorBody(aerr, { requestId })));
      return;
    }
  }
  const actionSection = def.self === true || (Array.isArray(def.require) && def.require[1] === 'manage') ? 'manage' : 'business';
  const ctx = baseCtx(h, { session, project, page: { route: `/api/${project.id}`, section: actionSection }, query, pathname: '', requestId, ip });
  ctx.section = typeof input.section === 'string' ? input.section : 'business';
  try {
    assertActionGuard(h, def, actionName, session);
    const data = await def.run({ ctx, input, query });
    send(res, 200, 'application/json; charset=utf-8', JSON.stringify({ ok: true, data }));
  } catch (e) {
    const aerr = toActionError(e);
    auditFailure(h, { session, project, actionName, aerr, ip, requestId });
    send(res, aerr.status, 'application/json; charset=utf-8', JSON.stringify(toActionErrorBody(aerr, { requestId })));
  }
}

export async function buildHostContext(opts) {
  const {
    rootDir, config, profileName = 'dev', dataDir, projectDataRoot,
    host = '0.0.0.0', port, onlyExisting = false, quiet = false,
    initialAdminPassword, requireInitialPasswordChange, now,
    projectsRoot,
  } = opts;
  const h = { rootDir, config, profileName, host, port, quiet, projectDataRoot, initialAdminPassword };
  h.platformDir = path.join(rootDir, 'platform');
  /* projectsRoot：默认 <rootDir>/projects；测试或宿主托管外部项目目录时可显式指定，避免为验证造真实项目。 */
  h.projectsRoot = projectsRoot ? path.resolve(projectsRoot) : path.join(rootDir, 'projects');
  h.globalDataDir = dataDir || process.env.KAIWU_DATA_DIR || path.join(rootDir, '.local', 'app-data');
  h.discovery = discoverProjects(h.projectsRoot, h.config);
  if (h.discovery.errors.length && !quiet) for (const e of h.discovery.errors) console.error(`[项目发现] ${e}`);
  h.profile = resolveProfile(config, h.discovery.projects, profileName, { onlyExisting });
  h.mounted = h.profile.projects;
  h.mountedById = new Map(h.mounted.map((p) => [p.id, p]));
  h.auth = createAuthSelector(config?.backends?.auth, { dataDir: h.globalDataDir, initialPassword: initialAdminPassword, mustChangeOnInit: requireInitialPasswordChange, now });
  if (h.auth.initialAdminPassword && !quiet) {
    console.log(`[初始化] 管理员账号 admin 的初始随机密码：${h.auth.initialAdminPassword}（仅本次输出；首次登录后须修改密码）`);
  }
  h.logger = createLogger({ name: 'kaiwu-host', level: quiet ? 'error' : 'info' });
  h.stores = new Map();
  h.servers = new Map();
  h.viewCache = new Map();
  await loadProjectServersAndStores(h);
  h.sprite = buildIconSprite(h.platformDir);
  setSpriteTagCache(`<svg class="app-sprite" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">${h.sprite}</svg>`);
  h.css = readCss(h.platformDir, h.mounted);
  h.loadView = (page) => loadView(h, page);
  h.baseCtx = (args) => baseCtx(h, args);
  h.assertActionGuard = (def, actionName, session) => assertActionGuard(h, def, actionName, session);
  h.resolveAction = (project, actionName) => resolveAction(h, project, actionName);
  h.auditFailure = (args) => auditFailure(h, args);
  h.visibleMounted = (session) => visibleMounted(h, session);
  h.renderPage = (args) => renderPage(h, args);
  h.handleAction = (args) => handleAction(h, args);
  h.handleApi = (args) => handleApi(h, args);
  return h;
}
