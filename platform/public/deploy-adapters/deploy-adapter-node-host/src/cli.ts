/** 无网络 dry-run CLI：保留位，只保留入口与退出码约定。 */
import type { CliIo } from '../contract.d.ts';
import { RESERVED_REASON } from './reserved.ts';

export function cliMain(_argv: readonly string[], _io: Partial<CliIo> = {}): number {
  throw new Error(RESERVED_REASON);
}
