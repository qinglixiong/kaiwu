/**
 * 业务装配套 · 标准项目服务端入口（runtime=standalone）。
 * 只做项目包装：懒加载并缓存 createBusinessExample()，把薄 HTTP 适配挂到统一宿主 /crud-kit/ 前缀下；
 * 不自行 createServer/listen、不写业务规则（业务契约/用例/权限/视图全部消费骨架层）。
 */
import { createBusinessExample } from './shared/business.mjs';
import { createBusinessHandler } from './shared/business-server.mjs';

let examplePromise = null;
function getExample() {
  if (!examplePromise) examplePromise = createBusinessExample();
  return examplePromise;
}

export async function handler(req, res, ctx = {}) {
  const example = await getExample();
  return createBusinessHandler(example, { cookiePath: '/crud-kit' })(req, res, ctx);
}

export default { handler };
