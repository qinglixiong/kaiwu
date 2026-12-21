/**
 * 主题运行时控制器（ui 层，原 design/theme.ts）：只往 <html> 上写 data-tokens / data-theme / data-density / data-texture。
 * 变量值全部在 design/tokens/* 与 design/themes/* 的 CSS 里，运行时不做任何样式计算。
 * 摸 DOM/存储的运行时归 ui，design 保持零框架零IO零DOM。
 */

export type Density = 'comfortable' | 'compact' | 'condensed'
export type TextureMode = 'glass' | 'flat'

const TOKENS_KEY = 'hs.tokens'
const THEME_KEY = 'hs.theme'
const DENSITY_KEY = 'hs.density'
const TEXTURE_KEY = 'hs.texture'

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* 隐私模式下不可写，忽略 */
  }
}

/** 切换令牌套（data-tokens 指向 design/tokens/<name>，CSS 由装配根动态加载） */
export function setTokens(next: string): void {
  writeStorage(TOKENS_KEY, next)
  document.documentElement.dataset.tokens = next
}

export function getTokens(): string {
  return document.documentElement.dataset.tokens || 'qoder'
}

/** 切换主题（data-theme 指向 design/themes/<name>；qoder-dark 等暗色以 dark 结尾） */
export function setTheme(next: string): void {
  writeStorage(THEME_KEY, next)
  document.documentElement.dataset.theme = next
  document.documentElement.style.colorScheme = next.includes('dark') ? 'dark' : 'light'
}

export function getTheme(): string {
  return document.documentElement.dataset.theme || 'qoder'
}

export function setDensity(next: Density): void {
  writeStorage(DENSITY_KEY, next)
  document.documentElement.dataset.density = next
}

export function getDensity(): Density {
  return (document.documentElement.dataset.density as Density) || 'comfortable'
}

export function setTexture(next: TextureMode): void {
  writeStorage(TEXTURE_KEY, next)
  document.documentElement.dataset.texture = next
}

export function getTexture(): TextureMode {
  return (document.documentElement.dataset.texture as TextureMode) || 'glass'
}

/** 在应用挂载前调用：读偏好（或回落 shell.config.ts 的默认值），避免首屏闪色 */
export function initTheme(defaults: { tokens: string; theme: string }): void {
  const tokens = readStorage(TOKENS_KEY) ?? defaults.tokens
  document.documentElement.dataset.tokens = tokens

  const theme = readStorage(THEME_KEY) ?? defaults.theme
  document.documentElement.dataset.theme = theme
  document.documentElement.style.colorScheme = theme.includes('dark') ? 'dark' : 'light'

  const storedDensity = readStorage(DENSITY_KEY)
  document.documentElement.dataset.density =
    storedDensity === 'compact' || storedDensity === 'condensed' ? storedDensity : 'comfortable'

  const storedTexture = readStorage(TEXTURE_KEY)
  document.documentElement.dataset.texture = storedTexture === 'flat' ? 'flat' : 'glass'
}
