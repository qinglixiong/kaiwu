import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.ts')) {
      return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'strip' }) };
    }
    return nextLoad(url, context);
  },
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_TAB_STATE, tabIdFor, openTab, activateTab, setTabDirty, togglePin, closeTab, closeOtherTabs, closeRightTabs, retainContextTabs, overflowTabs,
} from '../src/tabs.ts';
import type { TabState } from '../src/tabs.ts';

function seed(): TabState {
  let s = EMPTY_TAB_STATE;
  s = openTab(s, { viewId: 'workbench.home', title: '工作台', contextKey: 'org1/ws1' });
  s = openTab(s, { viewId: 'projects.list', title: '我的项目', contextKey: 'org1/ws1' });
  s = openTab(s, { viewId: 'project.overview', title: '项目概览', contextKey: 'org1/ws1' });
  return s;
}

describe('SHELL-04 Tabstrip 状态机', () => {
  it('标签身份由上下文 + 视图决定，重复打开复用并激活', () => {
    let s = seed();
    assert.equal(s.tabs.length, 3);
    assert.equal(s.activeId, tabIdFor('project.overview', 'org1/ws1'));
    s = openTab(s, { viewId: 'workbench.home', title: '工作台', contextKey: 'org1/ws1' });
    assert.equal(s.tabs.length, 3);
    assert.equal(s.activeId, tabIdFor('workbench.home', 'org1/ws1'));
    const otherCtx = openTab(s, { viewId: 'workbench.home', title: '工作台', contextKey: 'org1/ws2', activate: false });
    assert.equal(otherCtx.tabs.length, 4);
    assert.equal(otherCtx.activeId, s.activeId);
  });

  it('关闭当前标签后激活邻近标签；不存在/不可关闭/固定标签不关闭', () => {
    let s = seed();
    s = activateTab(s, tabIdFor('projects.list', 'org1/ws1'));
    const out = closeTab(s, tabIdFor('projects.list', 'org1/ws1'));
    assert.equal(out.closed, true);
    assert.equal(out.state.activeId, tabIdFor('project.overview', 'org1/ws1'));
    const missing = closeTab(out.state, 'nope');
    assert.equal(missing.closed, false);
    let s2 = openTab(out.state, { viewId: 'readonly', title: '只读', contextKey: 'org1/ws1', closable: false });
    assert.equal(closeTab(s2, tabIdFor('readonly', 'org1/ws1')).closed, false);
    s2 = togglePin(s2, tabIdFor('workbench.home', 'org1/ws1'));
    assert.equal(closeTab(s2, tabIdFor('workbench.home', 'org1/ws1')).closed, false);
  });

  it('脏标签未 force 时阻断关闭，force 后放行', () => {
    let s = seed();
    const id = tabIdFor('project.overview', 'org1/ws1');
    s = setTabDirty(s, id, true);
    const blocked = closeTab(s, id);
    assert.equal(blocked.closed, false);
    assert.equal(blocked.blocked, true);
    const forced = closeTab(s, id, { force: true });
    assert.equal(forced.closed, true);
    assert.equal(forced.state.tabs.length, 2);
  });

  it('关闭其他与关闭右侧保留固定标签，脏内容整批阻断', () => {
    let s = seed();
    s = togglePin(s, tabIdFor('workbench.home', 'org1/ws1'));
    s = setTabDirty(s, tabIdFor('project.overview', 'org1/ws1'), true);
    const keep = tabIdFor('projects.list', 'org1/ws1');
    assert.equal(closeOtherTabs(s, keep).blocked, true);
    const forced = closeOtherTabs(s, keep, { force: true });
    assert.equal(forced.closed, true);
    assert.deepEqual(forced.state.tabs.map((t) => t.id), [tabIdFor('workbench.home', 'org1/ws1'), keep]);
    let s3 = seed();
    const right = closeRightTabs(s3, tabIdFor('workbench.home', 'org1/ws1'));
    assert.equal(right.closed, true);
    assert.equal(right.state.tabs.length, 1);
    assert.equal(right.state.activeId, tabIdFor('workbench.home', 'org1/ws1'));
  });

  it('上下文切换只保留当前上下文标签并修正激活项', () => {
    let s = seed();
    s = openTab(s, { viewId: 'workbench.home', title: '工作台', contextKey: 'org1/ws2' });
    const switched = retainContextTabs(s, 'org1/ws2');
    assert.deepEqual(switched.tabs.map((t) => t.id), [tabIdFor('workbench.home', 'org1/ws2')]);
    assert.equal(switched.activeId, tabIdFor('workbench.home', 'org1/ws2'));
    assert.equal(retainContextTabs(switched, 'org1/ws2'), switched);
  });

  it('标签溢出按可用宽度划分可见与溢出菜单，不压缩到不可读', () => {
    const s = seed();
    const fit = overflowTabs(s, 600, 120);
    assert.deepEqual(fit.overflowIds, []);
    const tight = overflowTabs(s, 260, 120);
    assert.deepEqual(tight.visibleIds, [tabIdFor('workbench.home', 'org1/ws1'), tabIdFor('projects.list', 'org1/ws1')]);
    assert.deepEqual(tight.overflowIds, [tabIdFor('project.overview', 'org1/ws1')]);
    assert.equal(overflowTabs(s, 100, 0).visibleIds.length, 3);
  });
});
