// C05 应用宿主 · 无状态 HTTP/HTML 助手（由 server.mjs 拆分）
// 包含：HostError、图标雪碧图/CSS 装配、登录/改密/外壳文档 HTML、请求体/表单/重定向等小工具。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderVNodeToString, escapeHtml } from '#a08';
import { h } from '#a01';
import { icon } from './shell.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

export class HostError extends Error {
  constructor(status, message, code) {
    super(message);
    this.name = 'HostError';
    this.status = status;
    if (code) this.code = code;
  }
}

export function httpError(status, message, code) {
  return new HostError(status, message, code);
}

export function buildIconSprite(platformDir) {
  const dir = path.join(platformDir, 'design-system/A10_design_system/icons/svg');
  if (!fs.existsSync(dir)) return '';
  const parts = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.svg')).sort()) {
    const raw = fs.readFileSync(path.join(dir, file), 'utf8');
    const inner = raw.replace(/^[\s\S]*?<svg[^>]*>/i, '').replace(/<\/svg>\s*$/i, '').trim();
    const id = file.replace(/\.svg$/, '');
    parts.push(`<symbol id="icon-${id}" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</g></symbol>`);
  }
  // 原壳顶栏主题动作图标（lucide sun）；原图标集未纳入时在此补齐
  if (!parts.some((p) => p.includes('id="icon-sun"'))) {
    parts.push('<symbol id="icon-sun" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2"></path><path d="M12 20v2"></path><path d="m4.93 4.93 1.41 1.41"></path><path d="m17.66 17.66 1.41 1.41"></path><path d="M2 12h2"></path><path d="M20 12h2"></path><path d="m6.34 17.66-1.41 1.41"></path><path d="m19.07 4.93-1.41 1.41"></path></g></symbol>');
  }
  return parts.join('');
}

export function readCss(platformDir, projects) {
  const a10 = path.join(platformDir, 'design-system/A10_design_system');
  // 级联优先级（R-DS-24）：宿主基础 → 兼容桥接 → 迁入投影 → 标准组件/布局外观，规范化样式终局接管
  const files = [
    path.join(a10, 'tokens/generated/tokens.css'),
    path.join(a10, 'tokens/generated/themes.css'),
    path.join(here, 'assets/app.css'),
    path.join(here, 'assets/shell-bridge.css'),
    path.join(here, 'assets/headless-console.css'),
  ];
  // 标准组件外观（A10 components/<name>/default/look.css）：统一宿主直接消费声明式组件的类名，不被旧桥接样式覆盖
  const compRoot = path.join(a10, 'components');
  if (fs.existsSync(compRoot)) {
    for (const name of fs.readdirSync(compRoot).sort()) {
      const look = path.join(compRoot, name, 'default/look.css');
      if (fs.existsSync(look)) files.push(look);
    }
  }
  // 标准布局原语外观（A10 layout/<name>/default/look.css），如 Row 行容器
  const layoutRoot = path.join(a10, 'layout');
  if (fs.existsSync(layoutRoot)) {
    for (const name of fs.readdirSync(layoutRoot).sort()) {
      const look = path.join(layoutRoot, name, 'default/look.css');
      if (fs.existsSync(look)) files.push(look);
    }
  }
  let css = '';
  for (const f of files) {
    if (fs.existsSync(f)) css += `\n/* ${path.basename(f)} */\n${fs.readFileSync(f, 'utf8')}\n`;
  }
  css += `\n/* 主题：驾驶舱绿灰（A10 themes/cockpit） */\n:root{color-scheme:light}\n`;
  for (const p of projects) {
    if (p.styleFile && fs.existsSync(p.styleFile)) css += `\n/* project:${p.id} */\n${fs.readFileSync(p.styleFile, 'utf8')}\n`;
  }
  return css;
}

// 登录/改密页内联雪碧图缓存：由宿主启动时写入，HTML 助手读取。
let spriteTagCache = '';
export function setSpriteTagCache(value) {
  spriteTagCache = value;
}

export function loginHtml({ csrf, next, error, config, projects }) {
  const brand = config.design?.theme ?? 'standard';
  const appTitle = config.name ?? '开物';
  const demo = projects.length ? projects.map((p) => p.title).join(' / ') : '开物';
  const body = h('div', { class: 'app-login-wrap' }, [
    h('div', { class: 'app-login-card' }, [
      h('div', { class: 'app-login-brand' }, [
        h('div', { class: 'app-login-logo' }, icon('layers')),
        h('div', {}, [h('h1', {}, appTitle), h('p', {}, `分层底座 · 统一装配（${demo}）`)]),
      ]),
      error ? h('div', { class: 'hs-alert is-danger' }, [h('div', { class: 'hs-alert-title' }, '登录失败'), h('div', { class: 'hs-alert-desc' }, error)]) : null,
      h('form', { method: 'post', action: '/login', class: 'app-form' }, [
        h('input', { type: 'hidden', name: '_csrf', value: csrf }),
        h('input', { type: 'hidden', name: '_next', value: next || '/' }),
        h('label', { class: 'app-field' }, [h('span', { class: 'app-field-label' }, '账号'), h('input', { class: 'app-input', name: 'username', autocomplete: 'username', required: true, autofocus: true, placeholder: 'admin' })]),
        h('label', { class: 'app-field' }, [h('span', { class: 'app-field-label' }, '密码'), h('input', { class: 'app-input', type: 'password', name: 'password', autocomplete: 'current-password', required: true, placeholder: '••••••••' })]),
        h('button', { type: 'submit', class: 'hs-btn is-primary is-lg app-login-submit' }, '登录'),
      ]),
      h('p', { class: 'app-login-hint' }, '首次启动的管理员初始密码见终端输出；首次登录后须先修改密码。'),
    ]),
  ]);
  return `<!doctype html><html lang="zh-CN" data-brand="${escapeHtml(brand)}" data-theme="light" style="color-scheme: light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>登录 · ${escapeHtml(appTitle)}</title><script src="/assets/boot.js"></script><link rel="stylesheet" href="/assets/app.css"></head><body class="app-login-body">${renderVNodeToString(body)}<svg class="app-sprite" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">${spriteTagCache}</svg></body></html>`;
}

