/**
 * 浏览器侧证据入口：由 conformance.browser.test.ts 用 esbuild 打包成一个 IIFE，
 * 在真实 Chrome 里执行，把同一套 Storage Port conformance 的报告挂到全局。
 * 这里不是运行时能力，只是测试夹具。
 */
import { createWebStorageStore } from '../src/web-store.ts';
import { runBrowserStoragePortConformance } from '../../../../public/contracts/storage-port/src/browser.ts';

const storage = window.localStorage;
const report = runBrowserStoragePortConformance(
  'web-store',
  (options) => createWebStorageStore({ ...options, storage }),
  storage,
);

(globalThis as unknown as { __KAIWU_STORAGE_REPORT__: unknown }).__KAIWU_STORAGE_REPORT__ = report;
