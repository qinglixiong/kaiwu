import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkProjectDir, gateProfile, validateProjectContext } from '../src/admission.ts';

type Json = Record<string, any>;

function write(root: string, rel: string, content: string | Json): void {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, typeof content === 'string' ? content : JSON.stringify(content, null, 2) + '\n', 'utf8');
}

function baseConfig(): Json {
  return {
    schema: 'kaiwu.product/2',
    id: 'demo-product',
    name: 'Demo Product',
    kind: 'node-service',
    maturity: 'prototype',
    role: '测试用最小产品',
    runtimeTargets: [{ runtime: 'node', version: '>=24.0.0', entrypoint: 'server.ts' }],
    sourcePolicy: { language: 'typescript', moduleSystem: 'esm' },
    commands: {
      typecheck: ['npm', 'run', 'typecheck'],
      build: ['node', 'build.ts'],
      test: ['node', '--test', 'tests/app.test.ts'],
      check: ['node', 'check.ts'],
      start: ['node', 'server.ts'],
    },
    contracts: [
      { type: 'json-schema', path: 'contracts/app.schema.json', version: '1.0.0', consumers: ['backend'] },
    ],
    capabilities: [],
    paths: { sourceRoots: ['src'], tests: ['tests'], generated: ['dist'], runtimeData: ['data'] },
    modules: [
      {
        id: 'core',
        responsibility: '核心领域与用例',
        entrypoint: 'src/core.ts',
        publicExports: ['src/core.ts'],
        dependsOn: [],
        contracts: ['contracts/app.schema.json'],
      },
    ],
    environment: [{ name: 'PORT', type: 'number', required: false, description: 'HTTP 监听端口' }],
    deploymentProfiles: [
      { id: 'local', target: 'local', runtime: 'node', start: ['node', 'server.ts'], outputs: ['dist'] },
    ],
    aiInstructions: [{ path: 'AGENTS.md', purpose: 'AI 入口与边界' }],
    projectContext: 'project-context.json',
    templateProvenance: {
      schema: 'kaiwu.template-provenance/1',
      templateId: 'node-service',
      templateVersion: '1.0.0',
      sourceDigest: 'a'.repeat(64),
      generatedAt: '2026-12-26T00:00:00.000Z',
    },
  };
}

function validContext(projectId = 'demo-product'): Json {
  return {
    schema: 'kaiwu.project-context/1',
    projectId,
    updatedAt: '2026-12-26T00:00:00.000Z',
    intent: '提供可独立运行的最小服务',
    entries: [
      { id: 'req-health', kind: 'user-requirement', statement: '提供健康检查接口', status: 'confirmed', source: '用户' },
      { id: 'dec-node', kind: 'approved-decision', statement: '采用 Node 24+ 与 TypeScript', status: 'approved', approvedBy: '用户' },
      { id: 'sug-cache', kind: 'ai-suggestion', statement: '后续可引入缓存', status: 'open' },
    ],
    acceptance: [{ id: 'acc-health', statement: 'GET /health 返回 200', status: 'pending' }],
    evidence: [{ kind: 'test', summary: '单元测试待运行', result: 'not-run' }],
  };
}

function makeProject(mutate?: (config: Json, root: string) => void): { root: string; config: Json } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-gate-v2-'));
  const config = baseConfig();
  write(root, 'server.ts', 'export {};\n');
  write(root, 'build.ts', 'export {};\n');
  write(root, 'check.ts', 'export {};\n');
  write(root, 'src/core.ts', 'export const ok = true;\n');
  write(root, 'tests/app.test.ts', 'export {};\n');
  write(root, 'contracts/app.schema.json', { $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'object' });
  write(root, 'AGENTS.md', '# AGENTS\n');
  write(root, 'README.md', '# Demo\n');
  write(root, 'package.json', { name: 'demo-product', type: 'module' });
  write(root, 'project-context.json', validContext());
  if (mutate) mutate(config, root);
  write(root, 'project.config.json', config);
  return { root, config };
}

function check(root: string, options: Record<string, unknown> = {}) {
  return checkProjectDir(root, options);
}

