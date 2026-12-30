import { it } from 'node:test';
import assert from 'node:assert/strict';
import { createVueCascadeNavBinding } from '../src/bindings/vue.ts';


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

// useCascadeNav

  it('组合式函数 select/browse/reset 走纯状态机并同步更新 getter 视图', () => {
    const levels = [
      { id: 'l1', ariaLabel: '一级', action: 'open', options: () => [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] },
      { id: 'l2', ariaLabel: '二级', action: 'open', options: (parent: string[] = []) => parent[0] === 'b' ? [{ id: 'b1', label: 'B1' }] : [{ id: 'a1', label: 'A1' }] },
    ];
    const useCascadeNav = createVueCascadeNavBinding({ shallowRef: (v: unknown) => ({ value: v }) });
    const res = useCascadeNav(levels as never, []);
    assert.deepEqual(res.openPath, ['a', 'a1']);
    res.select(0, 'b');
    assert.deepEqual(res.openPath, ['b', 'b1']);
    res.reset();
    assert.deepEqual(res.openPath, ['a', 'a1']);
  });

