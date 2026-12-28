/**
 * 体验证据运行器（仅开发或手动诊断使用，不属于任何产品运行时）。
 *
 * 发现方式：扫描 platform/frontend/<bucket>/<asset>/evidence/demo.ts。
 * 每个资产的证据页只 import 自己这个包，运行器只做发现与执行，
 * 所以删除任意资产不会牵连其它资产（与各资产的卸载测试口径一致）。
 *
 * 对每个资产跑：
 *   浏览器冒烟（控制台/pageerror 零错误）、双视口（1280×800 / 390×844）横向溢出检查、
 *   资产自定义断言、axe-core（wcag2a/2aa/21aa/22aa，serious+critical 必须为 0）、双视口截图。
 *
 * 用法：
 *   本地：node platform/frontend/evidence/run.ts            # 无浏览器时跳过并提示，退出码 0
 *   强制：node platform/frontend/evidence/run.ts --require   # 浏览器缺失或任一资产失败即退出码 1
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { EVIDENCE, FRONTEND, type AssetDemo } from './lib/kit.ts';

const PAGES = path.join(EVIDENCE, '.pages');
const ARTIFACTS = path.join(EVIDENCE, 'artifacts');
const REPORT_JSON = path.join(EVIDENCE, 'report.json');
const REPORT_MD = path.join(EVIDENCE, 'report.md');
const BASELINE = path.join(EVIDENCE, 'baseline.json');

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile', width: 390, height: 844 },
] as const;

const REQUIRE = process.argv.includes('--require');
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

interface CheckResult {
  name: string;
  status: 'pass' | 'fail' | 'known-gap';
  detail?: string;
}

interface ViewportResult {
  viewport: string;
  checks: CheckResult[];
  screenshot: string;
}

interface AssetResult {
  asset: string;
  dir: string;
  title: string;
  status: 'pass' | 'fail' | 'known-gap';
  viewports: ViewportResult[];
}

interface Baseline {
  knownGaps: Array<{ asset: string; check: string; reason: string }>;
}

/** 发现所有自带证据页的资产（按路径排序，保证报告可比对）。 */
export async function loadDemos(): Promise<AssetDemo[]> {
  const found: string[] = [];
  for (const bucket of fs.readdirSync(FRONTEND, { withFileTypes: true })) {
    if (!bucket.isDirectory() || bucket.name === 'evidence') continue;
    for (const asset of fs.readdirSync(path.join(FRONTEND, bucket.name), { withFileTypes: true })) {
      if (!asset.isDirectory()) continue;
      const demo = path.join(FRONTEND, bucket.name, asset.name, 'evidence', 'demo.ts');
      if (fs.existsSync(demo)) found.push(demo);
    }
  }
  const demos: AssetDemo[] = [];
  for (const file of found.sort()) {
    const mod = (await import(pathToFileURL(file).href)) as { demo?: () => AssetDemo | Promise<AssetDemo> };
    if (typeof mod.demo !== 'function') throw new TypeError(`${path.relative(FRONTEND, file)} 必须导出 demo()`);
    demos.push(await mod.demo());
  }
  return demos;
}

function loadBaseline(): Baseline {
  try {
    return JSON.parse(fs.readFileSync(BASELINE, 'utf8')) as Baseline;
  } catch {
    return { knownGaps: [] };
  }
}