function withProject(mutate: (config: Json, root: string) => void, run: (root: string, config: Json, result: ReturnType<typeof check>) => void): void {
  const { root, config } = makeProject(mutate);
  try {
    run(root, config, check(root));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function assetEntry(name: string, overrides: Json = {}): Json {
  return {
    asset: name,
    version: '0.1.0',
    semver: '0.1.0',
    date: '2026-12-26',
    source: 'platform/frontend/components/' + name,
    side: 'frontend',
    contractSurface: true,
    removable: true,
    ...overrides,
  };
}

function addAsset(root: string, name: string, overrides: { version?: string; side?: string; manifestVersion?: string; manifestSide?: string; contractVersion?: string } = {}): void {
  const version = overrides.version ?? '0.1.0';
  const side = overrides.side ?? 'frontend';
  const dir = path.join(root, 'assets', name);
  write(dir, 'contract.d.ts', `export declare const ${name.replaceAll('-', '_')}: string;\n`);
  write(dir, 'version.json', { schema: 'kaiwu.capability-version/1', name, version });
  write(dir, 'manifest.json', {
    schema: 'kaiwu.capability-manifest/1',
    capability: name,
    bucket: side === 'backend' ? 'backend' : side === 'public' ? 'public' : 'frontend',
    kind: 'components',
    side,
    version: overrides.manifestVersion ?? version,
    contractSurface: 'contract.d.ts',
    dependencies: [],
    thirdPartyDependencies: [],
    publicSurface: ['demo'],
  });
  const files = ['contract.d.ts', 'manifest.json', 'version.json'];
  const digest = createHash('sha256');
  for (const rel of files) {
    const hash = createHash('sha256').update(fs.readFileSync(path.join(dir, rel))).digest('hex');
    digest.update(rel + '\0' + hash + '\n');
  }
  write(dir, '.provenance.json', {
    provenanceFormat: 'kaiwu-copy-asset/1',
    asset: name,
    version,
    date: '2026-12-26',
    source: 'platform/frontend/components/' + name,
    sha256: digest.digest('hex'),
    side: overrides.manifestSide ?? side,
    admission: { versioned: true, contractSurface: true, removable: true },
    upgrade: 'explicit-sync',
  });
}

test('正例：kaiwu.product/2 语义映射、模块、环境、部署、上下文与模板来源全部通过', () => {
  const { root } = makeProject();
  try {
    const result = check(root);
    assert.equal(result.ok, true, result.errors.join('\n'));
    assert.equal(result.manifestSchema, 'kaiwu.product/2');
    assert.deepEqual(result.projectSides, ['backend']);
    assert.ok(result.notes.some((n) => n.includes('项目上下文条目=3')));
    assert.equal(gateProfile().manifestSchema, 'kaiwu.product/2');
    assert.equal(gateProfile().contextSchema, 'kaiwu.project-context/1');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('自适应布局：不同目录名与嵌套布局只按声明定位，不按目录名猜测', () => {
  withProject((config, root) => {
    fs.rmSync(path.join(root, 'src'), { recursive: true, force: true });
    fs.rmSync(path.join(root, 'tests'), { recursive: true, force: true });
    write(root, 'app/web/pages/home.ts', 'export const page = true;\n');
    write(root, 'app/service/handlers/health.ts', 'export const health = true;\n');
    write(root, 'specs/health.spec.ts', 'export {};\n');
    config.kind = 'full-stack-web-app';
    config.runtimeTargets = [
      { runtime: 'browser', version: '>=es2022', entrypoint: 'app/web/pages/home.ts' },
      { runtime: 'node', version: '>=24.0.0', entrypoint: 'server.ts' },
    ];
    config.paths = { sourceRoots: ['app'], tests: ['specs'], generated: ['out'], runtimeData: ['state'] };
    config.modules = [
      { id: 'web', responsibility: '浏览器页面', entrypoint: 'app/web/pages/home.ts' },
      { id: 'service', responsibility: '服务端用例', entrypoint: 'app/service/handlers/health.ts', dependsOn: ['web'] },
    ];
    config.commands.test = ['node', '--test', 'specs/health.spec.ts'];
    config.deploymentProfiles = [{ id: 'local', target: 'local', runtime: 'node', start: ['node', 'server.ts'], outputs: ['out'] }];
  }, (_root, _config, result) => {
    assert.equal(result.ok, true, result.errors.join('\n'));
    assert.deepEqual(result.projectSides, ['frontend', 'backend']);
  });
});

test('仓库自动化目录 .github/.vscode 不参与业务目录判定；含源码但未映射的目录被拒绝', () => {
  withProject((_config, root) => {
    write(root, '.github/workflows/ci.yml', 'name: ci\n');
    write(root, '.vscode/settings.json', '{}\n');
    write(root, '.secret/notes.md', '# secret notes\n');
  }, (_root, _config, result) => {
    assert.equal(result.ok, true, result.errors.join('\n'));
  });
  withProject((_config, root) => {
    write(root, 'rogue/page.ts', 'export const x = 1;\n');
  }, (_root, _config, result) => {
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('未声明语义映射的目录包含第一方源码：rogue/')));
  });
  withProject((config, root) => {
    write(root, 'rogue/page.ts', 'export const x = 1;\n');
    config.paths.sourceRoots = ['src', 'rogue'];
  }, (_root, _config, result) => {
    assert.equal(result.ok, true, result.errors.join('\n'));
  });
});

test('Schema 反例：未知字段、缺必填字段、非法枚举与默认成熟度', () => {
  withProject((config) => { config.unexpectedField = true; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('不允许未知字段：unexpectedField')));
  });
  withProject((config) => { delete config.contracts; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('缺少必填字段：contracts')));
  });
  withProject((config) => { config.kind = 'desktop-app'; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('取值不在允许枚举中')));
  });
  withProject((config) => { delete config.maturity; }, (_r, _c, r) => {
    assert.equal(r.ok, true, r.errors.join('\n'));
    assert.ok(r.notes.some((n) => n.includes('成熟度=reference')));
  });
  withProject((config) => { config.consumerSides = ['frontend', 'frontend']; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('存在重复项')));
  });
});

