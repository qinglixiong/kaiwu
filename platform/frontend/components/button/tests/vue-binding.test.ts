import { it } from 'node:test';
import assert from 'node:assert/strict';
import { createVueButtonBinding } from '../src/bindings/vue.ts';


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

// KaiwuButton

  it('渲染真实 button VNode 并透传点击回调', () => {
    const vue = makeVue();
    let clicked = 0;
    const Comp = createVueButtonBinding(vue);
    assert.throws(() => createVueButtonBinding({} as never), /Vue\.h/);
    const render = (Comp as { setup: (p: Record<string, unknown>, c: { attrs: Record<string, unknown> }) => RenderFn }).setup({}, { attrs: { variant: 'solid', children: '保存', onClick: () => { clicked += 1; } } });
    const tree = render();
    assert.equal(tree.tag, 'button');
    assert.equal(typeof tree.props['onClick'], 'function');
    (tree.props['onClick'] as () => void)();
    assert.equal(clicked, 1);
  });

