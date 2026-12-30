import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, '..');
const ROOT = path.resolve(PKG, '../../../..');
const REQUIRE_BROWSER = process.env['KAIWU_REQUIRE_BROWSER'] === '1';

function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(abs));
    else out.push(abs);
  }
  return out;
}

function copyAsset(target: string): void {
  for (const section of ['src', 'conformance']) {
    const sourceDir = path.join(PKG, section);
    for (const abs of listFiles(sourceDir)) {
      const dest = path.join(target, section, path.relative(sourceDir, abs));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(abs, dest);
    }
  }
  for (const file of ['contract.d.ts', 'manifest.json', 'version.json', '.capability.json', 'README.md']) {
    const source = path.join(PKG, file);
    if (fs.existsSync(source)) fs.copyFileSync(source, path.join(target, file));
  }
  // 依赖闭包带入的跨包公开面文件（平台统一触发契约），按原相对结构拷入副本；拷源码走时一并带走即可运行。
  const manifest = JSON.parse(fs.readFileSync(path.join(PKG, 'manifest.json'), 'utf8')) as {
    dependencyClosure?: { files?: string[] };
  };
  for (const rel of manifest.dependencyClosure?.files ?? []) {
    const abs = path.resolve(PKG, rel);
    const dest = path.join(target, path.relative(PKG, abs));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(abs, dest);
  }
}

async function launchBrowser(): Promise<import('playwright').Browser | null> {
  try {
    const playwright = await import('playwright');
    for (const options of [{}, { channel: 'chrome' }] as const) {
      try {
        return await playwright.chromium.launch(options as never);
      } catch {
        // 尝试下一档
      }
    }
  } catch {
    return null;
  }
  return null;
}

