// A08 测试辅助：最小假 DOM（仅覆盖 DOM 宿主用到的接口；不引入任何第三方依赖）
export function createFakeDocument() {
  const doc = { activeElement: null };
  const docListeners = {};
  class FakeNode {
    constructor(tag) {
      this.tagName = tag ? String(tag).toUpperCase() : '#text';
      this.nodeType = tag ? 1 : 3;
      this.children = [];
      this.parentNode = null;
      this.attributes = {};
      this._listeners = {};
      this.style = { cssText: '' };
      this._text = '';
      this.value = '';
      this.checked = false;
      this.disabled = false;
      this.hidden = false;
      this.selectionStart = null;
      this.selectionEnd = null;
      this.scrollTop = 0;
    }
    get firstChild() { return this.children[0] ?? null; }
    get childNodes() { return this.children; }
    get nodeValue() { return this.nodeType === 3 ? this._text : null; }
    set nodeValue(v) { if (this.nodeType === 3) this._text = String(v); }
    insertBefore(n, ref) {
      if (!n) return n;
      if (n.isFragment) { for (const c of [...n.children]) this.insertBefore(c, ref); return n; }
      if (n.parentNode) n.parentNode.removeChild(n);
      n.parentNode = this;
      if (ref === null || ref === undefined) { this.children.push(n); return n; }
      const at = this.children.indexOf(ref);
      if (at < 0) this.children.push(n); else this.children.splice(at, 0, n);
      return n;
    }
    getBoundingClientRect() { return { left: 10, top: 20, right: 60, bottom: 40, width: 50, height: 20 }; }
    appendChild(n) {
      if (!n) return n;
      if (n.isFragment) { for (const c of [...n.children]) this.appendChild(c); return n; }
      if (n.parentNode) n.parentNode.removeChild(n);
      n.parentNode = this;
      this.children.push(n);
      return n;
    }
    removeChild(n) { const i = this.children.indexOf(n); if (i >= 0) { this.children.splice(i, 1); n.parentNode = null; } return n; }
    setAttribute(k, v) { this.attributes[k] = String(v); if (k === 'id') this.id = String(v); if (k === 'class') this.className = String(v); }
    getAttribute(k) { return k in this.attributes ? this.attributes[k] : null; }
    hasAttribute(k) { return k in this.attributes; }
    removeAttribute(k) { delete this.attributes[k]; }
    addEventListener(type, fn) { (this._listeners[type] ??= []).push(fn); }
    removeEventListener(type, fn) { this._listeners[type] = (this._listeners[type] || []).filter((f) => f !== fn); }
    dispatchEvent(type, extra = {}) {
      const ev = { type, target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...extra };
      for (const fn of [...(this._listeners[type] || [])]) fn(ev);
      return ev;
    }
    focus() { doc.activeElement = this; }
    setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; }
    contains(n) { let cur = n; while (cur) { if (cur === this) return true; cur = cur.parentNode; } return false; }
    matches(sel) {
      for (const raw of sel.split(',').map((s) => s.trim())) {
        if (raw === '*') return true;
        if (raw.startsWith('.')) { if ((this.getAttribute('class') || '').split(/\s+/).includes(raw.slice(1))) return true; continue; }
        if (raw.startsWith('[')) {
          const m = raw.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
          if (m && this.getAttribute(m[1]) !== null && (m[2] === undefined || this.getAttribute(m[1]) === m[2])) return true;
          continue;
        }
        if (this.nodeType === 1 && this.tagName === raw.toUpperCase()) return true;
      }
      return false;
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => { for (const c of n.children || []) { if (c.nodeType === 1) { if (c.matches(sel)) out.push(c); walk(c); } } };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
    get textContent() { return this.nodeType === 3 ? this._text : this.children.map((c) => c.textContent).join(''); }
    set textContent(v) { if (this.nodeType === 3) this._text = String(v); else { for (const c of this.children) c.parentNode = null; this.children = []; if (v !== '' && v !== null && v !== undefined) this.appendChild(doc.createTextNode(String(v))); } }
  }
  doc._FakeNode = FakeNode;
  doc.createElement = (tag) => new FakeNode(tag);
  doc.createElementNS = (_ns, tag) => new FakeNode(tag);
  doc.createTextNode = (t) => { const n = new FakeNode(null); n._text = String(t); return n; };
  doc.createDocumentFragment = () => { const f = new FakeNode('#fragment'); f.isFragment = true; return f; };
  doc.body = new FakeNode('body');
  doc.getElementById = (id) => doc.body.querySelectorAll('*').find((n) => n.getAttribute('id') === id) ?? null;
  doc.querySelector = (sel) => doc.body.querySelector(sel);
  doc.querySelectorAll = (sel) => doc.body.querySelectorAll(sel);
  doc.addEventListener = (type, fn) => (docListeners[type] ??= []).push(fn);
  doc.removeEventListener = (type, fn) => { docListeners[type] = (docListeners[type] || []).filter((f) => f !== fn); };
  doc.dispatchEvent = (type, extra = {}) => {
    const ev = { type, target: doc, ...extra };
    for (const fn of [...(docListeners[type] || [])]) fn(ev);
    return ev;
  };
  return doc;
}
