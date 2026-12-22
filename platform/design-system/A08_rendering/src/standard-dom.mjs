// A08 渲染与平台绑定层 · 标准组件原生 DOM 薄绑定
// 只把 A01 VNode 挂到真实/模拟 DOM，并把事件转给 A02 标准控制器；状态与外观不在本层。
import { createStandardController, renderStandardVNode } from './standard.mjs';
import { bindTableDom } from './table-dom.mjs';

function eventNameOf(key) {
  return key.slice(2).toLowerCase();
}

function applyDomProps(doc, el, props = {}) {
  for (const [k, v] of Object.entries(props)) {
    if (k === 'children' || k === 'key' || k === 'ref' || v === undefined || v === null || v === false) continue;
    if (k.length > 2 && k.startsWith('on') && k.charCodeAt(2) >= 65 && k.charCodeAt(2) <= 90) {
      if (typeof v === 'function') {
        const tag = String(el.tagName || '').toLowerCase();
        const type = k === 'onChange' && (tag === 'input' || tag === 'textarea') ? 'input' : eventNameOf(k);
        el.addEventListener(type, v);
      }
      continue;
    }
    if (k === 'class' || k === 'className') { el.setAttribute('class', String(v)); continue; }
    if (k === 'style' && typeof v === 'object') { el.setAttribute('style', Object.entries(v).map(([a, b]) => `${a}:${b}`).join(';')); continue; }
    if (k === 'value') { el.value = v; el.setAttribute('value', String(v)); continue; }
    if (k === 'checked') { el.checked = Boolean(v); if (v) el.setAttribute('checked', ''); continue; }
    if (k === 'disabled') { el.disabled = Boolean(v); if (v) el.setAttribute('disabled', ''); continue; }
    if (k === 'readonly') { if (v) el.setAttribute('readonly', ''); continue; }
    if (k === 'hidden') { el.hidden = Boolean(v); if (v) el.setAttribute('hidden', ''); continue; }
    if (v === true) { el.setAttribute(k, ''); continue; }
    el.setAttribute(k, String(v));
  }
}

function appendVNode(doc, parent, vnode) {
  if (vnode === null || vnode === undefined || vnode === false) return;
  if (Array.isArray(vnode)) { for (const item of vnode) appendVNode(doc, parent, item); return; }
  if (typeof vnode === 'string' || typeof vnode === 'number') { parent.appendChild(doc.createTextNode(String(vnode))); return; }
  if (typeof vnode !== 'object' || !vnode.tag) return;
  if (vnode.tag === '#fragment') { for (const child of vnode.children ?? []) appendVNode(doc, parent, child); return; }
  if (vnode.tag === '#portal') { const target = doc.body || parent; for (const child of vnode.children ?? []) appendVNode(doc, target, child); return; }
  if (vnode.tag === '#raw') { parent.appendChild(doc.createTextNode(String(vnode.props?.html ?? ''))); return; }
  const el = doc.createElement(vnode.tag);
  applyDomProps(doc, el, vnode.props || {});
  for (const child of vnode.children ?? []) appendVNode(doc, el, child);
  parent.appendChild(el);
}

export function renderStandardToDom(container, vnode, doc = container?.ownerDocument || globalThis.document) {
  if (!container || !doc) throw new TypeError('renderStandardToDom 需要容器与 document');
  while (container.firstChild) container.removeChild(container.firstChild);
  appendVNode(doc, container, vnode);
  return container;
}

export function mountStandard(name, container, initialProps = {}, options = {}) {
  if (!container) throw new TypeError('mountStandard 需要容器元素');
  const doc = options.document || container.ownerDocument || globalThis.document;
  let props = { ...(initialProps || {}) };
  let content = options.content;
  const controller = createStandardController(name, props);
  const render = () => {
    const vnode = renderStandardVNode(name, { props, content, state: controller.getState(), dispatch: (ev) => controller.dispatch(ev) });
    renderStandardToDom(container, vnode, doc);
  };
  const unsubscribe = controller.subscribe(render);
  const unbindTable = name === 'table' ? bindTableDom(container, controller) : null;
  render();
  return {
    controller,
    update(nextProps = {}, nextContent) {
      props = { ...props, ...(nextProps || {}) };
      if (nextContent !== undefined) content = nextContent;
      controller.setProps?.(props);
      render();
    },
    render,
    destroy() {
      unsubscribe?.();
      unbindTable?.();
      controller.destroy?.();
      while (container.firstChild) container.removeChild(container.firstChild);
    },
  };
}
