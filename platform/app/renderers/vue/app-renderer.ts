/**
 * Vue 3 应用渲染器：实现与 React 完全同构的 `AppRenderer` 端口。
 * 布局模型与 React 共用，壳部件、图标与客户端入口全部使用原生 Vue 实现。
 */
import { h } from 'vue';
import type { AppRenderer } from '../../types.ts';
import { vueFragment, vueRenderer } from './renderer.ts';
import { VUE_SHELL_BINDINGS, vueShellIcon } from './shell-bindings.ts';

export const vueAppRenderer: AppRenderer = {
  framework: 'vue',
  render: vueRenderer,
  hydrate: vueRenderer,
  notice({ text, action }) {
    return h('div', { class: 'kw-empty' }, [
      h('p', null, text),
      action === undefined ? null : h('a', { class: 'kw-btn is-plain', href: action.href }, action.label),
    ]);
  },
  group(view) {
    return vueFragment([view]);
  },
  icon: vueShellIcon,
  layout(layoutId) {
    const binding = VUE_SHELL_BINDINGS[layoutId];
    if (!binding) throw new Error(`布局 ${layoutId} 缺少 vue 框架绑定`);
    return binding;
  },
  clientEntry: 'platform/app/clients/vue/index.ts',
};
