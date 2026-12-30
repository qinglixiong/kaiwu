import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createAppServer } from '../../app/hosts/node-http/server.ts';
import { installPlatformPorts } from '../../../tooling/workspace/manager/adapters/platform.ts';
import { initializeWorkspace } from '../../../tooling/workspace/manager/workspace.ts';
import { API_OPERATION_SPECS, DATA_ENTITY_SPECS } from '../backend/index.ts';
import { validateEntityRowById } from '../backend/schema.ts';
import { COMPONENT_SPECS } from '../frontend/spec.ts';
import {
  generateComponentBindingContractTest,
  generateEntityRowTypesFile,
  generateSchemaTypeFile,
  schemaToTsType,
} from '../engine/codegen.ts';
import { probeApiOperation } from '../engine/contract-probe.ts';
import type { JsonSchema } from '../shared/json-schema.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');
const PRELOAD_URL = pathToFileURL(path.join(REPO_ROOT, 'platform/app/test-setup.ts')).href;
// 去掉外层测试运行器注入的 NODE_TEST* 环境变量，避免子进程 node --test 被判为嵌套递归而静默跳过所有测试文件。
const CHILD_ENV = Object.fromEntries(Object.entries({ ...process.env, KAIWU_TCK_REPO_ROOT: REPO_ROOT }).filter(([k]) => !k.startsWith('NODE_TEST')));

