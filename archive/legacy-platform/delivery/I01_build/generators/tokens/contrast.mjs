/** 对比度计算工具（WCAG 2.2 AA）：颜色解析、alpha 合成、亮度与对比度比值。 */

const clamp = (n) => Math.min(255, Math.max(0, Math.round(n)));

/** 解析 #rgb / #rrggbb / rgba() / hsla()，返回 {r,g,b,a}；不支持返回 null */
export function parseColor(str) {
  if (typeof str !== 'string') return null;
  const s = str.trim();
  let m = s.match(/^#([0-9a-f]{3})$/i);
  if (m) {
    const [r, g, b] = m[1].split('').map((c) => parseInt(c + c, 16));
    return { r, g, b, a: 1 };
  }
  m = s.match(/^#([0-9a-f]{6})$/i);
  if (m) {
    const n = parseInt(m[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
  }
  m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  m = s.match(/^hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*(?:,\s*([\d.]+)\s*)?\)$/i);
  if (m) {
    const h = +m[1] / 360;
    const sat = +m[2] / 100;
    const lig = +m[3] / 100;
    const a = m[4] === undefined ? 1 : +m[4];
    const f = (n) => {
      const k = (n + h * 12) % 12;
      return lig - sat * Math.min(lig, 1 - lig) * Math.max(-1, Math.min(3 - k, k - 1));
    };
    return { r: clamp(f(0) * 255), g: clamp(f(8) * 255), b: clamp(f(4) * 255), a };
  }
  return null;
}

/** 把前景/覆盖色 alpha 合成到底色上；返回实心 rgb 对象 */
export function composite(bg, overlay) {
  if (!overlay || overlay.a >= 1) return overlay || bg;
  const a = overlay.a;
  return {
    r: clamp(overlay.r * a + bg.r * (1 - a)),
    g: clamp(overlay.g * a + bg.g * (1 - a)),
    b: clamp(overlay.b * a + bg.b * (1 - a)),
    a: 1,
  };
}

export function luminance({ r, g, b }) {
  const c = [r, g, b].map((v) => {
    const x = v / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** 两色对比度（1–21）；支持透明色先合成到底色 */
export function contrastRatio(fg, bg) {
  const a = luminance(composite(bg, fg));
  const b = luminance(bg);
  const [hi, lo] = a >= b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}
