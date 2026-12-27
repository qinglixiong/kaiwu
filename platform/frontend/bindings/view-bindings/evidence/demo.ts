import { page, renderHtml, read, css, BASE_CSS, SCENE_CSS, expectVisible, expectMinTargetSize } from '../../../evidence/lib/kit.ts';
import type { AssetDemo, DemoVNode } from '../../../evidence/lib/kit.ts';
import { stripTypeScriptTypes } from 'node:module';

/** 去掉 import/export 语句行，把 TS 源拼成同为单模块的页内脚本。 */
function stripImports(source: string): string {
  return source
    .split('\n')
    .filter((line) => !/^\s*import\s/.test(line) && !/^\s*export\s*\{[^}]*\}\s*(from\s*.*)?;?\s*$/.test(line))
    .join('\n');
}

export function demo(): AssetDemo {
  const translate = stripImports(stripTypeScriptTypes(read('bindings/view-bindings/src/translate.ts'), { mode: 'strip' }));
  const bind = stripImports(stripTypeScriptTypes(read('bindings/view-bindings/src/bind.ts'), { mode: 'strip' }));
  const script = `${translate}\n${bind}\nconst render = (vnode) => {
  if (vnode === null || vnode === undefined) return '';
  if (typeof vnode === 'string' || typeof vnode === 'number') return String(vnode);
  const props = Object.entries(vnode.props ?? {}).filter(([k, v]) => typeof v !== 'function' && v !== undefined && v !== null && v !== false && k !== 'children')
    .map(([k, v]) => (v === true ? k : k + '="' + String(v).replace(/"/g, '&quot;') + '"')).join(' ');
  return '<' + vnode.tag + (props ? ' ' + props : '') + '>' + (vnode.children ?? []).map(render).join('') + '</' + vnode.tag + '>';
};
defineStandardElement('evidence-demo', (_name, root) => {
  const paint = () => { root.innerHTML = render({ tag: 'button', props: { class: 'demo-button', type: 'button' }, children: ['绑定演示'] }); };
  paint();
  return { destroy() { root.innerHTML = ''; }, update() { paint(); } };
}, { tag: 'kw-evidence-demo' });`;

  return {
    id: 'bindings-view-bindings',
    dir: 'bindings/view-bindings',
    title: 'view-bindings · 自定义元素宿主绑定',
    html: page({
      title: 'view-bindings',
      css: ['.evidence{padding:24px;font-family:system-ui;background:#fff;color:#1f2328}'],
      body: `<main class="evidence"><h1>view-bindings</h1><kw-evidence-demo></kw-evidence-demo></main>`,
      script,
    }),
    checks: [
      { name: '自定义元素升级并渲染宿主视图', run: async ({ page: p }) => { await expectVisible(p, 'kw-evidence-demo .demo-button'); } },
    ],
  };
}
