import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { addItem, createInitialState } from '../src/model.ts';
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

test('视图模型支持新增且忽略空白输入', () => {
  const initial = createInitialState();
  assert.equal(initial.items.length, 0);
  assert.equal(addItem(initial, '   '), initial);
  const next = addItem(initial, ' 首项 ');
  assert.equal(next.items[0]?.title, '首项');
  assert.equal(initial.items.length, 0);
});

test('浏览器产物为内联框架运行时的单文件入口，不残留 ESM 导入', async () => {
  await build();
  const app = await readFile(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /^\s*import\s/m);
  assert.match(app, /createRoot/);
  const css = await readFile(new URL('../dist/components.css', import.meta.url), 'utf8');
  assert.match(css, /--kw-s-color-brand-fill/);
});

test('单页应用不启动 Node 服务即可交互：新增任务与清空确认', async (t) => {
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
    await page.fill('input[name="title"]', '先做首页');
    await page.click('[data-role="add-item"]');
    assert.equal(await page.textContent('[data-role="item"]'), '先做首页');
    await page.click('[data-role="clear-items"]');
    await page.waitForFunction(() => document.querySelector('.dialog')?.getAttribute('data-state') === 'open');
    await page.click('[data-role="confirm-clear"]');
    await page.waitForSelector('[data-role="empty"]');
    assert.match(errors.join('\n'), /^$/, `页面不能出现运行时错误：${errors.join('; ')}`);
  } finally {
    await browser.close();
  }
});
