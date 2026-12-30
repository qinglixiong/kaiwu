/**
 * 横竖结合的下拉级联（平台呈现绑定）：横向标准行容器常驻，竖向候选按需触发。
 *
 * 与常驻竖列的区别：横向三行只占三行标准行高，完整候选树收在触发式浮层里，
 * hover / click 某一行才从该级为根展开竖列，并逐级向右展开下一级；离开或 Esc 即收起。
 * 状态语义沿用 cascade-nav 的 browse / open：hover 只预览，click 才确认。
 */
import type { CascadeOption } from '../../cascade-nav/contract.d.ts';

export interface CascadeDropdownLevel {
  readonly id: string;
  readonly ariaLabel: string;
  readonly options: readonly CascadeOption[];
  /** 按父路径复合键索引的本级候选；用于逐级向右展开，不请求网络。 */
  readonly transitions?: Readonly<Record<string, readonly CascadeOption[]>>;
}

export interface CascadeDropdownData {
  readonly key: string;
  readonly ariaLabel: string;
  readonly levels: readonly CascadeDropdownLevel[];
  readonly browse: readonly string[];
  readonly open: readonly string[];
}

export interface CascadeDropdownTriggerProps {
  readonly key: string;
  readonly level: number;
  readonly ariaLabel: string;
}

function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch));
}

const ICON_CARET = '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_NEXT = '<svg class="kw-cdrop__chev" viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_BACK = '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M7.5 2.5 4 6l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** 行末下拉触发按钮：几何与标准行容器对齐，不另写固定高度。 */
export function renderCascadeDropdownTrigger(props: CascadeDropdownTriggerProps): string {
  return `<button type="button" class="kw-cdrop__trigger" data-kw-cdrop-trigger="${esc(props.key)}" data-kw-cdrop-level="${props.level}" aria-label="${esc(props.ariaLabel)}" aria-expanded="false" aria-haspopup="true" aria-controls="${esc(props.key)}-panel">${ICON_CARET}</button>`;
}

/** 浮层宿主与声明数据：默认隐藏，不占常驻空间；列由客户端按需渲染。 */
export function renderCascadeDropdown(data: CascadeDropdownData): string {
  const json = JSON.stringify({
    key: data.key,
    levels: data.levels.map((level) => ({
      id: level.id,
      ariaLabel: level.ariaLabel,
      options: level.options,
      ...(level.transitions ? { transitions: level.transitions } : {}),
    })),
    browse: data.browse,
    open: data.open,
  }).replace(/</g, '\\u003c');
  return `<div class="kw-cdrop" data-kw-cdrop="${esc(data.key)}" hidden>
    <div class="kw-cdrop__bar" data-kw-cdrop-bar hidden>
      <button type="button" class="kw-cdrop__back" data-kw-cdrop-back aria-label="返回上一级">${ICON_BACK}<span>返回</span></button>
      <span class="kw-cdrop__crumb" data-kw-cdrop-crumb></span>
    </div>
    <div class="kw-cdrop__cols" data-kw-cdrop-cols></div>
    <script type="application/json" data-kw-cdrop-data>${json}</script>
  </div>`;
}

export { ICON_NEXT };
