import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { RecordStore, StoreOptions } from '../contract.d.ts';
import {
  runStoragePortConformance,
  type ConformanceEnvironment,
  type ConformanceReport,
} from './conformance.ts';

/** Node adapter for the conformance environment; kept separate from the pure suite. */
export function createNodeConformanceEnvironment(
  createStore: (options: StoreOptions) => RecordStore,
): ConformanceEnvironment {
  return {
    createStore,
    makeTempDir(label: string): string {
      return fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-storage-port-' + label + '-'));
    },
    removeTempDir(dir: string): void {
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

export function runNodeStoragePortConformance(
  adapter: string,
  createStore: (options: StoreOptions) => RecordStore,
): ConformanceReport {
  return runStoragePortConformance(adapter, createNodeConformanceEnvironment(createStore));
}
