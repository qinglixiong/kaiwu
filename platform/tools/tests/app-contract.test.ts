import test from 'node:test';
import assert from 'node:assert/strict';
import { appRegistry } from '../../app/registry.ts';
import { CLIENT_PAGES } from '../../app/clients/react/pages.ts';
import { CLIENT_OVERLAYS } from '../../app/clients/react/overlays.ts';

/** 应用装配契约（ADR-20261230 D5）：路由清单与客户端视图登记必须同源到位，缺一即失败。 */
test('装配契约：每个路由都有客户端视图登记，登记不得指向不存在的路由', () => {
  const routes = [...appRegistry().routes.keys()].sort();
  const registered = Object.keys(CLIENT_PAGES).sort();
  const missing = routes.filter((id) => !registered.includes(id));
  const orphan = registered.filter((id) => !routes.includes(id));
  assert.deepEqual(missing, [], `路由缺少客户端视图登记（csr 下会渲染失败）：${missing.join(', ')}`);
  assert.deepEqual(orphan, [], `客户端登记指向不存在的路由：${orphan.join(', ')}`);
  for (const [id, view] of Object.entries(CLIENT_PAGES)) {
    assert.equal(typeof view.view, 'function', `${id} 的客户端登记只允许带 view`);
  }
});

test('装配契约：浮层登记与页面登记同一形态（只有 view，交互归绑定）', () => {
  const kinds = Object.keys(CLIENT_OVERLAYS);
  assert.ok(kinds.length > 0, '浮层登记不得为空');
  for (const [kind, view] of Object.entries(CLIENT_OVERLAYS)) {
    assert.match(kind, /^[a-z][a-z0-9-]*$/, `浮层 kind 必须是 URL 安全的标识：${kind}`);
    assert.equal(typeof view.view, 'function', `${kind} 的客户端登记只允许带 view`);
  }
});