test('路径安全：.. 遍历、绝对路径、反斜杠与越界入口全部拒绝', () => {
  withProject((config) => { config.runtimeTargets[0].entrypoint = '../outside.ts'; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('runtimeTargets(node).entrypoint 路径不安全')));
  });
  withProject((config) => { config.contracts[0].path = '/etc/passwd'; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('路径不安全') || e.includes('不匹配模式')));
  });
  withProject((config) => { config.paths.tests = ['a/../tests']; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('paths.tests 路径不安全')));
  });
  withProject((config) => { config.paths.generated = ['dist\\out']; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
  });
});

test('符号链接逃逸与断开符号链接被拒绝，项目内符号链接仅提示不跟随', () => {
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-outside-'));
  try {
    fs.writeFileSync(path.join(outside, 'secret.ts'), 'export const leaked = true;\n');
    withProject((_config, root) => {
      fs.symlinkSync(path.join(outside, 'secret.ts'), path.join(root, 'src', 'linked.ts'));
    }, (_r, _c, r) => {
      assert.equal(r.ok, false);
      assert.ok(r.errors.some((e) => e.includes('符号链接逃逸项目根目录：src/linked.ts')));
    });
    withProject((_config, root) => {
      fs.symlinkSync(path.join(root, 'src', 'missing.ts'), path.join(root, 'src', 'broken.ts'));
    }, (_r, _c, r) => {
      assert.equal(r.ok, false);
      assert.ok(r.errors.some((e) => e.includes('无效或断开的符号链接：src/broken.ts')));
    });
  } finally {
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('源码政策：第一方非 TypeScript 文件须逐项说明，说明需具体且位于源码范围', () => {
  withProject((_config, root) => { write(root, 'src/legacy.js', 'export const x = 1;\n'); }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('第一方源码必须使用 TypeScript') && e.includes('src/legacy.js')));
  });
  withProject((config, root) => {
    write(root, 'src/legacy.js', 'export const x = 1;\n');
    config.sourcePolicy.allowedNonTypeScript = [{ path: 'src/legacy.js', reason: '浏览器端遗留脚本迁移期兼容' }];
  }, (_r, _c, r) => {
    assert.equal(r.ok, true, r.errors.join('\n'));
  });
  withProject((config, root) => {
    write(root, 'src/legacy.js', 'export const x = 1;\n');
    config.sourcePolicy.allowedNonTypeScript = [{ path: 'src/legacy.js', reason: '短' }];
  }, (_r, _c, r) => {
    assert.equal(r.ok, false);
  });
  withProject((config, root) => {
    write(root, 'public/legacy.js', 'export const x = 1;\n');
    config.sourcePolicy.allowedNonTypeScript = [{ path: 'public/legacy.js', reason: '浏览器端遗留脚本迁移期兼容' }];
  }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('allowedNonTypeScript 不在 sourceRoots 内')));
  });
});

test('密钥与私钥检查：密钥文件名与私钥内容拒绝，.env.example 放行', () => {
  withProject((_config, root) => { write(root, '.env.local', 'TOKEN=abc\n'); }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('疑似密钥/私有凭证文件不得进入源码仓库：.env.local')));
  });
  withProject((_config, root) => { write(root, 'certs/server.pem', 'cert\n'); }, (_r, _c, r) => {
    assert.equal(r.ok, false);
  });
  withProject((config, root) => {
    write(root, 'src/key.ts', 'const k = "-----BEGIN PRIVATE KEY-----";\n');
    config.sourcePolicy.allowedNonTypeScript = [];
  }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('文件内容疑似包含私钥')));
  });
  withProject((_config, root) => { write(root, '.env.example', 'TOKEN=\n'); }, (_r, _c, r) => {
    assert.equal(r.ok, true, r.errors.join('\n'));
  });
});

