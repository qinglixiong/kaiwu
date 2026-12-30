/**
 * esbuild 打包预设：一个预设只回答「怎么把源码打成产物」，不掺应用装配。
 *
 * 与 `../ts-node` 分工相同：那边走 Node 原生 strip-types（零第三方依赖，适合直出 .mjs），
 * 这边走 esbuild（负责 browser IIFE、bundle、define、minify）。产物与配置口径由契约固定，
 * 调用方只给入口与产物路径，不再各自手写一份 esbuild options。
 */
import path from 'node:path';
import { build } from 'esbuild';
import type { BundleEntryInput, BundleOptions, BundleResult } from '../contract.d.ts';

export async function bundleEntry(input: BundleEntryInput, options: BundleOptions = {}): Promise<BundleResult> {
  const cwd = options.cwd ?? process.cwd();
  const entry = path.resolve(cwd, input.entry);
  const outfile = path.resolve(cwd, input.outfile);
  await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    format: input.format ?? 'esm',
    platform: input.platform ?? 'node',
    target: 'es2022',
    ...(input.define === undefined ? {} : { define: input.define }),
    minify: input.minify ?? false,
    logLevel: options.logLevel ?? 'silent',
    legalComments: 'none',
  });
  const { size } = await import('node:fs').then((fs) => fs.promises.stat(outfile));
  return { outfile, bytes: size };
}
