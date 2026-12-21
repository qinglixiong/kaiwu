/* 导航片：设计系统——亮/暗令牌、图标总览；数据源来自 A10 生成物与登记表。 */
import { tokensPage } from '../pages/tokens-page.mjs';
import { iconsPage } from '../pages/icons-page.mjs';

export const manifest = { id: 'design', title: '设计系统', hint: '亮/暗令牌 · 图标', order: 40 };

export function build(ctx) {
  const { repoRoot, a10, fixtures, contracts, catalog } = ctx;
  const nodes = [];
  const contents = {};
  const add = (p, t, layer, html, { theme = null, needs = 'design' } = {}) => {
    nodes.push({ p, t, d: 0, k: 'view', layer });
    contents[p] = { needs, ...(theme ? { theme } : {}), html };
  };
  add('skeleton/A_client/A10_design_system/~设计系统亮色', '设计系统 · 亮色', 'A10', tokensPage({ repoRoot, dark: false, fixtures, contracts, catalog }));
  add('skeleton/A_client/A10_design_system/~设计系统暗色', '设计系统 · 暗色', 'A10', tokensPage({ repoRoot, dark: true, fixtures, contracts, catalog }), { theme: 'dark' });
  add('skeleton/A_client/A10_design_system/~图标总览', '图标总览', 'A10', iconsPage({ a10Dir: a10 }));
  return { ...manifest, entry: nodes[0].p, nodes, contents };
}
