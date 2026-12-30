import { it } from 'node:test';
import assert from 'node:assert/strict';
import { createVueCheckboxBinding } from '../src/bindings/vue.ts';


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

// KaiwuCheckbox

  it('内部 input 的 DOM change 事件被映射为契约 { checked, value }', () => {
    const vue = makeVue();
    const infos: unknown[] = [];
    const opts = createVueCheckboxBinding(vue) as { setup: (p: Record<string, unknown>, c: { attrs: Record<string, unknown> }) => RenderFn };
    const render = opts.setup({}, { attrs: { label: '同意', value: 'agree', onChange: (i: unknown) => infos.push(i) } });
    const tree = render();
    const input = findAll(tree, (n) => n.tag === 'input')[0];
    assert.ok(input);
    (input!.props['onChange'] as (e: unknown) => void)({ target: { checked: true, value: 'agree' } });
    assert.deepEqual(infos, [{ checked: true, value: 'agree' }]);
  });

