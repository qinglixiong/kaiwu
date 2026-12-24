// 示例页的薄交互层：只负责收集表单与调用六动作 API，规则/权限/校验全部在服务端内核。
const API = './api/products';
// 演示用身份头；正式接入请改为登录会话（cookie/Authorization），不要把角色权限放进前端。
const DEMO_HEADERS = { 'content-type': 'application/json', 'x-user-id': 'admin' };

async function call(action, body = {}) {
  const res = await fetch(`${API}/${action}`, { method: 'POST', headers: DEMO_HEADERS, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const fields = data.fields ? Object.entries(data.fields).map(([k, v]) => `${k}: ${v}`).join('；') : '';
    throw new Error(fields || data.error || `请求失败（${res.status}）`);
  }
  return data;
}

/* ── 标准 Toast / Dialog（经典脚本内联实现，class 与 A10 对齐；替代 window.alert / window.confirm）── */
(function installStdUi() {
  if (document.getElementById('std-ui-style')) return;
  const style = document.createElement('style');
  style.id = 'std-ui-style';
  style.textContent = [
    '#std-toast-root{position:fixed;top:20px;right:20px;z-index:400;display:flex;flex-direction:column;gap:10px;pointer-events:none}',
    '#std-toast-root .toast{pointer-events:auto;min-width:240px;max-width:360px;padding:10px 14px;border-radius:8px;font-size:14px;line-height:1.5;color:#fff;background:#1f2937;box-shadow:0 8px 24px rgba(0,0,0,.18);opacity:1;transition:opacity .2s}',
    '#std-toast-root .toast--danger{background:#dc2626}',
    '#std-toast-root .toast--info{background:#1f2937}',
    '.std-modal-host{position:fixed;inset:0;z-index:300;display:grid;place-items:center;padding:20px;background:rgba(15,23,42,.45);backdrop-filter:blur(3px)}',
    '.std-modal-host .dialog{width:min(420px,100%);background:#fff;border-radius:12px;box-shadow:0 20px 50px rgba(0,0,0,.25);overflow:hidden}',
    '.std-modal-host .dialog__header{padding:16px 20px 0}',
    '.std-modal-host .dialog__title{margin:0;font-size:16px;font-weight:600;color:#111827}',
    '.std-modal-host .dialog__body{padding:12px 20px 4px;font-size:14px;line-height:1.6;color:#374151}',
    '.std-modal-host .dialog__footer{display:flex;justify-content:flex-end;gap:10px;padding:16px 20px 20px}',
    '.std-modal-host .std-btn{appearance:none;border:1px solid #d1d5db;background:#fff;color:#374151;padding:8px 16px;border-radius:8px;font-size:14px;cursor:pointer}',
    '.std-modal-host .std-btn:hover{border-color:#9ca3af}',
    '.std-modal-host .std-btn--danger{background:#dc2626;border-color:#dc2626;color:#fff}',
    '.std-modal-host .std-btn--danger:hover{background:#b91c1c}',
  ].join('\n');
  document.head.appendChild(style);
})();

function showToast(message, tone) {
  let root = document.getElementById('std-toast-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'std-toast-root';
    document.body.appendChild(root);
  }
  const node = document.createElement('div');
  node.className = `toast toast--${tone === 'danger' ? 'danger' : 'info'}`;
  node.setAttribute('role', tone === 'danger' ? 'alert' : 'status');
  node.textContent = String(message || '');
  root.appendChild(node);
  setTimeout(() => { node.style.opacity = '0'; setTimeout(() => node.remove(), 220); }, 3200);
}

function confirmDialog(message) {
  return new Promise((resolve) => {
    const host = document.createElement('div');
    host.className = 'std-modal-host';
    const dialog = document.createElement('div');
    dialog.className = 'dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', '确认操作');
    dialog.innerHTML =
      '<div class="dialog__header"><h2 class="dialog__title">确认操作</h2></div>' +
      '<div class="dialog__body"></div>' +
      '<div class="dialog__footer">' +
        '<button type="button" class="std-btn" data-cancel>取消</button>' +
        '<button type="button" class="std-btn std-btn--danger" data-ok>确认删除</button>' +
      '</div>';
    dialog.querySelector('.dialog__body').textContent = String(message || '');
    host.appendChild(dialog);
    document.body.appendChild(host);
    const close = (value) => { host.remove(); resolve(value); };
    dialog.querySelector('[data-cancel]').addEventListener('click', () => close(false));
    dialog.querySelector('[data-ok]').addEventListener('click', () => close(true));
    host.addEventListener('click', (e) => { if (e.target === host) close(false); });
    const onKey = (e) => { if (e.key === 'Escape') { close(false); document.removeEventListener('keydown', onKey); } };
    document.addEventListener('keydown', onKey);
    dialog.querySelector('[data-ok]').focus();
  });
}

const form = document.querySelector('form.crud-form');
const title = form.querySelector('h3');

function setMode(record) {
  form.dataset.mode = record ? 'edit' : 'add';
  form.dataset.id = record?.id ?? '';
  form.dataset.version = record?.version ?? '';
  title.textContent = record ? `编辑${record.name ?? '记录'}` : '新增商品';
}

function collect() {
  const values = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') values[el.name] = el.checked;
    else if (el.type === 'number') { if (el.value !== '') values[el.name] = Number(el.value); }
    else values[el.name] = el.value;
  }
  return values;
}

function fill(record) {
  for (const el of form.elements) {
    if (!el.name) continue;
    const value = record[el.name];
    if (el.type === 'checkbox') el.checked = value === true;
    else if (value === null || value === undefined) el.value = '';
    else if (typeof value === 'object') el.value = JSON.stringify(value);
    else el.value = value;
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    if (form.dataset.mode === 'edit') {
      await call('update', { id: form.dataset.id, values: collect(), version: Number(form.dataset.version) });
    } else {
      await call('add', collect());
    }
    location.reload();
  } catch (error) {
    showToast(error.message, 'danger');
  }
});

document.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  try {
    if (action === 'create' || action === 'cancel') {
      form.reset();
      setMode(null);
      if (action === 'create') form.scrollIntoView({ behavior: 'smooth' });
    } else if (action === 'edit') {
      const record = await call('info', { id });
      form.reset();
      fill(record);
      setMode(record);
      form.scrollIntoView({ behavior: 'smooth' });
    } else if (action === 'delete') {
      if (!(await confirmDialog('确认删除该商品？'))) return;
      const record = await call('info', { id });
      await call('remove', { id, version: record.version });
      location.reload();
    }
  } catch (error) {
    showToast(error.message, 'danger');
  }
});