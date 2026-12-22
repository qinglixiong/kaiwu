/**
 * 切换机制的单元测试：validateConfig 纯函数。
 * 证明"多选项并存 + 配置切换"是受门禁守护的：引用不存在的选项会立刻被指出。
 * 轴成员的名字就是目录名；长相的名字是身份（classic/pill），不是序号。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateConfig } from './config.mjs';
const validConfig = {
    frontend: 'web/react',
    apps: {
        'cockpit': { title: '驾驶舱', mount: [{ project: 'cockpit' }] },
    },
    app: 'cockpit',
    design: {
        tokens: 'qoder',
        theme: 'qoder',
        uiSpecs: { button: 'classic' },
        layout: 'dashboard',
    },
    backends: { data: 'memory', auth: 'postgres' },
    deploy: { target: 'full-server' },
    dev: { topology: 'integrated', port: 5173 },
};
test('切换有效：引用的每个选项都存在 → 零错误', () => {
    const errors = validateConfig(validConfig, () => true);
    assert.deepEqual(errors, []);
});
test('切换有效：引用不存在的令牌 → 错误清单指出具体缺失', () => {
    const config = {
        ...validConfig,
        design: { ...validConfig.design, tokens: 'ghost-brand' },
    };
    const errors = validateConfig(config, (p) => !p.includes('ghost-brand'));
    assert.equal(errors.length, 1);
    assert.match(errors[0], /design\/tokens\/ghost-brand/);
});
test('切换有效：引用不存在的组件长相与后端 → 逐条报错', () => {
    const config = {
        ...validConfig,
        design: { ...validConfig.design, uiSpecs: { button: 'ghost' } },
        backends: { ...validConfig.backends, data: 'mongodb' },
    };
    const errors = validateConfig(config, (p) => !p.includes('ghost') && !p.includes('mongodb'));
    assert.equal(errors.length, 2);
    assert.ok(errors.some((e) => e.includes('components/button/ghost')));
    assert.ok(errors.some((e) => e.includes('foundation/backends/mongodb/data.ts')));
});
test('部署目标不存在 → 报错指向 deploys/<目标>/', () => {
    const config = { ...validConfig, deploy: { target: 'lambda' } };
    const errors = validateConfig(config, (p) => !p.includes('lambda'));
    assert.equal(errors.length, 1);
    assert.ok(errors[0].includes('foundation/deploys/lambda'));
});
test('多选项并存：换一套同样有效（新增令牌 + qoder-dark 主题 + pill 长相 + 另一条后端与部署）', () => {
    const switched = {
        frontend: 'web/react',
        apps: { 'cockpit': { title: '驾驶舱', mount: [{ project: 'cockpit' }] } },
        app: 'cockpit',
        design: {
            tokens: 'brand-x',
            theme: 'qoder-dark',
            uiSpecs: { button: 'pill' },
            layout: 'landing',
        },
        backends: { data: 'local', auth: 'remote' },
        deploy: { target: 'edge' },
        dev: { topology: 'separated', port: 5173, backend: { port: 18090 } },
    };
    const errors = validateConfig(switched, () => true);
    assert.deepEqual(errors, []);
});
test('换端/框架：frontend 指向不存在的呈现 → 入口与布局路径报错并带名字', () => {
    const switched = { ...validConfig, frontend: 'web/svelte' };
    const errors = validateConfig(switched, (p) => !p.includes('foundation/frontends/web/svelte/'));
    assert.equal(errors.length, 1);
    assert.match(errors[0], /frontends\/web\/svelte\/shell\/layouts\/dashboard/);
});
test('项目不再设登记轴：挂载的项目目录不存在 → 报错指向 projects/<id>/project.ts；多项目挂载合法', () => {
    const missing = {
        ...validConfig,
        apps: { 'cockpit': { title: '驾驶舱', mount: [{ project: 'ghost' }] } },
    };
    const errors = validateConfig(missing, (p) => !p.includes('ghost'));
    assert.ok(errors.some((e) => e.includes('projects/ghost/project.ts')));
    assert.equal(errors.length, 1);
    const multi = {
        ...validConfig,
        apps: { 'cockpit': { title: '驾驶舱', mount: [{ project: 'cockpit' }, { project: 'client-a' }] } },
    };
    assert.deepEqual(validateConfig(multi, () => true), []);
});
test('入口轴：dev 是开发态保留标识（目录自动发现），不得写进 apps', () => {
    const reserved = {
        ...validConfig,
        apps: { 'cockpit': { title: '驾驶舱', mount: [{ project: 'cockpit' }] }, dev: { title: '开发台', mount: [{ project: 'cockpit' }] } },
        app: 'dev',
    };
    const errors = validateConfig(reserved, () => true);
    assert.ok(errors.some((e) => e.includes('入口 dev 是开发态保留标识')));
});
test('入口轴：开发剖面 dev 不是交付入口，也允许作为当前运行剖面', () => {
    const dev = { ...validConfig, app: 'dev' };
    assert.deepEqual(validateConfig(dev, () => true), []);
});
test('入口轴：app 必须是 apps 的 key（开发剖面除外）；apps 不能为空', () => {
    const noKey = { ...validConfig, app: 'ghost' };
    const errors = validateConfig(noKey, () => true);
    assert.ok(errors.some((e) => e.includes('当前入口 app=ghost')));
    const none = { ...validConfig, apps: {} };
    const empty = validateConfig(none, () => true);
    assert.ok(empty.some((e) => e.includes('apps 至少要声明一个入口')));
});
test('入口轴：挂载的项目必须真实存在；面非法要报错', () => {
    const missing = {
        ...validConfig,
        apps: { 'cockpit': { title: '驾驶舱', mount: [{ project: 'ghost' }] } },
    };
    const errors = validateConfig(missing, (p) => !p.includes('ghost'));
    assert.ok(errors.some((e) => e.includes('projects/ghost/project.ts')));
    assert.equal(errors.length, 1);
    const badFace = {
        ...validConfig,
        apps: { 'cockpit': { title: '驾驶舱', mount: [{ project: 'cockpit', sections: ['admin'] }] } },
    };
    const faceErrors = validateConfig(badFace, () => true);
    assert.ok(faceErrors.some((e) => e.includes('挂载的导航分区非法：admin')));
    const subset = {
        ...validConfig,
        apps: { 'cockpit': { title: '驾驶舱', mount: [{ project: 'cockpit', sections: ['manage'] }] } },
    };
    assert.deepEqual(validateConfig(subset, () => true), []);
});
test('入口轴：入口不挂任何项目 / 缺 title → 报错', () => {
    const noMount = {
        ...validConfig,
        apps: { 'cockpit': { title: '驾驶舱', mount: [] } },
    };
    const errors = validateConfig(noMount, () => true);
    assert.ok(errors.some((e) => e.includes('入口 cockpit 至少要挂一个项目')));
    const noTitle = {
        ...validConfig,
        apps: { 'cockpit': { title: '', mount: [{ project: 'cockpit' }] } },
    };
    assert.ok(validateConfig(noTitle, () => true).some((e) => e.includes('入口 cockpit 缺少 title')));
});
test('多入口并存：同一项目按面拆成多个入口 → 全部有效', () => {
    const multi = {
        ...validConfig,
        apps: {
            'cockpit': { title: '驾驶舱', mount: [{ project: 'cockpit' }] },
            'lab': { title: '内部台', mount: [{ project: 'cockpit', sections: ['business'] }] },
        },
        app: 'lab',
    };
    assert.deepEqual(validateConfig(multi, () => true), []);
});
test('各轴路径按 目录名 解析', () => {
    const paths = [];
    validateConfig(validConfig, (p) => {
        paths.push(p);
        return true;
    });
    assert.ok(paths.includes('projects/cockpit/project.ts'));
    assert.ok(paths.includes('foundation/kernel/design/components/button/classic/spec.ts'));
    assert.ok(paths.includes('foundation/frontends/web/react/shell/layouts/dashboard/Layout.tsx'));
    assert.ok(paths.includes('foundation/backends/memory/data.ts'));
    assert.ok(paths.includes('foundation/backends/postgres/auth.ts'));
    assert.ok(paths.includes('foundation/deploys/full-server'));
});
test('开发形态：一体化只允许一个入口，不得声明独立后端端口', () => {
    const bad = { ...validConfig, dev: { topology: 'integrated', port: 5173, backend: { port: 18090 } } };
    const errors = validateConfig(bad, () => true);
    assert.ok(errors.some((e) => e.includes('一体化形态不得声明 dev.backend')));
});
test('开发形态：前后端分离必须声明后端端口，且不能与前端入口相同', () => {
    const missing = { ...validConfig, dev: { topology: 'separated', port: 5173 } };
    assert.ok(validateConfig(missing, () => true).some((e) => e.includes('必须声明合法的 dev.backend.port')));
    const same = { ...validConfig, dev: { topology: 'separated', port: 5173, backend: { port: 5173 } } };
    assert.ok(validateConfig(same, () => true).some((e) => e.includes('不能与 dev.port 相同')));
    const ok = { ...validConfig, dev: { topology: 'separated', port: 5173, backend: { port: 18090 } } };
    assert.deepEqual(validateConfig(ok, () => true), []);
});
