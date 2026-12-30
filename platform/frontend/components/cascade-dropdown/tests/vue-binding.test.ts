import { it } from 'node:test';
import assert from 'node:assert/strict';
import { createVueCascadeDropdownBinding } from '../src/bindings/vue.ts';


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

// KaiwuCascadeDropdown

  it('触发器点击展开浮层，点选候选项回调 onSelect 并关闭浮层', () => {
    const vue = makeVue();
    const selected: unknown[] = [];
    const opts = createVueCascadeDropdownBinding(vue) as { setup: (p: Record<string, unknown>, c: { attrs: Record<string, unknown> }) => RenderFn };
    const render = opts.setup({}, { attrs: {
      dropdownKey: 'cd1', ariaLabel: '选择',
      levels: [
        { id: 'l1', ariaLabel: '一级', options: [{ id: 'a', label: '甲' }] },
        { id: 'l2', ariaLabel: '二级', options: [{ id: 'a1', label: '甲一' }] },
      ], browse: [], open: [],
      onSelect: (...args: unknown[]) => selected.push(args),
    } });
    const t0 = render();
    const trigger = findAll(t0, (n) => n.props['data-kw-cdrop-trigger'] === 'cd1')[0]!;
    (trigger.props['onClick'] as () => void)();
    const t1 = render();
    const panel = findAll(t1, (n) => n.props['data-kw-cdrop'] === 'cd1')[0]!;
    assert.equal(panel.props['hidden'], false);
    const itemBtn = findAll(t1, (n) => n.props['data-kw-cdrop-value'] === 'a')[0]!;
    (itemBtn.props['onClick'] as () => void)();
    assert.deepEqual(selected, [[0, 'a', 'cd1']]);
    const t2 = render();
    assert.equal(findAll(t2, (n) => n.props['data-kw-cdrop'] === 'cd1')[0]!.props['hidden'], true);
  });

