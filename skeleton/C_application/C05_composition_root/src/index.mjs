export { composeApplication } from './composition-root.mjs';
export {
  STORE_KINDS,
  createCrossStorePolicy,
  createSourceResolver,
  createStoreRegistry,
  defineRoutes,
} from './routing.mjs';
export { DEPLOYMENT_KINDS, DEPLOYMENT_PROFILES, profileFor } from './deployment.mjs';
export { LIFECYCLE_TRANSITIONS, createLifecycle } from './lifecycle.mjs';
export { CompositionError, isCompositionError } from './errors.mjs';

// 统一应用宿主（多项目装配 / 发现 / 登录会话 / 交付构建）
export { discoverProjects, applyMount, SECTIONS } from './app/discover.mjs';
export { createAppHost, resolveProfile, HostError } from './app/server.mjs';
export { buildDelivery } from './app/build.mjs';
export { createAuth, hashPassword, verifyPassword } from './app/auth.mjs';