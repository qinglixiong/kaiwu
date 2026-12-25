/**
 * F05 对象存储与媒体层 · 统一出口
 * 层内标准：governance/J02_docs/层内结构/F05_对象存储与媒体层层内结构标准.md
 */
export { ObjectStoreError } from './errors.mjs';
export { signPresigned, createPresignedUrl, verifyPresignedUrl } from './presign.mjs';
export { assertMaxBytesConfig, assertBodySize } from './validation.mjs';
export { createMemoryObjectStore } from './memory-store.mjs';
export { createFsObjectStore } from './fs-store.mjs';
export { createS3ObjectStore } from './s3-store.mjs';