describe('clean consumer：只复制 select 资产 + 宿主提供已声明的平台运行时，即可在 React/Vue 宿主构建', () => {
  it('资产副本不含平台路径引用；peerDependencies 声明 React/Vue；脱离平台源码构建通过', async () => {
    const esbuild = await import('esbuild').catch(() => null);
    assert.ok(esbuild, '测试需要 esbuild 开发依赖');
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-select-consumer-'));
    try {
      const assetDir = path.join(temp, 'assets', 'select');
      copyAsset(assetDir);
      assert.equal(fs.existsSync(path.join(assetDir, 'node_modules')), false, '资产副本不得打包框架依赖');
      const copiedSources = listFiles(assetDir).filter((file) => /\.(ts|d\.ts)$/.test(file));
      const copiedManifest = JSON.parse(fs.readFileSync(path.join(assetDir, 'manifest.json'), 'utf8')) as {
        dependencies?: string[];
        dependencyClosure?: { files?: string[] };
      };
      const declared = new Set(copiedManifest.dependencies ?? []);
      for (const rel of copiedManifest.dependencyClosure?.files ?? []) {
        const abs = path.resolve(assetDir, rel);
        assert.equal(fs.existsSync(abs), true, `依赖闭包文件必须随副本带入：${rel}`);
        copiedSources.push(abs);
      }
      for (const file of copiedSources) {
        const text = fs.readFileSync(file, 'utf8');
        assert.equal(text.includes('platform/'), false, `${path.relative(temp, file)} 不得引用平台仓库路径`);
        for (const match of text.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
          const spec = match[1] ?? '';
          // 相对导入是本包内文件；`#kaiwu/<capability>` 是平台子路径导入，只有在该资产 manifest 里
          // 登记过依赖时才允许——宿主负责提供这个平台入口（dependencyClosure.runtime = host-provided）。
          if (spec.startsWith('.')) continue;
          const capability = spec.startsWith('#kaiwu/') ? spec.slice('#kaiwu/'.length).split('/')[0] : undefined;
          assert.ok(
            capability !== undefined && declared.has(capability),
            `${path.relative(temp, file)} 出现未登记的外部导入（发现 ${spec}）`,
          );
        }
      }
      const consumerPkg = {
        name: 'select-consumer-smoke',
        private: true,
        type: 'module',
        peerDependencies: { react: '>=18', 'react-dom': '>=18', vue: '>=3.4' },
      };
      fs.writeFileSync(path.join(temp, 'package.json'), JSON.stringify(consumerPkg, null, 2) + '\n');
      // 模拟消费者已安装 peer/runtime 依赖（只读复用仓库 dev 工具链的 node_modules，不是平台源码）
      fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(temp, 'node_modules'), 'dir');

      const optionsExpr = "[{ id: 'consumer', label: '租户', options: [{ value: 'a', label: '甲' }, { value: 'b', label: '乙' }] }]";
      void optionsExpr;
      fs.writeFileSync(path.join(temp, 'react-entry.ts'), [
        "import * as React from 'react';",
        "import { createRoot } from 'react-dom/client';",
        "import { createReactSelectBinding } from './assets/select/src/bindings/react.ts';",
        "const Select = createReactSelectBinding(React as never) as never;",
        "const container = document.getElementById('consumer-react-root');",
        "if (container) createRoot(container).render(React.createElement(Select, { id: 'consumer-react', label: '租户', options: [{ value: 'a', label: '甲' }, { value: 'b', label: '乙' }] }));",
      ].join('\n') + '\n');
      fs.writeFileSync(path.join(temp, 'vue-entry.ts'), [
        "import * as Vue from 'vue';",
        "import { createVueSelectBinding } from './assets/select/src/bindings/vue.ts';",
        "const Select = createVueSelectBinding(Vue as never) as never;",
        "Vue.createApp({ setup() { return () => Vue.h(Select, { id: 'consumer-vue', label: '租户', options: [{ value: 'a', label: '甲' }, { value: 'b', label: '乙' }] }); } }).mount('#consumer-vue-root');",
      ].join('\n') + '\n');

      const result = await esbuild.build({
        absWorkingDir: temp,
        entryPoints: { react: 'react-entry.ts', vue: 'vue-entry.ts' },
        bundle: true,
        format: 'iife',
        platform: 'browser',
        target: 'chrome120',
        outdir: 'dist',
        write: false,
        metafile: true,
        define: { 'process.env.NODE_ENV': '"production"' },
        // 宿主侧职责：把资产声明的平台依赖解析到平台公开入口。这里显式给出 view-runtime 的入口，
        // 证明副本在没有平台 package.json imports 的环境里，按依赖声明的口径也能构建。
        alias: {
          '#kaiwu/view-bindings': path.join(ROOT, 'platform/frontend/bindings/view-bindings/index.ts'),
          '#kaiwu/view-runtime': path.join(ROOT, 'platform/frontend/runtime/view-runtime/index.ts'),
        },
        logLevel: 'silent',
      });
      assert.equal(result.outputFiles.length, 2, '应分别构建 React 与 Vue 两个宿主 bundle');
      for (const output of result.outputFiles) {
        assert.ok(output.text.length > 1000, `${output.path} 不应为空`);
        assert.equal(output.text.includes('platform/frontend/components/select'), false, 'bundle 不得内嵌平台仓库路径');
      }
      const inputs = Object.keys(result.metafile?.inputs ?? {});
      assert.ok(inputs.some((input) => /assets[\\/]select[\\/]src[\\/]bindings[\\/]react\.ts$/.test(input)), 'React 构建应来自资产副本');
      assert.ok(inputs.some((input) => /assets[\\/]select[\\/]src[\\/]bindings[\\/]vue\.ts$/.test(input)), 'Vue 构建应来自资产副本');
      assert.equal(inputs.some((input) => /platform[\\/]frontend[\\/]components[\\/]select/.test(input)), false, '不得读取平台资产源码路径');
      assert.ok(inputs.some((input) => /node_modules/.test(input)), '框架依赖应来自消费者安装的 peer/runtime 依赖');

      const browser = await launchBrowser();
      if (!browser) {
        if (REQUIRE_BROWSER) assert.fail('缺少可用 Chromium/Chrome，无法验证消费者 bundle 真实运行');
        return;
      }
      try {
        const context = await browser.newContext();
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
        await page.setContent('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"></head><body><div id="consumer-react-root"></div><div id="consumer-vue-root"></div></body></html>');
        for (const output of result.outputFiles) await page.addScriptTag({ content: output.text });
        await page.waitForTimeout(40);
        const mounted = await page.evaluate(() => ({
          react: Boolean(document.querySelector('#consumer-react-root .select [role="combobox"][aria-label="租户"]')),
          vue: Boolean(document.querySelector('#consumer-vue-root .select [role="combobox"][aria-label="租户"]')),
        }));
        assert.deepEqual(mounted, { react: true, vue: true });
        assert.deepEqual(errors, [], errors.join(' | '));
        await context.close();
      } finally {
        await browser.close().catch(() => {});
      }
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  });
});