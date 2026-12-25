// VNode → HTML 字符串序列化测试：覆盖属性转义、布尔属性、空元素、样式对象、片段/门户、原始文本与事件拦截。
import test from 'node:test';
import assert from 'node:assert/strict';
import { h, fragment, portal, cls, renderToHtml, escapeHtml, assertSafeUrl, SERIALIZE_PROTOCOL } from '#a01';

test('协议标识：01-html-serialize-v1，且 escapeHtml 与渲染结果口径一致', () => {
  assert.equal(SERIALIZE_PROTOCOL, '01-html-serialize-v1');
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
});

test('基础元素：文本子节点转义、嵌套结构、空元素不闭合', () => {
  const html = renderToHtml(h('div', { class: 'card' }, [
    h('h2', {}, '标题 <b>'),
    h('p', {}, ['正文 & 说明']),
    h('img', { src: '/a.png', alt: '图' }),
  ]));
  assert.equal(html, '<div class="card"><h2>标题 &lt;b&gt;</h2><p>正文 &amp; 说明</p><img src="/a.png" alt="图"></div>');
});

test('属性口径：布尔、false/null 跳过、数组空格拼接、className 归一为 class', () => {
  const html = renderToHtml(h('button', {
    type: 'button', disabled: true, hidden: false, 'data-id': null,
    className: cls('hs-button', 'primary'), tabindex: 0,
  }, '确定'));
  assert.equal(html, '<button type="button" disabled class="hs-button primary" tabindex="0">确定</button>');
});

test('样式对象：camelCase 转 kebab-case，跳过空值，字符串原样保留', () => {
  assert.equal(renderToHtml(h('div', { style: { width: '40%', backgroundColor: 'red', color: null } })), '<div style="width:40%;background-color:red"></div>');
  assert.equal(renderToHtml(h('div', { style: 'display:none' })), '<div style="display:none"></div>');
});

test('片段与门户：静态产物展开为子节点拼接，不保留占位符', () => {
  assert.equal(renderToHtml(fragment([h('span', {}, 'a'), 'b'])), '<span>a</span>b');
  assert.equal(renderToHtml(portal(h('div', { class: 'toast' }, '已保存'))), '<div class="toast">已保存</div>');
});

test('原始文本可信边界：script/style 需显式 allowRawText，其余一律转义，事件属性直接报错', () => {
  assert.throws(() => renderToHtml(h('style', {}, 'a > b { color: red }')), /拒绝 <style> 原始文本/);
  assert.throws(() => renderToHtml(h('script', {}, 'alert(1)')), /拒绝 <script> 原始文本/);
  assert.equal(renderToHtml(h('style', {}, 'a > b { color: red }'), { allowRawText: true }), '<style>a > b { color: red }</style>');
  assert.equal(renderToHtml(h('script', {}, 'const trusted = 1;'), { allowRawText: true }), '<script>const trusted = 1;</script>');
  assert.equal(renderToHtml(h('span', { title: '"><script>' }, '<img src=x onerror=alert(1)>')),
    '<span title="&quot;&gt;&lt;script&gt;">&lt;img src=x onerror=alert(1)&gt;</span>');
  assert.throws(() => renderToHtml(h('button', { onClick: () => {} }, 'x')), /不支持事件属性 onClick/);
  assert.throws(() => renderToHtml(h('input', { value: 'x' }, 'child')), /空元素 <input> 不得带子节点/);
});

test('属性名与 URL 安全：拒绝非法属性名与可执行协议（含空白混淆）', () => {
  assert.throws(() => renderToHtml(h('div', { 'x"onerror': '1' })), /非法属性名/);
  assert.throws(() => renderToHtml(h('div', { 'a=b': '1' })), /非法属性名/);
  assert.throws(() => renderToHtml(h('a', { href: 'javascript:alert(1)' }, 'x')), /危险 URL/);
  assert.throws(() => renderToHtml(h('a', { href: 'java\nscript:alert(1)' }, 'x')), /危险 URL/);
  assert.throws(() => renderToHtml(h('form', { action: 'vbscript:run' })), /危险 URL/);
  assert.throws(() => renderToHtml(h('a', { 'xlink:href': 'data:text/html,<script>' })), /危险 URL/);
  assert.equal(renderToHtml(h('a', { href: '#section-1' }, '跳转')), '<a href="#section-1">跳转</a>');
  assert.equal(assertSafeUrl('href', '/orders'), '/orders');
});

