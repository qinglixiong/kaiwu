export declare const VNODE_PROTOCOL: '01-vnode-v1';
export type VNodeChild = VNode | string | number | null | undefined | false;
export interface VNode { tag: string; props: Record<string, unknown>; children?: VNodeChild[]; }
export interface IconVNodeExtra { className?: string; [key: string]: unknown; }
export declare function cls(...xs: Array<string | false | null | undefined>): string;
export declare function h(tag: string, props?: Record<string, unknown>, children?: unknown): VNode;
export declare function portal(children: unknown): VNode;
export declare function fragment(children: unknown): VNode;
export declare function text(value: unknown): string;
export declare function iconVNode(name: string, size?: string, tone?: string, extra?: IconVNodeExtra): VNode;
export declare function assertProps(name: string, props: unknown, allowed: readonly string[], options?: { allowDataAria?: boolean }): void;
export declare function pickDataAriaProps(props: unknown, allowed?: readonly string[]): Record<string, unknown>;
export declare function pickEnum<T extends string>(name: string, prop: string, value: unknown, list: readonly T[], fallback: T): T;
export declare function pickBool(name: string, prop: string, value: unknown): boolean;
export declare function pickFn<T>(name: string, prop: string, value: unknown): T | undefined;
