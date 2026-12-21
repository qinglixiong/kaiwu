/**
 * 开发形态契约（纯逻辑）：一个产品只有一个入口；一体化同进程同源，前后端分离才存在独立后端端口。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveDevPlan } from './dev.mjs';
test('一体化：只有一个入口端口，不产生独立后端端口与代理', () => {
    const plan = resolveDevPlan({ topology: 'integrated', port: 5173 });
    assert.deepEqual(plan, { topology: 'integrated', entryPort: 5173, backendPort: null, proxyTarget: null });
});
test('前后端分离：用户入口是前端端口，后端端口只作为 /api 转发目标', () => {
    const plan = resolveDevPlan({ topology: 'separated', port: 5173, backend: { port: 18090 } });
    assert.deepEqual(plan, {
        topology: 'separated',
        entryPort: 5173,
        backendPort: 18090,
        proxyTarget: 'http://localhost:18090',
    });
});
test('非法 dev 配置直接拒绝，不猜测', () => {
    assert.throws(() => resolveDevPlan({ topology: 'integrated', port: 5173, backend: { port: 18090 } }), /不得声明 dev\.backend/);
    assert.throws(() => resolveDevPlan({ topology: 'separated', port: 5173 }), /必须声明合法的 dev\.backend\.port/);
    assert.throws(() => resolveDevPlan({ topology: 'separated', port: 5173, backend: { port: 5173 } }), /不能与 dev\.port 相同/);
    assert.throws(() => resolveDevPlan({ topology: 'integrated', port: 0 }), /dev\.port 非法/);
});
