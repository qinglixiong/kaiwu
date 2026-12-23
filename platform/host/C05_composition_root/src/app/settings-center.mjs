// C05 应用宿主 · 设置中心（Settings Center）：宿主级共享组件（三壳同一结构 + 同一交互）。
// 交互范式（参考 DSH）：账号入口点开是「列表菜单」→ 菜单项「设置」打开模态框；模态框左侧为分类列表、右侧为当前分类面板，分类可扩展（SETTINGS_SECTIONS）。
// 分类与能力对标历史主控台 SettingsDialog：通用（密度/版本）· 外观（外壳/主题套/深浅色）· 个人中心（身份/改姓名/页内改密/退出）· 快捷键 · 关于。
// 结构唯一源＝本文件（settings-* 中性类名 + data-settings-* 行为钩子），外观＝assets/app.css（只消费 A10 语义令牌），
// 客户端行为＝server-client-js.mjs 的「设置中心」段；壳只提供 user-menu / overlay 落点并消费 settings 投影。
// 账号偏好（外壳 / 主题套）按账号存于用户记录（auth.store users.preferences）；深浅色与界面密度为浏览器本机偏好（localStorage）。
import fs from 'node:fs';
import path from 'node:path';
import { h } from '#a01';

const SHELLS_REL = 'design-system/A10_design_system/shells';
const THEMES_REL = 'design-system/A10_design_system/themes';
const THEME_LABELS = Object.freeze({ standard: '标准', cockpit: '驾驶舱', 'admin-blue': '管理蓝' });
const APP_VERSION = '0.1.0';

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

function permissionSummary(session) {
  const list = Array.isArray(session?.role?.permissions) ? session.role.permissions : [];
  if (!list.length) return '未配置';
  if (list.includes('*:*') || list.includes('*')) return '全部权限';
  return `${list.length} 项权限`;
}

/* 宿主 → 壳的 settings 投影（壳只读这份数据，不查账号）。session 为空（未登录）时 user=null。 */
export function buildSettingsView({ platformDir, session = null, returnTo = '/' }) {
  const shells = listShellOptions(platformDir);
  const themes = listThemeOptions(platformDir);
  const user = session?.user
    ? {
        name: text(session.user.name || session.user.username) || '账号',
        username: text(session.user.username),
        roleName: text(session.role?.name || session.role?.id),
        roleDescription: text(session.role?.description),
        permissions: permissionSummary(session),
      }
    : null;
  const preferences = normalizePreferences(session?.user?.preferences || {}, { shells, themes });
  return { user, preferences, shells, themes, returnTo: returnTo || '/', csrf: text(session?.csrf), version: APP_VERSION };
}

