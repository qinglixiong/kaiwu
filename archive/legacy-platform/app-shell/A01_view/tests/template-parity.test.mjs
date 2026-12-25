// R-VW-11 · 模板 ↔ 运行时一致性：契约 templates/*.html 只描述声明式组件的结构骨架，
// 但模板里出现的每个节点（标签 + BEM 类）与祖先链，都必须在声明式 API 的真实渲染结果里找得到；
// 契约声明的角色、必需属性、data-* 也必须出现在真实输出里，防止契约模板与 src 两套结构各自漂移。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Button, Input, Select, Tag, Table, Dialog, Tabs, Tooltip, Toast, Field, CounterBadge, Textarea, Checkbox, Popover, Menu,
} from '#a01';

const here = path.dirname(fileURLToPath(import.meta.url));
const A01 = path.resolve(here, '..');
const contracts = JSON.parse(fs.readFileSync(path.join(A01, 'contracts/components.json'), 'utf8')).components;
const templateDir = path.join(A01, 'templates');

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const escapeHtml = (value) => String(value).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* 零依赖 VNode → HTML 序列化（只覆盖结构/属性，足以比对骨架；事件函数与布尔 false 省略） */
function serialize(vnode) {
  if (vnode === undefined || vnode === null || vnode === false) return '';
  if (Array.isArray(vnode)) return vnode.map(serialize).join('');
  if (typeof vnode !== 'object') return escapeHtml(vnode);
  if (vnode.tag === '#fragment') return serialize(vnode.children ?? []);
  if (!vnode.tag) return serialize(vnode.children ?? []);
  const props = vnode.props || {};
  const attrs = [];
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false || typeof value === 'function') continue;
    if (key === 'style' && typeof value === 'object') {
      const css = Object.entries(value).map(([k, v]) => `${k}: ${v}`).join('; ');
      if (css) attrs.push(`style="${escapeHtml(css)}"`);
      continue;
    }
    attrs.push(value === true ? key : `${key}="${escapeHtml(value)}"`);
  }
  const open = `<${vnode.tag}${attrs.length ? ' ' + attrs.join(' ') : ''}>`;
  if (VOID.has(vnode.tag)) return open;
  return `${open}${serialize(vnode.children ?? [])}</${vnode.tag}>`;
}

/* 轻量 HTML → 节点树（忽略文本与注释）：只保留标签、class 与 children */
function parse(html) {
  const source = html.replace(/<!--[\s\S]*?-->/g, '');
  const root = { tag: '#root', cls: '', children: [] };
  const stack = [root];
  const tagRe = /<\/?([a-zA-Z][\w-]*)([^>]*)>/g;
  let m;
  while ((m = tagRe.exec(source))) {
    const token = m[0];
    const tag = m[1].toLowerCase();
    const attrs = m[2];
    if (token.startsWith('</')) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const cls = (/class="([^"]*)"/.exec(attrs) || [null, ''])[1];
    const node = { tag, cls, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!(token.endsWith('/>') || VOID.has(tag))) stack.push(node);
  }
  return root;
}

/* 只保留「组件名本身 / 组件名的 BEM 子块」，丢掉工具类（is-align-*、header-cell 等） */
function bemToken(component, cls) {
  return cls
    .split(/\s+/)
    .filter((x) => x === component || x === `${component}-shell` || x.startsWith(`${component}__`))
    .sort()
    .join('.');
}

function pathsOf(root, component) {
  const out = new Set();
  const walk = (node, prefix) => {
    for (const child of node.children) {
      const cls = bemToken(component, child.cls);
      const key = `${child.tag}${cls ? '.' + cls : ''}`;
      const full = prefix ? `${prefix} > ${key}` : key;
      out.add(full);
      walk(child, full);
    }
  };
  walk(root, '');
  return out;
}

const COLUMNS = [{ field: 'no', headerName: '订单号', sortable: true }];
const ROWS = [{ id: 1, no: 'SO-2026-001' }];

