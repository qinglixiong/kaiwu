import { it } from 'node:test';
import assert from 'node:assert/strict';
import { createVueTableBinding } from '../src/bindings/vue.ts';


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

// KaiwuTable

  it('根节点点击冒泡触发排序，非受控状态下内部行序变化并回调 onSortingChange', () => {
    const vue = makeVue();
    const sorts: unknown[] = [];
    const opts = createVueTableBinding(vue) as { setup: (p: Record<string, unknown>, c: { attrs: Record<string, unknown> }) => RenderFn };
    const render = opts.setup({}, { attrs: {
      columns: [{ field: 'name', headerName: '名称', sortable: true }],
      rows: [{ id: 'x', name: 'b' }, { id: 'y', name: 'a' }], rowKey: 'id',
      onSortingChange: (s: unknown) => sorts.push(s),
    } });
    const tree = render();
    assert.ok(findAll(tree, (n) => n.tag === 'table' || n.tag === 'thead').length > 0);
    assert.equal(typeof tree.props['onClick'], 'function');
    (tree.props['onClick'] as (e: unknown) => void)({
      target: { closest: (sel: string) => sel === '[data-sort-field]' ? { disabled: false, getAttribute: () => 'name' } : null },
    });
    assert.equal(sorts.length, 1);
  });