test('命令 argv 安全：拒绝 shell 控制字符、shell 解释器、缺失必需命令与非法命令名', () => {
  withProject((config) => { config.commands.build = ['npm', 'run', 'build && rm -rf /']; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('含 shell 控制字符或命令替换')));
  });
  withProject((config) => { config.commands.test = ['bash', '-c', 'node --test']; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('不得通过 shell 解释器执行任意字符串')));
  });
  withProject((config) => { delete config.commands.test; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('缺少必填字段：test') || e.includes('缺少必需命令：test')));
  });
  withProject((config) => { config.commands.start = []; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('至少需要 1 项')));
  });
  withProject((config) => { config.commands.shell = ['node', 'x.ts']; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('不允许未知字段：shell') || e.includes('未知命令')));
  });
});

test('契约与模块：缺失/非法 JSON/重复契约、未知依赖、自依赖、依赖环与未声明契约引用全部拒绝', () => {
  withProject((_config, root) => {
    fs.rmSync(path.join(root, 'contracts/app.schema.json'));
  }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('contracts.path 不存在')));
  });
  withProject((_config, root) => { write(root, 'contracts/app.schema.json', '{bad json'); }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('契约 JSON 无法解析')));
  });
  withProject((config) => {
    config.contracts.push({ type: 'json-schema', path: 'contracts/app.schema.json', version: '1.0.0', consumers: ['backend'] });
  }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('契约路径重复声明')));
  });
  withProject((config) => { config.modules[0].dependsOn = ['missing-module']; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('依赖未声明模块：missing-module')));
  });
  withProject((config) => {
    config.modules.push({ id: 'ui', responsibility: '界面', entrypoint: 'src/core.ts', dependsOn: ['core'] });
    config.modules[0].dependsOn = ['ui'];
  }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('模块依赖存在环')));
  });
  withProject((config) => { config.modules[0].dependsOn = ['core']; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('模块不得依赖自身')));
  });
  withProject((config) => { config.modules[0].contracts = ['contracts/other.json']; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('引用未声明契约')));
  });
});

test('环境变量与部署档位：重名、非法名称、未声明 runtime 与越界 outputs 拒绝', () => {
  withProject((config) => {
    config.environment.push({ name: 'PORT', type: 'string', required: false, description: '重复' });
  }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('环境变量声明重复：PORT')));
  });
  withProject((config) => {
    config.environment.push({ name: 'bad-name', type: 'string', required: false, description: 'x' });
  }, (_r, _c, r) => {
    assert.equal(r.ok, false);
  });
  withProject((config) => { config.deploymentProfiles[0].runtime = 'bun'; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('引用未声明 runtime：bun')));
  });
  withProject((config) => { config.deploymentProfiles[0].outputs = ['../escape']; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('outputs 路径不安全')));
  });
});

test('项目上下文 kaiwu.project-context/1：非法 kind、approved-decision 缺批准人、AI 建议冒充批准、projectId 不一致全部拒绝', () => {
  withProject((_config, root) => {
    write(root, 'project-context.json', { ...validContext(), entries: [{ id: 'x', kind: 'rumor', statement: 'x', status: 'open' }] });
  }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('项目上下文') && e.includes('取值不在允许枚举中')));
  });
  withProject((_config, root) => {
    write(root, 'project-context.json', { ...validContext(), entries: [{ id: 'dec', kind: 'approved-decision', statement: 'x', status: 'approved' }] });
  }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('已批准决策必须记录 approvedBy')));
  });
  withProject((_config, root) => {
    write(root, 'project-context.json', { ...validContext(), entries: [{ id: 'sug', kind: 'ai-suggestion', statement: 'x', status: 'approved' }] });
  }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('不得标记为 approved')));
  });
  withProject((_config, root) => { write(root, 'project-context.json', validContext('other-product')); }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('projectId 与产品声明不一致')));
  });
  assert.equal(validateProjectContext(validContext('demo-product'), 'demo-product').ok, true);
  assert.equal(validateProjectContext(validContext('other'), 'demo-product').ok, false);
});

test('模板来源与 AI 指令：非法摘要、缺失 AI 指令文件被拒绝', () => {
  withProject((config) => { config.templateProvenance.sourceDigest = 'not-a-digest'; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
  });
  withProject((config) => { config.aiInstructions = [{ path: 'docs/AGENTS.md' }]; }, (_r, _c, r) => {
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('aiInstructions.path 不存在')));
  });
});

