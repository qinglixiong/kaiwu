/**
 * Vue 预览客户端入口：接管资产预览首屏，主题切换与菜单/抽屉交互回到 Vue 布局绑定自己手里。
 */
import { defineComponent, h, onBeforeUnmount, onMounted, ref } from 'vue';
import { createApp } from 'vue';
import { VUE_SHELL_BINDINGS, vueShellIcon } from '../../renderers/vue/shell-bindings.ts';
import type { ShellLayoutBinding } from '../../types.ts';

/** 主题族 → data-theme 属性：与服务端预览文档、React 预览客户端同一派生规则。 */
function themeAttributeOf(family: string, dark: boolean): string {
  return `${family.replace(/-theme$/, '')}${dark ? '-dark' : ''}`;
}

interface PreviewPayload {
  layout: string;
  theme: string;
  themeFamily?: string;
  model: Record<string, unknown>;
  topActions: Record<string, unknown>[];
  iconNames: Record<string, string>;
  pageMarkup: string;
  overlayMarkup: string;
}

export function mountVuePreviewClient(): void {
  const payload = (window as unknown as { __KAIWU_PREVIEW__?: PreviewPayload }).__KAIWU_PREVIEW__;
  const container = document.getElementById('preview-root');
  if (!payload || !container) return;
  const App = defineComponent({
    setup() {
      const family = payload!.themeFamily ?? 'cockpit-theme';
      const dark = ref(payload!.theme.endsWith('-dark'));
      const apply = (): void => {
        document.documentElement.dataset.theme = themeAttributeOf(family, dark.value);
      };
      apply();
      const onClick = (event: Event): void => {
        const target = event.target instanceof Element ? event.target.closest('[data-top-action="theme"]') : null;
        if (target === null) return;
        event.preventDefault();
        dark.value = !dark.value;
        apply();
      };
      onMounted(() => document.addEventListener('click', onClick));
      onBeforeUnmount(() => document.removeEventListener('click', onClick));
      return () => {
        const { page: _p, overlay: _o, ...rest } = payload!.model;
        const icon = (iconId: string, opts?: { size?: string; className?: string }) => vueShellIcon(payload!.iconNames[iconId] ?? iconId, opts);
        const model: Record<string, unknown> = {
          ...rest,
          topActions: payload!.topActions.map((item) => item.id === 'theme'
            ? { ...item, iconId: dark.value ? 'sun' : 'moon', label: dark.value ? '浅色' : '深色', pressed: dark.value }
            : item),
          page: payload!.pageMarkup === '' ? null : h('div', { innerHTML: payload!.pageMarkup }),
          overlay: payload!.overlayMarkup === '' ? null : h('div', { innerHTML: payload!.overlayMarkup }),
          icon,
        };
        const binding: ShellLayoutBinding = VUE_SHELL_BINDINGS[payload!.layout] ?? (VUE_SHELL_BINDINGS['console'] as ShellLayoutBinding);
        return binding.shell(model);
      };
    },
  });
  createApp(App).mount(container);
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  mountVuePreviewClient();
}
