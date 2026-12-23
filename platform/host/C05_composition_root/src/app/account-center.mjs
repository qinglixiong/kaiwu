// C05 应用宿主 · 个人中心（Account Center）：宿主级共享组件（三壳同一结构 + 同一交互）。
// 结构唯一源＝本文件（acct-* 中性类名 + data-account-* 行为钩子），外观＝assets/app.css（只消费 A10 语义令牌），
// 客户端行为＝server-client-js.mjs 的「个人中心」段；壳只提供 user-menu / overlay 落点并消费 account 投影。
// 账号偏好（外壳 / 主题套）按账号存于用户记录（auth.store users.preferences）；深浅色为浏览器本机偏好（localStorage hs.theme）。
import fs from 'node:fs';
import path from 'node:path';
import { h } from '#a01';

const SHELLS_REL = 'design-system/A10_design_system/shells';
const THEMES_REL = 'design-system/A10_design_system/themes';
const THEME_LABELS = Object.freeze({ standard: '标准', cockpit: '驾驶舱', 'admin-blue': '管理蓝' });

const text = (v) => (v === undefined || v === null || v === false ? '' : String(v));
const readJsonSafe = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };

const optionsCache = new Map();

/* 可选外壳：A10 shells 下同时具备 passport.json 与 capabilities.json 的目录（id 唯一源＝目录名；显示名取 passport.label）。 */
export function listShellOptions(platformDir) {
  const dir = path.join(platformDir, SHELLS_REL);
  const key = `shells:${dir}`;
  if (optionsCache.has(key)) return optionsCache.get(key);
  let out = [];
  try {
    out = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => {
      const passport = readJsonSafe(path.join(dir, e.name, 'passport.json'));
      const caps = readJsonSafe(path.join(dir, e.name, 'capabilities.json'));
      return passport && caps ? { id: e.name, label: text(passport.label) || e.name } : null;
    }).filter(Boolean).sort((a, b) => a.id.localeCompare(b.id));
  } catch { out = []; }
  optionsCache.set(key, out);
  return out;
}

/* 可选主题套：A10 themes 下含 theme.json 的目录（id 唯一源＝目录名；显示名取宿主展示映射，缺省回退 id）。 */
export function listThemeOptions(platformDir) {
  const dir = path.join(platformDir, THEMES_REL);
  const key = `themes:${dir}`;
  if (optionsCache.has(key)) return optionsCache.get(key);
  let out = [];
  try {
    out = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => {
      const manifest = readJsonSafe(path.join(dir, e.name, 'theme.json'));
      return manifest ? { id: e.name, label: THEME_LABELS[e.name] || e.name } : null;
    }).filter(Boolean).sort((a, b) => a.id.localeCompare(b.id));
  } catch { out = []; }
  optionsCache.set(key, out);
  return out;
}

/* 偏好归一：只保留当前登记清单内的外壳/主题套，未知值按「未设置（跟随项目）」处理。 */
export function normalizePreferences(raw, { shells = [], themes = [] } = {}) {
  const shell = typeof raw?.shell === 'string' && shells.some((s) => s.id === raw.shell) ? raw.shell : null;
  const theme = typeof raw?.theme === 'string' && themes.some((t) => t.id === raw.theme) ? raw.theme : null;
  return { shell, theme };
}

/* 宿主 → 壳的 account 投影（壳只读这份数据，不查账号）。session 为空（未登录）时 user=null。 */
export function buildAccountView({ platformDir, session = null, returnTo = '/' }) {
  const shells = listShellOptions(platformDir);
  const themes = listThemeOptions(platformDir);
  const user = session?.user
    ? {
        name: text(session.user.name || session.user.username) || '账号',
        username: text(session.user.username),
        roleName: text(session.role?.name || session.role?.id),
      }
    : null;
  const preferences = normalizePreferences(session?.user?.preferences || {}, { shells, themes });
  return { user, preferences, shells, themes, returnTo: returnTo || '/', csrf: text(session?.csrf) };
}

/* 有效外观：账号偏好优先（已在 buildAccountView 归一校验），否则回退项目配置。 */
export function resolveAccountProject(platformDir, project, preferences) {
  if (!project || !preferences) return project;
  const prefs = normalizePreferences(preferences, { shells: listShellOptions(platformDir), themes: listThemeOptions(platformDir) });
  const next = { ...project };
  if (prefs.shell) next.shell = prefs.shell;
  if (prefs.theme) next.theme = prefs.theme;
  return next;
}

/* 写入账号偏好前校验：空值＝跟随项目；非空必须是已登记外壳/主题套。返回 { ok, error? }。 */
export function validatePreferenceInput(platformDir, input = {}) {
  const shells = listShellOptions(platformDir);
  const themes = listThemeOptions(platformDir);
  const shell = text(input.shell).trim();
  const theme = text(input.theme).trim();
  if (shell && !shells.some((s) => s.id === shell)) return { ok: false, error: `未知外壳：${shell}` };
  if (theme && !themes.some((t) => t.id === theme)) return { ok: false, error: `未知主题套：${theme}` };
  return { ok: true, preferences: { shell: shell || null, theme: theme || null } };
}