test('能力副本闭环：合法副本通过；缺目录、未声明、版本/清单/manifest 不一致、篡改 sha256 与跨消费侧全部拒绝', () => {
  const manifestFor = (entries: Json[]) => ({ entries });
  withProject((config, root) => {
    addAsset(root, 'demo-asset');
    config.capabilities = [{ id: 'demo-asset', version: '0.1.0', deliveryMode: 'vendored-copy', contractVersion: '0.1.0' }];
    config.consumerSides = ['frontend'];
  }, (root, _config, r) => {
    const result = check(root, { manifest: manifestFor([assetEntry('demo-asset')]) });
    assert.equal(result.ok, true, result.errors.join('\n'));
    assert.equal(result.assets.length, 1);
    assert.deepEqual(result.assets[0]!.conditions, { versioned: true, contractSurface: true, removable: true });
  });
  withProject((config, _root) => {
    config.capabilities = [{ id: 'demo-asset', version: '0.1.0', deliveryMode: 'vendored-copy', contractVersion: '0.1.0' }];
  }, (root, _config, r) => {
    const result = check(root, { manifest: manifestFor([assetEntry('demo-asset')]) });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('声明的 vendored-copy 能力不存在：assets/demo-asset')));
  });
  withProject((_config, root) => {
    addAsset(root, 'demo-asset');
  }, (root, _config, r) => {
    const result = check(root, { manifest: manifestFor([assetEntry('demo-asset')]) });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('未在 capabilities 声明的本地能力副本')));
  });
  withProject((config, root) => {
    addAsset(root, 'demo-asset');
    config.capabilities = [{ id: 'demo-asset', version: '0.2.0', deliveryMode: 'vendored-copy', contractVersion: '0.2.0' }];
  }, (root, _config, r) => {
    const result = check(root, { manifest: manifestFor([assetEntry('demo-asset')]) });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('能力版本不一致')));
  });
  withProject((config, root) => {
    addAsset(root, 'demo-asset');
    config.capabilities = [{ id: 'demo-asset', version: '0.1.0', deliveryMode: 'vendored-copy', contractVersion: '0.1.0' }];
  }, (root, _config, r) => {
    const result = check(root, { manifest: manifestFor([assetEntry('demo-asset', { semver: '0.9.0', version: '0.9.0' })]) });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('平台能力清单版本不一致')));
  });
  withProject((config, root) => {
    addAsset(root, 'demo-asset');
    fs.appendFileSync(path.join(root, 'assets/demo-asset/contract.d.ts'), '// tampered\n');
    config.capabilities = [{ id: 'demo-asset', version: '0.1.0', deliveryMode: 'vendored-copy', contractVersion: '0.1.0' }];
  }, (root, _config, r) => {
    const result = check(root, { manifest: manifestFor([assetEntry('demo-asset')]) });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('sha256 不一致')));
  });
  withProject((config, root) => {
    addAsset(root, 'frontend-asset', { side: 'frontend' });
    config.capabilities = [{ id: 'frontend-asset', version: '0.1.0', deliveryMode: 'vendored-copy', contractVersion: '0.1.0' }];
  }, (root, _config, r) => {
    const result = check(root, { manifest: manifestFor([assetEntry('frontend-asset', { side: 'frontend' })]) });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('跨消费侧能力误装')));
  });
  withProject((config, root) => {
    addAsset(root, 'public-asset', { side: 'public' });
    config.capabilities = [{ id: 'public-asset', version: '0.1.0', deliveryMode: 'vendored-copy', contractVersion: '0.1.0' }];
  }, (root, _config, r) => {
    const result = check(root, { manifest: manifestFor([assetEntry('public-asset', { side: 'public' })]) });
    assert.equal(result.ok, true, result.errors.join('\n'));
  });
  withProject((config, root) => {
    addAsset(root, 'demo-asset');
    config.capabilities = [{ id: 'demo-asset', version: '0.1.0', deliveryMode: 'vendored-copy', contractVersion: '0.1.0' }];
    config.consumerSides = ['frontend'];
  }, (root, _config, r) => {
    const result = check(root, { manifest: manifestFor([assetEntry('demo-asset')]) });
    assert.equal(result.ok, true, result.errors.join('\n'));
  });
  withProject((config, root) => {
    addAsset(root, 'demo-asset', { manifestVersion: '0.9.0' });
    config.capabilities = [{ id: 'demo-asset', version: '0.1.0', deliveryMode: 'vendored-copy', contractVersion: '0.1.0' }];
  }, (root, _config, r) => {
    const result = check(root, { manifest: manifestFor([assetEntry('demo-asset')]) });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('能力 manifest 身份、版本或消费侧与出处凭证不一致')));
  });
});

