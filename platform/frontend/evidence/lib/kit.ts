/**
 * 体验证据的共享工具包（测试工具；不是产品运行时能力，也不是资产）。
 * 资产自己的证据页在 `<asset>/evidence/demo.ts`，只 import 自己这个包；
 * 运行器只负责发现与执行，所以删除任意资产不会牵连其它资产。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const FRONTEND = path.resolve(HERE, '..', '..');
export const EVIDENCE = path.resolve(HERE, '..');
export const read = (rel: string): string => fs.readFileSync(path.join(FRONTEND, rel), 'utf8');
export const css = (...rels: string[]): string => rels.filter(Boolean).map(read).join('\n');
// 基础层统一走驾驶舱令牌（唯一一套）；资产证据页只在此基础上加载自己的皮肤
export const BASE_CSS = css(
  'tokens/cockpit-tokens/appearance/tokens.css',
  'tokens/cockpit-tokens/appearance/base.css',
  'tokens/cockpit-tokens/appearance/texture.css',
  'tokens/cockpit-tokens/appearance/shell-geometry.generated.css',
  // 图标规格层：图标证据页与任何含 .kw-icon 的断言都依赖它
  'icons/svg-icons/appearance/icon.css',
);

export interface AssetCheck {
  name: string;
  run: (ctx: { page: import('playwright').Page; viewport: { width: number; height: number } }) => Promise<void>;
}

export interface AssetDemo {
  id: string;
  dir: string;
  title: string;
  html: string;
  checks: AssetCheck[];
}

export async function expectVisible(p: import('playwright').Page, selector: string, min = 1): Promise<void> {
  const count = await p.locator(selector).count();
  if (count < min) throw new Error(`选择器 ${selector} 期望至少 ${min} 个，实际 ${count}`);
  const first = p.locator(selector).first();
  if (!(await first.isVisible())) throw new Error(`选择器 ${selector} 首个元素不可见`);
}

export async function expectMinTargetSize(p: import('playwright').Page, selector: string, size = 24): Promise<void> {
  const boxes = await p.locator(selector).evaluateAll((nodes) => nodes.map((n) => {
    const r = n.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height) };
  }));
  if (!boxes.length) throw new Error(`选择器 ${selector} 未匹配到可交互目标`);
  const small = boxes.filter((b) => b.w < size || b.h < size);
  if (small.length) throw new Error(`选择器 ${selector} 有 ${small.length}/${boxes.length} 个目标小于 ${size}×${size}px：${JSON.stringify(small.slice(0, 3))}`);
}

export { page, renderHtml, escapeHtml } from './html.ts';
export type { DemoVNode } from './html.ts';
export const SCENE_CSS = `.evidence{font-family:system-ui;background:#fff;color:#1f2328;padding:24px;display:grid;gap:16px;max-width:520px}
.input__label,.select__label{display:block;font-size:13px;color:#3d4652;margin-bottom:4px}
.input__field,.select__field{min-height:36px;padding:6px 10px;border:1px solid #b8c0cc;border-radius:6px;background:#fff;color:inherit;font:inherit}
.input__field{width:100%}
.select__field{display:inline-flex;align-items:center;justify-content:space-between;gap:8px;min-width:200px;cursor:pointer}
.input__error{margin:4px 0 0;color:#c62828;font-size:12px}
input[disabled],.select__field[disabled]{background:#f1f3f5;color:#6b7280}`;
