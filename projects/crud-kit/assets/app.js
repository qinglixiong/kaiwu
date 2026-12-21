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
    alert(error.message);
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
      if (!confirm('确认删除该商品？')) return;
      const record = await call('info', { id });
      await call('remove', { id, version: record.version });
      location.reload();
    }
  } catch (error) {
    alert(error.message);
  }
});