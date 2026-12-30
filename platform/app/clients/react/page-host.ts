/**
 * 页面宿主组件：页面标记里的通用交互（轻提示、悬浮提示、复制、表单提交与确认）。
 *
 * 页面标记由数据化视图产出，组件只接行为、自己持有节点：
 * - 轻提示：`kw:toast` 事件进入单条提示区，6 秒自动消失，悬停/聚焦暂停；
 * - 悬浮提示：`[data-tip]` 悬停/聚焦在视口内定位；复制：`[data-copy-prompt]`；
 * - 表单：`form[data-kw-post]` 走 fetch，需要确认时向对应 Dialog 发 `kw:dialog-open`；
 * - 浮层与确认对话框分别由外壳模型与 Dialog 组件持有，本组件不再直接改它们的 DOM。
 */
import * as React from 'react';
import { createPortal } from 'react-dom';

interface TipState {
  text: string;
  left: number;
  top: number;
}

const MESSAGE_DURATION = 6000;

export function PageHost(): React.ReactElement | null {
  const [toast, setToast] = React.useState<string | null>(null);
  const [tip, setTip] = React.useState<TipState | null>(null);
  const timerRef = React.useRef<number | null>(null);
  const pendingFormRef = React.useRef<HTMLFormElement | null>(null);

  const stopTimer = React.useCallback((): void => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const startTimer = React.useCallback((): void => {
    stopTimer();
    timerRef.current = window.setTimeout(() => { setToast(null); }, MESSAGE_DURATION);
  }, [stopTimer]);

  React.useEffect(() => {
    const onToast = (event: Event): void => {
      const html = (event as CustomEvent<{ html?: string; text?: string }>).detail?.html
        ?? (event as CustomEvent<{ html?: string; text?: string }>).detail?.text
        ?? '';
      if (html === '') return;
      setToast(html);
      startTimer();
    };
    document.addEventListener('kw:toast', onToast);
    return () => {
      document.removeEventListener('kw:toast', onToast);
      stopTimer();
    };
  }, [startTimer, stopTimer]);

  // 悬浮提示与复制：页面标记声明的能力，事件在文档层接，节点由本组件渲染。
  React.useEffect(() => {
    const showTip = (target: Element): void => {
      const text = target.getAttribute('data-tip') ?? '';
      if (text === '') return;
      const rect = target.getBoundingClientRect();
      // 先按目标中心估算宽度上限，渲染后再由 CSS 的 translate 收口，避免量测二段跳。
      const host = target.closest('.kw-center');
      const bounds = host === null ? { left: 0, right: window.innerWidth, top: 0, bottom: window.innerHeight } : host.getBoundingClientRect();
      const left = Math.max(bounds.left + 8, Math.min(rect.left + rect.width / 2 - 120, bounds.right - 248));
      let top = rect.bottom + 8;
      if (top + 60 > bounds.bottom - 8) top = Math.max(bounds.top + 8, rect.top - 68);
      setTip({ text, left, top });
    };
    const hideTip = (): void => setTip(null);
    const onOver = (event: Event): void => {
      const target = event.target instanceof Element ? event.target.closest('[data-tip]') : null;
      if (target !== null) showTip(target);
    };
    const onOut = (event: Event): void => {
      const target = event.target instanceof Element ? event.target.closest('[data-tip]') : null;
      if (target !== null) hideTip();
    };
    const onFocusIn = onOver;
    const onFocusOut = onOut;
    document.addEventListener('mouseover', onOver);
    document.addEventListener('mouseout', onOut);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    window.addEventListener('scroll', hideTip, true);
    return () => {
      document.removeEventListener('mouseover', onOver);
      document.removeEventListener('mouseout', onOut);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      window.removeEventListener('scroll', hideTip, true);
    };
  }, []);

  React.useEffect(() => {
    const onClick = (event: Event): void => {
      const target = event.target instanceof Element ? event.target : null;
      if (target === null) return;
      const copy = target.closest('[data-copy-prompt]');
      if (copy === null) return;
      const text = copy.getAttribute('data-copy-prompt') ?? '';
      if (text !== '' && navigator.clipboard !== undefined) void navigator.clipboard.writeText(text).catch(() => {});
      const previous = copy.textContent ?? '';
      copy.textContent = '已复制';
      window.setTimeout(() => { copy.textContent = previous; }, 1200);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  // 确认对话框只负责显隐；确认按钮把结果还给发起提交的表单。
  React.useEffect(() => {
    const onConfirm = (event: Event): void => {
      const target = event.target instanceof Element ? event.target : null;
      if (target === null || target.closest('[data-kw-dialog-confirm]') === null) return;
      const dialogId = target.closest('[role="dialog"]')?.id ?? '';
      if (dialogId !== '') document.dispatchEvent(new CustomEvent('kw:dialog-close', { detail: { id: dialogId, reason: 'confirm' } }));
      const form = pendingFormRef.current;
      pendingFormRef.current = null;
      if (form === null) return;
      form.dataset['kwConfirmed'] = '1';
      submitForm(form);
    };
    document.addEventListener('click', onConfirm);
    return () => document.removeEventListener('click', onConfirm);
  });

  const submitForm = (form: HTMLFormElement): void => {
    const errorEl = form.querySelector('.kw-form-error');
    if (errorEl !== null) errorEl.textContent = '';
    const body = new URLSearchParams();
    for (const [key, value] of new FormData(form).entries()) body.append(key, String(value));
    const action = form.getAttribute('action') ?? window.location.pathname;
    void fetch(action, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    }).then(async (response) => {
      const data = await response.json() as { toast?: string; error?: string; route?: string; ok?: boolean };
      if (data.toast !== undefined) {
        setToast(data.toast);
        startTimer();
      }
      if (!response.ok || data.error !== undefined || data.ok === false) throw new Error(data.error ?? '操作失败');
      if (data.route !== undefined) {
        document.dispatchEvent(new CustomEvent('kw:navigate', { detail: { spec: data.route } }));
      }
    }).catch((error: unknown) => {
      if (errorEl !== null) errorEl.textContent = String((error as Error).message ?? error);
    });
  };

  React.useEffect(() => {
    const onSubmit = (event: Event): void => {
      const form = event.target instanceof HTMLFormElement ? event.target : null;
      if (form === null || !form.hasAttribute('data-kw-post')) return;
      event.preventDefault();
      event.stopPropagation();
      const confirmId = form.getAttribute('data-kw-confirm');
      if (confirmId !== null && form.dataset['kwConfirmed'] !== '1') {
        pendingFormRef.current = form;
        document.dispatchEvent(new CustomEvent('kw:dialog-open', { detail: { id: confirmId } }));
        return;
      }
      delete form.dataset['kwConfirmed'];
      submitForm(form);
    };
    document.addEventListener('submit', onSubmit);
    return () => document.removeEventListener('submit', onSubmit);
  });

  const toastNode = toast === null ? null : React.createElement('div', {
    className: 'kw-toast-region', id: 'kw-toast-region',
    onMouseEnter: stopTimer, onMouseLeave: startTimer, onFocusCapture: stopTimer, onBlurCapture: startTimer,
    dangerouslySetInnerHTML: { __html: toast },
  });
  const tipNode = tip === null ? null : React.createElement('div', {
    className: 'aw-tooltip', role: 'tooltip', style: { left: `${tip.left}px`, top: `${tip.top}px` },
  }, tip.text);
  if (toastNode === null && tipNode === null) return null;
  return createPortal(React.createElement(React.Fragment, null, toastNode, tipNode), document.body) as unknown as React.ReactElement;
}
