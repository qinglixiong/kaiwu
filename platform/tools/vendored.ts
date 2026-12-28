/**
 * 第三方原样资产边界：仓库里「不属于第一方维护面」的目录，只有这一处声明。
 *
 * 为什么需要它：vendor 进来的资产带着自己的测试、自己的 TS 脚本、自己的 JS 文件。
 * 第一方质量面（类型检查、语言政策、测试覆盖）如果各自硬编码一遍，每搬一个资产
 * 就要在 N 处各改一遍，且每漏一处就是一个红。这个洞已经连撞三次：
 * tsconfig 把 pstack 的 TS 当第一方检查、语言策略手写排除、G14 又报「测试未覆盖」。
 *
 * 规则：
 *   - 新增第三方原样资产：只改 VENDORED_ROOTS。
 *   - 第一方检查一律通过 isVendored 取范围，不写字面量。
 *   - tsconfig.json 是 JSON，无法 import 这里的常量；由 vendored.test.ts 断言两者一致，
 *     不同步即红。
 */

/** 相对仓库根、无尾斜杠的第三方原样资产目录。 */
export const VENDORED_ROOTS = ['platform/method/pstack'] as const;

/** 判定相对仓库根的 POSIX 路径是否落在第三方原样资产内。 */
export function isVendored(relative: string): boolean {
  const rel = relative.split('\\').join('/');
  return VENDORED_ROOTS.some((root) => rel === root || rel.startsWith(`${root}/`));
}
