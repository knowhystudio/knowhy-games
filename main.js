import { t, onLocaleChange } from './site-i18n.js';

const THEME_STORAGE_KEY = 'knowhy.games.theme';
const button = document.getElementById('daynight');

// Restore saved appearance if available
try {
  if (localStorage.getItem(THEME_STORAGE_KEY) === 'night') {
    document.body.classList.add('night');
  }
} catch { /* Private storage may be unavailable. */ }

function syncThemeMeta() {
  const night = document.body.classList.contains('night');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', night ? '#120e1d' : '#fbf9fe');
}

function renderTheme() {
  syncThemeMeta();
  if (!button) return;
  const night = document.body.classList.contains('night');
  const key = night ? 'themeNight' : 'themeDay';
  button.setAttribute('aria-label', t(key));
  button.setAttribute('aria-pressed', String(night));
  button.title = t(key);
}

button?.addEventListener('click', () => {
  const night = document.body.classList.toggle('night');
  try {
    localStorage.setItem(THEME_STORAGE_KEY, night ? 'night' : 'day');
  } catch { /* Keep usable without storage. */ }
  renderTheme();
});

onLocaleChange(renderTheme);
renderTheme();

// Accessible 13-site switcher dropdown close on outside click or Escape
const switchers = [...document.querySelectorAll('.net-switcher')];
if (switchers.length) {
  document.addEventListener('click', (event) => {
    for (const details of switchers) {
      if (details.open && !details.contains(event.target)) {
        details.open = false;
      }
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    for (const details of switchers) {
      if (details.open) {
        details.open = false;
        details.querySelector('summary')?.focus();
      }
    }
  });
}

// Homepage category filters
const filterButtons = [...document.querySelectorAll('[data-filter]')];
const gameCards = [...document.querySelectorAll('.game-card[data-group]')];
if (filterButtons.length && gameCards.length) {
  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.filter;
      filterButtons.forEach((item) => item.setAttribute('aria-pressed', String(item === btn)));
      gameCards.forEach((card) => {
        const show = target === 'all' || card.dataset.group === target;
        card.hidden = !show;
      });
    });
  });
}
