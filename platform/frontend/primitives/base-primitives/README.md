# base-primitives — 驾驶舱原语

三类底座：`surface`（面板/卡片表面分层）、`button`（外壳结构件的按钮底座与状态）、`row`（标准行容器）。

只消费 `--kw-s-*` 语义令牌；不写业务样式，不定义组件 API。`button` 这一份只服务外壳布局的控件行与工具键（导航行、关闭键、折叠键、账号/项目触发器）；页面与内容区的动作按钮的唯一 owner 是组件包 `button`（`Button()` 公开入口，外观在 `components/button/appearance/look.css`，不依赖本底座），页面不手写 `.kw-btn`。
