import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Row } from '../src/row.mjs';
import { Row as PublicRow } from '../src/index.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
const findNode = (node, pred) => {
  if (!node || typeof node !== 'object') return null;
  if (pred(node)) return node;
  for (const c of node.children || []) {
    const hit = findNode(c, pred);
    if (hit) return hit;
  }
  return null;
};

test('Row 公开面可从 A01 正门导出', () => {
  assert.equal(PublicRow, Row);
});

test('Row 默认是单行横滚的内容行，子项落在标准轨道内', () => {
  const vnode = Row({ kind: 'content' }, ['A', 'B']);
  assert.equal(vnode.props.class, 'row');
  assert.equal(vnode.props['data-kind'], 'content');
  assert.equal(vnode.props['data-overflow'], 'scroll');
  const track = vnode.children[0];
  assert.equal(track.props.class, 'row__track');
  assert.equal(track.props.tabindex, '0');
  assert.equal(track.props.role, 'group');
  assert.equal(track.children.length, 2);
});

test('overflow=wrap 只允许 content / form 显式声明', () => {
  assert.doesNotThrow(() => Row({ kind: 'content', overflow: 'wrap' }, ['A']));
  assert.doesNotThrow(() => Row({ kind: 'form', overflow: 'wrap' }, ['A']));
  assert.throws(() => Row({ kind: 'actions', overflow: 'wrap' }, ['A']), /不允许 overflow=wrap/);
  assert.throws(() => Row({ kind: 'nav', overflow: 'wrap' }, ['A']), /不允许 overflow=wrap/);
});

test('collapse 只允许 actions，次要操作收进标准 Popover 门户菜单', () => {
  const vnode = Row({ kind: 'actions', overflow: 'collapse', label: '账号操作', secondary: ['删除'] }, ['编辑']);
  const trigger = vnode.children[1];
  const menu = vnode.children[2];
  assert.equal(trigger.tag, 'button');
  assert.equal(trigger.props.class, 'row__more row__more-trigger');
  assert.equal(trigger.props['data-popover-trigger'], 'true');
  assert.equal(trigger.props['aria-expanded'], 'false');
  assert.equal(menu.tag, 'div');
  assert.match(menu.props.class, /\bpopover\b/);
  assert.match(menu.props.class, /\brow__more-menu\b/);
  assert.equal(menu.props.role, 'dialog');
  assert.equal(menu.props['data-placement'], 'bottom-end');
  assert.equal(menu.props.hidden, true);
  assert.equal(vnode.children[0].children.length, 1, '主操作轨道不重复渲染次要操作');
  assert.deepEqual(menu.children, ['删除']);
  assert.throws(() => Row({ kind: 'content', overflow: 'collapse' }, ['A']), /不允许 overflow=collapse/);
  assert.throws(() => Row({ kind: 'actions', overflow: 'scroll', secondary: ['删除'] }, ['A']), /secondary 仅在/);
});

test('表格与行容器样式守住单行契约', () => {
  const rowCss = fs.readFileSync(path.join(root, 'archive/legacy-platform/design-system/A10_design_system/layout/row/default/look.css'), 'utf8');
  assert.match(rowCss, /\.row__track\s*\{[^}]*flex-wrap:\s*nowrap/s);
  assert.match(rowCss, /\.row__track\s*\{[^}]*overflow-x:\s*auto/s);
  assert.match(rowCss, /\.row\[data-overflow="wrap"\]\s+\.row__track\s*\{[^}]*flex-wrap:\s*wrap/s);
  const tableCss = fs.readFileSync(path.join(root, 'archive/legacy-platform/design-system/A10_design_system/components/table/default/look.css'), 'utf8');
  const pagination = tableCss.match(/\.table__pagination\s*\{([^}]*)\}/)?.[1] || '';
  assert.doesNotMatch(pagination, /flex-wrap:\s*wrap/);
  assert.match(pagination, /flex-wrap:\s*nowrap/);
  assert.match(tableCss, /\.table__cell\s*\{[^}]*white-space:\s*nowrap/s);
});
