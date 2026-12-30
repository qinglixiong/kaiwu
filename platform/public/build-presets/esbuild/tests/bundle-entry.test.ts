/**
 * esbuild 预设契约测试：按 contract.d.ts 的公开面驱动真实打包，不测内部实现细节。
 *
 * 断言落在产物上：文件真的生成、体积非零、define 真的被替换、IIFE 真的不导出。
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bundleEntry } from '../src/index.ts';

function workspace(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-esbuild-preset-'));
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }
  return dir;
}

describe('esbuild 构建预设契约测试', () => {
  it('按入口与产物路径打出单个 bundle，返回真实体积', async () => {
    const cwd = workspace({
      'src/a.ts': 'export const value: string = "A";\n',
      'src/main.ts': 'import { value } from "./a.ts";\nconsole.log(value, "B");\n',
    });
    try {
      const result = await bundleEntry({ entry: 'src/main.ts', outfile: 'dist/app.js', format: 'iife', platform: 'browser' }, { cwd });
      assert.equal(result.outfile, path.join(cwd, 'dist/app.js'));
      assert.ok(result.bytes > 0);
      const text = fs.readFileSync(result.outfile, 'utf8');
      assert.ok(text.includes('"A"') && text.includes('"B"'), '两个模块都应进入产物');
      assert.equal(/export\s/.test(text), false, 'iife 产物不应保留 ESM 导出');
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('define 常量在产物里被替换，未给 define 时原样保留', async () => {
    const cwd = workspace({ 'src/main.ts': 'console.log(process.env.NODE_ENV);\n' });
    try {
      const replaced = await bundleEntry(
        { entry: 'src/main.ts', outfile: 'dist/defined.js', format: 'iife', define: { 'process.env.NODE_ENV': '"production"' } },
        { cwd },
      );
      assert.ok(fs.readFileSync(replaced.outfile, 'utf8').includes('"production"'));
      const raw = await bundleEntry({ entry: 'src/main.ts', outfile: 'dist/raw.js', format: 'iife' }, { cwd });
      assert.ok(fs.readFileSync(raw.outfile, 'utf8').includes('process.env.NODE_ENV'));
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('入口不存在时直接报错，不产出空产物', async () => {
    const cwd = workspace({ 'src/.keep': '' });
    try {
      await assert.rejects(() => bundleEntry({ entry: 'src/missing.ts', outfile: 'dist/app.js' }), /missing\.ts|Could not resolve/i);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });
});
