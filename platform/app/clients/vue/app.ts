/**
 * Vue 客户端薄绑定：把无头 `ShellClientController` 的快照用 Vue 3 `h` 渲染成节点，
 * 布局壳部件直接复用 `VUE_SHELL_BINDINGS` 的原生 Vue 绑定。路由、页签、浮层逻辑零重复。
 */
import { defineComponent, h, onBeforeUnmount, onMounted, shallowRef, watchEffect } from 'vue';
import { vueFragment } from '../../renderers/vue/renderer.ts';
import type { App as VueApp } from 'vue';
import { createApp } from 'vue';
import type { ClientOverlayEntry, ClientViewEntry, KaiwuAppPayload } from '../shell-controller.ts';
import { ShellClientController, applyTheme, errorText, specHref } from '../shell-controller.ts';
import { contentTracksModel, pageLayoutOf } from '../../content-tracks.ts';
import { VUE_SHELL_BINDINGS, vueShellIcon } from '../../renderers/vue/shell-bindings.ts';
import type { ShellLayoutBinding } from '../../types.ts';

export interface VueClientRuntime {
  readonly pages: Record<string, ClientViewEntry>;
  readonly overlays: Record<string, ClientOverlayEntry>;
  readonly htmlFallback?: boolean;
  readonly hosts?: readonly unknown[];
}

function mountWithRuntime(options: VueClientRuntime): void {
  const payload: KaiwuAppPayload | undefined = window.__KAIWU_APP__;
  const container = document.getElementById('kaiwu-root');
  if (!payload || !container) return;
  if (location.hash.startsWith('#/') && location.hash.length > 2) {
    try { history.replaceState(null, '', specHref(location.hash.slice(2))); } catch { /* 无历史环境时忽略 */ }
  }
  let savedTheme = 'cockpit';
  try { savedTheme = localStorage.getItem('kaiwu.theme') ?? 'cockpit'; } catch { /* 本地存储不可用时保持默认 */ }
  const dark = savedTheme === 'cockpit-dark';
  if (dark) applyTheme(true);

  const Root = defineComponent({
    name: 'KaiwuVueClientApp',
    setup() {
      const controller = new ShellClientController({
        payload: payload as KaiwuAppPayload,
        runtime: {
          pages: options.pages,
          overlays: options.overlays,
          ...(options.htmlFallback === undefined ? {} : { htmlFallback: options.htmlFallback }),
        },
        initialDark: dark,
      });
      const snap = shallowRef(controller.getSnapshot());
      let unsubscribe: (() => void) | undefined;
      let cleanupMount: (() => void) | undefined;
      onMounted(() => {
        unsubscribe = controller.subscribe(() => { snap.value = controller.getSnapshot(); });
        cleanupMount = controller.mount();
      });
      onBeforeUnmount(() => {
        unsubscribe?.();
        cleanupMount?.();
        controller.dispose();
      });
      watchEffect(() => {
        document.title = `${payload!.boot.docTitle ?? 'Kaiwu'} · ${snap.value.state.title}`;
      });

      return () => {
        const current = snap.value;
        const { state } = current;
        const { base: activeBase, dataReady, data } = controller.activePage();
        const dataEntry = options.pages[activeBase];
        let pageNode: unknown = null;
        if (state.page.mode === 'html' && typeof state.page.html === 'string' && state.page.route === activeBase) {
          pageNode = h('div', { class: 'kw-client-page-fragment', innerHTML: state.page.html });
        } else if (dataReady) {
          pageNode = vueFragment([
            dataEntry !== undefined
              ? dataEntry.view(data as never)
              : h('div', { class: 'kw-empty' }, [h('p', null, errorText(data))]),
            ...(options.hosts ?? []).map((Host) => h(Host as never)),
          ]);
        }
        let overlayNode: unknown = null;
        if (state.overlay !== null) {
          const entry: ClientOverlayEntry | undefined = options.overlays[state.overlay.kind];
          overlayNode = entry === undefined
            ? h('p', { class: 'kw-muted' }, `没有登记 ${state.overlay.kind} 浮层视图。`)
            : vueFragment([entry.view(state.overlay.data as never)]);
        }
        const iconNames = payload!.iconNames;
        const icon = (iconId: string, iconOptions?: { size?: string; className?: string }) =>
          vueShellIcon(iconNames[iconId] ?? iconId, iconOptions);
        const binding: ShellLayoutBinding = VUE_SHELL_BINDINGS[payload!.layout] ?? (VUE_SHELL_BINDINGS['console'] as ShellLayoutBinding);
        // 与 React 客户端同一口径：结构来自载荷，detail 与分区由本地按数据重算。
        const trackInsertions = dataEntry?.insertionsOf?.(data as never) ?? dataEntry?.insertions;
        const trackContents = dataEntry?.insertionContent?.(data as never);
        const tracks = dataReady && dataEntry !== undefined
          ? contentTracksModel(binding, dataEntry.layoutOf?.(data as never) ?? pageLayoutOf(dataEntry), {
              ...(trackInsertions === undefined ? {} : { insertions: trackInsertions }),
              ...(trackContents === undefined ? {} : { contents: trackContents }),
            })
          : undefined;
        const model = controller.buildModel(pageNode, overlayNode, icon, tracks);
        return binding.shell(model);
      };
    },
  });

  const app: VueApp<Element> = createApp(Root);
  app.mount(container);
  window.requestAnimationFrame(() => document.dispatchEvent(new CustomEvent('kw:app-mounted')));
}

/** 通用 Vue 应用壳入口：产品或控制台可注入自己的页面/浮层登记。 */
export function mountVueApp(options: VueClientRuntime): void {
  mountWithRuntime(options);
}

export function mountVueShellClient(options: VueClientRuntime = { pages: {}, overlays: {}, htmlFallback: true }): void {
  mountWithRuntime(options);
}
