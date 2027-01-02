/**
 * 抽屉的可访问性行为：框架无关，React / Vue / 原生三种宿主共用同一份实现。
 *
 * 为什么单独拿出来：SSR 首屏用复选框承载开合（免运行状态、可静态导出），但复选框只能表达
 * 「开着还是关着」，表达不了「按 Esc 关掉、关掉后焦点回到入口、开着时 Tab 不跑到遮罩后面」。
 * 这些是真产品必须有的，所以做成一个可挂可卸的控制器，由宿主在接管后挂上——
 * 而不是在每个外壳里各写一遍，也不是给预览单独写一份（那样预览和运行时就会开始分叉）。
 *
 * 契约：
 * - 开着时 `aria-expanded="true"`、抽屉不带 `inert`、焦点在抽屉内、`Tab` 在抽屉内循环、页面不滚；
 * - Esc 关闭，焦点回到入口按钮；
 * - 关着时抽屉 `inert` + `aria-hidden="true"`，`aria-expanded="false"`。
 */

export interface DrawerA11yOptions {
  /** 抽屉元素（`.kw-pt-drawer`）。 */
  readonly drawer: HTMLElement;
  /** 打开入口（按钮或标签）。 */
  readonly toggle: HTMLElement;
  /** 当前是否打开；由宿主状态决定，控制器只读。 */
  readonly isOpen: () => boolean;
  /** 请求设置开合；宿主负责真正改状态并重渲染。 */
  readonly setOpen: (open: boolean) => void;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusablesIn(root: HTMLElement): readonly HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((node) => node.offsetParent !== null || node === document.activeElement);
}

export interface DrawerA11yHandle {
  /** 宿主状态变化后调一次，把属性、焦点与滚动锁同步到当前状态。 */
  readonly sync: (open: boolean) => void;
  /** 卸载：摘监听、还原滚动锁、清掉自己加的属性。宿主卸载前必须调用，避免监听器叠加。 */
  readonly detach: () => void;
}

/** 挂上行为，返回 `{ sync, detach }`。 */
export function attachDrawerA11y(options: DrawerA11yOptions): DrawerA11yHandle {
  const { drawer, toggle, isOpen, setOpen } = options;
  let restoreOverflow: string | null = null;

  const sync = (open: boolean): void => {
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      drawer.removeAttribute('inert');
      drawer.removeAttribute('aria-hidden');
      if (restoreOverflow === null) {
        restoreOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
      }
      const first = focusablesIn(drawer)[0] ?? drawer;
      first.focus({ preventScroll: true });
    } else {
      drawer.setAttribute('inert', '');
      drawer.setAttribute('aria-hidden', 'true');
      if (restoreOverflow !== null) {
        document.body.style.overflow = restoreOverflow;
        restoreOverflow = null;
      }
    }
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!isOpen()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      toggle.focus({ preventScroll: true });
      return;
    }
    if (event.key !== 'Tab') return;
    const items = focusablesIn(drawer);
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const first = items[0] as HTMLElement;
    const last = items[items.length - 1] as HTMLElement;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !drawer.contains(active))) {
      event.preventDefault();
      last.focus({ preventScroll: true });
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus({ preventScroll: true });
    }
  };

  document.addEventListener('keydown', onKeyDown);
  sync(isOpen());

  return {
    sync,
    detach: () => {
      document.removeEventListener('keydown', onKeyDown);
      if (restoreOverflow !== null) {
        document.body.style.overflow = restoreOverflow;
        restoreOverflow = null;
      }
      drawer.removeAttribute('inert');
      drawer.removeAttribute('aria-hidden');
      toggle.removeAttribute('aria-expanded');
    },
  };
}