test('事件默认拒绝与 omit 交互接管：非函数事件值亦拒绝，omit 后 data-* 钩子保留', () => {
  assert.throws(() => renderToHtml(h('button', { onclick: 'alert(1)' }, 'x')), /不支持事件属性 onclick/);
  assert.equal(renderToHtml(h('button', { onClick: () => {}, 'data-sort-field': 'amount' }, '排序'), { eventHandlers: 'omit' }),
    '<button data-sort-field="amount">排序</button>');
  assert.equal(renderToHtml(h('button', { onClick: 'alert(1)' }, 'x'), { eventHandlers: 'omit' }), '<button>x</button>');
});

test('SVG 与特殊属性：大小写敏感属性、xlink:href 与无障碍属性原样保留', () => {
  const svg = h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false', role: 'img' }, [
    h('title', {}, '图标'),
    h('use', { 'xlink:href': '#icon-home' }),
  ]);
  assert.equal(renderToHtml(svg),
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" role="img"><title>图标</title><use xlink:href="#icon-home"></use></svg>');
  assert.equal(renderToHtml(h('label', { for: 'name' }, '姓名')), '<label for="name">姓名</label>');
});

test('无障碍属性保留与快照一致性：aria-*/role/tabindex/scope 与重复序列化逐字节一致', () => {
  const node = h('table', { class: 'hs-table', 'aria-label': '数据表格', role: 'grid' }, [
    h('thead', {}, h('tr', {}, h('th', { scope: 'col', 'aria-sort': 'ascending', tabindex: '0' }, '姓名'))),
    h('tbody', {}, h('tr', { 'aria-selected': 'true' }, h('td', {}, '张三'))),
  ]);
  const snapshot = '<table class="hs-table" aria-label="数据表格" role="grid"><thead><tr><th scope="col" aria-sort="ascending" tabindex="0">姓名</th></tr></thead><tbody><tr aria-selected="true"><td>张三</td></tr></tbody></table>';
  assert.equal(renderToHtml(node), snapshot);
  assert.equal(renderToHtml(node), renderToHtml(node));
});

test('可重入：同一 VNode 两次序列化结果完全一致（可做快照测试）', () => {
  const vnode = h('table', { class: 'hs-table' }, [
    h('thead', {}, h('tr', {}, [h('th', {}, '姓名'), h('th', {}, '角色')])),
    h('tbody', {}, [h('tr', {}, [h('td', {}, '张三'), h('td', {}, '管理员')])]),
  ]);
  assert.equal(renderToHtml(vnode), renderToHtml(vnode));
  assert.match(renderToHtml(vnode), /^<table class="hs-table"><thead><tr><th>姓名<\/th><th>角色<\/th><\/tr><\/thead>/);
});

test('与 A01 组件联动：Table 组件渲染出的 VNode 可直接序列化为 HTML 字符串', async () => {
  const { Table } = await import('#a01');
  const vnode = Table({
    columns: [{ field: 'name', headerName: '姓名' }, { field: 'role', headerName: '角色' }],
    rows: [{ id: 1, name: '张三', role: '管理员' }],
    rowKey: 'id',
  });
  const html = renderToHtml(vnode, { eventHandlers: 'omit' });
  assert.match(html, /<table\b/);
  assert.match(html, /张三/);
  assert.match(html, /管理员/);
  assert.doesNotMatch(html, /\[object Object\]/);
  // 静态产物丢掉事件函数后，客户端仍能按组件输出的 data-* 钩子做事件委托
  assert.match(html, /data-sort-field="name"/);
  assert.match(html, /data-row-key=/);
});
