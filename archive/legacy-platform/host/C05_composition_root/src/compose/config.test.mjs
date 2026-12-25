/**
 * 切换机制的单元测试：validateConfig 纯函数。
 * 证明"多选项并存 + 配置切换"是受门禁守护的：引用不存在/未登记口径的选项会立刻被指出。
 * 轴成员的名字就是目录名或选择器口径键；不设别名表。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateConfig } from './config.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../../../..');
const existsReal = (p) => fs.existsSync(path.isAbsolute(p) ? p : path.join(repoRoot, p));

const validConfig = {
    app: 'cockpit',
    design: { shell: 'console', theme: 'standard' },
    backends: { data: 'file', auth: 'local' },
    deploy: { target: 'full-server' },
    dev: { topology: 'integrated', port: 5180 },
    apps: {
        cockpit: { title: '驾驶舱', mount: [{ project: 'cockpit' }] },
    },
};

test('切换有效：引用的每个外壳/主题/后端/部署目标都存在或属于已登记口径 → 零错误', () => {
    const errors = validateConfig(validConfig, () => true);
    assert.deepEqual(errors, []);
});

test('切换有效：引用不存在的外壳套 → 错误清单指向 shells/<套>', () => {
    const config = { ...validConfig, design: { shell: 'ghost-shell', theme: 'standard' } };
    const errors = validateConfig(config, (p) => !p.includes('ghost-shell'));
    assert.equal(errors.length, 1);
    assert.match(errors[0], /shells\/ghost-shell/);
});

test('切换有效：引用不存在的主题 → 错误清单指向 themes/<主题>', () => {
    const config = { ...validConfig, design: { shell: 'console', theme: 'ghost-brand' } };
    const errors = validateConfig(config, (p) => !p.includes('ghost-brand'));
    assert.equal(errors.length, 1);
    assert.match(errors[0], /themes\/ghost-brand/);
});

test('后端口径：未登记的数据/认证后端 → 逐条报错', () => {
    const config = {
        ...validConfig,
        backends: { data: 'mongodb', auth: 'remote' },
    };
    const errors = validateConfig(config, () => true);
    assert.equal(errors.length, 2);
    assert.ok(errors.some((e) => e.includes('数据后端不支持：mongodb')));
    assert.ok(errors.some((e) => e.includes('认证后端不支持：remote')));
});

test('部署目标不存在 → 报错指向已登记目标清单', () => {
    const config = { ...validConfig, deploy: { target: 'lambda' } };
    const errors = validateConfig(config, () => true);
    assert.equal(errors.length, 1);
    assert.ok(errors[0].includes('部署目标不支持：lambda'));
});

test('多选项并存：换一套同样有效（另一条后端 + 另一个部署目标 + 分离形态）', () => {
    const switched = {
        app: 'cockpit',
        design: { shell: 'cooladmin', theme: 'admin-blue' },
        backends: { data: 'sqlite', auth: 'memory' },
        deploy: { target: 'edge' },
        dev: { topology: 'separated', port: 5180, backend: { port: 18090 } },
        apps: { cockpit: { title: '驾驶舱', mount: [{ project: 'cockpit' }] } },
    };
    const errors = validateConfig(switched, () => true);
    assert.deepEqual(errors, []);
});

test('项目不再设登记轴：挂载的项目 manifest 不存在 → 报错指向 projects/<id>/project.json；多项目挂载合法', () => {
    const missing = {
        ...validConfig,
        apps: { cockpit: { title: '驾驶舱', mount: [{ project: 'ghost' }] } },
    };
    const errors = validateConfig(missing, (p) => !p.includes('ghost'));
    assert.ok(errors.some((e) => e.includes('projects/ghost/project.json')));
    assert.equal(errors.length, 1);
    const multi = {
        ...validConfig,
        apps: { cockpit: { title: '驾驶舱', mount: [{ project: 'cockpit' }, { project: 'client-a' }] } },
    };
    assert.deepEqual(validateConfig(multi, () => true), []);
});

test('入口轴：dev 是开发态保留标识（目录自动发现），不得写进 apps', () => {
    const reserved = {
        ...validConfig,
        apps: {
            cockpit: { title: '驾驶舱', mount: [{ project: 'cockpit' }] },
            dev: { title: '开发台', mount: [{ project: 'cockpit' }] },
        },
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
        apps: { cockpit: { title: '驾驶舱', mount: [{ project: 'ghost' }] } },
    };
    const errors = validateConfig(missing, (p) => !p.includes('ghost'));
    assert.ok(errors.some((e) => e.includes('projects/ghost/project.json')));
    assert.equal(errors.length, 1);
    const badFace = {
        ...validConfig,
        apps: { cockpit: { title: '驾驶舱', mount: [{ project: 'cockpit', sections: ['admin'] }] } },
    };
    const faceErrors = validateConfig(badFace, () => true);
    assert.ok(faceErrors.some((e) => e.includes('挂载的导航分区非法：admin')));
    const subset = {
        ...validConfig,
        apps: { cockpit: { title: '驾驶舱', mount: [{ project: 'cockpit', sections: ['manage'] }] } },
    };
    assert.deepEqual(validateConfig(subset, () => true), []);
});

test('入口轴：入口不挂任何项目 / 缺 title → 报错', () => {
    const noMount = {
        ...validConfig,
        apps: { cockpit: { title: '驾驶舱', mount: [] } },
    };
    const errors = validateConfig(noMount, () => true);
    assert.ok(errors.some((e) => e.includes('入口 cockpit 至少要挂一个项目')));
    const noTitle = {
        ...validConfig,
        apps: { cockpit: { title: '', mount: [{ project: 'cockpit' }] } },
    };
    assert.ok(validateConfig(noTitle, () => true).some((e) => e.includes('入口 cockpit 缺少 title')));
});

test('多入口并存：同一项目按面拆成多个入口 → 全部有效', () => {
    const multi = {
        ...validConfig,
        apps: {
            cockpit: { title: '驾驶舱', mount: [{ project: 'cockpit' }] },
            lab: { title: '内部台', mount: [{ project: 'cockpit', sections: ['business'] }] },
        },
        app: 'lab',
    };
    assert.deepEqual(validateConfig(multi, () => true), []);
});

test('各轴路径按目录名解析（真实仓库存在性）', () => {
    const paths = [];
    validateConfig(validConfig, (p) => {
        paths.push(p);
        return existsReal(p);
    });
    const endsWith = (suffix) => paths.some((p) => p.endsWith(suffix));
    assert.ok(endsWith(path.join('projects/cockpit/project.json')));
    assert.ok(endsWith(path.join('platform/design-system/A10_design_system/shells/console/passport.json')));
    assert.ok(endsWith(path.join('platform/design-system/A10_design_system/themes/standard/theme.json')));
});

test('开发形态：一体化只允许一个入口，不得声明独立后端端口', () => {
    const bad = { ...validConfig, dev: { topology: 'integrated', port: 5180, backend: { port: 18090 } } };
    const errors = validateConfig(bad, () => true);
    assert.ok(errors.some((e) => e.includes('一体化形态不得声明 dev.backend')));
});

test('开发形态：前后端分离必须声明后端端口，且不能与前端入口相同', () => {
    const missing = { ...validConfig, dev: { topology: 'separated', port: 5180 } };
    assert.ok(validateConfig(missing, () => true).some((e) => e.includes('必须声明合法的 dev.backend.port')));
    const same = { ...validConfig, dev: { topology: 'separated', port: 5180, backend: { port: 5180 } } };
    assert.ok(validateConfig(same, () => true).some((e) => e.includes('不能与 dev.port 相同')));
    const ok = { ...validConfig, dev: { topology: 'separated', port: 5180, backend: { port: 18090 } } };
    assert.deepEqual(validateConfig(ok, () => true), []);
});

test('后端口径：kv 认证后端已登记；CORS 白名单 Origin 合法放行、非法拒绝', () => {
    const kv = { ...validConfig, backends: { data: 'file', auth: 'kv' } };
    assert.deepEqual(validateConfig(kv, () => true), []);
    const badOrigin = { ...validConfig, cors: { allowedOrigins: ['not-a-url'] } };
    assert.ok(validateConfig(badOrigin, () => true).some((e) => e.includes('非法 Origin')));
    const okCors = { ...validConfig, cors: { allowedOrigins: ['https://app.example.com'] } };
    assert.deepEqual(validateConfig(okCors, () => true), []);
});
