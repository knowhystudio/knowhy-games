import { SUPPORTED_LOCALES, resolveLocale, translate } from './locale.js';

const storageKey = 'knowhy.games.language';
const listeners = new Set();
const url = new URL(window.location.href);
const requestedLocale = url.searchParams.get('lang');
let explicitLocale = SUPPORTED_LOCALES.includes(requestedLocale);
const canonical = document.querySelector('link[rel="canonical"]');
const defaultCanonical = canonical.href;
let saved = null;
try { saved = localStorage.getItem(storageKey); } catch { /* Private storage may be unavailable. */ }
let locale = resolveLocale(explicitLocale ? requestedLocale : saved);

export function getLocale() { return locale; }
export function t(key, params) { return translate(locale, key, params); }
export function onLocaleChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function applyLocale() {
  document.documentElement.lang = locale;
  if (explicitLocale) {
    const alternate = new URL(defaultCanonical);
    alternate.searchParams.set('lang', locale);
    canonical.href = alternate.href;
    document.querySelector('meta[property="og:url"]').content = alternate.href;
    document.querySelectorAll('a[href]').forEach((link) => {
      const target = new URL(link.href);
      if (target.origin !== url.origin) return;
      target.searchParams.set('lang', locale);
      link.href = target.href;
    });
  }
  const titleKey = document.body.dataset.titleKey || (document.body.dataset.page === 'detail' ? 'detailTitleMeta' : 'homeTitleMeta');
  const descKey = document.body.dataset.descKey || (document.body.dataset.page === 'detail' ? 'detailDescriptionMeta' : 'homeDescriptionMeta');
  const title = t(titleKey);
  const description = t(descKey);
  document.title = title;
  document.querySelectorAll('meta[property="og:title"], meta[name="twitter:title"]').forEach((node) => {
    node.content = title;
  });
  document.querySelectorAll('meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]').forEach((node) => {
    node.content = description;
  });
  document.querySelectorAll('[data-i18n]').forEach((node) => { node.textContent = t(node.dataset.i18n); });
  document.querySelectorAll('[data-i18n-aria]').forEach((node) => { node.setAttribute('aria-label', t(node.dataset.i18nAria)); });
  document.querySelectorAll('[data-i18n-alt]').forEach((node) => { node.setAttribute('alt', t(node.dataset.i18nAlt)); });
  document.querySelectorAll('img[data-loc-base]').forEach((node) => {
    const target = node.dataset.locBase + '/' + locale + '.png';
    if (node.src === new URL(target, document.baseURI).href) return;
    node.onerror = () => { node.onerror = null; node.src = node.dataset.locBase + '/en.png'; };
    node.src = target;
  });
  document.querySelectorAll('[data-language-select]').forEach((node) => { node.value = locale; });
  document.documentElement.dataset.localeReady = 'true';
}

export function setLocale(nextLocale) {
  if (!SUPPORTED_LOCALES.includes(nextLocale) || nextLocale === locale) return;
  locale = nextLocale;
  try { localStorage.setItem(storageKey, locale); } catch { /* Keep this page usable without storage. */ }
  explicitLocale = true;
  const currentUrl = new URL(window.location.href);
  currentUrl.searchParams.set('lang', locale);
  history.replaceState(history.state, '', currentUrl);
  applyLocale();
  listeners.forEach((listener) => listener(locale));
}

document.querySelectorAll('[data-language-select]').forEach((node) => {
  node.addEventListener('change', (event) => setLocale(event.target.value));
});
applyLocale();
