// Minimal message catalog. Every user-facing string goes through t() so new
// locales can be added as JSON files without touching the logic.
import en from './en.js';

const catalogs = { en };

/**
 * @param {string} key
 * @param {Record<string, string|number>} [vars]
 * @param {string} [locale]
 */
export function t(key, vars = {}, locale = 'en') {
  const lang = (locale || 'en').split(/[-_]/)[0];
  const catalog = catalogs[lang] || catalogs.en;
  const template = catalog[key] ?? catalogs.en[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, name) =>
    vars[name] === undefined ? `{${name}}` : String(vars[name]),
  );
}

/** Format a list using the locale's conventions ("a, b and c"). */
export function formatList(items, locale = 'en') {
  return new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(items);
}