const fixtures = {
  button: () => [Button({ icon: 'check', loading: true }, '保存')],
  input: () => [Input({ id: 'email', label: '邮箱', name: 'email', autocomplete: 'off', hint: '用于接收通知', error: '格式不对' })],
  select: () => [Select({ id: 'city', label: '城市', value: 'zunyi', options: [{ value: 'zunyi', label: '遵义' }] })],
  tag: () => [Tag({ closable: true }, '已归档')],
  table: () => [
    Table({ columns: COLUMNS, rows: ROWS, rowKey: 'id', caption: '订单列表', slots: { toolbar: '工具栏' } }),
    Table({ columns: COLUMNS, rows: [], rowKey: 'id', caption: '订单列表' }),
    Table({ columns: COLUMNS, rows: ROWS, rowKey: 'id', caption: '订单列表', loading: true }),
    Table({ columns: COLUMNS, rows: ROWS, rowKey: 'id', caption: '订单列表', error: '加载失败' }),
    Table({ columns: COLUMNS, rows: ROWS, rowKey: 'id', caption: '订单列表', pagination: { pageIndex: 0, pageSize: 10 } }),
  ],
  dialog: () => [Dialog({ open: true, id: 'confirm', title: '确认删除', footer: '操作' }, '删除后不可恢复。')],
  tabs: () => [Tabs({ label: '验收视图', value: 'a', tabs: [{ id: 'a', label: '概览' }, { id: 'b', label: '明细' }] })],
  tooltip: () => [Tooltip({ id: 'tip-1', text: '最近一次检查时间' })],
  toast: () => [Toast({ tone: 'success', open: true, dismissible: true, icon: 'check' }, '已发布 a7fd299')],
  field: () => [Field({ id: 'price', label: '单价', hint: '单位：元/米', error: '必填' })],
  'counter-badge': () => [CounterBadge({ tone: 'danger', value: 1 })],
  textarea: () => [Textarea({ id: 'remark', label: '备注', name: 'remark', rows: 4, hint: '支持多行输入', error: '太长了' })],
  checkbox: () => [Checkbox({ id: 'agree', label: '我已阅读并同意', name: 'agree', value: '1' })],
  popover: () => [Popover({ id: 'pop-basic', label: '筛选条件', open: true }, '内容')],
  menu: () => [Menu({ id: 'menu-basic', label: '操作菜单', open: true, items: [{ id: 'edit', label: '编辑', tone: 'danger' }, { separator: true }] })],
};

test('契约组件集合与逐组件模板、运行时夹具一一对应（不遗漏）', () => {
  assert.deepEqual(Object.keys(fixtures).sort(), Object.keys(contracts).sort());
  for (const name of Object.keys(contracts)) {
    assert.ok(fs.existsSync(path.join(templateDir, `${name}.html`)), `缺少 templates/${name}.html`);
  }
});

for (const [name, c] of Object.entries(contracts)) {
  test(`R-VW-11 模板 ↔ 运行时一致：${name}`, () => {
    const rendered = fixtures[name]().map((vnode) => serialize(vnode));
    const html = rendered.join('\n');

    /* 契约声明的语义事实必须出现在真实渲染输出中 */
    assert.ok(html.includes(`<${c.element}`), `${name}: 运行时输出找不到根元素 <${c.element}>`);
    if (c.role) assert.ok(new RegExp(`role="${c.role}"`).test(html), `${name}: 运行时输出缺 role="${c.role}"`);
    for (const key of Object.keys(c.attrs || {})) {
      assert.ok(new RegExp(`\\b${escapeRegExp(key)}=`).test(html), `${name}: 运行时输出缺契约属性 ${key}`);
    }
    for (const key of c.dataAttributes || []) assert.ok(html.includes(`${key}=`), `${name}: 运行时输出缺状态属性 ${key}`);

    /* 模板节点（标签 + BEM 类 + 祖先链）必须是运行时输出的子集 */
    const template = fs.readFileSync(path.join(templateDir, `${name}.html`), 'utf8');
    const expected = pathsOf(parse(template), name);
    const actual = new Set();
    for (const out of rendered) for (const p of pathsOf(parse(out), name)) actual.add(p);
    const missing = [...expected].filter((p) => !actual.has(p));
    assert.deepEqual(missing, [], `${name}: 模板节点在运行时渲染中缺失（契约模板与 src 实现漂移）：\n${missing.join('\n')}`);
  });
}
