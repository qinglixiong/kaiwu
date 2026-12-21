// A01 页面模型契约（Page Model，App Shell 无关）：纯函数，无 DOM / 无框架 / 无副作用。
// 契约唯一源：contracts/page-model.schema.json；槽位字典唯一源：A10 SHELL_CONTRACT（#a10）。
// 页面只交付描述（标题/图标/面包屑/动作/所需槽位/主内容 VNode/槽位注入），不写壳布局类与壳指令属性。
import { SHELL_CONTRACT } from '#a10';

export const PAGE_MODEL_PROTOCOL = 'a01/page-model@1';
export const SLOT_IDS = Object.freeze(SHELL_CONTRACT.slots.map((s) => s.id));
const SLOT_SET = new Set(SLOT_IDS);

// 壳专属布局类名（不是业务组件类）：页面模型里出现即违约，换壳必坏。
export const SHELL_LAYOUT_CLASSES = Object.freeze([
  'hs-shell', 'hs-rail', 'hs-topbar', 'hs-topbar-band', 'hs-tabstrip', 'hs-tabbar',
  'hs-center', 'hs-canvas', 'hs-body', 'hs-main-col', 'hs-right', 'hs-drawer', 'hs-status', 'hs-bottom-wrap',
]);
const SHELL_LAYOUT_SET = new Set(SHELL_LAYOUT_CLASSES);
const SHELL_ATTRS = ['data-shell-action', 'data-shell-insert'];
const SHELL_ID = /^hs-(?:shell|rail|main|drawer|topbar)/;

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function walkVNode(node, at, errs) {
  if (typeof node === 'string' || typeof node === 'number') return;
  if (!isPlainObject(node)) { errs.push(`${at}: 必须是 VNode 对象`); return; }
  if (typeof node.tag !== 'string' || !node.tag) { errs.push(`${at}: VNode 缺 tag`); return; }
  const props = node.props;
  if (props !== undefined && props !== null && !isPlainObject(props)) errs.push(`${at}: props 必须是对象`);
  if (isPlainObject(props)) {
    const cls = typeof props.class === 'string' ? props.class.split(/\s+/).filter(Boolean) : [];
    for (const c of cls) if (SHELL_LAYOUT_SET.has(c)) errs.push(`${at}: 页面模型不得含壳布局类 ${c}`);
    for (const a of SHELL_ATTRS) if (a in props) errs.push(`${at}: 页面模型不得含壳指令属性 ${a}`);
    if (typeof props.id === 'string' && SHELL_ID.test(props.id)) errs.push(`${at}: 页面模型不得占用壳节点 id ${props.id}`);
    if ('innerHTML' in props || 'outerHTML' in props) errs.push(`${at}: 页面模型不得使用 ${Object.keys(props).filter((k) => k === 'innerHTML' || k === 'outerHTML').join('/')}`);
  }
  if (node.children !== undefined) {
    if (!Array.isArray(node.children)) errs.push(`${at}: children 必须是数组`);
    else node.children.forEach((c, i) => { if (c !== null && c !== undefined && c !== false) walkVNode(c, `${at}.children[${i}]`, errs); });
  }
}

export function validatePageModel(model) {
  const errs = [];
  if (!isPlainObject(model)) return ['$: 页面模型必须是对象'];
  if (typeof model.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(model.id)) errs.push('$.id: 须为小写 kebab-case');
  if (typeof model.title !== 'string' || !model.title.trim()) errs.push('$.title: 必填非空字符串');
  if (model.icon !== undefined && (typeof model.icon !== 'string' || !model.icon)) errs.push('$.icon: 须为非空字符串');
  const allowed = new Set(['id', 'title', 'icon', 'breadcrumb', 'actions', 'requiredSlots', 'content', 'slots']);
  for (const k of Object.keys(model)) if (!allowed.has(k)) errs.push(`$.${k}: 不允许的字段`);
  if (model.breadcrumb !== undefined) {
    if (!Array.isArray(model.breadcrumb)) errs.push('$.breadcrumb: 须为数组');
    else model.breadcrumb.forEach((b, i) => {
      if (!isPlainObject(b) || typeof b.label !== 'string' || !b.label.trim()) errs.push(`$.breadcrumb[${i}]: 须含非空 label`);
      else for (const k of Object.keys(b)) if (!['label', 'href'].includes(k)) errs.push(`$.breadcrumb[${i}].${k}: 不允许的字段`);
    });
  }
  if (model.actions !== undefined) {
    if (!Array.isArray(model.actions)) errs.push('$.actions: 须为数组');
    else model.actions.forEach((a, i) => {
      if (!isPlainObject(a) || typeof a.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(a.id) || typeof a.label !== 'string' || !a.label.trim()) {
        errs.push(`$.actions[${i}]: 须含 id(kebab-case) 与 label`);
        return;
      }
      for (const k of Object.keys(a)) if (!['id', 'label', 'intent', 'icon', 'href', 'disabled'].includes(k)) errs.push(`$.actions[${i}].${k}: 不允许的字段`);
      if (a.intent !== undefined && !['primary', 'secondary', 'ghost', 'danger'].includes(a.intent)) errs.push(`$.actions[${i}].intent: 非法值`);
    });
  }
  const req = model.requiredSlots ?? [];
  if (!Array.isArray(req)) errs.push('$.requiredSlots: 须为数组');
  else {
    const seen = new Set();
    req.forEach((s, i) => {
      if (!SLOT_SET.has(s)) errs.push(`$.requiredSlots[${i}]: 未知槽位 ${String(s)}`);
      if (seen.has(s)) errs.push(`$.requiredSlots[${i}]: 重复槽位 ${String(s)}`);
      seen.add(s);
    });
  }
  if (!isPlainObject(model.content)) errs.push('$.content: 必填 VNode');
  else walkVNode(model.content, '$.content', errs);
  if (model.slots !== undefined) {
    if (!isPlainObject(model.slots)) errs.push('$.slots: 须为对象');
    else for (const [k, v] of Object.entries(model.slots)) {
      if (!SLOT_SET.has(k)) { errs.push(`$.slots.${k}: 未知槽位`); continue; }
      if (!Array.isArray(v)) { errs.push(`$.slots.${k}: 须为 VNode 数组`); continue; }
      v.forEach((n, i) => walkVNode(n, `$.slots.${k}[${i}]`, errs));
    }
  }
  return errs;
}

export function createPageModel(input) {
  const model = {
    id: input?.id,
    title: input?.title,
    ...(input?.icon !== undefined ? { icon: input.icon } : {}),
    breadcrumb: input?.breadcrumb ?? [],
    actions: input?.actions ?? [],
    requiredSlots: input?.requiredSlots ?? [],
    content: input?.content,
    ...(input?.slots !== undefined ? { slots: input.slots } : {}),
  };
  const errs = validatePageModel(model);
  if (errs.length) throw new TypeError(`页面模型不合法：${errs.join('；')}`);
  return Object.freeze(model);
}