test('兼容层：旧 kaiwu.product/1 与 kaiwu.project-config/1 不再执行固定目录/深度/行数限制，并给出迁移提示', () => {
  const legacyRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-gate-legacy-'));
  try {
    write(legacyRoot, 'project.config.json', {
      schema: 'kaiwu.product/1',
      id: 'legacy-product',
      name: 'Legacy',
      kind: 'node-service',
      runtime: { target: 'node', module: 'esm', minimumVersion: '26' },
      source: { language: 'typescript', typecheck: 'npm run typecheck' },
      contracts: { directory: 'contracts' },
      capabilities: [],
      deploymentProfiles: [],
    });
    write(legacyRoot, 'server.ts', 'export {};\n');
    write(legacyRoot, '.github/workflows/ci.yml', 'name: ci\n');
    write(legacyRoot, 'weird-layout/deep/nested/service/file.ts', 'export const x = 1;\n');
    write(legacyRoot, 'README.md', '# Legacy\n');
    const v1 = check(legacyRoot);
    assert.equal(v1.ok, true, v1.errors.join('\n'));
    assert.ok(v1.notes.some((n) => n.includes('兼容读取')));
    assert.equal(v1.manifestSchema, 'kaiwu.product/1');

    write(legacyRoot, 'project.config.json', { schema: 'kaiwu.project-config/1', project: 'legacy-product', consumerSide: 'frontend', maturity: 'reference' });
    const old = check(legacyRoot);
    assert.equal(old.ok, true, old.errors.join('\n'));
    assert.deepEqual(old.projectSides, ['frontend']);

    write(legacyRoot, 'project.config.json', { schema: 'kaiwu.unknown/9', id: 'x' });
    const unknown = check(legacyRoot);
    assert.equal(unknown.ok, false);
    assert.ok(unknown.errors.some((e) => e.includes('不支持的项目声明 schema')));
  } finally {
    fs.rmSync(legacyRoot, { recursive: true, force: true });
  }
});

