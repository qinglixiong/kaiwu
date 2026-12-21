// A08 渲染与平台绑定层 · Web Components 宿主（把无头组件包成自定义元素 <hs-button> 等）
// 任何框架（React/Vue/Svelte/原生 HTML）都能直接写 <hs-dialog open title="...">，行为仍来自同一份 A02 控制器。
import { mount } from './dom.mjs';
import { componentContract, HEADLESS_NAMES } from './runtime.mjs';

const BOOL_PROPS = new Set(['open', 'disabled', 'checked', 'loading', 'clearable', 'revealable', 'multiline', 'invalid', 'dismissible', 'selectable', 'copyable', 'required', 'iconOnly']);
const NUM_PROPS = new Set(['count', 'pageSize', 'page', 'defaultPage', 'siblingCount', 'gap', 'max', 'duration', 'openDelay', 'closeDelay', 'rows', 'weight']);

const toAttr = (prop) => prop.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
const toProp = (attr) => attr.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

export function defineHeadlessElement(name, options = {}) {
  const { registry = globalThis.customElements, HTMLElementBase = globalThis.HTMLElement, prefix = 'hs', document = globalThis.document, portalContainer } = options;
  const def = componentContract(name);
  if (!registry || !HTMLElementBase) throw new Error('defineHeadlessElement 需要可用的 customElements 与 HTMLElement（浏览器环境或测试注入）');
  const tag = `${prefix}-${name}`;
  const observed = Object.keys(def.props ?? {}).map(toAttr);
  class HeadlessElement extends HTMLElementBase {
    static get observedAttributes() { return observed; }
    constructor() { super(); this._props = {}; this._mount = null; }
    connectedCallback() {
      if (this._mount) return;
      const props = { ...this._props };
      for (const attr of observed) {
        if (!this.hasAttribute?.(attr)) continue;
        props[toProp(attr)] = this._read(attr);
      }
      this._mount = mount(name, this, props, { document, portalContainer });
    }
    _read(attr) {
      const key = toProp(attr);
      const raw = this.getAttribute(attr);
      if (raw === null) return undefined;
      if (BOOL_PROPS.has(key)) return raw !== 'false';
      if (NUM_PROPS.has(key) && raw !== '' && !Number.isNaN(Number(raw))) return Number(raw);
      if (raw === 'true') return true;
      if (raw === 'false') return false;
      if (key === 'items' || key === 'columns' || key === 'rows' || key === 'nodes' || key === 'groups') { try { return JSON.parse(raw); } catch { return raw; } }
      return raw;
    }
    attributeChangedCallback(attr, _old, value) {
      const key = toProp(attr);
      const next = value === null ? undefined : this._read(attr);
      this._props[key] = next;
      this._mount?.update({ [key]: next });
    }
    disconnectedCallback() { this._mount?.destroy(); this._mount = null; }
    get controller() { return this._mount?.getController() ?? null; }
    get props() { return this._mount ? this._mount.getProps() : { ...this._props }; }
    update(patch = {}) { this._mount?.update(patch); }
  }
  registry.define?.(tag, HeadlessElement);
  return HeadlessElement;
}

export function defineHeadlessElements(options = {}) {
  const prefix = options.prefix ?? 'hs';
  const tags = {};
  for (const name of HEADLESS_NAMES) {
    tags[name] = `${prefix}-${name}`;
    const exists = options.registry?.get?.(`${prefix}-${name}`);
    if (!exists) defineHeadlessElement(name, options);
  }
  return tags;
}