const svgIcon = (id) => h('svg', { class: 'acct-icon', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('use', { href: `#icon-${id}` }));

function identityNode(user) {
  const meta = [user.username ? `@${user.username}` : '', user.roleName].filter(Boolean).join(' · ');
  return h('div', { class: 'acct-ident' }, [
    h('span', { class: 'acct-avatar', 'aria-hidden': 'true' }, text(user.name).slice(0, 1)),
    h('div', { class: 'acct-ident-copy' }, [
      h('p', { class: 'acct-name' }, text(user.name)),
      meta ? h('p', { class: 'acct-meta' }, meta) : null,
    ]),
  ]);
}

/* 壳用户菜单内的个人中心入口块（身份信息 + 个人中心按钮）；未登录时返回 null（壳保留登录链接）。 */
export function buildAccountMenuBlock(account) {
  if (!account || !account.user) return null;
  return h('div', { class: 'acct-menu' }, [
    identityNode(account.user),
    h('button', { type: 'button', class: 'acct-menu-item', 'data-account-action': 'open', 'aria-haspopup': 'dialog' }, [
      svgIcon('user'), h('span', null, '个人中心'),
    ]),
  ]);
}

function radioOption(name, value, label, checked) {
  return h('label', { class: 'acct-option' }, [
    h('input', { type: 'radio', name, value, checked: Boolean(checked) }),
    h('span', { class: 'acct-option-label' }, text(label)),
  ]);
}

function preferenceFieldset({ legend, name, current, options, followLabel }) {
  return h('fieldset', { class: 'acct-fieldset' }, [
    h('legend', { class: 'acct-legend' }, legend),
    h('div', { class: 'acct-options' }, [
      radioOption(name, '', followLabel, !current),
      ...options.map((o) => radioOption(name, o.id, o.label, current === o.id)),
    ]),
  ]);
}

function themeModeFieldset() {
  const btn = (mode, label) => h('button', { type: 'button', class: 'acct-option acct-seg', 'data-theme-mode': mode, 'aria-pressed': 'false' }, label);
  return h('fieldset', { class: 'acct-fieldset' }, [
    h('legend', { class: 'acct-legend' }, '深浅色（本机）'),
    h('div', { class: 'acct-options' }, [btn('light', '浅色'), btn('dark', '深色'), btn('system', '跟随系统')]),
  ]);
}

/* 个人中心模态框：账号信息 + 修改密码入口 + 外观偏好表单（外壳/主题套服务端保存，深浅色本机）+ 退出登录。 */
export function buildAccountDialog(account) {
  if (!account || !account.user) return null;
  const prefs = account.preferences || { shell: null, theme: null };
  const next = text(account.returnTo) || '/';
  const csrfInput = h('input', { type: 'hidden', name: '_csrf', value: text(account.csrf) });
  return h('div', { class: 'acct-layer', 'data-account-layer': true, hidden: true }, [
    h('div', { class: 'acct-backdrop', 'data-account-action': 'backdrop', 'aria-hidden': 'true' }),
    h('div', { class: 'acct-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'acct-title', tabindex: '-1', 'data-account-dialog': true }, [
      h('header', { class: 'acct-head' }, [
        h('h2', { class: 'acct-title', id: 'acct-title' }, '个人中心'),
        h('button', { type: 'button', class: 'acct-close', 'data-account-action': 'close', 'aria-label': '关闭个人中心' }, svgIcon('close')),
      ]),
      h('div', { class: 'acct-body' }, [
        h('section', { class: 'acct-section', 'aria-label': '账号信息' }, [
          identityNode(account.user),
          h('div', { class: 'acct-row' }, [
            h('a', { class: 'acct-btn', href: `/account/password?next=${encodeURIComponent(next)}` }, '修改密码'),
          ]),
        ]),
        h('form', { class: 'acct-form', method: 'post', action: '/account/preferences' }, [
          csrfInput,
          h('input', { type: 'hidden', name: '_next', value: next }),
          h('section', { class: 'acct-section', 'aria-label': '外观偏好' }, [
            h('h3', { class: 'acct-section-title' }, '外观偏好'),
            preferenceFieldset({ legend: '外壳', name: 'shell', current: prefs.shell, options: account.shells || [], followLabel: '跟随项目' }),
            preferenceFieldset({ legend: '主题套', name: 'theme', current: prefs.theme, options: account.themes || [], followLabel: '跟随项目' }),
            themeModeFieldset(),
            h('div', { class: 'acct-row' }, [
              h('button', { type: 'submit', class: 'acct-btn acct-btn--primary' }, '保存外观偏好'),
            ]),
          ]),
        ]),
        h('section', { class: 'acct-section acct-section--foot', 'aria-label': '会话' }, [
          h('form', { class: 'acct-form', method: 'post', action: '/logout' }, [
            csrfInput,
            h('button', { type: 'submit', class: 'acct-btn acct-btn--danger' }, '退出登录'),
          ]),
        ]),
      ]),
    ]),
  ]);
}
