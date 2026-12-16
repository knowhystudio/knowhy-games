import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import test from 'node:test';
import { buyUpgrade, META_KEY, normalizeProgress, readProgress, runCredits, runStats, saveProgress } from '../signal-drift/meta.js';
import { createRun, tick, WAVE_TIME } from '../signal-drift/flight.js';
import { sanitizeName, topScores, validateScore } from '../signal-drift/score-rules.js';

test('normalizes nicknames, rejects invalid data, and accepts international names', () => {
  assert.equal(sanitizeName('  Ｐｉｌｏｔ  林   '), 'Pilot 林');
  assert.equal(sanitizeName('al\u202E<>&ex'), 'alex');
  assert.equal(sanitizeName('a'), null);
  assert.equal(sanitizeName('abcdefghijklmnopq'), null);
  assert.equal(sanitizeName('..'), null);
  const score = { game_slug: 'signal-drift', player_name: '星轨', score: 200, wave: 2 };
  assert.deepEqual(validateScore(score), score);
  for (const invalid of [
    { game_slug: 'fake' }, { score: -2 }, { score: '20' }, { score: NaN },
    { score: 1.2 }, { score: Infinity }, { score: 1_000_001 }, { wave: 0 }, { wave: 101 },
  ]) assert.equal(validateScore({ ...score, ...invalid }), null);
});

test('sorts Top 10 by score, timestamp and unique ID without mutating input', () => {
  const rows = [
    { id: 'B', score: 80, created_at: 2 }, { id: 'A', score: 80, created_at: 2 },
    { id: 'C', score: 80, created_at: 1 }, { id: 'D', score: 81, created_at: 3 },
    ...Array.from({ length: 12 }, (_, i) => ({ id: String(i), score: i, created_at: 0 })),
  ];
  const sorted = topScores(rows);
  assert.equal(sorted.length, 10);
  assert.deepEqual(sorted.slice(0, 4).map(row => row.id), ['D', 'C', 'A', 'B']);
  assert.equal(rows[0].id, 'B');
});

test('progress validates old storage, charges cost, persists, caps levels and resets', () => {
  const map = new Map([[META_KEY, '{"credits":100,"levels":{"shield":-3,"speed":11}}']]);
  const storage = { getItem: key => map.get(key), setItem: (key, value) => map.set(key, value) };
  let progress = readProgress(storage);
  assert.deepEqual(progress.levels, { firepower: 0, speed: 4, shield: 0, multiplier: 0 });
  assert.equal(buyUpgrade(progress, 'speed'), progress);
  assert.equal(buyUpgrade(progress, 'missing'), progress);
  progress = buyUpgrade(buyUpgrade(progress, 'firepower'), 'firepower');
  assert.equal(progress.credits, 89);
  assert.equal(progress.levels.firepower, 2);
  assert.equal(saveProgress(storage, progress), true);
  assert.deepEqual(readProgress(storage), progress);
  assert.equal(saveProgress(storage, normalizeProgress()), true);
  assert.deepEqual(readProgress(storage), normalizeProgress());
  map.set(META_KEY, '{');
  assert.deepEqual(readProgress(storage), normalizeProgress());
  assert.equal(saveProgress(undefined, progress), false);
});

test('run rewards and permanent stats scale, and purchased firepower changes gameplay', () => {
  const base = normalizeProgress();
  const upgraded = normalizeProgress({ levels: { firepower: 1, speed: 2, shield: 3, multiplier: 4 } });
  assert.deepEqual(runStats(upgraded), { damage: 2, speed: 310, shield: 72, multiplier: 1.6 });
  assert.equal(runCredits(0, 3), 0);
  assert.equal(runCredits(650, 3), 9);
  assert.equal(buyUpgrade(base, 'firepower'), base);

  const normalRun = createRun(runStats(base));
  const upgradedRun = createRun(runStats(upgraded));
  assert.equal(upgradedRun.shield, 72);
  for (const run of [normalRun, upgradedRun]) {
    run.nextDrone = 10;
    run.drones.push({ x: run.x, y: 300, drift: 0, speed: 0, hp: 2 });
    run.shots.push({ x: run.x, y: 300 });
    tick(run, { target: null, fire: false, direction: 0 }, 0.01);
  }
  assert.equal(normalRun.score, 0);
  assert.equal(upgradedRun.score, 160);
  tick(upgradedRun, { target: null, fire: false, direction: 1 }, 0.1);
  assert.equal(upgradedRun.x, 451);
  upgradedRun.time = WAVE_TIME - 0.01;
  tick(upgradedRun, { target: null, fire: false, direction: 0 }, 0.02);
  assert.equal(upgradedRun.wave, 2);
});

test('built static output preserves catalog routes, assets and closed guide copy', () => {
  const url = path => new URL('../dist/' + path, import.meta.url);
  const read = path => readFileSync(url(path), 'utf8');
  const gameSlugs = ['classroom-snacks', 'find-hidden-object', 'plant-jigsaw', 'plant-memory-flip',
    'plant-nonogram', 'plant-coloring', 'signal-drift'];
  const home = read('index.html');
  let bytes = 0;
  for (const slug of gameSlugs) {
    const cover = 'assets/covers/' + slug + '.svg';
    assert.ok(home.includes(cover));
    assert.match(read(cover), /<svg[^>]+viewBox="0 0 720 320"/);
    bytes += statSync(url(cover)).size;
    const html = read(slug + '/index.html');
    assert.match(html, /<details(?: class="[^"]+" id="how-to-play")?>\s*<summary[^>]*>/);
    assert.doesNotMatch(html, /<details[^>]+\bopen\b/);
    assert.match(html, /<\/summary>[\s\S]*?<p[\s>]/);
  }
  assert.ok(bytes < 30_000, `all seven covers use ${bytes} bytes`);
  assert.deepEqual(JSON.parse(read('api/leaderboard')), { mode: 'local', rows: [] });
  assert.match(read('sitemap.xml'), /https:\/\/game\.knowhy\.net\/signal-drift\//);
  for (const path of ['functions', 'tests', 'migrations', 'wrangler.jsonc', 'node_modules']) {
    assert.equal(existsSync(url(path)), false, path);
  }
});
