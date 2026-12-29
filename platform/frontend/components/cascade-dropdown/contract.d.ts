export interface CascadeDropdownOption {
  readonly id: string;
  readonly label: string;
  readonly disabled?: boolean;
}
export interface CascadeDropdownLevel {
  readonly id: string;
  readonly ariaLabel: string;
  readonly options: readonly CascadeDropdownOption[];
  readonly transitions?: Readonly<Record<string, readonly CascadeDropdownOption[]>>;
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
export declare function renderCascadeDropdownTrigger(props: CascadeDropdownTriggerProps): string;
export declare function renderCascadeDropdown(data: CascadeDropdownData): string;
export declare const CASCADE_DROPDOWN_RUNTIME: string;

export interface ReactCascadeDropdownApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
  useRef?<T>(initial: T): { current: T };
  useState?<S>(initial: S | (() => S)): [S, (next: S | ((prev: S) => S)) => void];
  useEffect?(effect: () => void | (() => void), deps?: readonly unknown[]): void;
}
export interface ReactCascadeDropdownProps extends Omit<CascadeDropdownData, 'key'> {
  dropdownKey: string;
  level?: number;
  onSelect?: (level: number, value: string, key: string) => void;
  onBrowse?: (browse: readonly string[]) => void;
}
export declare function createReactCascadeDropdownBinding(React: ReactCascadeDropdownApi): (props: ReactCascadeDropdownProps) => unknown;
