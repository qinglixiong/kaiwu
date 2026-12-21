// I01 组件展台 · 详情分片协议（与 J10 验收台 out/chunks 同源格式）
// 每个组件只产出一段按路由懒加载的详情数据，不含 HTML 外壳、令牌或全局外观样式。
import { createHash } from 'node:crypto';

export function makeWorkbenchChunk(key, html) {
  const pack = { [key]: { needs: 'design', html } };
  const json = JSON.stringify(pack);
  const id = 'c-' + createHash('sha256').update(json).digest('hex').slice(0, 10);
  const code = `window.__KAIWU_CHUNKS__=window.__KAIWU_CHUNKS__||{};window.__KAIWU_CHUNKS__[${JSON.stringify(id)}]=${json};`;
  return { id, json, code };
}