/* 有效外观：账号偏好优先（已在 buildSettingsView 归一校验），否则回退项目配置。 */
export function resolveSettingsProject(platformDir, project, preferences) {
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

const svgIcon = (id) => h('svg', { class: 'settings-icon', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('use', { href: `#icon-${id}` }));

function identityNode(user) {
  const meta = [user.username ? `@${user.username}` : '', user.roleName, user.permissions].filter(Boolean).join(' · ');
  return h('div', { class: 'settings-ident' }, [
    h('span', { class: 'settings-avatar', 'aria-hidden': 'true' }, text(user.name).slice(0, 1)),
    h('div', { class: 'settings-ident-copy' }, [
      h('p', { class: 'settings-name' }, text(user.name)),
      meta ? h('p', { class: 'settings-meta' }, meta) : null,
    ]),
  ]);
}

/* 用户菜单列表块：身份信息 + 设置入口（列表菜单项）；未登录时返回 null（壳保留登录链接）。 */
export function buildSettingsMenuBlock(settings) {
  if (!settings || !settings.user) return null;
  return h('div', { class: 'settings-menu' }, [
    identityNode(settings.user),
    h('button', { type: 'button', class: 'menu__item settings-menu-item', role: 'menuitem', tabindex: '-1', 'data-settings-action': 'open', 'aria-haspopup': 'dialog', 'aria-controls': 'settings-dialog' }, [
      svgIcon('settings'), h('span', null, '设置'),
    ]),
  ]);
}

function radioOption(name, value, label, checked) {
  return h('label', { class: 'settings-option' }, [
    h('input', { type: 'radio', name, value, checked: Boolean(checked) }),
    h('span', { class: 'settings-option-label' }, text(label)),
  ]);
}

function preferenceFieldset({ legend, name, current, options, followLabel }) {
  return h('fieldset', { class: 'settings-fieldset' }, [
    h('legend', { class: 'settings-legend' }, legend),
    h('div', { class: 'settings-options' }, [
      radioOption(name, '', followLabel, !current),
      ...options.map((o) => radioOption(name, o.id, o.label, current === o.id)),
    ]),
  ]);
}

function themeModeFieldset() {
  const btn = (mode, label) => h('button', { type: 'button', class: 'settings-option settings-seg', 'data-theme-mode': mode, 'aria-pressed': 'false' }, label);
  return h('fieldset', { class: 'settings-fieldset' }, [
    h('legend', { class: 'settings-legend' }, '深浅色（本机）'),
    h('div', { class: 'settings-options' }, [btn('light', '浅色'), btn('dark', '深色'), btn('system', '跟随系统')]),
  ]);
}

function densityFieldset() {
  const btn = (mode, label) => h('button', { type: 'button', class: 'settings-option settings-seg', 'data-density-mode': mode, 'aria-pressed': 'false' }, label);
  return h('fieldset', { class: 'settings-fieldset' }, [
    h('legend', { class: 'settings-legend' }, '界面密度（本机）'),
    h('div', { class: 'settings-options' }, [btn('comfortable', '宽松'), btn('compact', '紧凑')]),
    h('p', { class: 'settings-hint' }, '密度只调整间距与行高，不改变字号；所有设备使用同一套排版刻度。'),
  ]);
}

function hiddenFields(settings, next, extra = {}) {
  return [
    h('input', { type: 'hidden', name: '_csrf', value: text(settings.csrf) }),
    h('input', { type: 'hidden', name: '_next', value: next }),
    ...Object.entries(extra).map(([name, value]) => h('input', { type: 'hidden', name, value: text(value) })),
  ];
}

function generalPanel({ settings }) {
  return h('div', { class: 'settings-section' }, [
    h('h3', { class: 'settings-panel-title' }, '通用'),
    densityFieldset(),
    h('dl', { class: 'settings-kv' }, [
      h('div', { class: 'settings-kv-row' }, [h('dt', null, '版本'), h('dd', null, `开物 ${text(settings.version) || APP_VERSION}`)]),
      h('div', { class: 'settings-kv-row' }, [h('dt', null, '排版口径'), h('dd', null, '全端同一字号，只换布局')]),
    ]),
  ]);
}

function appearancePanel({ settings, prefs }) {
  const next = text(settings.returnTo) || '/';
  return h('form', { class: 'settings-form', method: 'post', action: '/account/preferences' }, [
    h('h3', { class: 'settings-panel-title' }, '外观'),
    ...hiddenFields(settings, next),
    preferenceFieldset({ legend: '外壳', name: 'shell', current: prefs.shell, options: settings.shells || [], followLabel: '跟随项目' }),
    preferenceFieldset({ legend: '主题套', name: 'theme', current: prefs.theme, options: settings.themes || [], followLabel: '跟随项目' }),
    themeModeFieldset(),
    h('div', { class: 'settings-row' }, [
      h('button', { type: 'submit', class: 'settings-btn settings-btn--primary' }, '保存外观偏好'),
    ]),
  ]);
}

function accountPanel({ settings }) {
  const next = text(settings.returnTo) || '/';
  const user = settings.user;
  return h('div', { class: 'settings-section settings-account' }, [
    h('h3', { class: 'settings-panel-title' }, '个人中心'),
    identityNode(user),
    h('form', { class: 'settings-form settings-inline-form', method: 'post', action: '/account/profile' }, [
      ...hiddenFields(settings, next),
      h('label', { class: 'settings-field' }, [
        h('span', { class: 'settings-field-label' }, '显示名称'),
        h('input', { class: 'settings-input', type: 'text', name: 'name', value: text(user.name), maxlength: '32', autocomplete: 'name', required: true }),
      ]),
      h('div', { class: 'settings-row' }, [
        h('button', { type: 'submit', class: 'settings-btn settings-btn--primary' }, '保存姓名'),
      ]),
    ]),
    h('form', { class: 'settings-form settings-password-form', method: 'post', action: '/account/password' }, [
      ...hiddenFields(settings, next, { _inline: '1' }),
      h('p', { class: 'settings-subtitle' }, '修改密码'),
      h('div', { class: 'settings-password-grid' }, [
        h('label', { class: 'settings-field' }, [
          h('span', { class: 'settings-field-label' }, '当前密码'),
          h('input', { class: 'settings-input', type: 'password', name: 'current', autocomplete: 'current-password', required: true }),
        ]),
        h('label', { class: 'settings-field' }, [
          h('span', { class: 'settings-field-label' }, '新密码（至少 6 位）'),
          h('input', { class: 'settings-input', type: 'password', name: 'next', autocomplete: 'new-password', minlength: '6', required: true }),
        ]),
        h('label', { class: 'settings-field' }, [
          h('span', { class: 'settings-field-label' }, '确认新密码'),
          h('input', { class: 'settings-input', type: 'password', name: 'confirm', autocomplete: 'new-password', minlength: '6', required: true }),
        ]),
      ]),
      h('div', { class: 'settings-row' }, [
        h('button', { type: 'submit', class: 'settings-btn settings-btn--primary' }, '修改密码'),
      ]),
    ]),
    h('div', { class: 'settings-row settings-row--between' }, [
      h('p', { class: 'settings-hint' }, '账号、角色与权限由管理员在后台维护；姓名与密码可在此自助修改。'),
      h('form', { class: 'settings-form', method: 'post', action: '/logout' }, [
        h('input', { type: 'hidden', name: '_csrf', value: text(settings.csrf) }),
        h('button', { type: 'submit', class: 'settings-btn settings-btn--danger' }, '退出登录'),
      ]),
    ]),
  ]);
}

function shortcutsPanel() {
  const rows = [
    ['⌘ / Ctrl + ,', '打开设置中心'],
    ['Esc', '关闭当前弹层或菜单'],
    ['↑ / ↓ / ← / →', '在设置分类间移动并切换'],
    ['Home / End', '跳到第一个 / 最后一个分类'],
    ['Tab / Shift + Tab', '在弹层内循环焦点'],
  ];
  return h('div', { class: 'settings-section' }, [
    h('h3', { class: 'settings-panel-title' }, '快捷键'),
    h('dl', { class: 'settings-shortcuts' }, rows.flatMap(([keys, desc]) => [
      h('dt', { class: 'settings-shortcut-keys' }, h('kbd', null, keys)),
      h('dd', { class: 'settings-shortcut-desc' }, desc),
    ])),
  ]);
}

function aboutPanel({ settings }) {
  const rows = [
    ['产品', '开物 · 分层底座'],
    ['版本', text(settings.version) || APP_VERSION],
    ['视觉与交互', 'A10 设计系统（令牌 / 主题 / 壳 / 组件）'],
    ['页面运行时', 'A01 视图模型 + A08 水合 + C05 应用宿主'],
    ['身份与权限', 'F04 认证 + D09 权限策略'],
  ];
  return h('div', { class: 'settings-section' }, [
    h('h3', { class: 'settings-panel-title' }, '关于'),
    h('dl', { class: 'settings-kv' }, rows.flatMap(([k, v]) => [
      h('div', { class: 'settings-kv-row' }, [h('dt', null, k), h('dd', null, v)]),
    ])),
  ]);
}

/* 设置分类注册表（可扩展）：新增一类设置＝在这里加一条；左侧列表与右侧面板自动成对生成。
   build(ctx) 返回该分类的面板内容；ctx = { settings, prefs }。 */
export const SETTINGS_SECTIONS = Object.freeze([
  { id: 'general', label: '通用', icon: 'settings', build: generalPanel },
  { id: 'appearance', label: '外观', icon: 'image', build: appearancePanel },
  { id: 'account', label: '个人中心', icon: 'user', build: accountPanel },
  { id: 'shortcuts', label: '快捷键', icon: 'key', build: shortcutsPanel },
  { id: 'about', label: '关于', icon: 'info', build: aboutPanel },
]);

function tabNode(section, index) {
  const active = index === 0;
  return h('button', {
    type: 'button',
    class: `settings-nav-item${active ? ' is-active' : ''}`,
    role: 'tab',
    id: `settings-tab-${section.id}`,
    'data-settings-tab': section.id,
    'aria-controls': `settings-panel-${section.id}`,
    'aria-selected': active ? 'true' : 'false',
    tabindex: active ? '0' : '-1',
  }, [section.icon ? svgIcon(section.icon) : null, h('span', { class: 'settings-nav-label' }, text(section.label))]);
}

function panelNode(section, index, ctx) {
  return h('section', {
    class: 'settings-panel',
    role: 'tabpanel',
    id: `settings-panel-${section.id}`,
    'data-settings-panel': section.id,
    'aria-labelledby': `settings-tab-${section.id}`,
    tabindex: '0',
    hidden: index === 0 ? undefined : true,
  }, section.build(ctx));
}

/* 设置模态框：左侧分类列表 + 右侧分类面板（通用 / 外观 / 个人中心 / 快捷键 / 关于）。 */
export function buildSettingsDialog(settings) {
  if (!settings || !settings.user) return null;
  const ctx = { settings, prefs: settings.preferences || { shell: null, theme: null } };
  const sections = SETTINGS_SECTIONS;
  return h('div', {
    class: 'dialog settings-dialog',
    id: 'settings-dialog',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': 'settings-title',
    'data-state': 'closed',
    'data-settings-dialog': true,
    'data-settings-layer': true,
    tabindex: '-1',
    hidden: true,
  }, [
    h('div', { class: 'dialog__overlay', 'aria-hidden': 'true' }),
    h('div', { class: 'dialog__surface settings-surface' }, [
      h('header', { class: 'settings-head' }, [
        h('h2', { class: 'dialog__title settings-title', id: 'settings-title' }, '设置'),
        h('button', { type: 'button', class: 'dialog__close settings-close', 'data-settings-action': 'close', 'aria-label': '关闭设置' }, svgIcon('close')),
      ]),
      h('div', { class: 'settings-body' }, [
        h('nav', { class: 'settings-nav', role: 'tablist', 'aria-label': '设置分类', 'aria-orientation': 'vertical' }, sections.map((s, i) => tabNode(s, i))),
        h('div', { class: 'settings-panels' }, sections.map((s, i) => panelNode(s, i, ctx))),
      ]),
    ]),
  ]);
}
