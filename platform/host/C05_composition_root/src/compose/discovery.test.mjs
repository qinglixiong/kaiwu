/**
 * 003 发现与装配分离：项目结构发现、开发态剖面、独立后端进程启动分类的纯函数回归。
 * 不碰真实进程/文件系统——文件扫描在 tools/project-discovery.mjs，真实探测在 tools/api-face.mjs。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEV_APP_ID, devAppEntry, resolveDiscoveredProjects } from './discovery.mjs';
import { classifyBackendListener } from './ports.mjs';
const manifest = (id, patch = {}) => ({
    id,
    title: id,
    defaultRoute: '/',
    ...patch,
});
test('发现：只保留合规项目，空目录/缺声明/id 不符/缺 title/无模块 → 安静跳过不抛错', () => {
    const result = resolveDiscoveredProjects([
        { dirName: 'good', manifest: manifest('good') },
        { dirName: 'empty', reason: '缺 project.ts' },
        { dirName: 'noexport', manifest: null },
        { dirName: 'wrong', manifest: manifest('other') },
        { dirName: 'untitled', manifest: manifest('untitled', { title: ' ' }) },
        { dirName: 'badroute', manifest: manifest('badroute', { defaultRoute: 'no-slash' }) },
        { dirName: 'nomodules', manifest: manifest('nomodules'), hasModules: false },
    ]);
    assert.deepEqual(result.projects.map((item) => item.id), ['good']);
    assert.equal(result.skipped.length, 6);
    const reasons = Object.fromEntries(result.skipped.map((item) => [item.dirName, item.reason]));
    assert.match(reasons.wrong, /必须等于目录名/);
    assert.match(reasons.noexport, /未导出 project\/manifest/);
    assert.match(reasons.nomodules, /没有可加载的模块/);
});
test('发现：按 project.ts 的 order 升序排序，缺省 order 排最后，同 order 按 id 兜底', () => {
    const result = resolveDiscoveredProjects([
        { dirName: 'b', manifest: manifest('b', { order: 20 }) },
        { dirName: 'z', manifest: manifest('z') },
        { dirName: 'a', manifest: manifest('a', { order: 10 }) },
        { dirName: 'c', manifest: manifest('c', { order: 20 }) },
    ]);
    assert.deepEqual(result.projects.map((item) => item.id), ['a', 'b', 'c', 'z']);
});
test('开发态剖面：全量挂载合规项目、保留默认入口壳、入口 id 固定 dev', () => {
    const shell = { topActions: [{ id: 'theme', label: '深浅色' }] };
    const entry = devAppEntry([manifest('a', { order: 1 }), manifest('b', { order: 2 })], shell);
    assert.equal(DEV_APP_ID, 'dev');
    assert.equal(entry.title, '开发态');
    assert.deepEqual(entry.mount, [{ project: 'a' }, { project: 'b' }]);
    assert.deepEqual(entry.shell, shell);
});
test('独立后端进程分类：健康即复用（不碰已有常驻）', () => {
    const verdict = classifyBackendListener({ healthy: true, listeners: [{ pid: 1, ours: false }], pidFilePid: 2 });
    assert.equal(verdict.action, 'reuse');
    assert.deepEqual(verdict.stalePids, []);
    assert.deepEqual(verdict.foreignPids, []);
});
test('独立后端进程分类：端口空闲 → 启动；只有自家遗留/pid 文件进程 → 清场重启', () => {
    assert.equal(classifyBackendListener({ healthy: false, listeners: [] }).action, 'start');
    const stale = classifyBackendListener({ healthy: false, listeners: [{ pid: 11, ours: true }], pidFilePid: 11 });
    assert.equal(stale.action, 'restart');
    assert.deepEqual(stale.stalePids, [11]);
    const zombie = classifyBackendListener({ healthy: false, listeners: [], pidFilePid: 12 });
    assert.equal(zombie.action, 'restart');
    assert.deepEqual(zombie.stalePids, [12]);
});
test('独立后端进程分类：外来程序占用 → 拒绝，不混入自家清理名单', () => {
    const foreign = classifyBackendListener({ healthy: false, listeners: [{ pid: 21, ours: false }] });
    assert.equal(foreign.action, 'reject');
    assert.deepEqual(foreign.foreignPids, [21]);
    assert.deepEqual(foreign.stalePids, []);
    const mixed = classifyBackendListener({ healthy: false, listeners: [{ pid: 21, ours: false }, { pid: 22, ours: true }], pidFilePid: 22 });
    assert.equal(mixed.action, 'reject');
    assert.deepEqual(mixed.foreignPids, [21]);
    assert.deepEqual(mixed.stalePids, []);
});
