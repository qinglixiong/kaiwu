#!/usr/bin/env node
// 更新 Button 视觉回归基线（确认结构/样式改动是刻意的，并在提交里审阅差异）
// 用法：node I_delivery/I03_test/tests/update-button-visual-baseline.mjs
import fs from 'node:fs';
import { buildButtonSnapshot, baselineFile } from './button-visual-snapshot.mjs';

const { text } = await buildButtonSnapshot();
fs.writeFileSync(baselineFile, text);
console.log(`✓ 已更新 Button 视觉回归基线：${baselineFile}`);