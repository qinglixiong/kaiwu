import { Button, Table, Tag, Input, Select, Tabs, Toast, h } from '/framework/a01/standard.mjs';
import { renderVNodeToString } from '/framework/a08/string.mjs';
import { hydrateStandard } from '/framework/a08/hydrate.mjs';
import { isDrawer } from '/framework/a10/shells/cooladmin/src/index.mjs';
import { stdTextarea, stdCheckbox, stdFileInput } from './ui.js';

/* 内化版 CoolAdmin 前端应用（无依赖 SPA）—— 菜单权限驱动路由 ＋ A10 外观套（themes/admin-blue · shells/cooladmin · components/*）。
   页面结构/文案/列/交互对齐源 cool-admin-vue@a2d4ee9 视图：login / main / home / sys(user/menu/role/param/log) / task / dict / space / recycle / helper.plugins / user / demo.crud。 */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const fmtNum = (n) => Number(n || 0).toLocaleString('en-US');
  const pad2 = (n) => String(n).padStart(2, '0');
  const nowStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`; };

  /* ================= 图标（内联 SVG，stroke=currentColor） ================= */
  const ICON = {
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    set: '<path d="M12 2.5 20 7v10l-8 4.5L4 17V7z"/><circle cx="12" cy="12" r="2.5"/>',
    auth: '<path d="M12 3 5 6v6c0 4.2 2.9 7.9 7 9 4.1-1.1 7-4.8 7-9V6z"/><path d="M9.2 12.2l2 2 3.6-3.8"/>',
    params: '<rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M7.5 9h9M7.5 13h9M7.5 17h5"/>',
    monitor: '<rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M7.5 15.5l3-3.5 2.5 2 3.5-4.5"/>',
    flag: '<path d="M5 21V4"/><path d="M5 4h12l-2.5 4L17 12H5"/>',
    activity: '<circle cx="12" cy="12" r="9"/><path d="M7.5 13.5l2.8-3 2.4 1.6 3.8-4.4"/>',
    dict: '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M7 15.5l2.3-6 2.3 6M7.7 13.5h3.2M14 9.5v6M14 12.5h2.6"/>',
    file: '<rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M7.5 8.5h9M7.5 12.5h6"/><circle cx="16.5" cy="16" r="1"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9 6.8 19.6l1-5.8L3.5 9.7l5.9-.9z"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/>',
    dept: '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>',
    role: '<circle cx="9" cy="8" r="3"/><path d="M3 19c.6-3 2.8-4.6 6-4.6s5.4 1.6 6 4.6"/><path d="M16 5.4a3 3 0 0 1 0 5.2M17.5 14.6c2 .6 3.2 2 3.5 4.4"/>',
    approve: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 12.2l2.6 2.6L16 9.6"/>',
    doc: '<rect x="4.5" y="3.5" width="15" height="17" rx="2"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 6.1"/><path d="M20 5v6h-6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M4 20h4l10.5-10.5-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    delete: '<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4V5a1 1 0 0 1 1-1h10v1"/>',
    screen: '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>',
    fold: '<path d="M4 6h16M10 12h10M4 18h16M4 9l3 3-3 3"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    right: '<path d="M9 5l7 7-7 7"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M8 5h3v14H8zM13 5h3v14h-3z" fill="currentColor" stroke="none"/>',
    trend: '<path d="M3 17l5.5-5.5 3.5 3L20 6"/><path d="M15 6h5v5"/>',
    team: '<circle cx="9" cy="8" r="3"/><path d="M3 19c.6-3 2.8-4.6 6-4.6s5.4 1.6 6 4.6"/><path d="M16 5.4a3 3 0 0 1 0 5.2M17.5 14.6c2 .6 3.2 2 3.5 4.4"/>',
    order: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9z"/><path d="M9 13l2 2 4-4"/>',
    amount: '<circle cx="12" cy="12" r="9"/><path d="M9 8l3 3.6L15 8M12 11.6V17M9 13.2h6M9 15.4h6"/>',
    github: '<path fill="currentColor" stroke="none" d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.9 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.6 9.6 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.75c0 .26.18.58.69.48A10 10 0 0 0 12 2z"/>',
    translate: '<path d="M4 6h9M8.5 4v2M11 6c-.6 3.7-2.6 6.3-6 8M6 8c.8 2.2 2.5 4 5 5.2"/><path d="M12.5 20l3.7-8.5 3.8 8.5M13.8 17.2h4.9"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 2-.9 2-1.8 0-.5-.2-.9-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.2-4-7.8-9-7.8z"/><circle cx="7.8" cy="11" r="1"/><circle cx="10.5" cy="7.3" r="1"/><circle cx="15" cy="7.8" r="1"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
    upload: '<path d="M12 16V5M7 9l5-5 5 5M5 19h14"/>',
    download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
    arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2l.4 2.7h4l.4-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z"/>',
    image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M4 16.5l4.5-4 3.5 3 3-2.5 5 4.5"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M3 3l18 18M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.5 6.7A17.4 17.4 0 0 0 2 12s3.5 7 10 7c1.6 0 3-.4 4.3-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    code: '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>',
    arrowUpMini: '<path d="M4 15l8-9 8 9" stroke-width="2.6"/>',
    arrowDownMini: '<path d="M4 9l8 9 8-9" stroke-width="2.6"/>',
    up: '<path d="M6 14l6-6 6 6"/>',
  };
  const ic = (name, size = 16) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name] || ''}</svg>`;

  /* ================= 状态 ================= */
  const S = {
    token: localStorage.getItem('ca_token') || '',
    user: null,
    perms: [],
    menus: [],
    tabs: [],
    active: '/',
    openGroups: new Set(),
    collapse: new Set(),
    fold: localStorage.getItem('ca_fold') === '1',
    full: false,
    filter: '',
    userPop: false,
  };
  const can = (p) => !p || S.perms.includes('*') || S.perms.includes(p);

  /* ================= API ================= */
  async function api(path, { method = 'GET', query, body } = {}) {
    let url = 'admin-api' + path; // 相对路径，适配统一挂载前缀 /cooladmin/
    if (query) {
      const usp = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) if (v !== '' && v !== null && v !== undefined) usp.set(k, v);
      const qs = usp.toString();
      if (qs) url += '?' + qs;
    }
    const res = await fetch(url, {
      method,
      headers: { 'content-type': 'application/json', ...(S.token ? { authorization: 'Bearer ' + S.token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    let r;
    try { r = await res.json(); } catch { throw new Error('服务响应异常'); }
    if (r.code === 1000) return r.data;
    if (/登录失效/.test(r.message || '')) { localStorage.removeItem('ca_token'); S.token = ''; S.user = null; renderLogin(); }
    throw new Error(r.message || '请求失败');
  }
  const post = (path, body, query) => api(path, { method: 'POST', body, query });

  /* ================= 通用控件 ================= */
  // 标准 A01 组件（零构建 ESM）：按钮/标签/表格全部走声明式 API，模板只做字符串序列化
  const rawHtml = (html) => h('#raw', { html: String(html ?? '') });
  const ICON_ALIAS = { delete: 'trash' };
  const btn = (label, { variant = '', tone = '', size = '', disabled = false, act = '', icon = '', title = '', type = 'button', id = '', data = {} } = {}) => {
    const props = {
      variant: ['solid', 'plain', 'text'].includes(variant) ? variant : 'solid',
      tone: ['brand', 'danger', 'success', 'warning', 'info'].includes(tone) ? tone : 'brand',
      size: ['sm', 'md', 'lg'].includes(size) ? size : 'md',
      type,
      disabled: Boolean(disabled),
      ...(icon ? { icon: ICON_ALIAS[icon] || icon } : {}),
      ...(title ? { title } : {}),
      ...(act ? { 'data-act': act } : {}),
      ...(id ? { id } : {}),
    };
    for (const [k, v] of Object.entries(data || {})) if (v !== undefined && v !== null) props['data-' + k] = String(v);
    return renderVNodeToString(Button(props, label));
  };
  const tag = (text, { tone = '', variant = '', size = '' } = {}) =>
    renderVNodeToString(Tag({
      tone: ['brand', 'danger', 'success', 'warning', 'info'].includes(tone) ? tone : 'brand',
      variant: ['light', 'dark', 'plain'].includes(variant) ? variant : 'light',
      size: ['sm', 'md'].includes(size) ? size : 'md',
    }, text));
  /** 标准 Table 渲染为 HTML 字符串：供 SPA 页面内嵌（选择列/空态/数据列均由 A01 Table 生成）。 */
  const stdTableHtml = ({ columns, rows, selected = [], selectable = true, empty = '暂无数据', label = '数据表格', minWidth } = {}) => renderVNodeToString(Table({
    columns: columns.map((c) => ({
      field: c.key ?? c.field,
      headerName: c.title ?? c.headerName ?? ' ',
      align: c.align === 'right' ? 'end' : c.align === 'center' ? 'center' : 'start',
      sortable: false,
      resizable: false,
      ...(c.width ? { width: c.width } : {}),
    })),
    rows,
    rowKey: '__key',
    selectable,
    ...(selectable ? { rowSelection: { mode: 'multiple', selectedKeys: selected.map(String) } } : {}),
    emptyText: empty,
    renderCell: (row, col) => rawHtml(row[col.field] ?? ''),
    'aria-label': label,
    ...(minWidth ? { maxHeight: undefined } : {}),
  }));
  /** 标准 Input 渲染为 HTML 字符串（供 SPA 模板组合）；type=checkbox/file 仍用原生控件（标准 Input 未覆盖）。 */
  const stdInput = (props = {}) => renderVNodeToString(Input({
    ...props,
    ...(props.value !== undefined ? { value: String(props.value) } : {}),
  }));
  const inputBox = (props = {}, width = 0) => `<span class="ctl-field"${width ? ` style="width:${width}px"` : ''}>${stdInput(props)}</span>`;
  /** 标准 Select 渲染为 HTML 字符串（供 SPA 模板组合）；data-act 透传到隐藏值 input 以保持事件委托。 */
  const sel = (opts, { value = '', placeholder = '', act = '', cls = '', id = '', name = '' } = {}) => {
    const list = [
      ...(placeholder !== null ? [{ value: '', label: placeholder || '请选择' }] : []),
      ...opts.map((o) => ({ value: String(o.value), label: String(o.label) })),
    ];
    const vnode = Select({
      options: list, value: String(value ?? ''), id: id || undefined,
      name: name || (act ? `sel-${act}` : undefined),
      label: undefined, 'aria-label': placeholder || name || '选择',
      ...(act ? { 'data-act': act } : {}),
    });
    return `<span class="sel ${cls}">${renderVNodeToString(vnode)}</span>`;
  };
  /* 复选框走标准组件渲染器（.checkbox__input），源码不留原生标签字面量 */
  const cbx = (o = {}) => stdCheckbox({ checked: Boolean(o.checked), inputClass: 'cbx', bare: true, data: o.data });
  const sw = (on, act, id) => `<button type="button" class="switch ${on ? 'is-on' : ''}" data-act="${act}" data-id="${esc(id)}" aria-pressed="${on ? 'true' : 'false'}"></button>`;
  const sortTh = (label, key, sort, act = 'sort', cls = '') => `<th class="${cls}"><span class="th-sort ${sort.key === key ? 'is-' + sort.dir : ''}" data-act="${act}" data-key="${key}">${esc(label)}<span class="carets"><i></i><i></i></span></span></th>`;

  function pagerHTML({ total, page, size, center = false }) {
    const totalPages = Math.max(1, Math.ceil(total / size));
    const nums = [];
    for (let i = 1; i <= totalPages; i += 1) nums.push(i);
    return `<div class="pager ${center ? 'pager--center' : ''}">
      ${center ? '' : `<span class="pager__total">共 ${total} 条</span>`}
      ${center ? '' : sel([10, 20, 30, 40, 50, 100].map((n) => ({ value: n, label: `${n}条/页` })), { value: size, placeholder: null, act: 'size' })}
      <button type="button" class="pager__btn ${center ? 'pager__btn--small' : ''}" data-act="prev" ${page <= 1 ? 'disabled' : ''}>${ic('back', 14)}</button>
      ${nums.map((n) => `<button type="button" class="pager__btn ${center ? 'pager__btn--small' : ''} ${n === page ? 'is-active' : ''}" data-act="page" data-page="${n}">${n}</button>`).join('')}
      <button type="button" class="pager__btn ${center ? 'pager__btn--small' : ''}" data-act="next" ${page >= totalPages ? 'disabled' : ''}>${ic('right', 14)}</button>
      ${center ? `<span class="pager__total">共 ${total} 条</span>` : `<span class="pager__jump">前往${inputBox({ type: 'number', min: 1, max: totalPages, value: page, 'data-act': 'jump', 'aria-label': '跳转页码' }, 70)}页</span>`}
    </div>`;
  }
  /** 分页切片（服务端一次返回全量 list，前端切页保持每页 20 条的分页条一致） */
  const pageSlice = (list, page, size) => ({ rows: list.slice((page - 1) * size, page * size), total: list.length });

  /* ================= Toast / Modal ================= */
  function toast(msg, type = '') {
    let wrap = $('.toast-wrap');
    if (!wrap) { wrap = document.createElement('div'); wrap.className = 'toast-wrap'; document.body.appendChild(wrap); }
    const tone = type === 'error' ? 'danger' : type === 'success' ? 'success' : 'brand';
    const tmp = document.createElement('div');
    tmp.innerHTML = renderVNodeToString(Toast({ tone, open: true, dismissible: true }, String(msg)));
    const el = tmp.firstElementChild;
    wrap.appendChild(el);
    hydrateStandard(wrap);
    setTimeout(() => { el.hidden = true; setTimeout(() => el.remove(), 220); }, 2200);
  }
  function closeModal() { const m = $('.modal-mask'); if (m) m.remove(); }
  function openModal({ title, body, onOk, okText = '确定', cancelText = '取消', width = '', hideOk = false, onMount }) {
    closeModal();
    const mask = document.createElement('div');
    mask.className = 'modal-mask';
    mask.innerHTML = `<div class="modal ${width === 'sm' ? 'modal--sm' : ''}" role="dialog" aria-modal="true">
      <div class="modal__head"><span>${esc(title)}</span><button type="button" class="modal__close" data-m="close">${ic('close', 16)}</button></div>
      <div class="modal__body">${body}</div>
      <div class="modal__foot">${hideOk ? '' : `${btn(cancelText, { variant: 'plain', data: { m: 'close' } })}${btn(okText, { data: { m: 'ok' } })}`}</div>
    </div>`;
    document.body.appendChild(mask);
    mask.addEventListener('click', async (e) => {
      if (e.target === mask || e.target.closest('[data-m="close"]')) return closeModal();
      const okBtn = e.target.closest('[data-m="ok"]');
      if (okBtn) {
        okBtn.disabled = true;
        try { const done = await onOk(mask); if (done !== false) closeModal(); } catch (err) { toast(err.message || '操作失败', 'error'); } finally { okBtn.disabled = false; }
      }
    });
    const first = $('input,select,textarea', mask);
    if (first && !onMount) setTimeout(() => first.focus(), 30);
    if (onMount) onMount(mask);
    return mask;
  }
  function confirmModal(title, message, onOk, okText = '确定') {
    openModal({ title, width: 'sm', hideOk: false, okText, body: `<div style="line-height:22px">${esc(message)}</div>`, onOk });
  }
  /** 表单弹窗：fields = [{key,label,type,options,placeholder,hint,required,full,readonly}] */
  function formModal({ title, fields, values = {}, onOk, okText = '确定', width = '' }) {
    const html = fields.map((f) => {
      const v = values[f.key] ?? f.default ?? '';
      let ctl = '';
      if (f.type === 'textarea') ctl = stdTextarea({ name: f.key, value: v, placeholder: f.placeholder || '', rows: 3, cls: 'ctl ctl--area', readonly: Boolean(f.readonly) });
      else if (f.type === 'select') ctl = sel(f.options || [], { value: v, placeholder: null, name: f.key });
      else if (f.type === 'checkbox') ctl = stdCheckbox({ name: f.key, checked: Boolean(v), label: f.checkboxText || '', inputClass: 'cbx', style: 'display:flex;align-items:center;gap:8px;font-size:14px;color:var(--color-text-secondary)' });
      else ctl = stdInput({ type: f.type === 'number' ? 'number' : f.type === 'password' ? 'password' : 'text', name: f.key, value: v, placeholder: f.placeholder || '', ...(f.readonly ? { readonly: true } : {}) });
      return `<div class="form-item" data-field="${f.key}"><label>${f.required ? '<i>*</i>' : ''}${esc(f.label)}</label>${ctl}${f.hint ? `<span class="form-hint">${esc(f.hint)}</span>` : ''}</div>`;
    }).join('');
    return openModal({
      title, width, okText, body: html,
      onOk: (mask) => {
        const out = {};
        for (const f of fields) {
          const el = mask.querySelector(`[name="${f.key}"]`);
          if (!el) continue;
          if (f.type === 'checkbox') out[f.key] = el.checked;
          else if (f.type === 'number') out[f.key] = el.value === '' ? 0 : Number(el.value);
          else out[f.key] = el.value.trim ? el.value.trim() : el.value;
          if (f.required && (out[f.key] === '' || out[f.key] === null || out[f.key] === undefined)) throw new Error(`请填写${f.label}`);
        }
        return onOk(out, mask);
      },
    });
  }

  /* ================= 启动 ================= */
  document.addEventListener('DOMContentLoaded', boot);
  function boot() {
    if (S.token) loadSession().then(renderApp).catch(() => renderLogin());
    else renderLogin();
  }
  async function loadSession() {
    const data = await api('/base/comm/permmenu');
    S.user = data.user;
    S.perms = data.perms || [];
    S.menus = data.menus || [];
  }

  /* ================= 登录页 ================= */
  const LOGIN_BG_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 350" preserveAspectRatio="xMidYMid slice" style="width:100%;height:100%"><g fill="#2c3142">
    <g transform="translate(628,-17) scale(100)" opacity="0.3"><path d="M4.10125 0 C4.10125 0.5525 4.3542 0.8338 4.1835 1.3593 S3.6427 1.9637 3.318 2.4107 S3.0325 3.2339 2.5855 3.5587 S1.7928 3.7298 1.2674 3.9005 S0.5525 4.3988 0 4.3988 S-0.7419 4.0713 -1.2674 3.9005 S-2.1385 3.8834 -2.5855 3.5587 S-2.9932 2.8576 -3.318 2.4107 S-4.0127 1.8847 -4.1835 1.3593 S-4.1013 0.5525 -4.1013 0 S-4.3542 -0.8338 -4.1835 -1.3593 S-3.6427 -1.9637 -3.318 -2.4107 S-3.0325 -3.2339 -2.5855 -3.5587 S-1.7928 -3.7298 -1.2674 -3.9005 S-0.5525 -4.3988 0 -4.3988 S0.7419 -4.0713 1.2674 -3.9005 S2.1385 -3.8834 2.5855 -3.5587 S2.9932 -2.8576 3.318 -2.4107 S4.0127 -1.8847 4.1835 -1.3593 S4.1013 -0.5525 4.1013 0" stroke-width="0" transform="rotate(19)"><animateTransform attributeName="transform" type="rotate" dur="10s" repeatCount="indefinite" values="0;36"/></path></g>
    <g transform="translate(704,-56) scale(100)" opacity="0.9"><path d="M4.9215 0 C4.9215 0.663 5.225 1.0006 5.0202 1.6311 S4.3713 2.3564 3.9816 2.8928 S3.639 3.8807 3.1026 4.2704 S2.1514 4.4757 1.5208 4.6806 S0.663 5.2785 0 5.2785 S-0.8903 4.8855 -1.5208 4.6806 S-2.5662 4.6601 -3.1026 4.2704 S-3.5919 3.4292 -3.9816 2.8928 S-4.8153 2.2617 -5.0202 1.6311 S-4.9215 0.663 -4.9215 0 S-5.225 -1.0006 -5.0202 -1.6311 S-4.3713 -2.3564 -3.9816 -2.8928 S-3.639 -3.8807 -3.1026 -4.2704 S-2.1514 -4.4757 -1.5208 -4.6806 S-0.663 -5.2785 0 -5.2785 S0.8903 -4.8855 1.5208 -4.6806 S2.5662 -4.6601 3.1026 -4.2704 S3.5919 -3.4292 3.9816 -2.8928 S4.8153 -2.2617 5.0202 -1.6311 S4.9215 -0.663 4.9215 0" stroke-width="0" transform="rotate(2.04427)"><animateTransform attributeName="transform" type="rotate" dur="6s" repeatCount="indefinite" values="0;36"/></path></g>
  </g></svg>`;
  function captchaSVG(code) {
    const chars = String(code).split('');
    const tspans = chars.map((c, i) => `<text x="${18 + i * 30}" y="${29 + (i % 2 ? 4 : -2)}" font-size="26" font-weight="700" fill="#2c3142" font-family="Georgia, 'Times New Roman', serif" transform="rotate(${[-12, 8, -6, 12][i % 4]} ${18 + i * 30} 28)">${c}</text>`).join('');
    const noise = [0, 1, 2].map((i) => `<path d="M${4 + i * 8} ${12 + i * 10} C ${50 + i * 10} ${6 + i * 12}, ${100 + i * 5} ${40 - i * 8}, ${146 - i * 4} ${22 + i * 6}" stroke="rgba(44,49,66,.45)" stroke-width="1" fill="none"/>`).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 45"><rect width="150" height="45" fill="#f2f3f5"/>${noise}${tspans}</svg>`;
  }
  async function renderLogin() {
    S.user = null;
    let captchaId = '';
    const app = $('#app');
    app.innerHTML = `<div class="login">
      <div class="login__bg">${LOGIN_BG_SVG}</div>
      <div class="login__box">
        <div class="login__logo"><div class="login__logo-icon"><img src="/logo.png" alt="Logo"></div><span>COOL-ADMIN</span></div>
        <p class="login__desc">快速开发后台权限管理系统</p>
        <div class="login__form">
          <form id="loginForm" autocomplete="off">
            <div class="login__item"><label>用户名</label><div class="login__field">${stdInput({ name: 'username', placeholder: '请输入用户名', autocomplete: 'username' })}</div></div>
            <div class="login__item"><label>密码</label><div class="login__field">${stdInput({ name: 'password', type: 'password', placeholder: '请输入密码', autocomplete: 'current-password' })}<span class="login__eye" data-eye>${ic('eyeOff', 16)}</span></div></div>
            <div class="login__item login__item--code"><label>验证码</label><div class="login__field">${stdInput({ name: 'verifyCode', placeholder: '验证码', autocomplete: 'one-time-code' })}<div class="login__captcha" data-captcha title="点击刷新"></div></div></div>
            <div class="login__err" id="loginErr"></div>
            <div class="login__op">${btn('登录', { type: 'submit', id: 'loginBtn' })}</div>
          </form>
        </div>
      </div>
      <div class="login__copyright">Copyright © COOL</div>
    </div>`;
    const capEl = $('[data-captcha]', app);
    async function refreshCaptcha() {
      try {
        const c = await api('/base/open/captcha');
        captchaId = c.captchaId;
        capEl.innerHTML = captchaSVG(c.code);
      } catch { capEl.innerHTML = ''; }
    }
    refreshCaptcha();
    $('[data-eye]', app).addEventListener('click', (e) => {
      const input = $('input[name=password]', app);
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      e.currentTarget.innerHTML = ic(show ? 'eye' : 'eyeOff', 16);
    });
    capEl.addEventListener('click', refreshCaptcha);
    $('#loginForm', app).addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const btnEl = $('#loginBtn');
      const errEl = $('#loginErr');
      errEl.textContent = '';
      btnEl.disabled = true; btnEl.setAttribute('data-state', 'disabled');
      try {
        const data = await post('/base/open/login', { username: fd.get('username'), password: fd.get('password'), captchaId, verifyCode: fd.get('verifyCode') });
        S.token = data.token;
        localStorage.setItem('ca_token', data.token);
        await loadSession();
        S.tabs = []; S.active = '/';
        location.hash = '#/';
        renderApp();
        toast(`欢迎回来，${S.user?.nickName || ''}`, 'success');
      } catch (err) {
        errEl.textContent = err.message || '登录失败';
        refreshCaptcha();
        btnEl.disabled = false; btnEl.setAttribute('data-state', 'default');
      }
    });
  }
  function logout() {
    post('/base/open/logout', {}).catch(() => {});
    localStorage.removeItem('ca_token');
    S.token = ''; S.user = null; S.menus = []; S.perms = []; S.tabs = [];
    location.hash = '';
    renderLogin();
  }

  /* ================= 布局 ================= */
  const HOME_MENU = () => ({ id: 1, name: '首页', icon: 'home', router: '/', type: 1 });
  function findNode(router, nodes = S.menus, trail = []) {
    for (const n of nodes) {
      const t = [...trail, n];
      if (n.router === router) return { node: n, trail: t };
      if (n.children && n.children.length) {
        const hit = findNode(router, n.children, t);
        if (hit) return hit;
      }
    }
    return null;
  }
  function allLeaves(nodes = S.menus, out = []) {
    for (const n of nodes) {
      if (n.type === 1 && n.router) out.push(n);
      if (n.children) allLeaves(n.children, out);
    }
    return out;
  }
  function renderApp() {
    const app = $('#app');
    app.innerHTML = `<div class="ca-layout" data-shell="cooladmin" data-appearance="admin-blue" data-fold="${S.fold}" data-full="${S.full}">
      <div class="ca-layout__left"><aside class="ca-slider">
        <div class="ca-slider__logo" data-slot="brand"><img src="/logo.png" alt="Logo"><span>COOL-ADMIN</span></div>
        <div class="ca-slider__search">${stdInput({ id: 'menuSearch', placeholder: '搜索关键字', value: S.filter })}</div>
        <div class="ca-slider__container" data-slot="primary-nav"><ul class="ca-slider__menu" id="sliderMenu"></ul></div>
      </aside></div>
      <div class="ca-layout__right">
        <header class="ca-topbar" data-slot="topbar">
          <div class="ca-topbar__fold" data-op="fold" title="折叠侧栏">${ic('fold', 14)}</div>
          <div class="crumb" id="crumb"></div>
          <div class="ca-topbar__flex"></div>
          <div class="ca-topbar__tools">
            <div class="ca-topbar__tool" title="AI极速编码"><span class="ai-code">AI极速编码</span></div>
            <div class="ca-topbar__tool" title="GitHub" data-tool="github">${ic('github', 18)}</div>
            <div class="ca-topbar__tool" title="语言" data-tool="lang">${ic('translate', 18)}</div>
            <div class="ca-topbar__tool" title="主题" data-tool="theme">${ic('palette', 18)}</div>
            <div class="ca-topbar__tool" title="暗色" data-tool="dark">${ic('moon', 18)}</div>
          </div>
          <div class="ca-topbar__user" data-slot="user-menu" data-op="user"><span>${esc(S.user?.nickName || S.user?.username || '')}</span><span class="ca-topbar__avatar">${ic('user', 16)}</span></div>
        </header>
        <div class="ca-process" data-slot="tabs">
          <div class="ca-process__op">
            <div class="ca-process__op-btn" data-op="back" title="返回">${ic('back', 14)}</div>
            <div class="ca-process__op-btn" data-op="refresh" title="刷新">${ic('refresh', 14)}</div>
            <div class="ca-process__op-btn" data-op="home" title="首页">${ic('home', 14)}</div>
          </div>
          <div class="ca-process__container"><div class="ca-process__scroller" id="tabs"></div></div>
          <div class="ca-process__op"><div class="ca-process__op-btn" data-op="full" title="全屏">${ic('screen', 14)}</div></div>
        </div>
        <main class="ca-views" id="views" data-slot="main"></main>
      </div>
      <button type="button" class="ca-totop" data-op="top" title="回到顶部">${ic('up', 16)}</button>
    </div>`;
    bindLayout();
    // 初始路由
    let r = location.hash.replace(/^#/, '') || '/';
    if (r !== '/' && !findNode(r)) r = '/';
    S.active = r;
    if (!S.tabs.length) S.tabs = [{ router: '/', name: '首页' }];
    ensureTab(r);
    openTrail(r);
    renderCurrent();
  }
  function ensureTab(router) {
    if (S.tabs.some((t) => t.router === router)) return;
    const name = router === '/' ? '首页' : (findNode(router)?.node.name || router);
    S.tabs.push({ router, name });
  }
  function openTrail(router) {
    const hit = findNode(router);
    if (!hit) return;
    for (const n of hit.trail) if (n.children && n.children.length) S.openGroups.add(n.id);
  }
  function bindLayout() {
    const layout = $('.ca-layout');
    layout.addEventListener('click', (e) => {
      const fold = e.target.closest('[data-op="fold"]');
      if (fold) { S.fold = !S.fold; localStorage.setItem('ca_fold', S.fold ? '1' : '0'); layout.dataset.fold = S.fold ? 'true' : 'false'; return; }
      const op = e.target.closest('.ca-process [data-op], .ca-totop[data-op]');
      if (op) {
        const k = op.dataset.op;
        if (k === 'refresh') { renderCurrent(); toast('已刷新'); }
        if (k === 'home') navigate('/');
        if (k === 'back') { const idx = S.tabs.findIndex((t) => t.router === S.active); const prev = idx > 0 ? S.tabs[idx - 1].router : '/'; navigate(prev); }
        if (k === 'full') { S.full = !S.full; layout.dataset.full = S.full ? 'true' : 'false'; }
        if (k === 'top') { const v = $('#views'); if (v) v.scrollTo({ top: 0, behavior: 'smooth' }); }
        return;
      }
      const tab = e.target.closest('[data-tab]');
      if (tab) { navigate(tab.dataset.tab); return; }
      const x = e.target.closest('[data-close]');
      if (x) {
        e.stopPropagation();
        const r = x.dataset.close;
        const i = S.tabs.findIndex((t) => t.router === r);
        if (i >= 0) S.tabs.splice(i, 1);
        if (S.active === r) navigate(S.tabs[Math.min(i, S.tabs.length - 1)]?.router || '/');
        else renderTabs();
        return;
      }
      const user = e.target.closest('[data-op="user"]');
      if (user) { toggleUserPop(); return; }
      const tool = e.target.closest('[data-tool]');
      if (tool) {
        const k = tool.dataset.tool;
        if (k === 'github') window.open('https://github.com/cool-team-official/cool-admin-vue', '_blank');
        else if (k === 'lang') toast('语言：简体中文（演示）');
        else if (k === 'theme') toast('主题：默认蓝（admin-blue，A10 外观套）');
        else if (k === 'dark') toast('暗色模式：演示环境未启用');
        return;
      }
      const logoutBtn = e.target.closest('[data-logout]');
      if (logoutBtn) { logout(); return; }
      const sl = e.target.closest('[data-menu]');
      if (sl) {
        if (sl.dataset.toggle) {
          const id = Number(sl.dataset.toggle);
          if (S.openGroups.has(id)) S.openGroups.delete(id); else S.openGroups.add(id);
          renderSlider();
        } else if (sl.dataset.menu) {
          const r = sl.dataset.menu;
          if (/^https?:/.test(r)) window.open(r, '_blank');
          else navigate(r);
          if (isDrawer(window.innerWidth)) { S.fold = true; localStorage.setItem('ca_fold', '1'); layout.dataset.fold = 'true'; }
        }
        return;
      }
    });
    layout.addEventListener('input', (e) => {
      if (e.target.id === 'menuSearch') {
        S.filter = e.target.value.trim();
        renderSlider();
        const inp = $('#menuSearch');
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      }
    });
    renderSlider(); renderTabs();
  }
  function toggleUserPop() {
    const exist = $('.user-pop');
    if (exist) return exist.remove();
    const el = document.createElement('div');
    el.className = 'user-pop';
    el.innerHTML = `<button type="button" data-logout>退出登录</button>`;
    el.querySelector('[data-logout]').addEventListener('click', () => { el.remove(); logout(); });
    document.body.appendChild(el);
    const r = $('.ca-topbar__user').getBoundingClientRect();
    el.style.top = r.bottom + 6 + 'px';
    el.style.right = (window.innerWidth - r.right) + 'px';
    const off = (e) => { if (!e.target.closest('.user-pop') && !e.target.closest('[data-op="user"]')) { el.remove(); document.removeEventListener('click', off); } };
    setTimeout(() => document.addEventListener('click', off), 0);
  }
  function renderSlider() {
    const ul = $('#sliderMenu');
    if (!ul) return;
    const filt = S.filter;
    const match = (n) => {
      if (!filt) return true;
      if (n.name.includes(filt)) return true;
      return !!(n.children && n.children.some(match));
    };
    const item = (n, depth, trailNames) => {
      const hasKids = n.children && n.children.length && n.type !== 1;
      const isLeaf = n.type === 1 && n.router;
      const active = isLeaf && n.router === S.active;
      const open = S.openGroups.has(n.id) || (filt && hasKids);
      const isDir = n.type === 0 && n.children && n.children.length;
      const icon = n.icon && ICON[n.icon] ? (isDir ? `<span class="ca-slider__chip">${ic(n.icon, 11)}</span>` : ic(n.icon, 18)) : '';
      if (hasKids) {
        const kids = n.children.filter(match);
        const filterOpen = filt ? true : open;
        return `<li>
          <div class="ca-slider__item ${filterOpen ? 'is-open' : ''}" data-toggle="${n.id}" title="${esc(n.name)}">${icon}<span class="ca-slider__label">${esc(n.name)}</span><span class="ca-slider__arrow">${ic('down', 12)}</span></div>
          <ul class="ca-slider__sub ${filterOpen ? 'is-open' : ''}">${kids.map((c) => item(c, depth + 1, [...trailNames, n.name])).join('')}</ul>
        </li>`;
      }
      return `<li><div class="ca-slider__item ${depth > 0 ? 'ca-slider__item--sub' : ''} ${active ? 'is-active' : ''}" data-menu="${esc(n.router || '')}" title="${esc(n.name)}">${icon}<span class="ca-slider__label">${esc(n.name)}</span></div></li>`;
    };
    const top = S.menus.filter(match);
    ul.innerHTML = top.map((n) => item(n, 0, [])).join('') || `<li><div class="ca-slider__item"><span class="ca-slider__label">无匹配菜单</span></div></li>`;
  }
  function renderTabs() {
    const el = $('#tabs');
    if (!el) return;
    el.innerHTML = S.tabs.map((t) => `<div class="ca-process__item ${t.router === S.active ? 'is-active' : ''}" data-tab="${esc(t.router)}"><span>${esc(t.name)}</span><span class="close" data-close="${esc(t.router)}">×</span></div>`).join('');
  }
  function renderCrumb() {
    const el = $('#crumb');
    if (!el) return;
    if (S.active === '/') { el.innerHTML = ''; return; }
    const hit = findNode(S.active);
    if (!hit) { el.innerHTML = ''; return; }
    const names = hit.trail.map((n) => n.name);
    el.innerHTML = names.map((n, i) => `${i ? `<span class="crumb__sep">${ic('right', 12)}</span>` : ''}<span class="${i === names.length - 1 ? 'crumb__last' : ''}">${esc(n)}</span>`).join('');
  }
  function navigate(router) {
    if (router === S.active) { renderCurrent(); return; }
    if (router !== '/' && !findNode(router)) { toast('无权限访问该菜单', 'error'); return; }
    S.active = router;
    ensureTab(router); openTrail(router);
    if (location.hash !== '#' + router) location.hash = '#' + router;
    renderCurrent();
  }
  window.addEventListener('hashchange', () => {
    if (!S.user) return;
    const r = location.hash.replace(/^#/, '') || '/';
    if (r === S.active) return;
    if (r !== '/' && !findNode(r)) { location.hash = '#' + S.active; return; }
    S.active = r; ensureTab(r); openTrail(r); renderCurrent();
  });
  function renderCurrent() {
    renderSlider(); renderTabs(); renderCrumb();
    const views = $('#views');
    if (!views) return;
    views.scrollTop = 0;
    const fn = PAGES[S.active] || PAGES['/'];
    try { fn(views); } catch (err) { views.innerHTML = `<div class="page"><div class="tbl-empty">页面渲染失败：${esc(err.message)}</div></div>`; }
  }

  /* ================= 页面：仪表盘（/） ================= */
  async function renderHome(views) {
    let d;
    try { d = await api('/base/sys/dashboard'); } catch (e) { views.innerHTML = `<div class="page"><div class="tbl-empty">${esc(e.message)}</div></div>`; return; }
    const wave = (pts) => {
      const w = 240, h = 44, max = Math.max(...pts), min = Math.min(...pts);
      const step = w / (pts.length - 1);
      const xy = pts.map((v, i) => [i * step, h - 4 - ((v - min) / (max - min || 1)) * (h - 12)]);
      const dpath = xy.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
      return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><path d="${dpath}" fill="none" stroke="var(--color-brand-bg)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    };
    const statCard = (label, icon, body, foot) => `<div class="dcard stat">
      <div class="stat__head"><span class="stat__label">${label}</span><span class="stat__icon">${ic(icon, 26)}</span></div>
      ${body}
      <div class="stat__foot">${foot}</div>
    </div>`;
    views.innerHTML = `<div class="home">
      <div class="home-row home-row--4">
        ${statCard('总用户数', 'team', `<div class="stat__body"><span class="stat__num">${d.totalUsers}</span><span class="stat__rate">${ic('arrowUpMini', 12)}${esc(d.userGrowth)}</span></div>`, `<span class="text-left">日增用户数 ${d.dailyNew}</span>`)}
        ${statCard('浏览量', 'trend', `<div class="stat__wave">${wave(d.visitTrend)}</div>`, `<span class="text-left">访客数 ${d.visits}</span>`)}
        ${statCard('付款笔数', 'order', `<div class="stat__body"><span class="stat__num">${d.payments}</span><span class="stat__unit">笔</span></div>`, `<span class="text-left">转化率 ${esc(d.conversion)}</span>`)}
        ${statCard('总销售额', 'amount', `<div class="stat__body"><span class="stat__num">${fmtNum(d.sales)}</span><span class="stat__unit">元</span></div>`, `<span class="stat__yoy">周同比 <i class="${String(d.weekYoY).startsWith('-') ? 'down' : 'up'}">${ic(String(d.weekYoY).startsWith('-') ? 'arrowDownMini' : 'arrowUpMini', 12)}${esc(d.weekYoY)}</i></span><span class="stat__yoy">日同比 <i class="${String(d.dayYoY).startsWith('-') ? 'down' : 'up'}">${ic(String(d.dayYoY).startsWith('-') ? 'arrowDownMini' : 'arrowUpMini', 12)}${esc(d.dayYoY)}</i></span>`)}
      </div>
      <div class="dcard chart-card">
        <div class="chart-card__head">
          <div class="seg"><button type="button" class="seg__item is-active">销售金额</button><button type="button" class="seg__item">销售订单</button></div>
          <span class="chart-legend"><i class="dot"></i>${new Date().getFullYear()}年</span>
        </div>
        <div class="chart-card__body" id="salesChart"></div>
      </div>
      <div class="home-row home-row--2">
        <div class="dcard">
          <div class="dcard__head"><span class="dcard__label">热门商品排行</span>
            <div class="seg seg--sm"><button type="button" class="seg__item is-active">今日</button><button type="button" class="seg__item">本周</button><button type="button" class="seg__item">本月</button><button type="button" class="seg__item">全年</button></div>
          </div>
          <div class="hot">${stdTableHtml({
            label: '热门商品排行', selectable: false,
            columns: [{ key: 'rank', title: '排名' }, { key: 'name', title: '商品名称' }, { key: 'amount', title: '商品金额' }, { key: 'orders', title: '下单次数' }, { key: 'dayRate', title: '日涨幅' }, { key: 'onSale', title: '上架时间' }],
            rows: d.hotGoods.map((g, i) => ({ __key: String(i), rank: String(g.rank), name: `<span class="name">${esc(g.name)}</span>`, amount: fmtNum(g.amount), orders: String(g.orders), dayRate: `<span class="${String(g.dayRate).startsWith('-') ? 'down' : 'up'}">${esc(g.dayRate)}</span>`, onSale: esc(g.onSale) })),
          })}</div>
        </div>
        <div class="dcard">
          <div class="dcard__head"><span class="dcard__label">类别占比</span></div>
          <div class="cat"><div class="cat__donut" id="catDonut"></div><div class="cat__legend" id="catLegend"></div></div>
        </div>
      </div>
    </div>`;
    drawSalesChart(d.monthly);
    drawDonut(d.categories);
    views.querySelectorAll('.seg__item').forEach((b) => b.addEventListener('click', () => { b.closest('.seg').querySelectorAll('.seg__item').forEach((x) => x.classList.remove('is-active')); b.classList.add('is-active'); }));
    if (!window.__homeResize) {
      window.__homeResize = true;
      window.addEventListener('resize', () => { if ($('#salesChart') && S.active === '/') drawSalesChart(d.monthly); if ($('#catDonut')) drawDonut(d.categories); });
    }
  }
  function drawSalesChart(monthly) {
    const box = $('#salesChart');
    if (!box) return;
    const W = Math.max(320, box.clientWidth || 1100), H = 470;
    const padL = 52, padR = 12, padT = 14, padB = 34;
    const pw = W - padL - padR, ph = H - padT - padB;
    const max = 10000, steps = 5;
    let g = '';
    for (let i = 0; i <= steps; i += 1) {
      const v = (max / steps) * i; const y = padT + ph - (v / max) * ph;
      g += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--color-border-extra-light)" stroke-width="1"/><text x="${padL - 10}" y="${y + 4}" text-anchor="end" font-size="12" fill="var(--color-text-tertiary)">${fmtNum(v)}</text>`;
    }
    const slot = pw / 12, bw = 23;
    let bars = '';
    monthly.forEach((v, i) => {
      const cx = padL + slot * i + slot / 2;
      const bh = Math.max(0, (Math.min(v, max) / max) * ph);
      bars += `<rect x="${cx - bw / 2}" y="${padT}" width="${bw}" height="${ph}" rx="2" fill="var(--color-brand-bg-soft)"/>` +
        `<rect x="${cx - bw / 2}" y="${padT + ph - bh}" width="${bw}" height="${bh}" rx="2" fill="var(--color-brand-bg)"><animate attributeName="height" from="0" to="${bh}" dur="0.5s" fill="freeze"/><animate attributeName="y" from="${padT + ph}" to="${padT + ph - bh}" dur="0.5s" fill="freeze"/></rect>` +
        `<text x="${cx}" y="${H - 10}" text-anchor="middle" font-size="12" fill="var(--color-text-tertiary)">${i + 1}月</text>`;
    });
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" preserveAspectRatio="none">${g}${bars}</svg>`;
  }
  function drawDonut(cats) {
    const box = $('#catDonut');
    const legend = $('#catLegend');
    if (!box || !legend) return;
    const palette = [cssVar('--color-brand-bg'), cssVar('--color-success-bg'), cssVar('--color-warning-bg'), cssVar('--color-danger-bg'), cssVar('--color-info-bg')];
    const total = cats.reduce((a, c) => a + c.value, 0);
    const R = 74, C = 2 * Math.PI * R, cx = 110, cy = 110, sw = 26;
    let off = 0, segs = '';
    cats.forEach((c, i) => {
      const len = (c.value / total) * C;
      segs += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${palette[i % palette.length]}" stroke-width="${sw}" stroke-dasharray="${len - 2} ${C - len + 2}" stroke-dashoffset="${-off}" transform="rotate(-90 ${cx} ${cy})"/>`;
      off += len;
    });
    box.innerHTML = `<svg viewBox="0 0 220 220" width="220" height="220">${segs}<text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="13" fill="var(--color-text-tertiary)">总计</text><text x="${cx}" y="${cy + 20}" text-anchor="middle" font-size="20" font-weight="600" fill="var(--color-text-primary)">${fmtNum(total)}</text></svg>`;
    legend.innerHTML = cats.map((c, i) => `<div class="cat__item"><i class="dot" style="background:${palette[i % palette.length]}"></i><span>${esc(c.name)}</span><b>${fmtNum(c.value)}</b></div>`).join('');
  }

  /* ================= 页面：系统管理 · 用户列表（/sys/user） ================= */
  async function renderSysUser(views) {
    const st = { deptId: null, kw: '', page: 1, size: 20, sel: new Set(), open: new Set([1]), depts: [], list: [], filtered: [] };
    views.innerHTML = `<div class="split">
      <div class="split__left">
        <div class="split__head"><span>组织架构</span><span class="split__head-ops"><button type="button" class="head-icon" data-act="dept-refresh" title="刷新">${ic('refresh', 14)}</button><button type="button" class="head-icon" data-act="dept-add" title="展开/收起">${ic('menu', 14)}</button></span></div>
        <div class="pane-search">${ic('search', 15)}${inputBox({ placeholder: '搜索关键字', 'data-act': 'dept-search', 'aria-label': '搜索关键字' })}</div>
        <div id="deptTree"></div>
      </div>
      <div class="split__right">
        <div class="split__head split__head--center"><button type="button" class="head-back" data-act="sys-back" title="返回">${ic('back', 16)}</button><span id="sysUserTitle">用户列表（COOL）</span></div>
        <div class="split__body"><div class="page">
          <div class="toolbar">
            ${btn('刷新', { variant: 'plain', icon: 'refresh', act: 'refresh' })}
            ${can('base:sys:user:add') ? btn('新增', { act: 'add' }) : ''}
            ${can('base:sys:user:delete') ? btn('删除', { tone: 'danger', disabled: true, act: 'del' }) : ''}
            ${can('base:sys:user:move') ? btn('转移', { tone: 'success', disabled: true, act: 'move' }) : ''}
            <div class="toolbar__right">
              ${inputBox({ placeholder: '搜索用户名、姓名', 'data-act': 'kw', 'aria-label': '搜索用户名、姓名' }, 240)}
              ${btn('搜索', { icon: 'search', act: 'search' })}
            </div>
          </div>
          <div id="tableHost"></div>
          <div id="pager"></div>
        </div></div>
      </div>
    </div>`;
    const left = $('.split__left', views), root = $('.split__right', views);
    const dname = (id) => st.depts.find((d) => d.id === id)?.name || '-';
    const subIds = (id) => [id, ...st.depts.filter((d) => d.parentId === id).flatMap((d) => subIds(d.id))];
    function renderDeptTree() {
      const tEl = $('#sysUserTitle', root); if (tEl) tEl.textContent = `用户列表（${st.deptId != null ? (st.depts.find((d) => d.id === st.deptId)?.name || 'COOL') : 'COOL'}）`;
      const q = $('[data-act="dept-search"]', left).value.trim();
      const tree = $('#deptTree', left);
      const node = (d) => {
        const kids = st.depts.filter((x) => x.parentId === d.id);
        const has = kids.length > 0;
        const open = st.open.has(d.id);
        const show = !q || d.name.includes(q) || kids.some((k) => k.name.includes(q));
        if (!show) return '';
        return `<div class="tree-item ${st.deptId === d.id ? 'is-active' : ''} ${open ? 'is-open' : ''}" data-dept="${d.id}" style="padding-left:${10}px">
            <span class="tree-item__arrow" data-dept-toggle="${d.id}">${has ? ic('right', 14) : ''}</span><span class="tree-item__label">${esc(d.name)}</span>
          </div>${has && (open || q) ? kids.map((k) => `<div style="padding-left:16px">${node(k)}</div>`).join('') : ''}`;
      };
      tree.innerHTML = st.depts.filter((d) => !d.parentId).map(node).join('');
    }
    function syncSel() {
      const n = st.sel.size;
      const del = $('[data-act="del"]', root), mv = $('[data-act="move"]', root);
      if (del) del.disabled = n === 0; if (mv) mv.disabled = n === 0;
    }
    function renderTable() {
      const kw = st.kw.toLowerCase();
      const arr = st.list.filter((u) => {
        if (st.deptId != null) { const ids = subIds(st.deptId); if (!ids.includes(u.departmentId)) return false; }
        if (kw && !(u.username.toLowerCase().includes(kw) || (u.nickName || '').includes(kw) || (u.name || '').includes(kw))) return false;
        return true;
      });
      st.filtered = arr;
      const { rows, total } = pageSlice(arr, st.page, st.size);
      $('#tableHost', root).innerHTML = stdTableHtml({
        label: '用户列表', empty: '暂无数据', selected: [...st.sel],
        columns: [
          { key: 'avatar', title: '头像', align: 'center' }, { key: 'username', title: '用户名', align: 'center' },
          { key: 'name', title: '姓名', align: 'center' }, { key: 'nickName', title: '昵称', align: 'center' },
          { key: 'dept', title: '部门名称', align: 'center' }, { key: 'roles', title: '角色', align: 'center' },
          { key: 'createTime', title: '创建时间', align: 'center' }, { key: 'ops', title: '操作' },
        ],
        rows: rows.map((u) => ({
          __key: String(u.id),
          avatar: `<div class="cell cell--center"><span class="cell-avatar">${ic('user', 20)}</span></div>`,
          username: `<div class="cell cell--center">${esc(u.username)}</div>`,
          name: `<div class="cell cell--center">${esc(u.name || '-')}</div>`,
          nickName: `<div class="cell cell--center">${esc(u.nickName || '-')}</div>`,
          dept: `<div class="cell cell--center">${esc(dname(u.departmentId))}</div>`,
          roles: `<div class="cell cell--center">${esc((u.roleNames || []).join('、') || '-')}</div>`,
          createTime: `<div class="cell cell--center">${esc(u.createTime || '-')}</div>`,
          ops: `<div class="cell"><div class="ops">
            ${can('base:sys:user:move') ? btn('转移', { variant: 'text', size: 'sm', act: 'row-move', title: '转移', data: { id: u.id } }) : ''}
            ${can('base:sys:user:update') ? btn('编辑', { variant: 'text', size: 'sm', act: 'row-edit', data: { id: u.id } }) : ''}
            ${can('base:sys:user:delete') ? btn('删除', { variant: 'text', tone: 'danger', size: 'sm', act: 'row-del', data: { id: u.id } }) : ''}
          </div></div>`,
        })),
      });
      $('#pager', root).innerHTML = pagerHTML({ total, page: st.page, size: st.size });
      syncSel();
    }
    async function load() {
      const [users, depts, roles] = await Promise.all([api('/base/sys/user/list'), api('/base/sys/dept/list'), api('/base/sys/role/list')]);
      st.list = users.list.map((u) => ({ ...u, roleNames: roles.list.filter((r) => (u.roleIds || []).includes(r.id)).map((r) => r.name) }));
      st.depts = depts.list; st.roles = roles.list;
      st.sel.clear();
      renderDeptTree(); renderTable();
    }
    const deptOptions = () => st.depts.map((d) => ({ value: d.id, label: (d.parentId ? '　' : '') + d.name }));
    const roleOptions = () => st.roles.filter((r) => r.label !== 'admin' || true).map((r) => ({ value: r.id, label: r.name }));
    function openAdd(parentId = null) {
      formModal({
        title: '新增用户', okText: '保存',
        fields: [
          { key: 'username', label: '用户名', required: true, placeholder: '请输入用户名' },
          { key: 'name', label: '姓名', placeholder: '请输入姓名' },
          { key: 'nickName', label: '昵称', placeholder: '请输入昵称' },
          { key: 'departmentId', label: '部门', type: 'select', options: deptOptions(), default: parentId || st.deptId || 1 },
          { key: 'roleId', label: '角色', type: 'select', options: roleOptions(), default: 3 },
          { key: 'password', label: '密码', type: 'password', placeholder: '默认 123456' },
        ],
        onOk: async (v) => { await post('/base/sys/user/add', { ...v, roleIds: [Number(v.roleId)] }); toast('新增成功', 'success'); await load(); },
      });
    }
    function openEdit(u) {
      formModal({
        title: '编辑用户', okText: '保存',
        fields: [
          { key: 'username', label: '用户名', readonly: true },
          { key: 'name', label: '姓名' },
          { key: 'nickName', label: '昵称' },
          { key: 'departmentId', label: '部门', type: 'select', options: deptOptions() },
          { key: 'roleId', label: '角色', type: 'select', options: roleOptions() },
          { key: 'status', label: '状态', type: 'select', options: [{ value: 1, label: '启用' }, { value: 0, label: '禁用' }] },
        ],
        values: { ...u, status: u.status ?? 1, roleId: (u.roleIds || [3])[0] },
        onOk: async (v) => { await post('/base/sys/user/update', { id: u.id, name: v.name, nickName: v.nickName, departmentId: Number(v.departmentId), roleIds: [Number(v.roleId)], status: Number(v.status) }); toast('保存成功', 'success'); await load(); },
      });
    }
    left.addEventListener('click', (e) => {
      const tg = e.target.closest('[data-dept-toggle]');
      if (tg) { e.stopPropagation(); const id = Number(tg.dataset.deptToggle); if (st.open.has(id)) st.open.delete(id); else st.open.add(id); renderDeptTree(); return; }
      const item = e.target.closest('[data-dept]');
      if (item) { const id = Number(item.dataset.dept); st.deptId = st.deptId === id ? null : id; st.page = 1; renderDeptTree(); renderTable(); return; }
      if (e.target.closest('[data-act="dept-refresh"]')) { load().then(() => toast('已刷新')); return; }
      if (e.target.closest('[data-act="dept-add"]')) { if (st.open.size) st.open.clear(); else st.open = new Set(st.depts.map((d) => d.id)); renderDeptTree(); }
    });
    left.addEventListener('input', (e) => { if (e.target.matches('[data-act="dept-search"]')) renderDeptTree(); });
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const act = b.dataset.act;
      if (act === 'refresh') { await load(); toast('已刷新'); }
      else if (act === 'sys-back') { left.style.display = left.style.display === 'none' ? '' : 'none'; }
      else if (act === 'add') openAdd();
      else if (act === 'search') { st.kw = $('[data-act="kw"]', root).value.trim(); st.page = 1; renderTable(); }
      else if (act === 'del') {
        if (!st.sel.size) return;
        confirmModal('提示', `确定删除选中的 ${st.sel.size} 个用户吗？`, async () => {
          try { await post('/base/sys/user/delete', { ids: [...st.sel] }); toast('删除成功', 'success'); await load(); } catch (err) { toast(err.message, 'error'); return false; }
        }, '删除');
      }
      else if (act === 'move') {
        if (!st.sel.size) return;
        formModal({ title: `转移用户（${st.sel.size}）`, okText: '确定', fields: [{ key: 'departmentId', label: '目标部门', type: 'select', options: deptOptions(), default: 1 }], onOk: async (v) => { await post('/base/sys/user/move', { ids: [...st.sel], departmentId: Number(v.departmentId) }); toast('转移成功', 'success'); await load(); } });
      }
      else if (act === 'row-edit') openEdit(st.list.find((u) => u.id === Number(b.dataset.id)));
      else if (act === 'row-del') { const u = st.list.find((x) => x.id === Number(b.dataset.id)); confirmModal('提示', `确定删除用户「${u?.nickName}」吗？`, async () => { try { await post('/base/sys/user/delete', { id: u.id }); toast('删除成功', 'success'); await load(); } catch (err) { toast(err.message, 'error'); return false; } }, '删除'); }
      else if (act === 'row-move') { const u = st.list.find((x) => x.id === Number(b.dataset.id)); formModal({ title: '转移用户', okText: '确定', fields: [{ key: 'departmentId', label: '目标部门', type: 'select', options: deptOptions(), default: u?.departmentId || 1 }], onOk: async (v) => { await post('/base/sys/user/move', { ids: [u.id], departmentId: Number(v.departmentId) }); toast('转移成功', 'success'); await load(); } }); }
      else if (act === 'page' || act === 'prev' || act === 'next') { /* handled by pager listener */ }
    });
    root.addEventListener('change', (e) => {
      if (e.target.matches('[data-select-all]')) {
        const on = e.target.checked;
        st.filtered.forEach((u) => (on ? st.sel.add(u.id) : st.sel.delete(u.id)));
        renderTable();
      } else if (e.target.matches('[data-row-select]')) {
        const id = Number(e.target.dataset.rowSelect);
        if (e.target.checked) st.sel.add(id); else st.sel.delete(id);
        renderTable();
      }
    });
    bindPager(root, st, renderTable);
    await load();
  }

  /* ================= 页面：系统管理 · 菜单列表（/sys/menu） ================= */
  async function renderMenuPage(views) {
    const st = { list: [], collapsed: new Set(), page: 1, size: 20, sel: new Set(), sort: { key: '', dir: 'asc' } };
    views.innerHTML = `<div class="page">
      <div class="toolbar">
        ${btn('刷新', { variant: 'plain', icon: 'refresh', act: 'refresh' })}
        ${can('base:sys:menu:add') ? btn('新增', { act: 'add' }) : ''}
        ${can('base:sys:menu:delete') ? btn('删除', { tone: 'danger', disabled: true, act: 'del' }) : ''}
        ${btn(`排序号 ${st.sort.key === 'orderNum' ? (st.sort.dir === 'asc' ? '↑' : '↓') : '↕'}`, { variant: 'plain', size: 'sm', act: 'sort', data: { key: 'orderNum' } })}
        <div class="toolbar__right">
          ${btn('导入', { tone: 'success', icon: 'download', act: 'import' })}
          ${btn('导出', { tone: 'info', icon: 'upload', act: 'export' })}
          ${stdFileInput({ accept: '.json', cls: 'hidden', id: 'menuImportFile' })}
        </div>
      </div>
      <div id="tableHost"></div>
      <div id="pager"></div>
    </div>`;
    const root = $('.page', views);
    function rowsFlat() {
      const out = [];
      const build = (pid, depth, trail) => {
        let kids = st.list.filter((m) => (m.parentId ?? null) === pid);
        kids = kids.sort((a, b) => (a.orderNum || 0) - (b.orderNum || 0) || a.id - b.id);
        for (const m of kids) {
          const hasKids = st.list.some((x) => x.parentId === m.id);
          out.push({ m, depth, hasKids });
          if (hasKids && !st.collapsed.has(m.id)) build(m.id, depth + 1, trail);
        }
      };
      build(null, 0, []);
      return out;
    }
    function renderTable() {
      let rows = rowsFlat();
      if (st.sort.key === 'orderNum') rows = [...rows].sort((a, b) => (a.m.orderNum || 0) - (b.m.orderNum || 0) || a.m.id - b.m.id);
      if (st.sort.key === 'orderNum' && st.sort.dir === 'desc') rows.reverse();
      const { rows: pageRows, total } = pageSlice(rows, st.page, st.size);
      const typeTag = (t) => (t === 0 ? tag('目录', { tone: 'warning', variant: 'dark' }) : t === 1 ? tag('菜单', { tone: 'success', variant: 'dark' }) : tag('权限', { tone: 'danger', variant: 'dark' }));
      const children = rows.length;
      $('#tableHost', root).innerHTML = stdTableHtml({
        label: '菜单列表', empty: '暂无数据', selected: [...st.sel],
        columns: [
          { key: 'name', title: '名称' }, { key: 'show', title: '是否显示', align: 'center' }, { key: 'icon', title: '图标', align: 'center' },
          { key: 'type', title: '类型', align: 'center' }, { key: 'router', title: '节点路由' }, { key: 'keep', title: '路由缓存', align: 'center' },
          { key: 'orderNum', title: '排序号', align: 'center' }, { key: 'ops', title: '操作' },
        ],
        rows: pageRows.map(({ m, depth, hasKids }) => ({
          __key: String(m.id),
          name: `<div class="cell" style="padding-left:${12 + depth * 20}px"><span style="display:inline-flex;width:16px;flex-shrink:0;cursor:pointer;color:var(--color-text-secondary)" ${hasKids ? `data-tree-toggle="${m.id}"` : ''}>${hasKids ? ic(st.collapsed.has(m.id) ? 'right' : 'down', 14) : ''}</span>${esc(m.name)}</div>`,
          show: `<div class="cell cell--center">${sw(m.isShow !== false, 'toggle-show', m.id)}</div>`,
          icon: `<div class="cell cell--center">${m.icon && ICON[m.icon] ? ic(m.icon, 16) : ''}</div>`,
          type: `<div class="cell cell--center">${typeTag(m.type)}</div>`,
          router: `<div class="cell" title="${esc(m.router || '')}">${esc(m.router || '/')}</div>`,
          keep: `<div class="cell cell--center">${m.type === 2 ? '' : sw(m.keepAlive !== false, 'toggle-keep', m.id)}</div>`,
          orderNum: `<div class="cell cell--center">${esc(m.orderNum ?? 0)}</div>`,
          ops: `<div class="cell"><div class="ops">
            ${can('base:sys:menu:add') ? btn('新增', { variant: 'text', tone: 'success', size: 'sm', act: 'row-add', data: { id: m.id } }) : ''}
            ${can('base:sys:menu:update') ? btn('编辑', { variant: 'text', size: 'sm', act: 'row-edit', data: { id: m.id } }) : ''}
            ${can('base:sys:menu:delete') ? btn('删除', { variant: 'text', tone: 'danger', size: 'sm', act: 'row-del', data: { id: m.id } }) : ''}
          </div></div>`,
        })),
      });
      $('#pager', root).innerHTML = pagerHTML({ total, page: st.page, size: st.size });
      const selCount = st.sel.size;
      const delBtn = $('[data-act="del"]', root); if (delBtn) delBtn.disabled = selCount === 0;
      const sortBtn = $('[data-act="sort"]', root); if (sortBtn) sortBtn.textContent = `排序号 ${st.sort.key === 'orderNum' ? (st.sort.dir === 'asc' ? '↑' : '↓') : '↕'}`;
    }
    async function load() {
      const r = await api('/base/sys/menu/list');
      st.list = r.list; st.sel.clear(); renderTable();
    }
    const parentOptions = () => [{ value: '', label: '顶级菜单' }, ...st.list.filter((m) => m.type !== 2).map((m) => ({ value: m.id, label: m.name }))];
    function openForm(m, parentId = null) {
      formModal({
        title: m ? '编辑菜单' : '新增菜单', okText: '保存',
        fields: [
          { key: 'parentId', label: '上级菜单', type: 'select', options: parentOptions() },
          { key: 'name', label: '名称', required: true },
          { key: 'type', label: '类型', type: 'select', options: [{ value: 0, label: '目录' }, { value: 1, label: '菜单' }, { value: 2, label: '按钮/权限' }] },
          { key: 'router', label: '节点路由', placeholder: '如 /sys/user' },
          { key: 'viewPath', label: '视图路径', placeholder: '如 base/views/user' },
          { key: 'perms', label: '权限标识', placeholder: '如 base:sys:user:page' },
          { key: 'icon', label: '图标', placeholder: 'home / set / user …' },
          { key: 'orderNum', label: '排序号', type: 'number' },
          { key: 'isShow', label: '是否显示', type: 'checkbox', checkboxText: '显示该菜单', default: true },
          { key: 'keepAlive', label: '路由缓存', type: 'checkbox', checkboxText: '开启路由缓存', default: true },
        ],
        values: m ? { ...m, parentId: m.parentId ?? '' } : { parentId: parentId ?? '', type: 1, orderNum: 0, isShow: true, keepAlive: true, router: '', icon: '' },
        onOk: async (v) => {
          const payload = { ...v, parentId: v.parentId === '' ? null : Number(v.parentId) };
          if (m) await post('/base/sys/menu/update', { ...payload, id: m.id });
          else await post('/base/sys/menu/add', payload);
          toast('保存成功', 'success'); await load();
        },
      });
    }
    root.addEventListener('click', async (e) => {
      const tg = e.target.closest('[data-tree-toggle]');
      if (tg) { const id = Number(tg.dataset.treeToggle); if (st.collapsed.has(id)) st.collapsed.delete(id); else st.collapsed.add(id); renderTable(); return; }
      if (e.target.closest('.switch')) return; // handled on click via closest below
      const b = e.target.closest('[data-act]');
      if (b) {
        const act = b.dataset.act;
        if (act === 'refresh') { await load(); toast('已刷新'); }
        else if (act === 'add') openForm(null, null);
        else if (act === 'del') {
          if (!st.sel.size) return;
          confirmModal('提示', `确定删除选中的 ${st.sel.size} 个菜单吗？`, async () => {
            try { await post('/base/sys/menu/delete', { ids: [...st.sel] }); toast('删除成功', 'success'); await load(); } catch (err) { toast(err.message, 'error'); return false; }
          }, '删除');
        }
        else if (act === 'row-add') openForm(null, Number(b.dataset.id));
        else if (act === 'row-edit') openForm(st.list.find((m) => m.id === Number(b.dataset.id)));
        else if (act === 'row-del') { const m = st.list.find((x) => x.id === Number(b.dataset.id)); confirmModal('提示', `确定删除「${m?.name}」吗？`, async () => { try { await post('/base/sys/menu/delete', { id: m.id }); toast('删除成功', 'success'); await load(); } catch (err) { toast(err.message, 'error'); return false; } }, '删除'); }
        else if (act === 'export') {
          const blob = new Blob([JSON.stringify(st.list, null, 2)], { type: 'application/json' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob); a.download = 'cool-menu.json'; a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          toast('菜单已导出', 'success');
        }
        else if (act === 'import') { if (st.list) $('#menuImportFile', root).click(); }
        return;
      }
      const swBtn = e.target.closest('.switch');
      if (swBtn) {
        const m = st.list.find((x) => x.id === Number(swBtn.dataset.id));
        if (!m) return;
        const key = swBtn.dataset.act === 'toggle-show' ? 'isShow' : 'keepAlive';
        try { await post('/base/sys/menu/update', { id: m.id, [key]: !(m[key] !== false) }); m[key] = !(m[key] !== false); renderTable(); } catch (err) { toast(err.message, 'error'); }
      }
    });
    root.addEventListener('change', async (e) => {
      if (e.target.matches('[data-select-all]')) {
        const rows = rowsFlat().map((r) => r.m.id);
        if (e.target.checked) rows.forEach((id) => st.sel.add(id)); else rows.forEach((id) => st.sel.delete(id));
        renderTable();
      } else if (e.target.matches('[data-row-select]')) {
        const id = Number(e.target.dataset.rowSelect);
        if (e.target.checked) st.sel.add(id); else st.sel.delete(id);
        renderTable();
      } else if (e.target.id === 'menuImportFile') {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        try {
          const arr = JSON.parse(await f.text());
          if (!Array.isArray(arr)) throw new Error('文件格式应为菜单数组');
          let n = 0;
          for (const m of arr) { if (st.list.some((x) => x.id === m.id)) continue; await post('/base/sys/menu/add', m); n += 1; }
          toast(`导入完成：新增 ${n} 条菜单`, 'success'); await load();
        } catch (err) { toast(err.message || '导入失败', 'error'); }
        e.target.value = '';
      }
    });
    root.addEventListener('click', (e) => { const s = e.target.closest('[data-act="sort"]'); if (s) { const key = s.dataset.key; st.sort = { key, dir: st.sort.key === key && st.sort.dir === 'asc' ? 'desc' : 'asc' }; renderTable(); } });
    bindPager(root, st, renderTable);
    await load();
  }

  /* ================= 页面：系统管理 · 角色列表（/sys/role） ================= */
  async function renderRolePage(views) {
    const st = { list: [], page: 1, size: 20, sel: new Set(), kw: '', sort: { key: '', dir: 'asc' }, menus: [] };
    views.innerHTML = `<div class="page">
      <div class="toolbar">
        ${btn('刷新', { variant: 'plain', icon: 'refresh', act: 'refresh' })}
        ${can('base:sys:role:add') ? btn('新增', { act: 'add' }) : ''}
        ${can('base:sys:role:delete') ? btn('删除', { tone: 'danger', disabled: true, act: 'del' }) : ''}
        ${btn(`创建时间 ${st.sort.key === 'createTime' ? (st.sort.dir === 'asc' ? '↑' : '↓') : '↕'}`, { variant: 'plain', size: 'sm', act: 'sort', data: { key: 'createTime' } })}
        ${btn(`更新时间 ${st.sort.key === 'updateTime' ? (st.sort.dir === 'asc' ? '↑' : '↓') : '↕'}`, { variant: 'plain', size: 'sm', act: 'sort', data: { key: 'updateTime' } })}
        <div class="toolbar__right">
          ${inputBox({ placeholder: '搜索名称', 'data-act': 'kw', 'aria-label': '搜索名称' })}
          ${btn('搜索', { icon: 'search', act: 'search' })}
        </div>
      </div>
      <div id="tableHost"></div>
      <div id="pager"></div>
    </div>`;
    const root = $('.page', views);
    function filtered() {
      let arr = st.list.filter((r) => !st.kw || r.name.includes(st.kw));
      if (st.sort.key) { arr = [...arr].sort((a, b) => String(a[st.sort.key] || '').localeCompare(String(b[st.sort.key] || ''))); if (st.sort.dir === 'desc') arr.reverse(); }
      return arr;
    }
    function renderTable() {
      const arr = filtered();
      const { rows, total } = pageSlice(arr, st.page, st.size);
      $('#tableHost', root).innerHTML = stdTableHtml({
        label: '角色列表', empty: '暂无数据', selected: [...st.sel],
        columns: [{ key: 'name', title: '名称' }, { key: 'label', title: '标识' }, { key: 'remark', title: '备注' }, { key: 'createTime', title: '创建时间' }, { key: 'updateTime', title: '更新时间' }, { key: 'ops', title: '操作' }],
        rows: rows.map((r) => ({
          __key: String(r.id),
          name: `<div class="cell">${esc(r.name)}</div>`,
          label: `<div class="cell">${esc(r.label)}</div>`,
          remark: `<div class="cell">${esc(r.remark || '-')}</div>`,
          createTime: `<div class="cell">${esc(r.createTime || '-')}</div>`,
          updateTime: `<div class="cell">${esc(r.updateTime || '-')}</div>`,
          ops: `<div class="cell"><div class="ops">
            ${can('base:sys:role:update') ? btn('编辑', { variant: 'text', size: 'sm', act: 'row-edit', data: { id: r.id } }) : ''}
            ${can('base:sys:role:delete') ? btn('删除', { variant: 'text', tone: 'danger', size: 'sm', act: 'row-del', data: { id: r.id } }) : ''}
          </div></div>`,
        })),
      });
      $('#pager', root).innerHTML = pagerHTML({ total, page: st.page, size: st.size });
      const del = $('[data-act="del"]', root); if (del) del.disabled = st.sel.size === 0;
      root.querySelectorAll('[data-act="sort"]').forEach((b) => {
        const k = b.dataset.key; const label = k === 'createTime' ? '创建时间' : '更新时间';
        b.textContent = `${label} ${st.sort.key === k ? (st.sort.dir === 'asc' ? '↑' : '↓') : '↕'}`;
      });
    }
    async function load() { const r = await api('/base/sys/role/list'); st.list = r.list; st.sel.clear(); renderTable(); }
    function menuChecks(selected = []) {
      const selSet = new Set(selected.map(Number));
      const rows = [];
      const walk = (pid, depth) => {
        st.menus.filter((m) => (m.parentId ?? null) === pid).sort((a, b) => (a.orderNum || 0) - (b.orderNum || 0) || a.id - b.id).forEach((m) => {
          rows.push(`<label style="display:flex;align-items:center;gap:8px;padding-left:${depth * 18}px;font-size:13px;color:var(--color-text-secondary);height:28px">${stdCheckbox({ name: 'menus', value: m.id, checked: selSet.has(m.id), inputClass: 'cbx', bare: true })}<span>${esc(m.name)}</span><span style="color:var(--color-text-tertiary)">${m.type === 2 ? '按钮' : m.type === 0 ? '目录' : '菜单'}</span></label>`);
          if (m.children || st.menus.some((x) => x.parentId === m.id)) walk(m.id, depth + 1);
        });
      };
      walk(null, 0);
      return `<div class="form-item"><label>菜单权限</label><div style="max-height:220px;overflow:auto;border:1px solid var(--color-border-lighter);border-radius:6px;padding:8px 10px">${rows.join('')}</div></div>`;
    }
    function openForm(r) {
      const baseBody = `
        <div class="form-item"><label>名称</label>${stdInput({ name: 'name', value: r?.name || '', placeholder: '请输入角色名称' })}</div>
        <div class="form-item"><label>标识</label>${stdInput({ name: 'label', value: r?.label || '', placeholder: '如 manager（英文标识）' })}</div>
        <div class="form-item"><label>备注</label>${stdInput({ name: 'remark', value: r?.remark || '', placeholder: '请输入备注' })}</div>`;
      openModal({
        title: r ? '编辑角色' : '新增角色', okText: '保存', body: baseBody + menuChecks(r?.menuIdList || []),
        onOk: async (mask) => {
          const name = mask.querySelector('[name=name]').value.trim();
          const label = mask.querySelector('[name=label]').value.trim();
          const remark = mask.querySelector('[name=remark]').value.trim();
          const menuIdList = $$('input[name=menus]:checked', mask).map((x) => Number(x.value));
          if (!name || !label) throw new Error('请填写名称与标识');
          if (r) await post('/base/sys/role/update', { id: r.id, name, label, remark, menuIdList });
          else await post('/base/sys/role/add', { name, label, remark, menuIdList });
          toast('保存成功', 'success'); await load();
        },
      });
    }
    root.addEventListener('click', async (e) => {
      const s = e.target.closest('[data-act="sort"]'); if (s) { const key = s.dataset.key; st.sort = { key, dir: st.sort.key === key && st.sort.dir === 'asc' ? 'desc' : 'asc' }; renderTable(); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const act = b.dataset.act;
      if (act === 'refresh') { await load(); toast('已刷新'); }
      else if (act === 'add') openForm(null);
      else if (act === 'search') { st.kw = $('[data-act="kw"]', root).value.trim(); st.page = 1; renderTable(); }
      else if (act === 'del') { if (!st.sel.size) return; confirmModal('提示', `确定删除选中的 ${st.sel.size} 个角色吗？`, async () => { try { await post('/base/sys/role/delete', { ids: [...st.sel] }); toast('删除成功', 'success'); await load(); } catch (err) { toast(err.message, 'error'); return false; } }, '删除'); }
      else if (act === 'row-edit') openForm(st.list.find((x) => x.id === Number(b.dataset.id)));
      else if (act === 'row-del') { const r = st.list.find((x) => x.id === Number(b.dataset.id)); confirmModal('提示', `确定删除角色「${r?.name}」吗？`, async () => { try { await post('/base/sys/role/delete', { id: r.id }); toast('删除成功', 'success'); await load(); } catch (err) { toast(err.message, 'error'); return false; } }, '删除'); }
    });
    root.addEventListener('change', (e) => {
      if (e.target.matches('[data-select-all]')) { const on = e.target.checked; filtered().forEach((r) => (on ? st.sel.add(r.id) : st.sel.delete(r.id))); renderTable(); }
      else if (e.target.matches('[data-row-select]')) { const id = Number(e.target.dataset.rowSelect); if (e.target.checked) st.sel.add(id); else st.sel.delete(id); renderTable(); }
    });
    bindPager(root, st, renderTable);
    try { const m = await api('/base/sys/menu/list'); st.menus = m.list; } catch { st.menus = []; }
    await load();
  }

  /* ================= 页面：参数配置 · 参数列表（/sys/param） ================= */
  async function renderParamPage(views) {
    const st = { list: [], page: 1, size: 20, sel: new Set(), kw: '', dataType: '' };
    const dtMap = { 0: ['字符串', 'info'], 1: ['富文本', 'success'], 2: ['文件', ''], 3: ['JSON', 'info'] };
    views.innerHTML = `<div class="page">
      <div class="toolbar">
        ${btn('刷新', { variant: 'plain', icon: 'refresh', act: 'refresh' })}
        ${can('base:sys:param:add') ? btn('新增', { act: 'add' }) : ''}
        ${can('base:sys:param:delete') ? btn('删除', { tone: 'danger', disabled: true, act: 'del' }) : ''}
        <div class="toolbar__right">
          ${sel([{ value: 0, label: '字符串' }, { value: 1, label: '富文本' }, { value: 2, label: '文件' }, { value: 3, label: 'JSON' }], { placeholder: '数据类型', act: 'dt' })}
          ${inputBox({ placeholder: '搜索名称、keyName', 'data-act': 'kw', 'aria-label': '搜索名称、keyName' }, 240)}
          ${btn('搜索', { icon: 'search', act: 'search' })}
        </div>
      </div>
      <div id="tableHost"></div>
      <div id="pager"></div>
    </div>`;
    const root = $('.page', views);
    function filtered() {
      const kw = st.kw.toLowerCase();
      return st.list.filter((x) => (st.dataType === '' || String(x.dataType) === String(st.dataType)) && (!kw || x.name.toLowerCase().includes(kw) || x.keyName.toLowerCase().includes(kw)));
    }
    function renderTable() {
      const arr = filtered();
      const { rows, total } = pageSlice(arr, st.page, st.size);
      $('#tableHost', root).innerHTML = stdTableHtml({
        label: '参数列表', empty: '暂无数据', selected: [...st.sel],
        columns: [{ key: 'name', title: '名称', align: 'center' }, { key: 'keyName', title: 'keyName' }, { key: 'data', title: '数据' }, { key: 'dataType', title: '数据类型', align: 'center' }, { key: 'remark', title: '备注', align: 'center' }, { key: 'ops', title: '操作' }],
        rows: rows.map((x) => {
          const [tName, tTone] = dtMap[x.dataType] || ['字符串', 'info'];
          return {
            __key: String(x.id),
            name: `<div class="cell cell--center">${esc(x.name)}</div>`,
            keyName: `<div class="cell">${esc(x.keyName)}</div>`,
            data: `<div class="cell" title="${esc(x.data)}">${esc(x.data)}</div>`,
            dataType: `<div class="cell cell--center">${tag(tName, { tone: tTone, variant: 'dark' })}</div>`,
            remark: `<div class="cell cell--center">${esc(x.remark || '-')}</div>`,
            ops: `<div class="cell"><div class="ops">
              ${can('base:sys:param:update') ? btn('编辑', { variant: 'text', size: 'sm', act: 'row-edit', data: { id: x.id } }) : ''}
              ${can('base:sys:param:delete') ? btn('删除', { variant: 'text', tone: 'danger', size: 'sm', act: 'row-del', data: { id: x.id } }) : ''}
            </div></div>`,
          };
        }),
      });
      $('#pager', root).innerHTML = pagerHTML({ total, page: st.page, size: st.size });
      const del = $('[data-act="del"]', root); if (del) del.disabled = st.sel.size === 0;
    }
    async function load() { const r = await api('/base/sys/param/list'); st.list = r.list; st.sel.clear(); renderTable(); }
    const fields = () => [
      { key: 'name', label: '名称', required: true, placeholder: '请输入参数名称' },
      { key: 'keyName', label: 'keyName', required: true, placeholder: '请输入 keyName' },
      { key: 'dataType', label: '数据类型', type: 'select', options: [{ value: 0, label: '字符串' }, { value: 1, label: '富文本' }, { value: 2, label: '文件' }, { value: 3, label: 'JSON' }] },
      { key: 'data', label: '数据', type: 'textarea', placeholder: '参数值' },
      { key: 'remark', label: '备注', placeholder: '请输入备注' },
    ];
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const act = b.dataset.act;
      if (act === 'refresh') { await load(); toast('已刷新'); }
      else if (act === 'add') formModal({ title: '新增参数', okText: '保存', fields: fields(), values: { dataType: 0 }, onOk: async (v) => { await post('/base/sys/param/add', v); toast('新增成功', 'success'); await load(); } });
      else if (act === 'search') { st.kw = $('[data-act="kw"]', root).value.trim(); st.page = 1; renderTable(); }
      else if (act === 'del') { if (!st.sel.size) return; confirmModal('提示', `确定删除选中的 ${st.sel.size} 个参数吗？`, async () => { try { await post('/base/sys/param/delete', { ids: [...st.sel] }); toast('删除成功（已进入数据回收站）', 'success'); await load(); } catch (err) { toast(err.message, 'error'); return false; } }, '删除'); }
      else if (act === 'row-edit') { const x = st.list.find((i) => i.id === Number(b.dataset.id)); formModal({ title: '编辑参数', okText: '保存', fields: fields(), values: x, onOk: async (v) => { await post('/base/sys/param/update', { ...v, id: x.id }); toast('保存成功', 'success'); await load(); } }); }
      else if (act === 'row-del') { const x = st.list.find((i) => i.id === Number(b.dataset.id)); confirmModal('提示', `确定删除「${x?.name}」吗？`, async () => { try { await post('/base/sys/param/delete', { id: x.id }); toast('删除成功（已进入数据回收站）', 'success'); await load(); } catch (err) { toast(err.message, 'error'); return false; } }, '删除'); }
    });
    root.addEventListener('change', (e) => {
      if (e.target.matches('[data-act="dt"]')) { st.dataType = e.target.value; st.page = 1; renderTable(); }
      else if (e.target.matches('[data-select-all]')) { const on = e.target.checked; filtered().forEach((x) => (on ? st.sel.add(x.id) : st.sel.delete(x.id))); renderTable(); }
      else if (e.target.matches('[data-row-select]')) { const id = Number(e.target.dataset.rowSelect); if (e.target.checked) st.sel.add(id); else st.sel.delete(id); renderTable(); }
    });
    bindPager(root, st, renderTable);
    await load();
  }

  /* ================= 页面：监控管理 · 请求日志（/sys/log） ================= */
  async function renderLogPage(views) {
    const st = { list: [], page: 1, size: 20, kw: '', keep: 31, sort: { key: '', dir: 'asc' } };
    views.innerHTML = `<div class="page">
      <div class="toolbar">
        ${btn('刷新', { variant: 'plain', icon: 'refresh', act: 'refresh' })}
        ${can('base:sys:log:clear') ? btn('清空', { tone: 'danger', act: 'clear' }) : ''}
        ${btn(`请求时间 ${st.sort.key === 'createTime' ? (st.sort.dir === 'asc' ? '↑' : '↓') : '↕'}`, { variant: 'plain', size: 'sm', act: 'sort', data: { key: 'createTime' } })}
        <span class="toolbar__label">日志保存天数</span>
        <span class="stepper">${inputBox({ type: 'number', min: 1, max: 999, id: 'logKeep', value: 31, 'aria-label': '日志保存天数' }, 78)}<span class="stepper__btns"><button type="button" data-step="1">▲</button><button type="button" data-step="-1">▼</button></span></span>
        <div class="toolbar__right">
          ${inputBox({ placeholder: '搜索', 'data-act': 'kw', 'aria-label': '搜索' }, 240)}
          ${btn('搜索', { icon: 'search', act: 'search' })}
        </div>
      </div>
      <div id="tableHost"></div>
      <div id="pager"></div>
    </div>`;
    const root = $('.page', views);
    function filtered() {
      const kw = st.kw.toLowerCase();
      let arr = st.list.filter((l) => !kw || l.action.toLowerCase().includes(kw) || (l.name || '').includes(st.kw) || l.params.includes(kw) || l.ip.includes(kw));
      if (st.sort.key === 'createTime') { arr = [...arr].sort((a, b) => String(a.createTime).localeCompare(String(b.createTime))); if (st.sort.dir === 'desc') arr.reverse(); }
      return arr;
    }
    function renderTable() {
      const arr = filtered();
      const { rows, total } = pageSlice(arr, st.page, st.size);
      $('#tableHost', root).innerHTML = stdTableHtml({
        label: '请求日志', empty: '暂无数据', selectable: false,
        columns: [{ key: 'idx', title: '#', align: 'center' }, { key: 'userId', title: '用户ID' }, { key: 'name', title: '用户昵称' }, { key: 'action', title: '请求地址' }, { key: 'params', title: '参数' }, { key: 'ip', title: 'ip' }, { key: 'createTime', title: '请求时间' }],
        rows: rows.map((l, i) => ({
          __key: String(l.id ?? i),
          idx: `<div class="cell cell--center">${(st.page - 1) * st.size + i + 1}</div>`,
          userId: `<div class="cell">${l.userId}</div>`,
          name: `<div class="cell">${esc(l.name)}</div>`,
          action: `<div class="cell" title="${esc(l.action)}">${esc(l.action)}</div>`,
          params: `<div class="cell" title="${esc(l.params)}">${esc(l.params)}</div>`,
          ip: `<div class="cell">${esc(l.ip)}</div>`,
          createTime: `<div class="cell">${esc(l.createTime)}</div>`,
        })),
      });
      $('#pager', root).innerHTML = pagerHTML({ total, page: st.page, size: st.size });
      const sb = $('[data-act="sort"]', root); if (sb) sb.textContent = `请求时间 ${st.sort.key === 'createTime' ? (st.sort.dir === 'asc' ? '↑' : '↓') : '↕'}`;
    }
    async function load() { const r = await api('/base/sys/log/list'); st.list = r.list; st.keep = r.keep; const k = $('#logKeep', root); if (k) k.value = st.keep; renderTable(); }
    root.addEventListener('click', async (e) => {
      const step = e.target.closest('[data-step]');
      if (step) { const inp = $('#logKeep', root); inp.value = Math.max(1, Number(inp.value || 1) + Number(step.dataset.step)); saveKeep(); return; }
      const s = e.target.closest('[data-act="sort"]'); if (s) { const key = s.dataset.key; st.sort = { key, dir: st.sort.key === key && st.sort.dir === 'asc' ? 'desc' : 'asc' }; renderTable(); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const act = b.dataset.act;
      if (act === 'refresh') { await load(); toast('已刷新'); }
      else if (act === 'search') { st.kw = $('[data-act="kw"]', root).value.trim(); st.page = 1; renderTable(); }
      else if (act === 'clear') confirmModal('提示', '确定清空全部请求日志吗？', async () => { try { await post('/base/sys/log/clear', {}); toast('日志已清空', 'success'); await load(); } catch (err) { toast(err.message, 'error'); return false; } }, '清空');
    });
    async function saveKeep() {
      const v = Math.max(1, Number($('#logKeep', root).value) || 31);
      try { const r = await post('/base/sys/log/keep', { keep: v }); toast(`日志保存天数已设为 ${r.keep} 天`, 'success'); } catch (err) { toast(err.message, 'error'); }
    }
    root.addEventListener('change', (e) => { if (e.target.id === 'logKeep') saveKeep(); });
    bindPager(root, st, renderTable);
    await load();
  }

  /* ================= 页面：任务管理 · 任务列表（/task/list） ================= */
  async function renderTaskPage(views) {
    views.innerHTML = `<div class="task-page"><div class="task-grid" id="taskGrid"></div></div>`;
    const root = $('.task-page', views);
    async function load() {
      let list = [];
      try { list = (await api('/task/info/list')).list; } catch (err) { toast(err.message, 'error'); }
      const cards = list.map((t) => `<div class="task-card">
        <div class="task-card__title">${esc(t.name)}</div>
        <div class="task-field__label">执行服务</div>
        <div class="task-field__value">${esc(t.service)}</div>
        <div class="task-field__label">定时规则</div>
        <div class="task-field__value">${t.taskType === 1 ? (t.every % 1000 === 0 ? `间隔${t.every / 1000}秒执行` : `每 ${t.every} 毫秒执行一次`) : esc(t.cron)}</div>
        <div class="task-card__foot">
          <button type="button" class="round-btn" data-act="toggle" data-id="${t.id}" title="${t.status === 1 ? '停止任务' : '启动任务'}">${ic(t.status === 1 ? 'pause' : 'play', 14)}</button>
          ${t.status === 1 ? tag('运行中', { variant: 'plain', tone: 'success' }) : tag('已停止', { variant: 'plain', tone: 'danger' })}
          <span class="right">
            <button type="button" class="head-icon" data-act="copy" data-id="${t.id}" title="复制执行服务">${ic('copy', 14)}</button>
            <button type="button" class="head-icon" data-act="del" data-id="${t.id}" title="删除任务">${ic('delete', 14)}</button>
          </span>
        </div>
      </div>`).join('');
      $('#taskGrid', root).innerHTML = cards + `<button type="button" class="task-card task-add" data-act="add"><b>+</b><span>添加计划任务</span></button>`;
      root.__list = list;
    }
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const act = b.dataset.act; const id = Number(b.dataset.id);
      const t = (root.__list || []).find((x) => x.id === id);
      if (act === 'add') {
        formModal({
          title: '添加计划任务', okText: '保存',
          fields: [
            { key: 'name', label: '任务名称', required: true, placeholder: '如：cron任务，5秒执行一次' },
            { key: 'service', label: '执行服务', required: true, placeholder: '如 taskDemoService.test()' },
            { key: 'taskType', label: '任务类型', type: 'select', options: [{ value: 0, label: 'cron 表达式' }, { value: 1, label: '固定间隔（毫秒）' }], default: 0 },
            { key: 'cron', label: 'cron 表达式', placeholder: '0/5 * * * * *', hint: '任务类型为 cron 时生效，6 位（秒 分 时 日 月 周）' },
            { key: 'every', label: '间隔毫秒', type: 'number', default: 1000, hint: '任务类型为固定间隔时生效' },
          ],
          onOk: async (v) => { await post('/task/info/add', v); toast('新增成功', 'success'); await load(); },
        });
      } else if (act === 'toggle' && t) {
        try { await post(`/task/info/${t.status === 1 ? 'stop' : 'start'}`, { id: t.id }); toast(t.status === 1 ? '任务已停止' : '任务已启动', 'success'); await load(); } catch (err) { toast(err.message, 'error'); }
      } else if (act === 'copy' && t) {
        try { await navigator.clipboard.writeText(t.service); toast('已复制：' + t.service, 'success'); } catch { toast('复制失败', 'error'); }
      } else if (act === 'del' && t) {
        confirmModal('提示', `确定删除任务「${t.name}」吗？`, async () => { try { await post('/task/info/delete', { id: t.id }); toast('删除成功', 'success'); await load(); } catch (err) { toast(err.message, 'error'); return false; } }, '删除');
      }
    });
    await load();
  }

  /* ================= 页面：数据管理 · 字典管理（/dict/list） ================= */
  async function renderDictPage(views) {
    const st = { types: [], typeId: null, kwType: '', items: [], page: 1, size: 20, sel: new Set(), kw: '', sort: { key: '', dir: 'asc' } };
    views.innerHTML = `<div class="split">
      <div class="split__left">
        <div class="split__head"><span>类型</span><span class="split__head-ops"><button type="button" class="head-icon" data-act="type-refresh" title="刷新">${ic('refresh', 14)}</button><button type="button" class="head-icon" data-act="type-add" title="新增">${ic('plus', 14)}</button></span></div>
        <div class="pane-search">${ic('search', 15)}${inputBox({ placeholder: '搜索关键字', 'data-act': 'type-search', 'aria-label': '搜索关键字' })}</div>
        <div id="typeList"></div>
      </div>
      <div class="split__right">
        <div class="split__head split__head--center"><button type="button" class="head-back" data-act="dict-back" title="返回">${ic('back', 16)}</button><span id="dictTitle">字典列表</span></div>
        <div class="split__body"><div class="page">
          <div class="toolbar">
            ${btn('刷新', { variant: 'plain', icon: 'refresh', act: 'refresh' })}
            ${btn('新增', { act: 'add' })}
            ${btn('删除', { tone: 'danger', disabled: true, act: 'del' })}
            ${btn(`排序号 ${st.sort.key === 'orderNum' ? (st.sort.dir === 'asc' ? '↑' : '↓') : '↕'}`, { variant: 'plain', size: 'sm', act: 'sort', data: { key: 'orderNum' } })}
            <div class="toolbar__right">
              ${inputBox({ placeholder: '搜索名称', 'data-act': 'kw', 'aria-label': '搜索名称' })}
              ${btn('搜索', { icon: 'search', act: 'search' })}
            </div>
          </div>
          <div id="tableHost"></div>
          <div id="pager"></div>
        </div></div>
      </div>
    </div>`;
    const left = $('.split__left', views), right = $('.split__right', views);
    const curType = () => st.types.find((t) => t.id === st.typeId);
    function renderTypes() {
      const kw = $('[data-act="type-search"]', left).value.trim();
      const arr = st.types.filter((t) => !kw || t.name.includes(kw) || t.key.includes(kw));
      $('#typeList', left).innerHTML = arr.map((t) => `<div class="type-item ${t.id === st.typeId ? 'is-active' : ''}" data-type="${t.id}"><span>${esc(t.name)} - ${esc(t.key)}</span><span class="type-item__arrow">${ic('arrowRight', 14)}</span></div>`).join('') || `<div class="tbl-empty">暂无类型</div>`;
      $('#dictTitle', right).textContent = curType() ? `字典列表（${curType().name}）` : '字典列表';
    }
    function filtered() {
      const kw = st.kw.toLowerCase();
      let arr = st.items.filter((i) => !kw || i.name.toLowerCase().includes(kw));
      if (st.sort.key === 'orderNum') { arr = [...arr].sort((a, b) => (a.orderNum || 0) - (b.orderNum || 0) || a.id - b.id); if (st.sort.dir === 'desc') arr.reverse(); }
      return arr;
    }
    function renderTable() {
      const arr = filtered();
      const { rows, total } = pageSlice(arr, st.page, st.size);
      $('#tableHost', right).innerHTML = stdTableHtml({
        label: '字典列表', empty: '暂无数据', selected: [...st.sel],
        columns: [{ key: 'name', title: '名称' }, { key: 'id', title: 'ID', align: 'center' }, { key: 'value', title: '值' }, { key: 'orderNum', title: '排序号', align: 'center' }, { key: 'ops', title: '操作' }],
        rows: rows.map((x) => ({
          __key: String(x.id),
          name: `<div class="cell">${esc(x.name)}</div>`,
          id: `<div class="cell cell--center">${x.id}</div>`,
          value: `<div class="cell">${esc(x.value)}</div>`,
          orderNum: `<div class="cell cell--center">${x.orderNum}</div>`,
          ops: `<div class="cell"><div class="ops">
            ${btn('新增', { variant: 'text', tone: 'success', size: 'sm', act: 'row-add', data: { id: x.id } })}
            ${btn('编辑', { variant: 'text', size: 'sm', act: 'row-edit', data: { id: x.id } })}
            ${btn('删除', { variant: 'text', tone: 'danger', size: 'sm', act: 'row-del', data: { id: x.id } })}
          </div></div>`,
        })),
      });
      $('#pager', right).innerHTML = pagerHTML({ total, page: st.page, size: st.size });
      const del = $('[data-act="del"]', right); if (del) del.disabled = st.sel.size === 0;
      const sb = $('[data-act="sort"]', right); if (sb) sb.textContent = `排序号 ${st.sort.key === 'orderNum' ? (st.sort.dir === 'asc' ? '↑' : '↓') : '↕'}`;
    }
    async function loadTypes(keep) {
      const r = await api('/dict/type/list');
      st.types = r.list;
      if (!keep || !st.types.some((t) => t.id === st.typeId)) st.typeId = st.types[0]?.id ?? null;
      renderTypes();
    }
    async function loadItems() {
      if (st.typeId == null) { st.items = []; renderTable(); return; }
      const r = await api('/dict/info/list', { query: { typeId: st.typeId } });
      st.items = r.list; st.sel.clear(); renderTable();
    }
    const itemFields = () => [
      { key: 'name', label: '名称', required: true, placeholder: '请输入字典名称' },
      { key: 'value', label: '值', placeholder: '请输入字典值' },
      { key: 'orderNum', label: '排序号', type: 'number', default: 0 },
    ];
    left.addEventListener('click', async (e) => {
      const item = e.target.closest('[data-type]');
      if (item) { st.typeId = Number(item.dataset.type); st.page = 1; st.kw = ''; $('[data-act="kw"]', right).value = ''; renderTypes(); await loadItems(); return; }
      if (e.target.closest('[data-act="type-refresh"]')) { await loadTypes(true); toast('已刷新'); return; }
      if (e.target.closest('[data-act="type-add"]')) {
        formModal({ title: '新增字典类型', okText: '保存', fields: [{ key: 'name', label: '名称', required: true }, { key: 'key', label: '键（key）', required: true, placeholder: '英文标识，如 color' }], onOk: async (v) => { const r = await post('/dict/type/add', v); toast('新增成功', 'success'); st.typeId = r.id; await loadTypes(true); await loadItems(); } });
      }
    });
    left.addEventListener('input', (e) => { if (e.target.matches('[data-act="type-search"]')) renderTypes(); });
    right.addEventListener('click', async (e) => {
      const s = e.target.closest('[data-act="sort"]'); if (s) { const key = s.dataset.key; st.sort = { key, dir: st.sort.key === key && st.sort.dir === 'asc' ? 'desc' : 'asc' }; renderTable(); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const act = b.dataset.act;
      if (act === 'refresh') { await loadItems(); toast('已刷新'); }
      else if (act === 'dict-back') { left.style.display = left.style.display === 'none' ? '' : 'none'; }
      else if (act === 'add') { if (st.typeId == null) return toast('请先新增字典类型', 'error'); formModal({ title: '新增字典', okText: '保存', fields: itemFields(), onOk: async (v) => { await post('/dict/info/add', { ...v, typeId: st.typeId }); toast('新增成功', 'success'); await loadItems(); } }); }
      else if (act === 'search') { st.kw = $('[data-act="kw"]', right).value.trim(); st.page = 1; renderTable(); }
      else if (act === 'del') { if (!st.sel.size) return; confirmModal('提示', `确定删除选中的 ${st.sel.size} 条字典吗？`, async () => { try { await post('/dict/info/delete', { ids: [...st.sel] }); toast('删除成功', 'success'); await loadItems(); } catch (err) { toast(err.message, 'error'); return false; } }, '删除'); }
      else if (act === 'row-add') { formModal({ title: '新增字典', okText: '保存', fields: itemFields(), values: { orderNum: 0 }, onOk: async (v) => { await post('/dict/info/add', { ...v, typeId: st.typeId }); toast('新增成功', 'success'); await loadItems(); } }); }
      else if (act === 'row-edit') { const x = st.items.find((i) => i.id === Number(b.dataset.id)); formModal({ title: '编辑字典', okText: '保存', fields: itemFields(), values: x, onOk: async (v) => { await post('/dict/info/update', { ...v, id: x.id }); toast('保存成功', 'success'); await loadItems(); } }); }
      else if (act === 'row-del') { const x = st.items.find((i) => i.id === Number(b.dataset.id)); confirmModal('提示', `确定删除「${x?.name}」吗？`, async () => { try { await post('/dict/info/delete', { id: x.id }); toast('删除成功', 'success'); await loadItems(); } catch (err) { toast(err.message, 'error'); return false; } }, '删除'); }
    });
    right.addEventListener('change', (e) => {
      if (e.target.matches('[data-select-all]')) { const on = e.target.checked; filtered().forEach((x) => (on ? st.sel.add(x.id) : st.sel.delete(x.id))); renderTable(); }
      else if (e.target.matches('[data-row-select]')) { const id = Number(e.target.dataset.rowSelect); if (e.target.checked) st.sel.add(id); else st.sel.delete(id); renderTable(); }
    });
    bindPager(right, st, renderTable);
    await loadTypes(false);
    await loadItems();
  }

  /* ================= 页面：数据管理 · 文件管理（/upload/list） ================= */
  async function renderUploadPage(views) {
    const st = { spaces: [], spaceId: null, kwSpace: '', files: [], page: 1, size: 20, sel: new Set() };
    views.innerHTML = `<div class="split">
      <div class="split__left">
        <div class="split__head"><span>分类</span><span class="split__head-ops"><button type="button" class="head-icon" data-act="space-refresh" title="刷新">${ic('refresh', 14)}</button><button type="button" class="head-icon" data-act="space-add" title="新增">${ic('plus', 14)}</button></span></div>
        <div class="pane-search">${ic('search', 15)}${inputBox({ placeholder: '搜索关键字', 'data-act': 'space-search', 'aria-label': '搜索关键字' })}</div>
        <div id="spaceList"></div>
      </div>
      <div class="split__right">
        <div class="split__head split__head--center"><button type="button" class="head-back" data-act="back" title="返回">${ic('back', 16)}</button><span id="fileTitle">文件列表</span></div>
        <div class="split__body"><div class="page" style="display:flex;flex-direction:column">
          <div class="toolbar">
            ${btn('刷新', { variant: 'plain', icon: 'refresh', act: 'refresh' })}
            ${btn('点击上传', { icon: 'upload', act: 'upload' })}
            ${btn('删除选中文件', { tone: 'danger', disabled: true, act: 'del' })}
          </div>
          <div class="file-grid" id="fileGrid" style="flex:1;align-content:start"></div>
          <div id="filePager"></div>
        </div></div>
      </div>
    </div>`;
    const left = $('.split__left', views), right = $('.split__right', views);
    const curSpace = () => st.spaces.find((s) => s.id === st.spaceId);
    function renderSpaces() {
      const kw = $('[data-act="space-search"]', left).value.trim();
      const arr = st.spaces.filter((s) => !kw || s.name.includes(kw));
      $('#spaceList', left).innerHTML = arr.map((s) => `<div class="type-item ${s.id === st.spaceId ? 'is-active' : ''}" data-space="${s.id}"><span>${esc(s.name)}</span><span class="type-item__arrow">${ic('arrowRight', 14)}</span></div>`).join('') || `<div class="tbl-empty">暂无分类</div>`;
      $('#fileTitle', right).textContent = curSpace() ? `文件列表（${curSpace().name}）` : '文件列表';
    }
    function renderFiles() {
      const kw = st.kwSpace.toLowerCase();
      const arr = st.files.filter((f) => !kw || f.name.toLowerCase().includes(kw));
      const { rows, total } = pageSlice(arr, st.page, st.size);
      $('#fileGrid', right).innerHTML = rows.length ? rows.map((f) => `<div class="file-card ${st.sel.has(f.id) ? 'is-sel' : ''}" data-file="${f.id}">
        <span class="file-card__tag">${tag(f.ext, { tone: 'success', variant: 'dark', size: 'sm' })}</span>
        ${st.sel.has(f.id) ? `<span style="position:absolute;right:8px;top:8px;display:flex">${cbx({ checked: true, data: { check: 'row', id: f.id } })}</span>` : ''}
        <span class="file-card__ph">${ic('image', 58)}</span>
        <span class="file-card__name" title="${esc(f.name)}">${esc(f.name)}</span>
        ${f.err ? `<span class="file-card__err">加载失败</span>` : ''}
      </div>`).join('') : `<div class="tbl-empty" style="grid-column:1/-1">暂无文件</div>`;
      $('#filePager', right).innerHTML = pagerHTML({ total, page: st.page, size: st.size, center: true });
      const del = $('[data-act="del"]', right); if (del) del.disabled = st.sel.size === 0;
    }
    async function loadSpaces(keep) {
      const r = await api('/space/type/list');
      st.spaces = r.list;
      if (!keep || !st.spaces.some((s) => s.id === st.spaceId)) st.spaceId = st.spaces[0]?.id ?? null;
      renderSpaces();
    }
    async function loadFiles() {
      if (st.spaceId == null) { st.files = []; renderFiles(); return; }
      const r = await api('/space/info/list', { query: { spaceId: st.spaceId } });
      st.files = r.list; st.sel.clear(); renderFiles();
    }
    left.addEventListener('click', async (e) => {
      const item = e.target.closest('[data-space]');
      if (item) { st.spaceId = Number(item.dataset.space); st.page = 1; st.kwSpace = ''; $('[data-act="space-search"]', left).value = ''; renderSpaces(); await loadFiles(); return; }
      if (e.target.closest('[data-act="space-refresh"]')) { await loadSpaces(true); toast('已刷新'); return; }
      if (e.target.closest('[data-act="space-add"]')) toast('分类维护：演示环境保持内部分类');
    });
    left.addEventListener('input', (e) => { if (e.target.matches('[data-act="space-search"]')) renderSpaces(); });
    right.addEventListener('click', async (e) => {
      const card = e.target.closest('[data-file]');
      if (card && !e.target.matches('[data-check]')) { const id = Number(card.dataset.file); if (st.sel.has(id)) st.sel.delete(id); else st.sel.add(id); renderFiles(); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const act = b.dataset.act;
      if (act === 'back') { left.style.display = left.style.display === 'none' ? '' : 'none'; }
      else if (act === 'refresh') { await loadFiles(); toast('已刷新'); }
      else if (act === 'upload') {
        try {
          const r = await post('/space/info/upload', { spaceId: st.spaceId, name: `upload-${String(Date.now()).slice(-5)}`, ext: 'JPG' });
          toast('上传成功（演示：写入占位文件）', 'success'); await loadFiles();
        } catch (err) { toast(err.message, 'error'); }
      } else if (act === 'del') {
        if (!st.sel.size) return;
        confirmModal('提示', `确定删除选中的 ${st.sel.size} 个文件吗？`, async () => { try { await post('/space/info/delete', { ids: [...st.sel] }); toast('删除成功', 'success'); await loadFiles(); } catch (err) { toast(err.message, 'error'); return false; } }, '删除');
      }
    });
    right.addEventListener('change', (e) => { if (e.target.matches('[data-check="row"]')) { const id = Number(e.target.dataset.id); if (e.target.checked) st.sel.add(id); else st.sel.delete(id); renderFiles(); } });
    bindPager(right, st, renderFiles);
    await loadSpaces(false);
    await loadFiles();
  }

  /* ================= 页面：数据管理 · 数据回收站（/recycle/data） ================= */
  async function renderRecyclePage(views) {
    const st = { list: [], page: 1, size: 20, sel: new Set(), sort: { key: '', dir: 'asc' } };
    views.innerHTML = `<div class="page">
      <div class="toolbar">
        ${btn('刷新', { variant: 'plain', icon: 'refresh', act: 'refresh' })}
        ${btn('批量恢复', { tone: 'success', disabled: true, act: 'restore' })}
        ${btn(`删除条数 ${st.sort.key === 'count' ? (st.sort.dir === 'asc' ? '↑' : '↓') : '↕'}`, { variant: 'plain', size: 'sm', act: 'sort', data: { key: 'count' } })}
        ${btn(`创建时间 ${st.sort.key === 'createTime' ? (st.sort.dir === 'asc' ? '↑' : '↓') : '↕'}`, { variant: 'plain', size: 'sm', act: 'sort', data: { key: 'createTime' } })}
      </div>
      <div id="tableHost"></div>
      <div id="pager"></div>
    </div>`;
    const root = $('.page', views);
    function filtered() {
      let arr = [...st.list];
      if (st.sort.key) { arr.sort((a, b) => (st.sort.key === 'count' ? a.count - b.count : String(a.createTime).localeCompare(String(b.createTime)))); if (st.sort.dir === 'desc') arr.reverse(); }
      return arr;
    }
    function renderTable() {
      const arr = filtered();
      const { rows, total } = pageSlice(arr, st.page, st.size);
      $('#tableHost', root).innerHTML = stdTableHtml({
        label: '回收站数据', empty: '暂无数据', selected: [...st.sel],
        columns: [{ key: 'name', title: '操作人' }, { key: 'data', title: '被删除的数据' }, { key: 'url', title: '请求的接口' }, { key: 'params', title: '请求参数' }, { key: 'count', title: '删除条数', align: 'center' }, { key: 'createTime', title: '创建时间' }, { key: 'ops', title: '操作', align: 'center' }],
        rows: rows.map((r) => ({
          __key: String(r.id),
          name: `<div class="cell">${esc(r.name)}</div>`,
          data: `<div class="cell" title="${esc(r.data)}">${esc(r.data)}</div>`,
          url: `<div class="cell" title="${esc(r.url)}">${esc(r.url)}</div>`,
          params: `<div class="cell" title="${esc(r.params)}">${esc(r.params)}</div>`,
          count: `<div class="cell cell--center">${r.count}</div>`,
          createTime: `<div class="cell">${esc(r.createTime)}</div>`,
          ops: `<div class="cell cell--center">${btn('恢复', { variant: 'text', tone: 'success', size: 'sm', act: 'row-restore', data: { id: r.id } })}</div>`,
        })),
      });
      $('#pager', root).innerHTML = pagerHTML({ total, page: st.page, size: st.size });
      const b = $('[data-act="restore"]', root); if (b) b.disabled = st.sel.size === 0;
      root.querySelectorAll('[data-act="sort"]').forEach((btnEl) => {
        const k = btnEl.dataset.key; const label = k === 'count' ? '删除条数' : '创建时间';
        btnEl.textContent = `${label} ${st.sort.key === k ? (st.sort.dir === 'asc' ? '↑' : '↓') : '↕'}`;
      });
    }
    async function load() { const r = await api('/recycle/data/list'); st.list = r.list; st.sel.clear(); renderTable(); }
    async function restore(ids) {
      try { const r = await post('/recycle/data/restore', { ids }); toast(`已恢复 ${r.restored} 条数据`, 'success'); await load(); } catch (err) { toast(err.message, 'error'); }
    }
    root.addEventListener('click', (e) => {
      const s = e.target.closest('[data-act="sort"]'); if (s) { const key = s.dataset.key; st.sort = { key, dir: st.sort.key === key && st.sort.dir === 'asc' ? 'desc' : 'asc' }; renderTable(); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'refresh') { load().then(() => toast('已刷新')); }
      else if (b.dataset.act === 'restore') { if (!st.sel.size) return; confirmModal('提示', `确定恢复选中的 ${st.sel.size} 条数据吗？`, () => restore([...st.sel]), '恢复'); }
      else if (b.dataset.act === 'row-restore') { restore([Number(b.dataset.id)]); }
    });
    root.addEventListener('change', (e) => {
      if (e.target.matches('[data-select-all]')) { const on = e.target.checked; filtered().forEach((x) => (on ? st.sel.add(x.id) : st.sel.delete(x.id))); renderTable(); }
      else if (e.target.matches('[data-row-select]')) { const id = Number(e.target.dataset.rowSelect); if (e.target.checked) st.sel.add(id); else st.sel.delete(id); renderTable(); }
    });
    bindPager(root, st, renderTable);
    await load();
  }

  /* ================= 页面：扩展管理 · 插件列表（/helper/plugins） ================= */
  async function renderPluginPage(views) {
    const st = { type: 'installed', kw: '', list: [] };
    views.innerHTML = `<div class="page">
      <div class="plugins-top">
        <div class="seg" id="plugSeg">
          <button type="button" class="seg__item ${st.type === 'installed' ? 'is-active' : ''}" data-seg="installed">已安装</button>
          <button type="button" class="seg__item ${st.type === 'all' ? 'is-active' : ''}" data-seg="all">全部插件</button>
          <button type="button" class="seg__item ${st.type === 'dev' ? 'is-active' : ''}" data-seg="dev">插件开发</button>
        </div>
        <label class="search-soft">${ic('search', 15)}${inputBox({ id: 'plugSearch', placeholder: '搜索插件名称', 'aria-label': '搜索插件名称' })}</label>
      </div>
      <div id="plugBody"></div>
    </div>`;
    const root = $('.page', views);
    function renderList() {
      const body = $('#plugBody', root);
      if (st.type === 'dev') {
        body.innerHTML = `<div class="tbl-empty" style="padding:60px 0">插件开发：创建自己的插件并通过插件市场分享，详见 <a href="https://cool-js.com" target="_blank" style="color:var(--color-brand-text)">文档官网</a>。</div>`;
        return;
      }
      const logoOf = (p) => {
        if (p.isVue) return `<span class="plugin-card__logo plugin-card__logo--vue"></span>`;
        const letter = (p.name || '?').slice(0, 2);
        const bg = p.id === 'wx' ? '#2aa84a' : p.id === 'dify' ? '#1c64f2' : p.id === 'ollama' ? '#111827' : '#4165d7';
        return `<span class="plugin-card__logo" style="background:${bg}">${esc(letter)}</span>`;
      };
      const cards = st.list.map((p) => `<div class="plugin-card">
        ${p.installed && !p.isVue ? `<div class="plugin-card__op"><button type="button" class="head-icon" data-act="remove" data-id="${esc(p.id)}" title="卸载插件">${ic('trash', 14)}</button><button type="button" class="head-icon" data-act="set" data-id="${esc(p.id)}" title="插件配置">${ic('gear', 14)}</button></div>` : ''}
        <div class="plugin-card__inner">
          <div class="plugin-card__c">
            ${logoOf(p)}
            <div class="plugin-card__det">
              <div class="plugin-card__tags">
                ${tag(p.name, { variant: 'dark', size: 'sm' })}
                ${tag(p.version, { variant: 'plain', size: 'sm' })}
                ${tag(p.isVue ? 'Vue' : '后端', { variant: 'plain', tone: p.isVue ? 'success' : 'info', size: 'sm' })}
              </div>
              <div class="plugin-card__title">${esc(p.title || p.name)}</div>
              <div class="plugin-card__desc">${esc(p.desc || '暂无描述')}</div>
              <div class="plugin-card__author">${esc(p.author)}：${esc(p.createTime)}</div>
            </div>
          </div>
          <div class="plugin-card__foot">
            ${p.installed && (p.isVue ? p.enable : true) ? sw(p.status === 1, 'status', p.id) : ''}
            <span class="mr-auto"></span>
            ${p.example ? btn('示例', { tone: 'success', size: 'sm', act: 'example', data: { id: p.id } }) : ''}
            ${p.doc ? btn('文档', { variant: 'plain', size: 'sm', act: 'doc', data: { id: p.id } }) : ''}
          </div>
        </div>
      </div>`).join('');
      body.innerHTML = `<div class="plugin-grid">${st.type === 'installed' && !st.kw ? `<button type="button" class="plugin-card plugin-card--add" data-act="add"><b>+</b></button>` : ''}${cards}</div>`;
      if (!cards && (st.type !== 'installed' || st.kw)) body.innerHTML = `<div class="tbl-empty" style="padding:60px 0">暂无匹配的插件</div>`;
    }
    async function load() {
      const r = await api('/helper/plugin/list', { query: { type: st.type, keyWord: st.kw } });
      st.list = r.list; renderList();
    }
    root.addEventListener('click', async (e) => {
      const seg = e.target.closest('[data-seg]');
      if (seg) { st.type = seg.dataset.seg; $$('.seg__item', root).forEach((x) => x.classList.toggle('is-active', x.dataset.seg === st.type)); await load(); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const p = st.list.find((x) => x.id === b.dataset.id);
      const act = b.dataset.act;
      if (act === 'add') toast('插件市场：演示环境内置 20 个已安装插件');
      else if (act === 'doc' && p) window.open(p.doc || 'https://cool-js.com', '_blank');
      else if (act === 'example' && p) window.open(p.example || 'https://show.cool-admin.com', '_blank');
      else if (act === 'set' && p) toast(`插件配置：${p.title || p.name}（演示）`);
      else if (act === 'remove' && p) {
        confirmModal('提示', `确定卸载插件「${p.title || p.name}」吗？`, async () => { try { await post('/helper/plugin/delete', { id: p.id }); toast('已卸载（可在数据回收站恢复）', 'success'); await load(); } catch (err) { toast(err.message, 'error'); return false; } }, '卸载');
      }
    });
    root.addEventListener('click', async (e) => {
      const s = e.target.closest('.switch[data-act="status"]'); if (!s) return;
      const p = st.list.find((x) => x.id === s.dataset.id); if (!p) return;
      try { await post('/helper/plugin/status', { id: p.id, status: p.status === 1 ? 0 : 1 }); p.status = p.status === 1 ? 0 : 1; s.classList.toggle('is-on', p.status === 1); toast(p.status === 1 ? '插件已启用' : '插件已停用', 'success'); } catch (err) { toast(err.message, 'error'); }
    });
    root.addEventListener('input', (e) => { if (e.target.id === 'plugSearch') { st.kw = e.target.value.trim(); clearTimeout(root.__t); root.__t = setTimeout(load, 200); } });
    await load();
  }

  /* ================= 页面：用户管理 · 用户列表（/user/list） ================= */
  async function renderUserPage(views) {
    const st = { list: [], page: 1, size: 20, sel: new Set(), filters: { status: '', gender: '', loginType: '', keyWord: '' }, sort: { key: '', dir: 'asc' } };
    views.innerHTML = `<div class="page">
      <div class="toolbar">
        ${btn('刷新', { variant: 'plain', icon: 'refresh', act: 'refresh' })}
        ${btn('删除', { tone: 'danger', disabled: true, act: 'del' })}
        ${btn(`创建时间 ${st.sort.key === 'createTime' ? (st.sort.dir === 'asc' ? '↑' : '↓') : '↕'}`, { variant: 'plain', size: 'sm', act: 'sort', data: { key: 'createTime' } })}
        <div class="toolbar__right">
          ${sel([{ value: 1, label: '正常' }, { value: 2, label: '已注销' }], { placeholder: '搜索状态', act: 'f-status' })}
          ${sel([{ value: 1, label: '男' }, { value: 2, label: '女' }, { value: 0, label: '未知' }], { placeholder: '搜索性别', act: 'f-gender' })}
          ${sel([{ value: 'miniprogram', label: '小程序' }], { placeholder: '搜索登录方式', act: 'f-login' })}
          ${inputBox({ placeholder: '搜索昵称、手机号', 'data-act': 'kw', 'aria-label': '搜索昵称、手机号' }, 230)}
          ${btn('搜索', { icon: 'search', act: 'search' })}
        </div>
      </div>
      <div id="tableHost"></div>
      <div id="pager"></div>
    </div>`;
    const root = $('.page', views);
    function filtered() {
      let arr = [...st.list];
      if (st.sort.key === 'createTime') { arr.sort((a, b) => String(a.createTime).localeCompare(String(b.createTime))); if (st.sort.dir === 'desc') arr.reverse(); }
      return arr;
    }
    function renderTable() {
      const arr = filtered();
      const { rows, total } = pageSlice(arr, st.page, st.size);
      $('#tableHost', root).innerHTML = stdTableHtml({
        label: '用户列表', empty: '暂无数据', selected: [...st.sel],
        columns: [{ key: 'nickname', title: '昵称', align: 'center' }, { key: 'avatar', title: '头像', align: 'center' }, { key: 'phone', title: '手机号', align: 'center' }, { key: 'gender', title: '性别', align: 'center' }, { key: 'loginType', title: '登录方式', align: 'center' }, { key: 'status', title: '状态', align: 'center' }, { key: 'createTime', title: '创建时间', align: 'center' }, { key: 'ops', title: '操作' }],
        rows: rows.map((u) => ({
          __key: String(u.id),
          nickname: `<div class="cell cell--center">${esc(u.nickname)}</div>`,
          avatar: `<div class="cell cell--center"><span class="cell-avatar">${ic('user', 20)}</span></div>`,
          phone: `<div class="cell cell--center">${esc(u.phone || '')}</div>`,
          gender: `<div class="cell cell--center">${u.gender === 1 ? tag('男', { tone: 'success', variant: 'dark' }) : u.gender === 2 ? tag('女', { tone: 'danger', variant: 'dark' }) : tag('未知', { tone: 'info', variant: 'dark' })}</div>`,
          loginType: `<div class="cell cell--center">${u.loginType === 'miniprogram' ? tag('小程序', { tone: 'danger', variant: 'dark' }) : tag(u.loginType || '-', { tone: 'info', variant: 'dark' })}</div>`,
          status: `<div class="cell cell--center">${u.status === 1 ? tag('正常', { tone: 'success', variant: 'dark' }) : tag('已注销', { tone: 'warning', variant: 'dark' })}</div>`,
          createTime: `<div class="cell cell--center">${esc(u.createTime || '')}</div>`,
          ops: `<div class="cell"><div class="ops">
            ${btn('编辑', { variant: 'text', size: 'sm', act: 'row-edit', data: { id: u.id } })}
            ${btn('删除', { variant: 'text', tone: 'danger', size: 'sm', act: 'row-del', data: { id: u.id } })}
          </div></div>`,
        })),
      });
      $('#pager', root).innerHTML = pagerHTML({ total, page: st.page, size: st.size });
      const del = $('[data-act="del"]', root); if (del) del.disabled = st.sel.size === 0;
      const sb = $('[data-act="sort"]', root); if (sb) sb.textContent = `创建时间 ${st.sort.key === 'createTime' ? (st.sort.dir === 'asc' ? '↑' : '↓') : '↕'}`;
    }
    async function load() {
      const r = await api('/user/info/list', { query: st.filters });
      st.list = r.list; st.sel.clear(); renderTable();
    }
    root.addEventListener('click', async (e) => {
      const s = e.target.closest('[data-act="sort"]'); if (s) { const key = s.dataset.key; st.sort = { key, dir: st.sort.key === key && st.sort.dir === 'asc' ? 'desc' : 'asc' }; renderTable(); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const act = b.dataset.act;
      if (act === 'refresh') { await load(); toast('已刷新'); }
      else if (act === 'search') { st.filters.keyWord = $('[data-act="kw"]', root).value.trim(); st.page = 1; await load(); }
      else if (act === 'del') { if (!st.sel.size) return; confirmModal('提示', `确定删除选中的 ${st.sel.size} 个用户吗？`, async () => { try { await post('/user/info/delete', { ids: [...st.sel] }); toast('删除成功（已进入数据回收站）', 'success'); await load(); } catch (err) { toast(err.message, 'error'); return false; } }, '删除'); }
      else if (act === 'row-edit') {
        const u = st.list.find((x) => x.id === Number(b.dataset.id));
        formModal({
          title: '编辑用户', okText: '保存',
          fields: [
            { key: 'nickname', label: '昵称', required: true },
            { key: 'phone', label: '手机号' },
            { key: 'gender', label: '性别', type: 'select', options: [{ value: 1, label: '男' }, { value: 2, label: '女' }, { value: 0, label: '未知' }] },
            { key: 'status', label: '状态', type: 'select', options: [{ value: 1, label: '正常' }, { value: 2, label: '已注销' }] },
          ],
          values: u,
          onOk: async (v) => { await post('/user/info/update', { id: u.id, ...v, gender: Number(v.gender), status: Number(v.status) }); toast('保存成功', 'success'); await load(); },
        });
      } else if (act === 'row-del') { const u = st.list.find((x) => x.id === Number(b.dataset.id)); confirmModal('提示', `确定删除用户「${u?.nickname}」吗？`, async () => { try { await post('/user/info/delete', { id: u.id }); toast('删除成功（已进入数据回收站）', 'success'); await load(); } catch (err) { toast(err.message, 'error'); return false; } }, '删除'); }
    });
    root.addEventListener('change', async (e) => {
      const act = e.target.dataset && e.target.dataset.act;
      if (act === 'f-status') { st.filters.status = e.target.value; st.page = 1; await load(); }
      else if (act === 'f-gender') { st.filters.gender = e.target.value; st.page = 1; await load(); }
      else if (act === 'f-login') { st.filters.loginType = e.target.value; st.page = 1; await load(); }
      else if (e.target.matches('[data-select-all]')) { const on = e.target.checked; filtered().forEach((x) => (on ? st.sel.add(x.id) : st.sel.delete(x.id))); renderTable(); }
      else if (e.target.matches('[data-row-select]')) { const id = Number(e.target.dataset.rowSelect); if (e.target.checked) st.sel.add(id); else st.sel.delete(id); renderTable(); }
    });
    bindPager(root, st, renderTable);
    await load();
  }

  /* ================= 页面：框架教程 · crud 示例（/demo/crud） ================= */
  async function renderCrudPage(views) {
    const st = { tab: 'cl-crud', data: null };
    try { st.data = await api('/demo/crud/get'); } catch (err) { views.innerHTML = `<div class="page"><div class="tbl-empty">${esc(err.message)}</div></div>`; return; }
    const panelHtml = (tab) => (st.data.panels[tab] || []).map((sec) => `<div class="crud-section"># ${esc(sec.title)}</div>
        <div class="crud-grid">${sec.items.map((it) => `<div class="crud-card">
          <div class="crud-card__head">${tag(it.key, { variant: 'dark', size: 'sm' })}<span class="crud-card__title">${esc(it.label)}</span></div>
          <div class="crud-card__btns">${btn('预览', { variant: 'plain', size: 'sm', act: 'preview', data: { key: it.key } })}${btn('代码', { variant: 'plain', size: 'sm', act: 'code', data: { key: it.key } })}</div>
          <div class="crud-card__date">${esc(it.date)}</div>
        </div>`).join('')}</div>`).join('');
    const tabList = st.data.tabs.map((t, i) => ({ id: `crud-tab-${i}`, label: t, panel: rawHtml(panelHtml(t)) }));
    const activeIdx = Math.max(0, st.data.tabs.indexOf(st.tab));
    views.innerHTML = `<div class="crud-page">
      <div id="crudTabs">${renderVNodeToString(Tabs({ tabs: tabList, value: `crud-tab-${activeIdx}`, label: '示例分类', variant: 'underline' }))}</div>
    </div>`;
    const root = $('.crud-page', views);
    hydrateStandard(root);
    root.addEventListener('click', (e) => {
      const tab = e.target.closest('[role="tab"][id^="crud-tab-"]');
      if (tab) { const idx = Number(tab.id.slice('crud-tab-'.length)); if (Number.isInteger(idx) && st.data.tabs[idx]) st.tab = st.data.tabs[idx]; return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'preview') toast(`预览：${st.tab} / ${b.dataset.key}（示例预览）`);
      else if (b.dataset.act === 'code') openModal({ title: `代码示例 · ${st.tab} / ${b.dataset.key}`, hideOk: true, cancelText: '关闭', body: `<pre class="code-box">&lt;template&gt;\n  &lt;cl-crud ref="Crud" :service="service" @load="onLoad"&gt;\n    &lt;el-row&gt;\n      &lt;el-button type="primary" @click="Crud.value?.open('add')"&gt;新增&lt;/el-button&gt;\n    &lt;/el-row&gt;\n  &lt;/cl-crud&gt;\n&lt;/template&gt;</pre>` });
    });
  }

  /* ================= 分页绑定 ================= */
  function bindPager(root, st, rerender) {
    root.addEventListener('click', (e) => {
      const b = e.target.closest('.pager [data-act]'); if (!b) return;
      const act = b.dataset.act;
      if (act === 'page') { st.page = Number(b.dataset.page); rerender(); }
      else if (act === 'prev') { if (st.page > 1) { st.page -= 1; rerender(); } }
      else if (act === 'next') { st.page += 1; rerender(); }
    });
    root.addEventListener('change', (e) => {
      if (e.target.matches('.pager [data-act="size"]')) { st.size = Number(e.target.value); st.page = 1; rerender(); }
      if (e.target.matches('.pager [data-act="jump"]')) { const n = Math.max(1, Number(e.target.value) || 1); st.page = n; rerender(); }
    });
  }

  /* 标准组件水合：SPA 每次 innerHTML 变化后绑定 Select/Tabs/Toast 等交互（A08 hydrate 单一实现） */
  if (typeof MutationObserver !== 'undefined') {
    const hydrate = () => hydrateStandard(document.getElementById('views') || document);
    const startHydrate = () => {
      const appEl = document.getElementById('app');
      if (appEl) new MutationObserver(hydrate).observe(appEl, { childList: true, subtree: true });
      hydrate();
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startHydrate);
    else startHydrate();
  }

  /* ================= 路由表 ================= */
  const PAGES = {
    '/': renderHome,
    '/sys/user': renderSysUser,
    '/sys/menu': renderMenuPage,
    '/sys/role': renderRolePage,
    '/sys/param': renderParamPage,
    '/sys/log': renderLogPage,
    '/task/list': renderTaskPage,
    '/dict/list': renderDictPage,
    '/upload/list': renderUploadPage,
    '/recycle/data': renderRecyclePage,
    '/helper/plugins': renderPluginPage,
    '/user/list': renderUserPage,
    '/demo/crud': renderCrudPage,
  };
})();