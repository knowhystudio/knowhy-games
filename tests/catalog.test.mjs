import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { SUPPORTED_LOCALES } from '../locale.js';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const origin = 'https://game.knowhy.net';
const games = [
  'classroom-snacks',
  'find-hidden-object',
  'plant-jigsaw',
  'plant-memory-flip',
  'plant-nonogram',
  'plant-coloring',
];
const paths = ['', ...games.map((game) => game + '/'), 'privacy/', 'about/'];

test('canonical pages have matching social metadata and sitemap entries', () => {
  const sitemap = read('sitemap.xml');
  const entries = [...sitemap.matchAll(/<url>\s*<loc>([^<]+)<\/loc>\s*<\/url>/g)].map((match) => match[1]);
  assert.deepEqual(entries, [...paths, 'signal-drift/'].map((path) => origin + '/' + path));
  assert.match(read('robots.txt'), /^Sitemap: https:\/\/game\.knowhy\.net\/sitemap\.xml$/m);

  for (const path of paths) {
    const html = read(path + 'index.html');
    const canonical = origin + '/' + path;
    assert.equal(html.match(/<link rel="canonical" href="([^"]+)"/)?.[1], canonical);
    const alternates = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)];
    assert.deepEqual(
      alternates.map(([, language, href]) => [language, href]),
      [...SUPPORTED_LOCALES.map((locale) => [locale, canonical + '?lang=' + locale]), ['x-default', canonical]],
    );
    for (const [property, name] of [['title', 'title'], ['description', 'description'], ['image', 'image'], ['image:alt', 'image:alt']]) {
      const og = html.match(new RegExp(`<meta property="og:${property}" content="([^"]+)"`))?.[1];
      assert.ok(og, `${canonical}: og:${property}`);
      assert.equal(html.match(new RegExp(`<meta name="twitter:${name}" content="([^"]+)"`))?.[1], og);
    }
    assert.equal(html.match(/<meta property="og:url" content="([^"]+)"/)?.[1], canonical);
    assert.match(html, /<meta name="twitter:card" content="summary"/);
    const image = new URL(html.match(/<meta property="og:image" content="([^"]+)"/)[1]);
    assert.equal(image.origin, origin);
    assert.ok(existsSync(new URL(image.pathname.slice(1), root)));
  }
});

test('the catalog lists six games with direct play and matching local details', () => {
  const home = read('index.html');
  const schema = JSON.parse(home.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  const website = schema['@graph'].find((node) => node['@type'] === 'WebSite');
  const list = schema['@graph'].find((node) => node['@type'] === 'ItemList');
  assert.equal(website.url, origin + '/');
  const cards = [...home.matchAll(/<article class="game-card"[\s\S]+?<\/article>/g)].map((match) => match[0]);
  assert.equal(cards.length, games.length);
  assert.equal(list.itemListElement.length, games.length);
  for (const [index, game] of games.entries()) {
    const card = cards[index];
    assert.ok(card.includes(`class="card-play" id="${game}-play" href="https://knowhy.itch.io/${game}"`));
    assert.ok(read(`${game}/index.html`).includes(`href="https://knowhy.itch.io/${game}"`));
    assert.ok(card.includes(`href="./${game}/"`));
    assert.equal(list.itemListElement[index].url, `${origin}/${game}/`);
    assert.equal(list.itemListElement[index].position, index + 1);
    assert.equal(list.itemListElement[index].name, card.match(/<h2[^>]*>([^<]+)<\/h2>/)[1]);
  }
});

test('genre controls progressively enhance the full static game shelf', () => {
  const home = read('index.html');
  assert.match(home, /data-genre-filters hidden/);
  const filters = [...home.matchAll(/data-genre="([^"]+)" aria-pressed="([^"]+)"/g)]
    .map(([, genre, pressed]) => [genre, pressed]);
  assert.deepEqual(filters, [['all', 'true'], ['logic', 'false'], ['cozy', 'false'], ['quick', 'false']]);
  const categories = new Set(filters.slice(1).map(([genre]) => genre));
  const cards = [...home.matchAll(/<article class="game-card" data-genres="([^"]+)"[^>]*>/g)];
  assert.equal(cards.length, games.length);
  for (const [tag, genres] of cards) {
    assert.doesNotMatch(tag, /\shidden\b/);
    for (const genre of genres.split(' ')) assert.ok(categories.has(genre), genre);
  }
});

test('footer trust links resolve and the public network is restricted to core sites', () => {
  for (const path of paths) {
    const html = read(path + 'index.html');
    assert.doesNotMatch(html, /news\.knowhy\.net|scope\.knowhy\.net|pixjuice\.knowhy\.net|noaitell\.com|uidesignmd\.com|pixelartvfx\.com/);
    const footer = html.match(/<footer[\s\S]+?<\/footer>/)[0];
    assert.match(footer, /href="(?:\.\/about\/"|\.\.\/about\/"|\.\/" aria-current="page") data-i18n="navAbout"/);
    assert.match(footer, /href="(?:\.\/privacy\/|\.\.\/privacy\/|\.\/" aria-current="page")/);
    const network = [...footer.matchAll(/href="(https:[^"]+)"/g)].map((match) => new URL(match[1]).hostname);
    assert.deepEqual(network, ['lab.knowhy.net', 'knowhy.net']);
  }
  assert.match(read('index.html'), /id="studio"/);
  assert.doesNotMatch(read('llms.txt'), /news\.knowhy\.net|scope\.knowhy\.net|pixjuice\.knowhy\.net|noaitell\.com|uidesignmd\.com|pixelartvfx\.com/);
});
