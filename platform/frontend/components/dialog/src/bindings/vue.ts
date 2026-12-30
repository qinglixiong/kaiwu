/**
 * dialog 的 Vue 宿主薄绑定：结构仍由 Dialog() 唯一产出；接管受控/非受控 open、Esc/遮罩关闭与焦点归还。
 */
import { Dialog } from '../component.ts';
import type { DialogProps } from '../component.ts';
import { toVue, type VueApi } from '#kaiwu/view-bindings';

export interface VueDialogApi {
  h(tag: unknown, props: Record<string, unknown>, children?: unknown): unknown;
  defineComponent?(options: Record<string, unknown>): unknown;
  shallowRef?(value: unknown): { value: unknown };
  onUnmounted?(fn: () => void): void;
  useId?(): string;
}

export type VueDialogProps = Omit<DialogProps, 'footer'> & { children?: unknown; footer?: unknown; defaultOpen?: boolean };

const FOCUS_SELECTOR = '[data-dialog-focus], [autofocus], button, input, select, textarea, [href]';

export function toVueDialogNode(Vue: VueDialogApi, node: unknown): unknown {
  return toVue(Vue as VueApi, node);
}

export function createVueDialogBinding(Vue: VueDialogApi): unknown {
  if (!Vue || typeof Vue.h !== 'function') throw new TypeError('createVueDialogBinding 需要注入 Vue.h');
  if (typeof Vue.defineComponent !== 'function') throw new TypeError('createVueDialogBinding 需要 Vue.defineComponent');
  return Vue.defineComponent({
    name: 'KaiwuDialog',
    inheritAttrs: false,
    setup(props: Record<string, unknown>, ctx?: { attrs?: Record<string, unknown> }) {
      const first = { ...(ctx?.attrs ?? {}), ...props } as VueDialogProps;
      const controlled0 = first.open !== undefined;
      const innerOpen = Vue.shallowRef ? Vue.shallowRef(first.open === undefined ? (first.defaultOpen ?? true) : Boolean(first.open)) : { value: true };
      const generatedId = Vue.useId?.();
      const onDocOpen = (event: Event): void => {
        const id = currentId();
        const detail = (event as CustomEvent<{ id?: string }>).detail ?? {};
        if (!isControlled() && id && detail.id === id) { innerOpen.value = true; }
      };
      const onDocClose = (event: Event): void => {
        const id = currentId();
        const detail = (event as CustomEvent<{ id?: string; reason?: string }>).detail ?? {};
        if (id && detail.id === id) close({ reason: detail.reason ?? 'action' });
      };
      const currentProps = (): VueDialogProps => ({ ...(ctx?.attrs ?? {}), ...props } as VueDialogProps);
      const isControlled = (): boolean => currentProps().open !== undefined;
      const currentId = (): string | undefined => {
        const p = currentProps();
        return typeof p.id === 'string' && p.id ? p.id : generatedId;
      };
      const close = (info?: { reason?: string }): void => {
        const p = currentProps();
        if (!isControlled()) innerOpen.value = false;
        (p.onClose as ((i?: { reason?: string }) => void) | undefined)?.(info);
        (p.onOpenChange as ((o: boolean) => void) | undefined)?.(false);
      };
      if (typeof document !== 'undefined') {
        document.addEventListener('kw:dialog-open', onDocOpen);
        document.addEventListener('kw:dialog-close', onDocClose);
        Vue.onUnmounted?.(() => {
          document.removeEventListener('kw:dialog-open', onDocOpen);
          document.removeEventListener('kw:dialog-close', onDocClose);
        });
      }
      let prevFocus: HTMLElement | null = null;
      void controlled0;
      return () => {
        const p = currentProps();
        const { children, footer, onClose: _oc, onOpenChange: _ooc, defaultOpen: _do, ...rest } = p;
        void _oc; void _ooc; void _do;
        const id = currentId();
        const open = isControlled() ? Boolean(p.open) : Boolean(innerOpen.value);
        if (typeof document !== 'undefined') {
          if (open) {
            const root = id ? document.getElementById(id) : document.querySelector('.dialog[data-state="open"]');
            const target = root?.querySelector(FOCUS_SELECTOR) as HTMLElement | null;
            if (target && document.activeElement !== target) { prevFocus = document.activeElement as HTMLElement | null; target.focus(); }
          } else if (prevFocus) {
            if (typeof prevFocus.focus === 'function' && document.contains(prevFocus)) prevFocus.focus();
            prevFocus = null;
          }
        }
        const vnode = Dialog({ ...rest, open, ...(id ? { id } : {}), onClose: (info?: { reason?: string }) => close(info), ...(footer === undefined ? {} : { footer }) } as DialogProps, children);
        const rec = vnode as unknown as Record<string, unknown>;
        const orig = (rec['props'] ?? {}) as Record<string, unknown>;
        return toVueDialogNode(Vue, {
          ...rec,
          props: {
            ...orig,
            onKeydown: (event: { key?: string; preventDefault?: () => void }) => {
              if (event.key === 'Escape' && p.dismissible !== false) { event.preventDefault?.(); close({ reason: 'escape' }); }
            },
            onClick: (event: { target?: { classList?: { contains(name: string): boolean } } }) => {
              if (p.dismissible !== false && event?.target?.classList?.contains('dialog__overlay')) close({ reason: 'overlay' });
            },
          },
        });
      };
    },
  });
}
