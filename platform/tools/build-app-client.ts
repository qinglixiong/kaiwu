/**
 * 构建统一应用的客户端入口包（平台内部应用专用，不对外发布为新资产）。
 *
 * 入口：`platform/app/client/index.ts`；产物：`platform/app/generated/client.js`（IIFE，框架运行时内联）。
 * 产物是构建物，不入库；开发态由 `platform/app/server.ts` 懒构建，发布态在打包阶段预生成。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export const APP_CLIENT_ENTRY = 'platform/app/client/index.ts';
export const APP_CLIENT_OUTPUT = 'platform/app/generated/client.js';

export interface AppClientBuildResult {
  file: string;
  bytes: number;
}

/** 打包一次客户端入口；`repoRoot` 允许发布脚本把产物写进打包目录。 */
export async function buildAppClient(options: { repoRoot?: string; outfile?: string } = {}): Promise<AppClientBuildResult> {
  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const outfile = options.outfile ?? path.join(repoRoot, APP_CLIENT_OUTPUT);
  fs.mkdirSync(path.dirname(outfile), { recursive: true });
  await build({
    entryPoints: [path.join(repoRoot, APP_CLIENT_ENTRY)],
    outfile,
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    jsx: 'transform',
    jsxFactory: 'React.createElement',
    jsxFragment: 'React.Fragment',
    define: { 'process.env.NODE_ENV': '"production"' },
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
}
