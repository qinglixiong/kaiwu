# svg-icons

> 消费侧桶 `frontend` · 种类 `icons` · 版本 `0.3.0` · 来源 `platform/frontend/icons/svg-icons`

## 职责

SVG 图标库（语义命名、24 网格、stroke=1.75、currentColor）：图标清单与 svg 源文件随包分发，按名字查表产出引用节点。
新增图标须先查语义同义；图标只经 <use href="#icon-<name>"> 引用，不内联远程资源。

## 契约面

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；内核为 `src/*.ts`（零第三方依赖），不暴露内部实现文件。

- `findIcon(catalog, name) / iconsByCategory(catalog, category) / iconUseVNode(name, size, tone)`
- `data/index.json + appearance/svg/*.svg`

## 规格层（唯一尺寸来源）

`appearance/icon.css` 定义 `.kw-icon`：尺寸四档 `data-size=xs|sm|md|lg`（12/14/16/18，走 `--kw-s-icon-*`）、线宽 `--kw-s-icon-stroke`（1.75）、颜色继承 `currentColor`，语义色用 `data-tone`。

- 页面与壳只写 `class="kw-icon"`，**不再给 svg 写 width/height**——容器各写一条是"同页图标忽大忽小"的历史根因。
- 源 svg 自带 `width="24"` 是 lucide 的固有属性；CSS 的 width 优先级高于表现属性，所以规格层能覆盖它，但**必须挂类**。
- 门禁：`tests/icon-spec.test.ts` 校验令牌存在、无字面 px、容器层不得写 svg 尺寸、装配示例内联 svg 全部挂类。

## 退出方式

项目侧删除 `assets/<cap>/` 即完成退出；源码以拷源码方式分发，升级走显式同步，本包不注册、不上报、不依赖其它能力包。
`tests/` 下的卸载测试以临时目录拷贝-删除并扫描平台桶跨包引用，验证删除后项目与其它包零残留依赖。

## 来源竖切

- archive/legacy-platform/design-system/A10_design_system/icons/index.json
- archive/legacy-platform/design-system/A10_design_system/icons/svg/*.svg