test('接口契约探针：真实 HTTP 服务返回状态码与 JSON Schema 响应符合 ApiOperationSpec，错误响应契约与反例可被抓出', async () => {
  installPlatformPorts();
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-probe-ws-')));
  const ws = await initializeWorkspace({ dir: path.join(tmp, 'ws'), name: 'probe-app', cwd: tmp });
  const handle = createAppServer({ workspace: ws.rootPath, port: 0 });
  await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', () => resolve()));
  const address = handle.server.address();
  assert.ok(address !== null && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const getRoutes = ['/api/health', '/api/context', '/api/navigation', '/api/data', '/api/page'];
    for (const route of getRoutes) {
      const op = API_OPERATION_SPECS.find((o) => o.method === 'GET' && o.path === route);
      assert.ok(op, `缺少接口规范 GET ${route}`);
      const result = await probeApiOperation(baseUrl, op!);
      assert.equal(result.ok, true, `GET ${route} 契约探针失败: status=${result.actualStatus} errors=${result.schemaErrors.join('; ')} body=${result.bodyPreview.slice(0, 200)}`);
    }

    const draftOp = API_OPERATION_SPECS.find((o) => o.method === 'POST' && o.path === '/api/studio/drafts');
    assert.ok(draftOp, '缺少 create-studio-draft 接口规范');
    assert.equal(draftOp!.requestContentType, 'application/x-www-form-urlencoded');

    // 正向：表单字段 requirement 合法 → 200 且匹配成功响应 Schema
    const okProbe = await probeApiOperation(baseUrl, draftOp!, {
      body: new URLSearchParams({ requirement: '搭建门店进销存管理系统', name: 'store-erp' }).toString(),
      expectedStatus: 200,
    });
    assert.equal(okProbe.ok, true, `草稿创建 200 契约失败: ${okProbe.schemaErrors.join('; ')} body=${okProbe.bodyPreview.slice(0, 200)}`);

    // 业务 4xx 错误契约：空需求 → 400 且匹配 errorResponseSchema（error + toast）
    const errProbe = await probeApiOperation(baseUrl, draftOp!, {
      body: new URLSearchParams({ requirement: '' }).toString(),
      expectedStatus: 400,
    });
    assert.equal(errProbe.ok, true, `草稿创建 400 错误契约失败: ${errProbe.schemaErrors.join('; ')} body=${errProbe.bodyPreview.slice(0, 200)}`);

    // 反例 1：实际返回 400 却声明期望 200 → 探针必须判定失败
    const wrongStatus = await probeApiOperation(baseUrl, draftOp!, {
      body: new URLSearchParams({ requirement: '' }).toString(),
      expectedStatus: 200,
    });
    assert.equal(wrongStatus.ok, false, '探针未抓出期望状态码与实际不符');

    // 反例 2：期望响应包含不存在的必填字段 → Schema 校验必须报错
    const strictSchema: JsonSchema = {
      type: 'object',
      required: ['nonExistentProbeField'],
      properties: { nonExistentProbeField: { type: 'string' } },
    };
    const healthOp = API_OPERATION_SPECS.find((o) => o.method === 'GET' && o.path === '/api/health')!;
    const wrongSchema = await probeApiOperation(baseUrl, healthOp, { expectedSchema: strictSchema });
    assert.equal(wrongSchema.ok, false, '探针未抓出响应 Schema 不匹配');
    assert.ok(wrongSchema.schemaErrors.length > 0);
  } finally {
    await new Promise<void>((resolve) => { handle.server.close(() => resolve()); handle.server.closeAllConnections(); });
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('组件 TCK 真行为测试：11 个组件 × React/Vue 生成测试实跑全部通过，对坏绑定输出必须失败', () => {
  const tckDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-tck-'));
  try {
    const files: string[] = [];
    for (const comp of COMPONENT_SPECS) {
      const isHook = comp.componentId === 'cascade-nav';
      for (const fw of ['react' as const, 'vue' as const]) {
        const entryUrl = pathToFileURL(path.join(REPO_ROOT, 'platform/frontend/components', comp.componentId, 'src/bindings', `${fw}.ts`)).href;
        const code = generateComponentBindingContractTest(comp, fw, {
          bindingEntryUrl: entryUrl,
          bindingKind: isHook ? 'hook' : 'component',
          sampleHookLevels: [{ id: 'lv1', ariaLabel: '分类层级', action: 'open' }],
        });
        const file = path.join(tckDir, `${comp.componentId}-${fw}.test.ts`);
        fs.writeFileSync(file, code);
        files.push(file);
      }
    }
    assert.equal(files.length, 22);
    const run = spawnSync(process.execPath, ['--import', PRELOAD_URL, '--test', '--test-reporter=tap', ...files], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: CHILD_ENV,
      timeout: 90_000,
    });
    assert.equal(run.status, 0, `22 个生成 TCK 测试未全部通过:\n${(run.stdout + run.stderr).slice(-6000)}`);
    assert.match(run.stdout, /# pass 22\b/, `必须真实执行并通过 22 个生成测试，实际 TAP 汇总: ${run.stdout.slice(-600)}`);

    // 负例：返回空内容的坏绑定必须让生成的 TCK 失败（证明测试断言真实行为而非恒绿）
    const stubFile = path.join(tckDir, 'broken-binding.mjs');
    fs.writeFileSync(stubFile, 'export function createReactBrokenBinding() { return () => null; }\n');
    const buttonSpec = COMPONENT_SPECS.find((c) => c.componentId === 'button')!;
    const badTestFile = path.join(tckDir, 'broken-button.test.ts');
    fs.writeFileSync(badTestFile, generateComponentBindingContractTest(buttonSpec, 'react', {
      bindingEntryUrl: pathToFileURL(stubFile).href,
      factoryName: 'createReactBrokenBinding',
    }));
    const badRun = spawnSync(process.execPath, ['--import', PRELOAD_URL, '--test', '--test-reporter=tap', badTestFile], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: CHILD_ENV,
      timeout: 30_000,
    });
    assert.notEqual(badRun.status, 0, `坏绑定未被生成的 TCK 抓出，说明行为断言失效:\n${badRun.stdout}\n${badRun.stderr}`);
  } finally {
    fs.rmSync(tckDir, { recursive: true, force: true });
  }
});

test('CodeGen 真实消费与防漂移：数据实体类型由模型生成且 schema.ts 守卫按类型收窄，allOf/additionalProperties 映射正确', () => {
  // 1. 落盘的生成文件必须与当前 DATA_ENTITY_SPECS 重新生成结果字节级一致（防手改、防模型漂移）
  const genFilePath = path.join(REPO_ROOT, 'platform/model/backend/generated/entity-rows.generated.ts');
  const onDisk = fs.readFileSync(genFilePath, 'utf8');
  assert.equal(onDisk, generateEntityRowTypesFile(DATA_ENTITY_SPECS), '生成实体类型文件与规范模型漂移，请重跑 generate-entity-types.ts');

  // 2. 类型守卫按生成类型做编译期收窄并做运行时 Schema 校验
  const projectEntity = DATA_ENTITY_SPECS.find((e) => e.entityId === 'project')!;
  const validRow = {
    id: 'prj_01',
    slug: 'store-erp',
    name: '门店进销存',
    archetypeId: 'browser-web-app',
    createdAt: '2026-12-30T00:00:00.000Z',
    updatedAt: '2026-12-30T00:00:00.000Z',
  };
  assert.ok(validateEntityRowById('project', validRow, DATA_ENTITY_SPECS));
  // 在收窄后可直接按生成类型字段访问（编译期类型验证）
  if (validateEntityRowById('project', validRow, DATA_ENTITY_SPECS)) {
    const name: string = validRow.name;
    assert.equal(name, '门店进销存');
  }
  assert.equal(validateEntityRowById('project', { ...validRow, slug: 123 }, DATA_ENTITY_SPECS), false);
  assert.equal(validateEntityRowById('project', { ...validRow, status: 'not-a-status' }, DATA_ENTITY_SPECS), false);
  assert.equal(validateEntityRowById('nonexistent-entity' as never, validRow, DATA_ENTITY_SPECS), false);

  // 3. schemaToTsType 对 allOf 与 additionalProperties 的 TS 映射并交仓库 tsc 编译验证
  const intersectionSchema: JsonSchema = {
    allOf: [
      { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      { type: 'object', properties: { count: { type: 'number' } }, required: ['count'] },
    ],
  };
  const dictSchema: JsonSchema = {
    type: 'object',
    properties: { name: { type: 'string' } },
    additionalProperties: { type: 'string' },
  };
  const tsType = `${schemaToTsType(intersectionSchema)} ${schemaToTsType(dictSchema)}`;
  assert.ok(tsType.includes('readonly id: string') && tsType.includes('Record<string, string>') && tsType.includes('&'), tsType);
  const schemaFile = path.join(os.tmpdir(), `kaiwu-codegen-check-${process.pid}.ts`);
  fs.writeFileSync(schemaFile, `${generateSchemaTypeFile(intersectionSchema, 'MixedEntity')}\n${generateSchemaTypeFile(dictSchema, 'DictEntity')}\nexport const sample: MixedEntity = { id: 'x', count: 1 };\nexport const dictSample: DictEntity = { name: 'a', extra: 'b' };\n`);
  try {
    const tsc = spawnSync(process.execPath, [
      path.join(REPO_ROOT, 'node_modules/typescript/bin/tsc'),
      '--noEmit', '--ignoreConfig', '--strict', '--skipLibCheck', '--target', 'ES2022', schemaFile,
    ], { cwd: REPO_ROOT, encoding: 'utf8', timeout: 60_000 });
    assert.equal(tsc.status, 0, `生成的 allOf/additionalProperties 类型未通过 tsc: ${tsc.stdout + tsc.stderr}`);
  } finally {
    fs.rmSync(schemaFile, { force: true });
  }
});
