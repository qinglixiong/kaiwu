/**
 * 构建统一应用的客户端入口包（平台内部应用专用，不对外发布为新资产）。
 *
 * 入口取自 `platform/app/clients` 的运行时登记（默认 React）；产物：`platform/app/generated/client.js`（IIFE，框架运行时内联）。
 * 产物是构建物，不入库；开发态由 `platform/app/hosts/node-http/server.ts` 懒构建，发布态在打包阶段预生成。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { DEFAULT_CLIENT_RUNTIME } from '../app/clients/index.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export const APP_CLIENT_ENTRY = DEFAULT_CLIENT_RUNTIME.consoleEntry;
export const APP_CLIENT_OUTPUT = 'platform/app/generated/client.js';

/** 资产预览客户端：与统一应用同一套绑定，单独打包一个入口，预览页只引它。 */
export const PREVIEW_CLIENT_ENTRY = DEFAULT_CLIENT_RUNTIME.previewEntry;
export const PREVIEW_CLIENT_OUTPUT = 'platform/app/generated/preview-client.js';

export interface AppClientBuildResult {
  file: string;
  bytes: number;
}

/** 打包一次客户端入口；`repoRoot` 允许发布脚本把产物写进打包目录，`entry` 缺省是统一应用入口。 */
export async function buildAppClient(options: { repoRoot?: string; outfile?: string; entry?: string } = {}): Promise<AppClientBuildResult> {
  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const outfile = options.outfile ?? path.join(repoRoot, APP_CLIENT_OUTPUT);
  const entry = options.entry ?? APP_CLIENT_ENTRY;
  fs.mkdirSync(path.dirname(outfile), { recursive: true });
  await build({
    entryPoints: [path.join(repoRoot, entry)],
    outfile,
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    jsx: 'transform',
    jsxFactory: 'React.createElement',
    jsxFragment: 'React.Fragment',
    define: { 'process.env.NODE_ENV': '"production"', '__VUE_OPTIONS_API__': 'true', '__VUE_PROD_DEVTOOLS__': 'false' },
    minify: true,
    logLevel: 'silent',
    legalComments: 'none',
  });
  const { size } = fs.statSync(outfile);
  return { file: outfile, bytes: size };
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await buildAppClient();
  process.stdout.write(`客户端入口已打包：${path.relative(REPO_ROOT, result.file)}（${(result.bytes / 1024).toFixed(1)} KB）\n`);
  const preview = await buildAppClient({ entry: PREVIEW_CLIENT_ENTRY, outfile: path.join(REPO_ROOT, PREVIEW_CLIENT_OUTPUT) });
  process.stdout.write(`预览客户端已打包：${path.relative(REPO_ROOT, preview.file)}（${(preview.bytes / 1024).toFixed(1)} KB）\n`);
}
