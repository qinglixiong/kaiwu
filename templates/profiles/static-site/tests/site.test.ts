import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { build } from '../build.ts';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

async function launchBrowser(): Promise<import('playwright').Browser | null> {
  try {
    const playwright = await import('playwright');
    const optionsList: Array<Record<string, unknown>> = [];
    if (process.env['KAIWU_CHROME_PATH']) optionsList.push({ executablePath: process.env['KAIWU_CHROME_PATH'] });
    optionsList.push({}, { channel: 'chrome' });
    for (const options of optionsList) {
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

test('构建产物自带预渲染标记、内联框架运行时与组件外观', async () => {
  await build();
  const html = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  assert.match(html, /data-role="open-dialog"/, '预渲染标记缺少组件结构');
  assert.match(html, /class="button/, '预渲染标记缺少按钮资产类名');
  assert.match(html, /class="dialog/, '预渲染标记缺少对话框资产结构');
  assert.match(html, /<script type="module">/, '静态形态必须内联浏览器入口，file:// 打开也能跑');
  assert.match(html, /window\.__KAIWU_PRODUCT__=/, '文档必须下发同源数据，客户端按同一份数据接管');
  const script = await readFile(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(script, /^\s*import\s/m, '打包产物不能残留 ESM 导入，file:// 打开时无需 Node 服务');
  assert.match(script, /hydrateRoot/, '浏览器入口必须在预渲染标记上 hydration');
  const css = await readFile(new URL('../dist/components.css', import.meta.url), 'utf8');
  assert.match(css, /--kw-s-color-brand-fill/, '组件样式必须带上设计令牌');
  assert.match(css, /\.dialog__surface/, '组件样式必须包含对话框外观');
});

test('不启动 Node 服务即可交互：file:// 打开预渲染页面，打开并关闭对话框', async (t) => {
  await build();
  const browser = await launchBrowser();
  if (!browser) {
    t.skip('环境缺少 Playwright 浏览器（安装 playwright 或设置 KAIWU_CHROME_PATH 后覆盖）');
    return;
  }
  try {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto(pathToFileURL(path.join(ROOT, '../dist/index.html')).href);
    await page.waitForSelector('[data-role="open-dialog"]');
    assert.equal(await page.getAttribute('.dialog', 'data-state'), 'closed', '初始状态对话框应关闭');
    await page.click('[data-role="open-dialog"]');
    await page.waitForFunction(() => document.querySelector('.dialog')?.getAttribute('data-state') === 'open');
    assert.equal(await page.textContent('[data-role="open-count"]'), '已打开 1 次', '交互必须由框架客户端入口接管');
    assert.match(errors.join('\n'), /^$/, `页面不能出现运行时错误：${errors.join('; ')}`);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('.dialog')?.getAttribute('data-state') === 'closed');
  } finally {
    await browser.close();
  }
});
