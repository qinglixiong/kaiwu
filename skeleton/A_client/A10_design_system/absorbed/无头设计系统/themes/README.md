# themes/ — 多套主题并存

每个主题 = 一个目录 + 一个 `theme.css`，只覆盖 `--hs-s-*` 语义角色（原始刻度 `--hs-p-*` 不动）。

| 主题 | 说明 |
|---|---|
| `qoder/` | Qoder forest 明暗（`data-theme='qoder'` / `'qoder-dark'`） |

## 切换

`shell.config.ts` 的 `design.theme` 指到哪个，运行时写 `data-theme="<name>"`，对应 `theme.css` 生效。

## 如何加一套

1. 复制一个目录 → 改名。
2. 改 `theme.css` 里的 alias 覆盖值。
3. config 切过去。原有主题不动。
