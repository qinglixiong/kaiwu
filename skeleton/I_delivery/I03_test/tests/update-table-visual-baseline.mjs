#!/usr/bin/env node
// 更新 Table 视觉回归基线（确认结构/样式改动是刻意的，并在提交里审阅差异）
import fs from 'node:fs';
import { buildTableSnapshot, baselineFile } from './table-visual-snapshot.mjs';

const { text } = await buildTableSnapshot();
fs.writeFileSync(baselineFile, text);
console.log(`✓ 已更新 Table 视觉回归基线：${baselineFile}`);