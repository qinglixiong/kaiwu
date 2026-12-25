// VNode → HTML 字符串序列化测试：覆盖属性转义、布尔属性、空元素、样式对象、片段/门户、原始文本与事件拦截。
import test from 'node:test';
import assert from 'node:assert/strict';
import { h, fragment, portal, cls, renderToHtml, escapeHtml, SERIALIZE_PROTOCOL } from '#a01';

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

test('原始文本与安全：script/style 内容不转义，其余一律转义，事件属性直接报错', () => {
  assert.equal(renderToHtml(h('style', {}, 'a > b { color: red }')), '<style>a > b { color: red }</style>');
  assert.equal(renderToHtml(h('span', { title: '"><script>' }, '<img src=x onerror=alert(1)>')),
    '<span title="&quot;&gt;&lt;script&gt;">&lt;img src=x onerror=alert(1)&gt;</span>');
  assert.throws(() => renderToHtml(h('button', { onClick: () => {} }, 'x')), /不支持事件属性 onClick/);
  assert.throws(() => renderToHtml(h('input', { value: 'x' }, 'child')), /空元素 <input> 不得带子节点/);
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
