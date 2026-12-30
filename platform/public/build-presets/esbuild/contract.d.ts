/** 打包预设 public contract（kaiwu.build-presets.esbuild/1 的对外类型面）。 */
export interface BundleEntryInput {
  /** 入口源文件，相对 `cwd`。 */
  entry: string;
  /** 产物文件，相对 `cwd`。 */
  outfile: string;
  format?: 'esm' | 'iife';
  platform?: 'browser' | 'node';
  /** 编译期常量替换，例如 `{ 'process.env.NODE_ENV': '"production"' }`。 */
  define?: Record<string, string>;
  minify?: boolean;
}

export interface BundleOptions {
  cwd?: string;
  logLevel?: 'silent' | 'warning' | 'info';
}

export interface BundleResult {
  outfile: string;
  bytes: number;
}

export declare function bundleEntry(input: BundleEntryInput, options?: BundleOptions): Promise<BundleResult>;
