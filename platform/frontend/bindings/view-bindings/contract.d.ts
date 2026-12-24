export interface VNode { tag: string; props?: Record<string, unknown>; children?: VNode[]; }
export interface HostBindingOptions {
  prefix?: string; createPortal?: (el: unknown, container: unknown) => unknown;
  portalContainer?: unknown; customElements?: { define(tag: string, ctor: unknown): void };
  HTMLElement?: unknown; props?: Record<string, unknown>; content?: unknown; tag?: string;
}
export declare function reactEventName(domProp: string): string;
export declare function toReact(React: any, vnode: any, opts?: Record<string, unknown>): any;
export declare function toVue(VueApi: any, vnode: any, opts?: Record<string, unknown>): any;
export declare function createReactBindings(React: any, factory: (name: string, props: Record<string, unknown>) => any, names: readonly string[], options?: HostBindingOptions): Record<string, unknown>;
export declare function createVueBindings(VueApi: any, factory: (name: string, props: Record<string, unknown>) => any, names: readonly string[], options?: HostBindingOptions): Record<string, unknown>;
export declare function defineStandardElement(name: string, mount: (name: string, root: unknown, props: Record<string, unknown>, options: Record<string, unknown>) => any, options?: HostBindingOptions): string;
