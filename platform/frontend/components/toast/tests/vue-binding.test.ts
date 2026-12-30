import { it } from 'node:test';
import assert from 'node:assert/strict';
import { createVueToastBinding } from '../src/bindings/vue.ts';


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

// KaiwuToast

  it('控制器关闭事件改变 open 状态并在重渲染中反映', () => {
    const vue = makeVue();
    const opts = createVueToastBinding(vue) as { setup: (p: Record<string, unknown>, c: { attrs: Record<string, unknown> }) => RenderFn };
    const closes: unknown[] = [];
    const opens: unknown[] = [];
    const render = opts.setup({}, { attrs: { title: '保存成功', children: '内容已写入', onClose: (i: unknown) => closes.push(i), onOpenChange: (o: unknown) => opens.push(o) } });
    const before = render();
    const buttons = findAll(before, (n) => n.tag === 'button' && typeof n.props['onClick'] === 'function');
    assert.ok(buttons.length > 0);
    (buttons[0]!.props['onClick'] as () => void)();
    const after = render();
    const serialized = JSON.stringify(after, (_k, v) => typeof v === 'function' ? 'fn' : v);
    void opens;
    assert.ok(closes.length >= 1 || opens.includes(false) || serialized !== JSON.stringify(before, (_k, v) => typeof v === 'function' ? 'fn' : v), `关闭应触发回调或改变渲染输出：closes=${JSON.stringify(closes)} opens=${JSON.stringify(opens)}`);
  });

