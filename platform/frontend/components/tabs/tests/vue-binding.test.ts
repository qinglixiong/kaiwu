import { it } from 'node:test';
import assert from 'node:assert/strict';
import { createVueTabsBinding } from '../src/bindings/vue.ts';


interface Tree { tag: unknown; props: Record<string, unknown>; children: Tree[] }
function makeVue() {
  const unmounted: Array<() => void> = [];
  let idSeq = 0;
  const vue = {
    h: (tag: unknown, props: Record<string, unknown> | null, children?: unknown) => ({
      tag, props: props ?? {},
      children: (Array.isArray(children) ? children : children === undefined || children === null ? [] : [children]).flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false),
    }),
    Teleport: 'teleport',
    defineComponent: (opts: unknown) => opts,
    shallowRef: (value: unknown) => ({ value }),
    onUnmounted: (fn: () => void) => { unmounted.push(fn); },
    useId: () => `kw-v${++idSeq}`,
    __unmount: () => unmounted.forEach((fn) => fn()),
  };
  return vue;
}
type RenderFn = () => Tree;
function walk(node: unknown, visit: (n: Tree) => void): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach((n) => walk(n, visit)); return; }
  const t = node as Tree;
  if ('tag' in t) visit(t);
  (t.children ?? []).forEach((c) => walk(c, visit));
}
function findAll(root: unknown, pred: (n: Tree) => boolean): Tree[] {
  const out: Tree[] = [];
  walk(root, (n) => { if (pred(n)) out.push(n); });
  return out;
}

// KaiwuTabs

  it('渲染页签并响应点击切换非受控激活项', () => {
    const vue = makeVue();
    const changes: string[] = [];
    const opts = createVueTabsBinding(vue) as { setup: (p: Record<string, unknown>, c: { attrs: Record<string, unknown> }) => RenderFn };
    const render = opts.setup({}, { attrs: { tabsKey: 't1', items: [{ id: 'a', label: '甲' }, { id: 'b', label: '乙' }], onChange: (v: string) => changes.push(v) } });
    const tabs = findAll(render(), (n) => n.props['role'] === 'tab');
    assert.equal(tabs.length, 2);
    (tabs[1]!.props['onClick'] as () => void)();
    assert.deepEqual(changes, ['b']);
    const after = findAll(render(), (n) => n.props['role'] === 'tab');
    assert.equal(after[1]!.props['aria-selected'], true);
  });

