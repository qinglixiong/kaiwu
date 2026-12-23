#!/usr/bin/env node
// 更新标准组件（S44 前置 + 浮层补齐）视觉回归基线；Button/Table 仍用各自专用脚本
// 用法：node quality/I03_test/tests/update-component-visual-baselines.mjs [component...]
import fs from 'node:fs';
import { buildComponentSnapshot, baselineFileFor } from './component-visual-snapshot.mjs';

const STANDARD = ['input', 'select', 'field', 'dialog', 'tabs', 'tag', 'tooltip', 'toast', 'counter-badge', 'checkbox', 'textarea', 'popover', 'menu'];
const targets = process.argv.slice(2).length ? process.argv.slice(2) : STANDARD;
for (const component of targets) {
  const { text } = await buildComponentSnapshot(component);
  const file = baselineFileFor(component);
  fs.writeFileSync(file, text);
  console.log(`✓ 已更新 ${component} 视觉回归基线：${file}`);
}
