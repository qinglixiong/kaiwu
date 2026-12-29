import assert from 'node:assert/strict';
import test from 'node:test';
import { renderCascadeDropdown, renderCascadeDropdownTrigger } from '../src/dropdown.ts';
import type { CascadeDropdownData } from '../src/dropdown.ts';
import { CASCADE_DROPDOWN_RUNTIME } from '../src/runtime.ts';
import { TRIGGER_STATE_MACHINE } from '../../../primitives/trigger-contract/index.ts';

const data: CascadeDropdownData = {
  key: 'ov-cdrop',
  ariaLabel: '资产总览导航',
  browse: ['console', 'slot', 'project-switcher'],
  open: ['console', 'slot', 'project-switcher'],
  levels: [
    { id: 'shell', ariaLabel: '外壳', options: [{ id: 'console', label: 'Console 五区布局' }, { id: 'topnav', label: '顶栏 + 内容区布局' }] },
    { id: 'facet', ariaLabel: '资产面', options: [{ id: 'theme', label: '主题' }, { id: 'slot', label: '槽位' }] },
    { id: 'item', ariaLabel: '下一级', options: [{ id: 'brand', label: '品牌标识' }, { id: 'project-switcher', label: '项目切换' }],
      transitions: {
        'console:slot': [{ id: 'brand', label: '品牌标识' }, { id: 'project-switcher', label: '项目切换' }],
        'topnav:theme': [{ id: 'light', label: '浅色' }, { id: 'dark', label: '深色' }],
      } },
  ],
};

test('行末触发器对齐标准行，具备 aria-expanded 与 aria-controls 指向', () => {
  const trigger = renderCascadeDropdownTrigger({ key: 'ov-cdrop', level: 1, ariaLabel: '展开资产面' });
  assert.match(trigger, /class="kw-cdrop__trigger"/);
  assert.match(trigger, /data-kw-cdrop-level="1"/);
  assert.match(trigger, /aria-expanded="false"/);
  assert.match(trigger, /aria-controls="ov-cdrop-panel"/);
});

test('浮层默认隐藏，声明数据带复合键 transitions 且转义标签闭合', () => {
  const html = renderCascadeDropdown({
    ...data,
    levels: data.levels.map((lv, i) => i === 0
      ? { ...lv, options: [{ id: 'x', label: '较长名称</script><script>alert(1)</script>' }] }
      : lv),
  });
  assert.match(html, /data-kw-cdrop="ov-cdrop" hidden/);
  assert.match(html, /console:slot/);
  assert.match(html, /\\u003c\/script/);
  assert.doesNotMatch(html, /<\/script><script>alert\(1\)<\/script>/);
});

test('运行时：hover 预览、click 确认、Esc 关闭、小屏下钻与键盘均具备', () => {
  assert.match(CASCADE_DROPDOWN_RUNTIME, /kw:cascade-change/);
  assert.match(CASCADE_DROPDOWN_RUNTIME, /HOVER_DELAY/);
  assert.match(CASCADE_DROPDOWN_RUNTIME, /data-kw-cdrop-back/);
  assert.match(CASCADE_DROPDOWN_RUNTIME, /Escape/);
  assert.match(CASCADE_DROPDOWN_RUNTIME, /ArrowRight/);
  assert.doesNotMatch(CASCADE_DROPDOWN_RUNTIME + renderCascadeDropdown(data), /[▦▤▣◫＋☰◐✖×]/);
});

test('运行时：三态契约、hover→click 升级、pinned 不随指针离开收起、跨重绘意图与画布遮罩', () => {
  assert.match(CASCADE_DROPDOWN_RUNTIME, /var mode = 'closed'/);
  assert.match(CASCADE_DROPDOWN_RUNTIME, /hover 已开时 click 升级为 pinned/);
  assert.match(CASCADE_DROPDOWN_RUNTIME, /decidePointerLeave\(state\)\.action !== 'close'/);
  assert.match(CASCADE_DROPDOWN_RUNTIME, /window\.__kwCdropIntent/);
  assert.match(CASCADE_DROPDOWN_RUNTIME, /data-kw-cdrop-shield/);
  assert.match(CASCADE_DROPDOWN_RUNTIME, /data-kw-cdrop-sig/);
  assert.match(CASCADE_DROPDOWN_RUNTIME, /backBtn\.hidden = drill <= 0/);
  assert.match(CASCADE_DROPDOWN_RUNTIME, /window\.addEventListener\('resize', reposition\)/);
  assert.ok(CASCADE_DROPDOWN_RUNTIME.includes(TRIGGER_STATE_MACHINE), '运行时必须内联平台统一触发契约的唯一源码');
  assert.match(CASCADE_DROPDOWN_RUNTIME, /var state = initialTriggerState\(\)/);
});

test('严格消费平台统一触发契约，不私藏第二份状态机', () => {
  assert.match(CASCADE_DROPDOWN_RUNTIME, /decideTriggerHover\(state, level\)\.action === 'open'/);
  assert.match(CASCADE_DROPDOWN_RUNTIME, /decideTriggerClick\(state, level\)/);
  assert.match(CASCADE_DROPDOWN_RUNTIME, /decidePointerLeave\(state\)/);
  assert.doesNotMatch(CASCADE_DROPDOWN_RUNTIME, /initialDropdownState|DROPDOWN_STATE_MACHINE/);
});
