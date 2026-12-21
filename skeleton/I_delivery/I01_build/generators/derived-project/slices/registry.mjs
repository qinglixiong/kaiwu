/* 地基派生模块提供者注册表：项目在 modules/derived/<module>/module.json 声明启用哪些模块，
   提供者只负责产出节点/内容；标题、顺序、提示等模块元数据以项目清单为唯一事实源。
   壳/构建器只认模块产物契约（id/title/hint/order/nodes/contents），新增模块不改壳。 */
import * as directory from './directory-tree.mjs';
import * as docs from './document-tree.mjs';
import * as workbench from './component-workbench.mjs';
import * as design from './design-system.mjs';
import * as contracts from './contracts.mjs';
import * as delivery from './delivery.mjs';

const providers = new Map([
  ['directory', directory],
  ['docs', docs],
  ['workbench', workbench],
  ['design', design],
  ['contracts', contracts],
  ['delivery', delivery],
]);

export const PROVIDER_IDS = [...providers.keys()];
export const getSliceProvider = (id) => providers.get(id);

export function assertSlice(slice, id) {
  const errs = [];
  if (!slice || typeof slice !== 'object') throw new Error(`模块 ${id} 构建结果为空`);
  if (slice.id !== id) errs.push(`id=${slice.id} 与声明 ${id} 不一致`);
  if (!String(slice.title ?? '').trim()) errs.push('缺 title');
  if (!String(slice.hint ?? '').trim()) errs.push('缺 hint');
  if (typeof slice.order !== 'number' || !Number.isFinite(slice.order)) errs.push('缺数字 order');
  if (!Array.isArray(slice.nodes) || !slice.nodes.length) errs.push('缺 nodes');
  if (!slice.contents || typeof slice.contents !== 'object') errs.push('缺 contents 对象');
  if (slice.metadataOnly === true && Object.keys(slice.contents || {}).length) errs.push('metadataOnly 模块不得产出 contents（只允许节点元数据）');
  const seen = new Set();
  for (const n of slice.nodes || []) {
    if (!n || typeof n.p !== 'string' || !n.p) { errs.push('存在缺 p 的节点'); continue; }
    if (seen.has(n.p)) errs.push(`节点键重复：${n.p}`);
    seen.add(n.p);
    if (![0, 1].includes(n.d)) errs.push(`节点 ${n.p} 的 d 只能是 0/1`);
    if (!String(n.t ?? '').trim()) errs.push(`节点 ${n.p} 缺名称`);
  }
  for (const [p, c] of Object.entries(slice.contents || {})) {
    if (!seen.has(p)) errs.push(`内容 ${p} 不在本模块节点里`);
    if (!c || typeof c.html !== 'string' || !c.html) errs.push(`内容 ${p} 缺 html`);
    if (!['base', 'design'].includes(c.needs)) errs.push(`内容 ${p} needs 只能是 base/design`);
  }
  if (errs.length) throw new Error(`模块 ${id} 不符合契约：${errs.join('；')}`);
  return slice;
}
