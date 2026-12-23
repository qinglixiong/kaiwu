// A09 单测：browser / node / edge 环境识别与能力清单（globals 注入替身）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectPlatform, PlatformAdapter } from '../src/index.mjs';

test('node 环境：process.versions.node 在位 → kind=node，features.node=true', () => {
  const env = { process: { versions: { node: '22.23.2' } } };
  const result = detectPlatform(env);
  assert.equal(result.kind, 'node');
  assert.equal(result.features.node, true);
  assert.equal(result.source, 'feature-detection');
});

test('browser 环境：document 在位 → kind=browser，dom 能力为真', () => {
  const env = {
    window: {},
    document: { createElement: () => ({}) },
    navigator: { userAgent: 'node-test' },
    fetch: () => Promise.resolve({}),
    localStorage: {},
  };
  const result = detectPlatform(env);
  assert.equal(result.kind, 'browser');
  assert.equal(result.features.dom, true);
  assert.equal(result.features.fetch, true);
  assert.equal(result.features.storage, true);
  assert.equal(result.features.node, false);
});

test('edge 环境：EdgeRuntime 或 Web 响应构造器在位、无 DOM/Node → kind=edge', () => {
  const edgeRuntime = { EdgeRuntime: 'edge-runtime', Request: class Request {}, Response: class Response {} };
  assert.equal(detectPlatform(edgeRuntime).kind, 'edge');

  const workers = { Request: class Request {}, Response: class Response {}, addEventListener: () => {} };
  assert.equal(detectPlatform(workers).kind, 'edge');
});

test('未知环境：无 Node/DOM/Edge 特征 → kind=unknown', () => {
  assert.equal(detectPlatform({}).kind, 'unknown');
});

test('PlatformAdapter：识别结果与 is* 判定一致', () => {
  const adapter = new PlatformAdapter({ process: { versions: { node: '1.0.0' } } });
  const result = adapter.detect();
  assert.equal(result.kind, 'node');
  assert.equal(adapter.isNode(), true);
  assert.equal(adapter.isBrowser(), false);
  assert.equal(adapter.isEdge(), false);
});

test('能力清单随注入全局对象如实报告', () => {
  const result = detectPlatform({ indexedDB: {} });
  assert.equal(result.features.indexedDB, true);
  assert.equal(result.features.fetch, false);
  assert.equal(result.features.storage, false);
});

test('在线/离线与触屏识别：navigator.onLine、maxTouchPoints、pointer: coarse 如实报告', () => {
  const desktop = detectPlatform({
    document: { createElement: () => ({}) },
    navigator: { onLine: false, maxTouchPoints: 0 },
    matchMedia: () => ({ matches: false }),
  });
  assert.equal(desktop.features.online, false);
  assert.equal(desktop.features.touch, false);

  const touch = detectPlatform({
    document: { createElement: () => ({}) },
    navigator: { onLine: true, maxTouchPoints: 2 },
    matchMedia: () => ({ matches: false }),
  });
  assert.equal(touch.features.online, true);
  assert.equal(touch.features.touch, true);

  const coarse = detectPlatform({
    document: { createElement: () => ({}) },
    navigator: { maxTouchPoints: 0 },
    matchMedia: () => ({ matches: true }),
  });
  assert.equal(coarse.features.touch, true);

  const node = detectPlatform({ process: { versions: { node: '1.0.0' } } });
  assert.equal(node.features.online, null);
  assert.equal(node.features.touch, false);
});

test('PlatformAdapter：isOnline / isTouch 与识别结果一致', () => {
  const offline = new PlatformAdapter({
    document: { createElement: () => ({}) },
    navigator: { onLine: false, maxTouchPoints: 0 },
    matchMedia: () => ({ matches: false }),
  });
  assert.equal(offline.isOnline(), false);
  assert.equal(offline.isTouch(), false);

  const touch = new PlatformAdapter({
    document: { createElement: () => ({}) },
    navigator: { onLine: true, maxTouchPoints: 1 },
    matchMedia: () => ({ matches: false }),
  });
  assert.equal(touch.isOnline(), true);
  assert.equal(touch.isTouch(), true);
});
