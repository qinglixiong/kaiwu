import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadAppContext } from '../../app/context.ts';
import { navigationRegistry } from '../../app/registry.ts';
import { assetsModule } from '../../modules/assets/index.ts';

test('资产中心声明投影：槽位目录、外壳、组件、主题与契约都直接投影现行声明', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-assets-proj-')));
  try {
    const ctx = await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir });
    const reg = navigationRegistry(ctx);
    assert.deepEqual(reg.diagnostics, [], '资产中心动态导航声明不应有诊断');
    const navIds = [...reg.sections[0]!.items].flatMap((item) => item.children ?? []).map((item) => item.id);
    assert.ok(navIds.includes('assets.cat.slot'));
    assert.ok(navIds.includes('assets.cat.component'));
    assert.ok(navIds.includes('assets.cat.theme'));
    assert.ok(navIds.includes('assets.cat.contract'));

    const page = (params: Record<string, string> = {}) => assetsModule.pages['assets.catalog']!(ctx, params).html;
    const slots = page();
    assert.ok(slots.includes('槽位目录'));
    assert.ok(!slots.includes('项平台能力资产'), '资产中心内容区不再插入多余的页头说明');
    assert.ok(slots.includes('primary-nav') && slots.includes('detail-panel') && slots.includes('user-menu'));
    const slotDetail = page({ slot: 'primary-nav' });
    assert.ok(slotDetail.includes('console') && slotDetail.includes('topnav'));
    assert.ok(slotDetail.includes('side-panel') && slotDetail.includes('menubar'));
    const brandDetail = page({ slot: 'brand' });
    assert.ok(brandDetail.includes('品牌标识') && brandDetail.includes('开物 Kaiwu'));
    assert.ok(brandDetail.includes('应用场景') && brandDetail.includes('主要操作按钮') && brandDetail.includes('输入框焦点') && brandDetail.includes('kw-btn is-primary'));
    assert.ok(brandDetail.includes('品牌主色') && brandDetail.includes('主要按钮、选中态') && brandDetail.includes('界面正文字体'));
    assert.ok(brandDetail.includes('技术信息（专业查看）') && brandDetail.includes('data-tip='));
    assert.ok(brandDetail.includes('--kw-s-color-brand-fill') && brandDetail.includes('#316e50') && brandDetail.includes('#5cb870'));
    assert.ok(brandDetail.includes('project-switcher') && brandDetail.includes('side-switcher') && brandDetail.includes('project-menu'));
    assert.ok(brandDetail.includes('kaiwu.brand.json'));

    const shell = page({ asset: 'console', story: 'overview' });
    assert.ok(shell.includes('外壳声明投影') && shell.includes('物理区域') && shell.includes('槽位绑定'));
    assert.ok(shell.includes('导航承载能力'));

    const component = page({ component: 'table' });
    assert.ok(component.includes('状态矩阵') && component.includes('--table-bg') && component.includes('selected'));

    const theme = page({ 'theme-id': 'cockpit-theme' });
    assert.ok(theme.includes('浅色') && theme.includes('深色') && theme.includes('--kw-s-color-surface-canvas'));

    const contract = page({ contract: 'shell-slots' });
    assert.ok(contract.includes('shell-slots') && contract.includes('kaiwu.shell-slots/1'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
