/** cool-admin 外观套壳体几何常量：唯一源＝A10 tokens/semantic.json 的 ca 组（本文件为其 mjs 镜像，测试断言一致）。
 *  源 cool-admin-vue@a2d4ee9 main/index.vue＋slider.vue＋topbar.vue＋process.vue＋views.vue。 */

/** 区域词表（cool-admin 四区：侧栏 slider/顶栏 topbar/标签页 process/内容 views）。 */
export const REGIONS = Object.freeze(['slider', 'topbar', 'process', 'views']);

/** 契约几何（px）：侧栏 255/折叠 67；顶栏 46；logo 66；搜索 36；菜单项 50；标签页 40/单项 26；内容外边距 10/圆角 6；断点 768。 */
export const GEOMETRY = Object.freeze({
  sliderWidth: 255,
  sliderFoldWidth: 67,
  topbarHeight: 46,
  logoHeight: 66,
  searchHeight: 36,
  menuHeight: 50,
  tabHeight: 40,
  tabItemHeight: 26,
  viewMargin: 10,
  viewRadius: 6,
  breakpoint: 768,
  sliderBg: '#2c3147',
  sliderFg: '#e5eaf3',
});