export function accountPasswordHtml({ csrf, next, error, config, forced }) {
  const brand = config.design?.theme ?? 'standard';
  const appTitle = config.name ?? '开物';
  const body = h('div', { class: 'app-login-wrap' }, [
    h('div', { class: 'app-login-card' }, [
      h('div', { class: 'app-login-brand' }, [
        h('div', { class: 'app-login-logo' }, icon('layers')),
        h('div', {}, [h('h1', {}, appTitle), h('p', {}, forced ? '首次登录须修改初始密码' : '修改本人密码')]),
      ]),
      error ? h('div', { class: 'hs-alert is-danger' }, [h('div', { class: 'hs-alert-title' }, '修改失败'), h('div', { class: 'hs-alert-desc' }, error)]) : null,
      h('form', { method: 'post', action: '/account/password', class: 'app-form' }, [
        h('input', { type: 'hidden', name: '_csrf', value: csrf }),
        h('input', { type: 'hidden', name: '_next', value: next || '/' }),
        h('label', { class: 'app-field' }, [h('span', { class: 'app-field-label' }, '当前密码'), h('input', { class: 'app-input', type: 'password', name: 'current', autocomplete: 'current-password', required: true, autofocus: true })]),
        h('label', { class: 'app-field' }, [h('span', { class: 'app-field-label' }, '新密码（至少 6 位）'), h('input', { class: 'app-input', type: 'password', name: 'next', autocomplete: 'new-password', required: true, minlength: 6 })]),
        h('label', { class: 'app-field' }, [h('span', { class: 'app-field-label' }, '确认新密码'), h('input', { class: 'app-input', type: 'password', name: 'confirm', autocomplete: 'new-password', required: true, minlength: 6 })]),
        h('button', { type: 'submit', class: 'hs-btn is-primary is-lg app-login-submit' }, '保存并继续'),
      ]),
    ]),
  ]);
  return `<!doctype html><html lang="zh-CN" data-brand="${escapeHtml(brand)}" data-theme="light" style="color-scheme: light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>修改密码 · ${escapeHtml(appTitle)}</title><script src="/assets/boot.js"></script><link rel="stylesheet" href="/assets/app.css"></head><body class="app-login-body">${renderVNodeToString(body)}<svg class="app-sprite" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">${spriteTagCache}</svg></body></html>`;
}

export function documentHtml({ title, config, body, sprite, project = null, settings = null }) {
  // 有效外观优先级：设置中心账号偏好（已校验）→ 项目配置 → 宿主默认；壳 CSS 链接与 data-brand 同步
  const brand = settings?.preferences?.theme ?? project?.theme ?? config.design?.theme ?? 'standard';
  const shellKind = settings?.preferences?.shell ?? project?.shell ?? config.design?.shell ?? 'console';
  const appTitle = config.name ?? '开物';
  const shellLook = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../design-system/A10_design_system/shells', shellKind, 'look.css');
  const shellCssLink = shellKind !== 'console' && fs.existsSync(shellLook)
    ? `<link rel="stylesheet" href="/framework/a10/shells/${escapeHtml(shellKind)}/look.css">`
    : '';
  return `<!doctype html><html lang="zh-CN" data-brand="${escapeHtml(brand)}" data-shell="${escapeHtml(shellKind)}" data-theme="light" style="color-scheme: light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${escapeHtml(title)} · ${escapeHtml(appTitle)}</title><script src="/assets/boot.js"></script><link rel="stylesheet" href="/assets/app.css">${shellCssLink}</head><body><svg class="app-sprite" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">${sprite}</svg><div id="app">${renderVNodeToString(body)}</div><script src="/assets/app.js"></script><script type="module" src="/framework/a08/hydrate.mjs"></script></body></html>`;
}

export function redirect(res, location, status = 303) {
  res.writeHead(status, { Location: location });
  res.end();
}

export function send(res, status, contentType, body, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'SAMEORIGIN',
    'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; script-src 'self'; form-action 'self'",
    ...extraHeaders,
  });
  res.end(body);
}

export function readBody(req, limit = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(httpError(413, '请求体过大')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function parseForm(req, raw) {
  const ct = String(req.headers['content-type'] ?? '');
  if (ct.includes('application/json')) {
    try { return JSON.parse(raw || '{}'); } catch { throw httpError(400, 'JSON 格式错误'); }
  }
  const out = {};
  for (const [k, v] of new URLSearchParams(raw)) {
    if (k in out) { out[k] = [].concat(out[k], v); } else out[k] = v;
  }
  return out;
}

export function withFlash(url, key, message) {
  const u = new URL(url, 'http://local');
  u.searchParams.set(key, message);
  if (key === 'flash') u.searchParams.delete('error');
  if (key === 'error') u.searchParams.delete('flash');
  return `${u.pathname}${u.search}`;
}

export function safeNext(value) {
  const s = String(value ?? '/');
  return s.startsWith('/') && !s.startsWith('//') ? s : '/';
}

export function createNonce() {
  return `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}
