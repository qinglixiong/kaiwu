/** H07 国际化：CLDR 回退链＋Intl.PluralRules 复数＋插值＋缺键上报（ICU/ECMA-402 语义）。 */

export function createI18n({ catalogs = {}, fallback = 'en', onMissing } = {}) {
  function chain(locale) {
    const parts = String(locale || fallback).split('-');
    const out = [];
    for (let i = parts.length; i > 0; i--) out.push(parts.slice(0, i).join('-'));
    if (!out.includes(fallback)) out.push(fallback);
    return out;
  }
  function lookup(key, locale) {
    for (const loc of chain(locale)) {
      const c = catalogs[loc];
      if (c && Object.prototype.hasOwnProperty.call(c, key)) return { value: c[key], loc };
    }
    return null;
  }
  function t(key, { locale, vars = {}, count } = {}) {
    let k = key;
    if (count !== undefined) {
      const cat = new Intl.PluralRules(locale ?? fallback).select(count);
      const pk = `${key}.${cat}`;
      if (lookup(pk, locale)) k = pk;
    }
    const hit = lookup(k, locale);
    if (!hit) { onMissing?.({ key: k, locale: locale ?? fallback }); return key; }
    return String(hit.value).replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m));
  }
  const formatNumber = (v, locale, opt) => new Intl.NumberFormat(locale ?? fallback, opt).format(v);
  const formatDate = (v, locale, opt) => new Intl.DateTimeFormat(locale ?? fallback, opt).format(v);
  return { t, formatNumber, formatDate, chain };
}
