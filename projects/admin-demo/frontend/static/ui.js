/* admin-demo 项目组合层：标准输入框渲染器（字段保留精确 id/name，兼容既有 $('login-user') 读取）
 * 与标准 Toast 挂载。class 与 A10 对齐：.input/.input__field、.toast。 */
import { Toast, h } from '/framework/a01/standard.mjs';
import { renderVNodeToString } from '/framework/a08/string.mjs';

/** 标准输入框：stdInput({ id, name, value, type, placeholder, autocomplete, disabled }) */
export function stdInput(opts = {}) {
  const field = h('input', {
    class: 'input__field',
    type: opts.type || 'text',
    ...(opts.id ? { id: opts.id } : {}),
    ...(opts.name ? { name: opts.name } : {}),
    value: opts.value !== undefined && opts.value !== null ? String(opts.value) : '',
    ...(opts.placeholder ? { placeholder: opts.placeholder } : {}),
    ...(opts.autocomplete ? { autocomplete: opts.autocomplete } : {}),
    ...(opts.disabled ? { disabled: true } : {}),
  });
  return renderVNodeToString(h('div', { class: 'input std-input', 'data-size': 'md' }, [field]));
}

/** 标准轻提示：showToast(message, tone='info')，自动挂载到固定容器并定时移除 */
export function showToast(message, tone = 'info') {
  let root = document.getElementById('toast-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'toast-root';
    root.className = 'std-toast-root';
    document.body.appendChild(root);
  }
  const wrap = document.createElement('div');
  wrap.innerHTML = renderVNodeToString(Toast({ tone, open: true, dismissible: true, id: `toast-${Date.now()}` }, message));
  const node = wrap.firstElementChild;
  if (!node) return;
  root.appendChild(node);
  const close = () => node.remove();
  node.querySelector('.toast__close')?.addEventListener('click', close);
  setTimeout(close, 3200);
}
