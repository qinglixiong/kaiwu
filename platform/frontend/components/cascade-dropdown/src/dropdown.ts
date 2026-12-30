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