test('缺失项目声明与非法 JSON 直接失败', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-gate-empty-'));
  try {
    const missing = check(root);
    assert.equal(missing.ok, false);
    assert.ok(missing.errors.some((e) => e.includes('项目声明缺失')));
    write(root, 'project.config.json', '{bad');
    const invalid = check(root);
    assert.equal(invalid.ok, false);
    assert.ok(invalid.errors.some((e) => e.includes('项目声明 JSON 无效')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
test('生成物位于源码目录内允许（构建跳过），生成物等于或包含源码范围仍拒绝', () => {
  withProject((config, root) => {
    config.paths.generated = ['src/dist'];
    config.deploymentProfiles = [{ id: 'local', target: 'local', runtime: 'node', start: ['node', 'server.ts'], outputs: ['src/dist'] }];
    write(root, 'src/dist/bundle.js', 'export {};\n');
  }, (root, _config, result) => {
    assert.equal(result.ok, true, result.errors.join('\n'));
  });
  withProject((config) => {
    config.paths.generated = ['src'];
  }, (_root, _config, result) => {
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.includes('paths.generated 与 sourceRoots 重叠')), result.errors.join('\n'));
  });
});



/* 分段拼装：本文件会被「密钥不入库」门禁按 UUID 形状扫描，完整字面量会自我命中（与 check-secrets.test.ts 同一约定） */
const DEMO_PROJECT_ID = ['0193a0b7', '4c21', '7000', '8000', '0000000000e1'].join('-');

/** S03 主声明最小合法形态：覆盖 locations/commands/instructionRefs/metadata 扩展位。 */
function baseProjectDeclaration(overrides: Json = {}): Json {
  return {
    schema: 'kaiwu.project/1',
    projectId: DEMO_PROJECT_ID,
    name: 'Demo Product',
    kind: 'service',
    modules: [],
    packages: [],
    locations: [
      { locationId: 'loc-source', kind: 'source', path: 'src', required: true, include: ['**/*.ts'], exclude: [] },
      { locationId: 'loc-tests', kind: 'test', path: 'tests', required: true, include: ['**/*.ts'], exclude: [] },
      { locationId: 'loc-generated', kind: 'generated', path: 'dist', required: false, include: ['**/*'], exclude: [] },
      { locationId: 'loc-runtime-data', kind: 'runtime-data', path: 'data', required: false, include: ['**/*'], exclude: [] },
      { locationId: 'loc-contracts', kind: 'contract', path: 'contracts', required: false, include: ['**/*'], exclude: [] },
      { locationId: 'loc-agents', kind: 'instruction', path: 'AGENTS.md', required: true, include: [], exclude: [] },
    ],
    sourcePolicy: {
      languages: [{ languageRefId: 'lang-ts', language: 'TypeScript', moduleSystem: 'ESM', locationIds: ['loc-source'], extensions: ['.ts'] }],
    },
    profileRefs: [],
    targetRefs: [],
    projectContracts: [],
    capabilityRefs: [],
    assetRefs: [],
    commands: [
      { commandId: 'cmd-build', purpose: 'build', runnerRef: { runnerId: 'node', runnerVersion: '24.0.0' }, argv: ['node', 'build.ts'], environmentRefs: [], required: true },
      { commandId: 'cmd-test', purpose: 'test', runnerRef: { runnerId: 'node', runnerVersion: '24.0.0' }, argv: ['node', '--test', 'tests/app.test.ts'], environmentRefs: [], required: true },
      { commandId: 'cmd-check', purpose: 'check', runnerRef: { runnerId: 'node', runnerVersion: '24.0.0' }, argv: ['node', 'check.ts'], environmentRefs: [], required: true },
      { commandId: 'cmd-start', purpose: 'start', runnerRef: { runnerId: 'node', runnerVersion: '24.0.0' }, argv: ['node', 'server.ts'], environmentRefs: [], required: false },
    ],
    environment: [],
    instructionRefs: [{ instructionId: 'agents', locationId: 'loc-agents', scope: 'project', priority: 0 }],
    metadata: {
      'kaiwu.product': {
        maturity: 'prototype',
        role: '测试用最小服务',
        consumerSides: ['backend'],
        projectContext: 'project-context.json',
      },
    },
    ...overrides,
  };
}

function declaredProject(mutate: (declaration: Json, root: string) => void = () => {}): { root: string; declaration: Json } {
  const { root } = makeProject();
  const declaration = baseProjectDeclaration();
  write(root, 'project-context.json', validContext(DEMO_PROJECT_ID));
  mutate(declaration, root);
  write(root, 'kaiwu.project.json', declaration);
  return { root, declaration };
}

function withDeclaredProject(mutate: (declaration: Json, root: string) => void, run: (root: string, result: ReturnType<typeof check>) => void): void {
  const { root } = declaredProject(mutate);
  try {
    run(root, check(root));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('S03 主声明正例：随包校验核心通过，身份/消费侧/成熟度/上下文进入结果，旧投影只提示不参与判定', () => {
  withDeclaredProject(() => {}, (root, result) => {
    assert.equal(result.ok, true, result.errors.join('；'));
    assert.equal(result.manifestSchema, 'kaiwu.project/1');
    assert.deepEqual(result.projectSides, ['backend']);
    assert.ok(result.notes.some((n) => n.includes('项目声明 schema=kaiwu.project/1（随包 S03 校验核心）')), result.notes.join('\n'));
    assert.ok(result.notes.some((n) => n.includes('产品 id=' + DEMO_PROJECT_ID + ' 成熟度=prototype')), result.notes.join('\n'));
    assert.ok(result.notes.some((n) => n.includes('项目上下文条目=3')), result.notes.join('\n'));
    assert.ok(result.notes.some((n) => n.includes('检测到旧声明 project.config.json')), result.notes.join('\n'));
    assert.equal(existsSyncSafe(path.join(root, 'project.config.json')), true);
  });
});

test('S03 主声明结构层：Schema 由随包冻结的 S03 校验核心判定，不在 gate 内重复字段表与枚举', () => {
  withDeclaredProject((declaration) => { declaration.schema = 'kaiwu.project/9'; }, (_root, result) => {
    assert.equal(result.ok, false);
    assert.match(result.errors.join('；'), /必须等于 "kaiwu\.project\/1"/);
  });
  withDeclaredProject((declaration) => { delete declaration.modules; }, (_root, result) => {
    assert.equal(result.ok, false);
    assert.match(result.errors.join('；'), /缺少必填字段：modules/);
  });
  withDeclaredProject((declaration) => { declaration.unknownField = true; }, (_root, result) => {
    assert.equal(result.ok, false);
    assert.match(result.errors.join('；'), /不允许未知字段：unknownField/);
  });
  withDeclaredProject((declaration) => { declaration.projectId = 'not-uuid-v7'; }, (_root, result) => {
    assert.equal(result.ok, false);
    assert.match(result.errors.join('；'), /projectId/);
  });
  withDeclaredProject((declaration) => { declaration.kind = 'monolith'; }, (_root, result) => {
    assert.equal(result.ok, false);
    assert.match(result.errors.join('；'), /kind 取值不在允许枚举中/);
  });
  withDeclaredProject((declaration) => { declaration.kind = 'other'; }, (_root, result) => {
    // 契约允许 other：gate 不再比 Schema 更窄。
    assert.equal(result.ok, true, result.errors.join('；'));
  });
});

test('S03 语义层：location 缺失、契约引用、命令必需项、源码扩展名、上下文身份与元数据键全部按声明判定', () => {
  withDeclaredProject((declaration) => { declaration.locations[0].path = 'missing-src'; }, (_root, result) => {
    assert.equal(result.ok, false);
    assert.match(result.errors.join('；'), /locations\(source\)\.path 不存在或不是目录：missing-src/);
  });
  withDeclaredProject((declaration) => {
    declaration.projectContracts = [{ id: 'contract-app', type: 'json-schema', locationId: 'loc-undefined', version: '1.0.0', owner: 'demo', consumers: [] }];
  }, (_root, result) => {
    assert.equal(result.ok, false);
    assert.match(result.errors.join('；'), /locationId 未在 locations 声明：loc-undefined/);
  });
  withDeclaredProject((declaration) => {
    declaration.commands = declaration.commands.filter((command: Json) => command.purpose !== 'check');
  }, (_root, result) => {
    assert.equal(result.ok, false);
    assert.match(result.errors.join('；'), /commands 缺少 purpose=check 的必需命令/);
  });
  withDeclaredProject((_declaration, root) => { write(root, 'src/legacy.js', 'export const legacy = true;\n'); }, (_root, result) => {
    assert.equal(result.ok, false);
    assert.match(result.errors.join('；'), /第一方源码扩展名未在 sourcePolicy\.languages\[\]\.extensions 声明：src\/legacy\.js/);
  });
  withDeclaredProject((_declaration, root) => { write(root, 'project-context.json', validContext('another-project')); }, (_root, result) => {
    assert.equal(result.ok, false);
    assert.match(result.errors.join('；'), /项目上下文 projectId 与项目声明不一致/);
  });
  withDeclaredProject((declaration) => { declaration.metadata['kaiwu.product'].unknownKey = 1; }, (_root, result) => {
    assert.equal(result.ok, false);
    assert.match(result.errors.join('；'), /metadata\["kaiwu\.product"\] 含未知字段：unknownKey/);
  });
});

test('S03 能力副本：assetRefs + capabilityRefs 声明驱动 provenance/sha256/manifest 校验', () => {
  const { root } = declaredProject((declaration, dir) => {
    addAsset(dir, 'demo-asset');
    declaration.assetRefs = [{ assetId: 'demo-asset', assetVersion: '0.1.0', deliveryKind: 'vendored-source', provenanceRef: 'prov-demo' }];
    declaration.capabilityRefs = [{ refId: 'cap-demo', capabilityId: 'demo-asset', contractVersion: '0.1.0', role: 'consumes' }];
    declaration.metadata['kaiwu.product'].consumerSides = ['frontend'];
  });
  try {
    const result = check(root, { manifest: { entries: [assetEntry('demo-asset')] } });
    assert.equal(result.ok, true, result.errors.join('；'));
    assert.equal(result.assets.length, 1);
    assert.deepEqual(result.assets[0]!.conditions, { versioned: true, contractSurface: true, removable: true });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  withDeclaredProject((declaration) => {
    declaration.assetRefs = [{ assetId: 'demo-asset', assetVersion: '0.1.0', deliveryKind: 'vendored-source', provenanceRef: 'prov-demo' }];
  }, (_root, result) => {
    assert.equal(result.ok, false);
    assert.match(result.errors.join('；'), /声明的 vendored-copy 能力不存在：assets\/demo-asset/);
  });
});

test('S03 声明存在时旧投影不参与判定；缺失主声明时回落到兼容声明并提示迁移', () => {
  withDeclaredProject((declaration, root) => {
    write(root, 'project.config.json', { schema: 'kaiwu.product/2', id: 'stale-projection', kind: 'other' });
    declaration.metadata['kaiwu.product'].maturity = 'prototype';
  }, (_root, result) => {
    assert.equal(result.ok, true, result.errors.join('；'));
    assert.ok(result.notes.some((n) => n.includes('检测到旧声明 project.config.json')), result.notes.join('\n'));
  });
  withProject(() => {}, (_root, _config, result) => {
    assert.equal(result.ok, true, result.errors.join('；'));
    assert.ok(result.notes.some((n) => n.includes('兼容声明：未检测到 kaiwu.project.json')), result.notes.join('\n'));
    assert.equal(result.manifestSchema, 'kaiwu.product/2');
  });
});

test('缺失全部项目声明与非法主声明 JSON 直接失败', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-gate-empty-'));
  try {
    write(root, 'README.md', '# Empty\n');
    const result = check(root);
    assert.equal(result.ok, false);
    assert.match(result.errors.join('；'), /项目声明缺失：kaiwu\.project\.json/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  const { root: broken } = makeProject();
  try {
    write(broken, 'kaiwu.project.json', '{not-json');
    const result = check(broken);
    assert.equal(result.ok, false);
    assert.match(result.errors.join('；'), /项目声明 JSON 无效：kaiwu\.project\.json/);
  } finally {
    fs.rmSync(broken, { recursive: true, force: true });
  }
});

function existsSyncSafe(target: string): boolean {
  try { return fs.existsSync(target); } catch { return false; }
}
