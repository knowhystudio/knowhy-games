import './site-i18n.js';

const root = document.documentElement;
const themeToggle = document.getElementById('daynight');
const themeColor = document.querySelector('meta[name="theme-color"]');

function renderTheme() {
  const dark = root.dataset.theme === 'dark';
  themeToggle.setAttribute('aria-pressed', String(dark));
  themeColor.content = dark ? '#101715' : '#F6F3EB';
}

themeToggle.addEventListener('click', () => {
  const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  root.dataset.theme = theme;
  try { localStorage.setItem('knowhy.games.theme', theme); } catch { /* Keep the current appearance. */ }
  renderTheme();
});
renderTheme();

const filters = document.querySelector('[data-genre-filters]');
if (filters) {
  const buttons = [...filters.querySelectorAll('button[data-genre]')];
  const cards = [...document.querySelectorAll('[data-genres]')];
  filters.addEventListener('click', (event) => {
    const selected = event.target.closest('button[data-genre]');
    if (!selected) return;
    const { genre } = selected.dataset;
    for (const button of buttons) button.setAttribute('aria-pressed', String(button === selected));
    for (const card of cards) card.hidden = genre !== 'all' && !card.dataset.genres.split(' ').includes(genre);
  });
  filters.hidden = false;
}
root.dataset.controlsReady = 'true';
