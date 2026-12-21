/* 项目组合层：把标准 A01 Button 声明式 API 序列化为 HTML 字符串，供壳脚本与页面模板复用（不自建按钮样式/类名）。 */
import { Button } from '/framework/a01/standard.mjs';
import { renderVNodeToString } from '/framework/a08/string.mjs';

/** 普通按钮：btn('保存', { id, variant, tone, size, type, title, data }) */
export function btn(label, opts = {}) {
  const props = {
    variant: opts.variant || 'solid',
    tone: opts.tone || 'brand',
    size: opts.size || 'md',
    type: opts.type || 'button',
    disabled: Boolean(opts.disabled),
  };
  if (opts.id) props.id = opts.id;
  if (opts.title) props.title = opts.title;
  for (const [k, v] of Object.entries(opts.data || {})) {
    if (v !== undefined && v !== null && v !== '') props[`data-${k}`] = String(v);
  }
  return renderVNodeToString(Button(props, label));
}

/** 图标/符号按钮（必须有可读名称）：iconBtn('✎', { title: '编辑', tone: 'brand', data: {...} }) */
export function iconBtn(symbol, opts = {}) {
  const props = {
    variant: 'text',
    tone: opts.tone || 'brand',
    size: 'sm',
    title: opts.title,
    'aria-label': opts['aria-label'] || opts.title || symbol,
  };
  if (opts.id) props.id = opts.id;
  for (const [k, v] of Object.entries(opts.data || {})) {
    if (v !== undefined && v !== null && v !== '') props[`data-${k}`] = String(v);
  }
  return renderVNodeToString(Button(props, symbol));
}
