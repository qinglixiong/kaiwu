// A10 · 起手模板生成器（landing / workbench）
// 单一事实源：templates/index.json 登记模板；本模块只产出合规最小骨架（不写业务规则、不建端口）。
// 约定：C05 的 `启动.mjs new <id> [标题] --template landing|workbench` 接入本模块；
// 生成结果须通过 检查项目.mjs / 检查壳契约.mjs / 检查原生控件残留.mjs / 检查起手模板.mjs。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ID_RE = /^[a-z][a-z0-9-]{1,30}$/;

export function loadTemplateRegistry() {
  return JSON.parse(fs.readFileSync(path.join(HERE, 'index.json'), 'utf8'));
}

export function listTemplates() {
  return loadTemplateRegistry().templates;
}

function projectJson(id, title) {
  return JSON.stringify({
    id,
    title,
    description: `${title}：由 ${`${id}`} 起手模板生成`,
    defaultRoute: null,
  }, null, 2) + '\n';
}

function safeTitle(title) {
  // 防模板字面量破坏：标题进入源码字符串/HTML 前仅保留安全字符
  return String(title ?? '').replace(/[`'"\\<>\n\r]/g, '').trim() || '新项目';
}

/* ── landing：官网/落地页（standalone） ── */
function landingFiles(id, rawTitle) {
  const title = safeTitle(rawTitle);
  const route = `/${id}/business/site/home`;
  const project = JSON.parse(projectJson(id, title));
  project.runtime = 'standalone';
  project.entry = `/${id}/`;
  project.defaultRoute = route;
  project.systems = ['app-shell', 'host'];
  return {
    'project.json': JSON.stringify(project, null, 2) + '\n',
    'server.mjs': `// ${title} · 官网/落地页 standalone 服务（导出 handler，由 C05 宿主挂载在 /${id}/ 前缀）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.join(HERE, 'assets');
const leads = [];

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };

function send(res, code, type, body) {
  res.writeHead(code, { 'content-type': type, 'x-content-type-options': 'nosniff' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { if (raw.length < 16 * 1024) raw += c; });
    req.on('end', () => { try { resolve(JSON.parse(raw || '{}')); } catch { resolve(null); } });
  });
}

function serveAsset(res, pathname) {
  const name = pathname === '/' || pathname === '' ? 'index.html' : pathname.replace(/^\\/+/, '');
  if (!/^[a-zA-Z0-9._-]+$/.test(name)) return send(res, 400, 'text/plain; charset=utf-8', 'bad path');
  const file = path.join(ASSETS, name);
  if (!fs.existsSync(file)) return send(res, 404, 'text/plain; charset=utf-8', 'not found');
  return send(res, 200, MIME[path.extname(name)] || 'application/octet-stream', fs.readFileSync(file));
}

export async function handler(req, res, ctx = {}) {
  const url = new URL(req.url, 'http://localhost');
  const pathname = ctx.pathname || url.pathname;
  if (pathname === '/api/lead' && req.method === 'POST') {
    const body = await readBody(req);
    const name = String(body?.name ?? '').trim();
    const contact = String(body?.contact ?? '').trim();
    const message = String(body?.message ?? '').trim().slice(0, 500);
    if (!name || !contact) return send(res, 400, 'application/json; charset=utf-8', JSON.stringify({ error: '请填写姓名与联系方式' }));
    leads.push({ name, contact, message, at: new Date().toISOString() });
    return send(res, 201, 'application/json; charset=utf-8', JSON.stringify({ ok: true, total: leads.length }));
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'text/plain; charset=utf-8', 'method not allowed');
  return serveAsset(res, pathname);
}

export default { handler };
`,
    'assets/index.html': `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <a class="skip-link" href="#main">跳到主内容</a>
  <header class="site-header">
    <span class="brand">${title}</span>
    <nav aria-label="主导航">
      <a href="#features">产品特性</a>
      <a href="#contact">联系我们</a>
    </nav>
  </header>
  <main id="main">
    <section class="hero" aria-labelledby="hero-title">
      <h1 id="hero-title">${title}</h1>
      <p>用一个页面讲清价值主张：为谁解决什么问题、凭什么做得更好。</p>
      <a class="cta" href="#contact">预约演示</a>
    </section>
    <section id="features" class="features" aria-labelledby="features-title">
      <h2 id="features-title">核心能力</h2>
      <ul>
        <li><h3>快速上线</h3><p>结构清晰、语义化、移动端可用。</p></li>
        <li><h3>可扩展</h3><p>产品区块可复用到更多页面与活动。</p></li>
        <li><h3>可度量</h3><p>线索表单直连接口，便于后续接入 CRM。</p></li>
      </ul>
    </section>
    <section id="contact" class="contact" aria-labelledby="contact-title">
      <h2 id="contact-title">留下联系方式</h2>
      <form id="lead-form" novalidate>
        <label for="lead-name">姓名</label>
        <input id="lead-name" name="name" type="text" autocomplete="name" required>
        <label for="lead-contact">手机或邮箱</label>
        <input id="lead-contact" name="contact" type="text" autocomplete="email" required>
        <label for="lead-message">需求说明</label>
        <input id="lead-message" name="message" type="text">
        <button type="submit">提交</button>
        <p id="lead-status" role="status" aria-live="polite"></p>
      </form>
    </section>
  </main>
  <footer class="site-footer"><p>© ${title}</p></footer>
  <script src="app.js" defer></script>
</body>
</html>
`,
    'assets/style.css': `:root { color-scheme: light; }
* { box-sizing: border-box; }
body { margin: 0; font: 16px/1.6 system-ui, -apple-system, "PingFang SC", sans-serif; color: #1f2329; background: #ffffff; }
.skip-link { position: absolute; left: -999px; top: 0; padding: 8px 12px; background: #f5f7fa; }
.skip-link:focus { left: 8px; z-index: 10; }
.site-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 16px 24px; border-bottom: 1px solid #e5e8ee; }
.brand { font-weight: 700; }
nav a { margin-left: 16px; color: #5c6675; text-decoration: none; }
nav a:hover { color: #175fd3; }
main { max-width: 960px; margin: 0 auto; padding: 0 24px; }
.hero { padding: 72px 0 48px; }
.hero h1 { font-size: clamp(28px, 5vw, 44px); margin: 0 0 12px; }
.cta { display: inline-block; margin-top: 16px; padding: 10px 20px; border-radius: 6px; background: #175fd3; color: #fff; text-decoration: none; }
.features ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; padding: 0; list-style: none; }
.features li { padding: 16px; border-radius: 8px; background: #f5f7fa; }
.contact { padding: 40px 0 64px; }
form { display: grid; gap: 8px; max-width: 480px; }
input { padding: 8px 10px; border: 1px solid #c9cfda; border-radius: 6px; font: inherit; }
button { padding: 10px 18px; border: 0; border-radius: 6px; background: #175fd3; color: #fff; font: inherit; cursor: pointer; }
.site-footer { padding: 24px; text-align: center; color: #5c6675; border-top: 1px solid #e5e8ee; }
`,
    'assets/app.js': `(() => {
  const form = document.getElementById('lead-form');
  const status = document.getElementById('lead-status');
  if (!form || !status) return;
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    status.textContent = '提交中…';
    try {
      const res = await fetch('api/lead', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
      const body = await res.json();
      if (!res.ok) { status.textContent = body.error || '提交失败，请稍后重试'; return; }
      status.textContent = '已收到，我们会尽快联系您。';
      form.reset();
    } catch { status.textContent = '网络异常，请稍后重试'; }
  });
})();
`,
    'modules/business/site/module.json': JSON.stringify({ id: 'site', title: '官网', icon: 'globe', order: 10 }, null, 2) + '\n',
    'modules/business/site/pages/home/page.json': JSON.stringify({ title: '首页', order: 10, icon: 'home' }, null, 2) + '\n',
    'modules/business/site/pages/home/view.mjs': `import { h, createPageModel } from '#a01';

export default function view(ctx) {
  return createPageModel({
    id: ctx?.page?.id ?? 'home',
    title: '${title}',
    description: '官网/落地页首屏与线索入口（静态 assets 由 server.mjs handler 提供）。',
    requiredSlots: ['main'],
    content: h('section', { class: 'app-page' }, [
      h('h2', {}, ['${title}']),
      h('p', {}, ['页面直出见 server.mjs 挂载的 assets/index.html；此处为宿主页面模型锚点。']),
    ]),
  });
}
`,
    [`tests/${id}.test.mjs`]: `import test from 'node:test';
import assert from 'node:assert/strict';
import view from '${'../modules/business/site/pages/home/view.mjs'}';

test('${title}：首页页面模型合法', () => {
  const model = view({ page: { id: 'home', icon: 'home' } });
  assert.equal(model.title, '${title}');
  assert.deepEqual(model.requiredSlots, ['main']);
  assert.ok(model.content, '页面模型必须含 content');
});
`,
  };
}

/* ── workbench：后台工作台（host，console 壳） ── */
function workbenchFiles(id, rawTitle) {
  const title = safeTitle(rawTitle);
  const route = `/${id}/business/workbench/overview`;
  const project = JSON.parse(projectJson(id, title));
  project.defaultRoute = route;
  project.runtime = 'host';
  project.shell = 'console';
  project.appearance = 'standard';
  project.systems = ['app-shell', 'host'];
  return {
    'project.json': JSON.stringify(project, null, 2) + '\n',
    'server.mjs': `// ${title} · 业务动作（只认 ctx.db 端口与 ctx.require 权限声明）
export default {
  seed: { items: [{ name: '示例任务', status: 'open' }] },
  actions: {
    'workbench.list': {
      require: ['view', 'workbench'],
      run({ ctx }) {
        ctx.require('view', 'workbench');
        return { rows: ctx.db.list('items') };
      },
    },
    'workbench.save': {
      require: ['write', 'workbench'],
      run({ ctx, input }) {
        ctx.require('write', 'workbench');
        const name = String(input?.name ?? '').trim();
        if (!name) throw new Error('任务名称必填');
        return { row: ctx.db.save('items', { name, status: 'open' }) };
      },
    },
  },
};
`,
    'modules/business/workbench/module.json': JSON.stringify({ id: 'workbench', title: '工作台', icon: 'grid', order: 10 }, null, 2) + '\n',
    'modules/business/workbench/pages/overview/page.json': JSON.stringify({ title: '概览', order: 10, icon: 'grid' }, null, 2) + '\n',
    'modules/business/workbench/pages/overview/view.mjs': `import { h, createPageModel } from '#a01';

export default function view(ctx) {
  const rows = ctx?.db?.list ? ctx.db.list('items') : [];
  return createPageModel({
    id: ctx?.page?.id ?? 'overview',
    title: '${title} · 概览',
    description: '后台工作台起手页：数据经 ctx.db 端口读取。',
    ...(ctx?.page?.icon ? { icon: ctx.page.icon } : {}),
    requiredSlots: ['main'],
    content: h('div', { class: 'app-page' }, [
      h('h2', {}, ['${title} · 概览']),
      h('p', {}, [rows.length ? \`当前任务数：\${rows.length}\` : '暂无任务，去列表页新建第一条。']),
      h('a', { href: '/${id}/business/workbench/items' }, ['进入任务列表']),
    ]),
  });
}
`,
    'modules/business/workbench/pages/items/page.json': JSON.stringify({ title: '任务列表', order: 20, icon: 'list' }, null, 2) + '\n',
    'modules/business/workbench/pages/items/view.mjs': `import { h, createPageModel } from '#a01';

export default function view(ctx) {
  const rows = ctx?.db?.list ? ctx.db.list('items') : [];
  const list = rows.length
    ? h('ul', { class: 'app-list' }, rows.map((r, i) => h('li', {}, [\`\${i + 1}. \${String(r.name ?? '')}\`])))
    : h('p', {}, ['暂无任务']);
  return createPageModel({
    id: ctx?.page?.id ?? 'items',
    title: '${title} · 任务列表',
    description: '列表页起手示例：语义列表 + 空态。',
    ...(ctx?.page?.icon ? { icon: ctx.page.icon } : {}),
    requiredSlots: ['main'],
    content: h('div', { class: 'app-page' }, [
      h('h2', {}, ['任务列表']),
      list,
      h('a', { href: '/${id}/business/workbench/overview' }, ['返回概览']),
    ]),
  });
}
`,
    [`tests/${id}.test.mjs`]: `import test from 'node:test';
import assert from 'node:assert/strict';
import overview from '${'../modules/business/workbench/pages/overview/view.mjs'}';
import items from '${'../modules/business/workbench/pages/items/view.mjs'}';

test('${title}：概览与列表页面模型合法', () => {
  const db = { list: () => [{ name: '示例任务' }] };
  const a = overview({ page: { id: 'overview', icon: 'grid' }, db });
  assert.equal(a.title, '${title} · 概览');
  assert.deepEqual(a.requiredSlots, ['main']);
  assert.ok(a.content);
  const b = items({ page: { id: 'items', icon: 'list' }, db });
  assert.deepEqual(b.requiredSlots, ['main']);
  assert.ok(b.content);
});
`,
  };
}

const BUILDERS = { landing: landingFiles, workbench: workbenchFiles };

export function scaffoldProjectFromTemplate({ rootDir, id, title, template }) {
  const reg = loadTemplateRegistry().templates;
  const tpl = reg.find((t) => t.id === template);
  if (!tpl) throw new Error(`未知模板：${String(template)}（可选：${reg.map((t) => t.id).join(' / ')}）`);
  if (!ID_RE.test(String(id ?? ''))) throw new Error(`项目 id 不合规：${String(id)}（小写英文、数字、连字符，2-31 位）`);
  const dir = path.join(rootDir, 'projects', id);
  if (fs.existsSync(dir)) throw new Error(`项目已存在：projects/${id}`);
  const files = BUILDERS[tpl.id](id, title || tpl.title);
  fs.mkdirSync(dir, { recursive: true });
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  return { id, template: tpl.id, dir, files: Object.keys(files).sort() };
}
