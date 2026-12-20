/**
 * F05 对象存储与媒体层 · 统一出口
 * 层内标准：F_infrastructure/F05_object_storage/docs/层内结构标准.md
 */
export { ObjectStoreError } from './errors.mjs';
export { signPresigned, createPresignedUrl, verifyPresignedUrl } from './presign.mjs';
export { createMemoryObjectStore } from './memory-store.mjs';