async function main(): Promise<number> {
  const demos = await loadDemos();
  fs.rmSync(PAGES, { recursive: true, force: true });
  fs.mkdirSync(PAGES, { recursive: true });
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  for (const demo of demos) fs.writeFileSync(path.join(PAGES, `${demo.id}.html`), demo.html, 'utf8');

  let chromium: typeof import('playwright').chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    console.log('[frontend-evidence] 未安装 playwright，跳过浏览器验收（需要强制实跑时用 --require）');
    return REQUIRE ? 1 : 0;
  }

  let browser: import('playwright').Browser | undefined;
  let launchError = '';
  for (const options of [{}, { channel: 'chrome' }]) {
    try {
      browser = await chromium.launch(options as never);
      break;
    } catch (error) {
      launchError = error instanceof Error ? error.message : String(error);
    }
  }
  if (!browser) {
    console.log('[frontend-evidence] 找不到可用 Chromium/Chrome：' + launchError.split('\n')[0]);
    console.log('[frontend-evidence] 本地可执行 npx playwright install chromium；需要浏览器验收时先安装再运行');
    if (REQUIRE) {
      fs.writeFileSync(REPORT_JSON, JSON.stringify({ status: 'error', reason: 'no-browser', detail: launchError }, null, 2) + '\n');
      return 1;
    }
    return 0;
  }

  const baseline = loadBaseline();
  const known = (asset: string, check: string): boolean =>
    baseline.knownGaps.some((gap) => gap.asset === asset && gap.check === check);

  const results: AssetResult[] = [];
  for (const demo of demos) {
    const assetResult: AssetResult = { asset: demo.id, dir: demo.dir, title: demo.title, status: 'pass', viewports: [] };
    for (const viewport of VIEWPORTS) {
      const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, locale: 'zh-CN' });
      const page = await context.newPage();
      const consoleErrors: string[] = [];
      page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
      page.on('pageerror', (error) => consoleErrors.push(error.message));
      const checks: CheckResult[] = [];
      const record = (name: string): void => { checks.push({ name, status: 'pass' }); };
      const fail = (name: string, detail: string): void => { checks.push({ name, status: 'fail', detail }); };

      try {
        await page.goto(pathToFileURL(path.join(PAGES, `${demo.id}.html`)).href, { waitUntil: 'load' });
        await page.waitForTimeout(50);

        if (consoleErrors.length === 0) record('浏览器控制台零错误');
        else fail('浏览器控制台零错误', consoleErrors.slice(0, 3).join(' | '));

        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        if (overflow.scrollWidth <= overflow.innerWidth + 1) record(`无横向溢出（${viewport.width}px）`);
        else fail(`无横向溢出（${viewport.width}px）`, `scrollWidth ${overflow.scrollWidth} > innerWidth ${overflow.innerWidth}`);

        for (const check of demo.checks) {
          try {
            await check.run({ page, viewport });
            record(check.name);
          } catch (error) {
            fail(check.name, error instanceof Error ? error.message : String(error));
          }
        }

        const axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
        const serious = axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
        const axeName = `axe ${AXE_TAGS.join('/')} 无 serious/critical 违规`;
        if (serious.length === 0) record(axeName);
        else fail(axeName, serious.map((v) => `${v.id}(${v.nodes.length})`).join(', '));

        const screenshotRel = path.join('artifacts', `${demo.id}-${viewport.name}.png`);
        // 截图只框住证据页的实际内容（.evidence），避免整屏留白：报告、资产中心与评审看的是同一张图。
        const shotTarget = page.locator('.evidence').first();
        if (await shotTarget.count() > 0) await shotTarget.screenshot({ path: path.join(EVIDENCE, screenshotRel) });
        else await page.screenshot({ path: path.join(EVIDENCE, screenshotRel), fullPage: true });
        assetResult.viewports.push({ viewport: viewport.name, checks, screenshot: screenshotRel });
      } catch (error) {
        fail('页面加载与断言执行', error instanceof Error ? error.message : String(error));
        assetResult.viewports.push({ viewport: viewport.name, checks, screenshot: '' });
      } finally {
        await context.close();
      }
      for (const check of checks) {
        if (check.status === 'fail' && known(demo.id, check.name)) check.status = 'known-gap';
      }
      if (checks.some((c) => c.status === 'fail')) assetResult.status = 'fail';
      else if (checks.some((c) => c.status === 'known-gap') && assetResult.status === 'pass') assetResult.status = 'known-gap';
    }
    results.push(assetResult);
  }

  await browser.close();

  const failed = results.filter((r) => r.status === 'fail');
  const payload = {
    schema: 'kaiwu.frontend-experience-evidence/1',
    generatedAt: new Date().toISOString(),
    viewports: VIEWPORTS.map((v) => `${v.width}x${v.height}`),
    a11y: `axe-core tags: ${AXE_TAGS.join(', ')}`,
    status: failed.length ? 'fail' : 'pass',
    total: results.length,
    knownGaps: results.filter((r) => r.status === 'known-gap').length,
    failed: failed.map((r) => r.asset),
    assets: results,
  };
  fs.writeFileSync(REPORT_JSON, JSON.stringify(payload, null, 2) + '\n');
  fs.writeFileSync(REPORT_MD, renderMarkdown(payload), 'utf8');

  console.log(`[frontend-evidence] ${results.length - failed.length}/${results.length} 资产通过；报告：${path.relative(process.cwd(), REPORT_JSON)}`);
  for (const item of failed) {
    console.error(`✗ ${item.asset}`);
    for (const viewport of item.viewports) {
      for (const check of viewport.checks.filter((c) => c.status === 'fail')) {
        console.error(`  - [${viewport.viewport}] ${check.name}：${check.detail ?? ''}`);
      }
    }
  }
  const gaps = results.filter((r) => r.status === 'known-gap');
  if (gaps.length) console.log(`[frontend-evidence] 已登记缺陷（baseline.json）：${gaps.map((r) => r.asset).join(', ')}`);
  if (failed.length) return 1;
  return 0;
}

function renderMarkdown(payload: {
  generatedAt: string;
  viewports: string[];
  a11y: string;
  status: string;
  total: number;
  knownGaps: number;
  failed: string[];
  assets: AssetResult[];
}): string {
  const rows = payload.assets
    .map((asset) => {
      const checks = asset.viewports.flatMap((v) => v.checks);
      const passed = checks.filter((c) => c.status === 'pass').length;
      const gaps = checks.filter((c) => c.status === 'known-gap').length;
      const label = asset.status === 'pass' ? 'pass' : asset.status === 'known-gap' ? `pass（已登记 ${gaps} 项缺陷）` : 'fail';
      const shots = asset.viewports.map((v) => (v.screenshot ? `[${v.viewport}](${v.screenshot})` : v.viewport)).join(' · ');
      return `| \`${asset.dir}\` | ${label} | ${passed}/${checks.length} | ${shots} |`;
    })
    .join('\n');
  return `# 前端体验证据报告

> 生成时间：${payload.generatedAt} · 视口：${payload.viewports.join(' / ')} · 无障碍：${payload.a11y} · 已登记缺陷：${payload.knownGaps}
> 结论：${payload.status === 'pass' ? '全部通过（含已登记缺陷）' : `未通过：${payload.failed.join(', ')}`}（${payload.total - payload.failed.length}/${payload.total}）

| 资产 | 结果 | 通过断言 | 截图 |
|---|---|---|---|
${rows}

本报告由 \`npm run evidence\` 生成，截图保存在 \`platform/frontend/evidence/artifacts/\`（不入库）。README 的成熟度只引用本报告与 \`npm run evidence\` 的实际结果。
`;
}

process.exitCode = await main();
