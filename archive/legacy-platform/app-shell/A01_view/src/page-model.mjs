// A01 页面模型契约（Page Model，App Shell 无关）：纯函数，无 DOM / 无框架 / 无副作用。
// 契约唯一源：contracts/page-model.schema.json；槽位字典与能力目录唯一源：A10 SHELL_CONTRACT（#a10）。
// 页面只交付描述（标题/图标/面包屑/动作/所需槽位/所需能力/主内容 VNode/槽位注入），不写壳布局类、壳名分支与壳指令属性；
// 缺槽位/缺能力由 C05 宿主预检拦截并在运行时显式报错（禁止静默降级）。
import { SHELL_CONTRACT } from '#a10';

export const PAGE_MODEL_PROTOCOL = 'a01/page-model@1';
export const SLOT_IDS = Object.freeze(SHELL_CONTRACT.slots.map((s) => s.id));
const SLOT_SET = new Set(SLOT_IDS);
// 页面可声明的壳级能力目录唯一源＝shell-contract.json.features（requiredFeatures 只能取这里的值）
export const FEATURE_IDS = Object.freeze([...(SHELL_CONTRACT.features || [])]);
const FEATURE_SET = new Set(FEATURE_IDS);

// 壳专属布局类名（不是业务组件类）：页面模型里出现即违约，换壳必坏。
export const SHELL_LAYOUT_CLASSES = Object.freeze([
  'hs-shell', 'hs-rail', 'hs-topbar', 'hs-topbar-band', 'hs-tabstrip', 'hs-tabbar',
  'hs-center', 'hs-canvas', 'hs-body', 'hs-main-col', 'hs-right', 'hs-drawer', 'hs-status', 'hs-bottom-wrap',
  // 页头/正文框架归壳适配器渲染（S39 起），页面模型不得自带：
  'hs-dash-fragment', 'hs-dash-page-scroll', 'hs-dash-page-scroll-body',
  'hs-page', 'hs-page-head', 'hs-page-titles', 'hs-page-desc', 'hs-page-actions', 'hs-page-body',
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
  if (model.description !== undefined && (typeof model.description !== 'string' || !model.description.trim())) errs.push('$.description: 须为非空字符串');
  const allowed = new Set(['id', 'title', 'description', 'icon', 'breadcrumb', 'actions', 'requiredSlots', 'requiredFeatures', 'content', 'slots']);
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
    else model.actions.forEach((a, i) => walkVNode(a, `$.actions[${i}]`, errs));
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
  const reqFeatures = model.requiredFeatures ?? [];
  if (!Array.isArray(reqFeatures)) errs.push('$.requiredFeatures: 须为数组');
  else {
    const seenF = new Set();
    reqFeatures.forEach((f, i) => {
      if (!FEATURE_SET.has(f)) errs.push(`$.requiredFeatures[${i}]: 未知壳级能力 ${String(f)}`);
      if (seenF.has(f)) errs.push(`$.requiredFeatures[${i}]: 重复能力 ${String(f)}`);
      seenF.add(f);
    });
  }
  if (Array.isArray(model.content)) {
    model.content.forEach((n, i) => walkVNode(n, `$.content[${i}]`, errs));
  } else if (!isPlainObject(model.content)) {
    errs.push('$.content: 必填 VNode 或 VNode 数组');
  } else walkVNode(model.content, '$.content', errs);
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
    ...(input?.description !== undefined ? { description: input.description } : {}),
    ...(input?.icon !== undefined ? { icon: input.icon } : {}),
    breadcrumb: input?.breadcrumb ?? [],
    actions: input?.actions ?? [],
    requiredSlots: input?.requiredSlots ?? [],
    requiredFeatures: input?.requiredFeatures ?? [],
    content: input?.content,
    ...(input?.slots !== undefined ? { slots: input.slots } : {}),
  };
  const errs = validatePageModel(model);
  if (errs.length) throw new TypeError(`页面模型不合法：${errs.join('；')}`);
  return Object.freeze(model);
}
