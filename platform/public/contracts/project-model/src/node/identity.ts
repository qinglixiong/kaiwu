import { randomBytes } from 'node:crypto';

/** Largest timestamp representable by the 48-bit UUIDv7 prefix. */
const MAX_UUID_V7_TIMESTAMP = 0xffffffffffff;

export interface UuidV7Options {
  /** Unix epoch milliseconds. Defaults to `Date.now()`; must fit in 48 bits. */
  readonly now?: number;
  /** Cryptographically secure byte source; exposed for deterministic tests. */
  readonly random?: (size: number) => Uint8Array;
}

function hex(byte: number): string {
  return byte.toString(16).padStart(2, '0');
}

/**
 * Generate an RFC 9562 UUIDv7 from a 48-bit Unix millisecond timestamp plus 74 random bits.
 * IDs are generated offline and carry no business meaning; callers must not derive identity
 * from names, paths or repository URLs.
 */
export function generateUuidV7(options: UuidV7Options = {}): string {
  const now = options.now ?? Date.now();
  if (!Number.isSafeInteger(now) || now < 0 || now > MAX_UUID_V7_TIMESTAMP) {
    throw new RangeError('UUIDv7 timestamp must be an integer between 0 and 2^48 - 1 milliseconds.');
  }
  const random = options.random ?? randomBytes;
  const bytes = Uint8Array.from(random(16));
  if (bytes.length !== 16) throw new RangeError('UUIDv7 random source must return exactly 16 bytes.');

  // 48-bit big-endian timestamp.
  bytes[0] = Math.floor(now / 2 ** 40) & 0xff;
  bytes[1] = Math.floor(now / 2 ** 32) & 0xff;
  bytes[2] = Math.floor(now / 2 ** 24) & 0xff;
  bytes[3] = Math.floor(now / 2 ** 16) & 0xff;
  bytes[4] = Math.floor(now / 2 ** 8) & 0xff;
  bytes[5] = now & 0xff;
  // Version 7 in the high nibble of byte 6, variant 10xx in the high bits of byte 8.
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hexBytes = Array.from(bytes, hex);
  return [
    hexBytes.slice(0, 4).join(''),
    hexBytes.slice(4, 6).join(''),
    hexBytes.slice(6, 8).join(''),
    hexBytes.slice(8, 10).join(''),
    hexBytes.slice(10, 16).join(''),
  ].join('-');
}
