import assert from 'node:assert/strict';
import test from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createReactCascadeDropdownBinding } from '../src/bindings/react.ts';
import type { CascadeDropdownData } from '../src/dropdown.ts';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CascadeDropdown = createReactCascadeDropdownBinding(React) as unknown as (props: Record<string, unknown>) => React.ReactElement;
const renderCascadeDropdown = (value: CascadeDropdownData): string => {
  const { key, ...rest } = value;
  return renderToStaticMarkup(React.createElement(CascadeDropdown, { dropdownKey: key, ...rest }));
};

const BINDING = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/bindings/react.ts'), 'utf8');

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
  const html = renderCascadeDropdown(data);
  assert.match(html, /class="kw-cdrop__trigger"/);
  assert.match(html, /data-kw-cdrop-trigger="ov-cdrop"/);
  assert.match(html, /data-kw-cdrop-level="1"/);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /aria-controls="ov-cdrop-panel"/);
});

test('浮层默认隐藏，React SSR 转义候选标签不注入脚本', () => {
  const html = renderCascadeDropdown({
    ...data,
    levels: data.levels.map((lv, i) => i === 0
      ? { ...lv, options: [{ id: 'x', label: '较长名称</script><script>alert(1)</script>' }] }
      : lv),
  });
  assert.match(html, /class="kw-cdrop"/);
  assert.match(html, /data-kw-cdrop="ov-cdrop"/);
  assert.match(html, /\u003c\/script\u003e\u003cscript\u003ealert\(1\)\u003c\/script\u003e|&lt;\/script&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<\/script><script>alert\(1\)<\/script>/);
});

test('绑定：hover 预览、click 确认、Esc 关闭、小屏下钻与键盘均具备', () => {
  assert.match(BINDING, /onSelect\?\.\(/);
  assert.match(BINDING, /setTimeout/, 'hover 延迟归绑定');
  assert.match(BINDING, /Escape/);
  assert.match(BINDING, /window\.innerWidth <= 720/, '小屏下钻判定归绑定');
  assert.doesNotMatch(BINDING + renderCascadeDropdown(data), /[▦▤▣◫＋☰◐✖×]/);
});

test('绑定：三态契约、hover→click 升级与重绘后重新定位', () => {
  assert.match(BINDING, /initialTriggerState/);
  assert.match(BINDING, /decideDismiss/);
  assert.match(BINDING, /decideTriggerClick\(/);
  assert.match(BINDING, /decideTriggerHover\(/);
  assert.match(BINDING, /decidePointerLeave\(/);
  assert.match(BINDING, /addEventListener\('resize', onResize\)/);
});

test('严格消费平台统一触发契约，不私藏第二份状态机', () => {
  assert.match(BINDING, /from '.*primitives\/trigger-contract\/index\.ts'/);
  assert.doesNotMatch(BINDING, /initialDropdownState|DROPDOWN_STATE_MACHINE/);
});
