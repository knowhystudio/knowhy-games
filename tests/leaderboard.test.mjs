import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { onRequest } from '../functions/api/leaderboard.ts';

const apiUrl = 'https://arcade.test/api/leaderboard';
const game = 'signal-drift';
const payload = { game_slug: game, player_name: '  Ｐｉｌｏｔ  ', score: 420, wave: 3 };
const get = env => onRequest({ env, request: new Request(apiUrl + '?game=' + game) });
function post(env, { ip = '192.0.2.1', data = payload, body = JSON.stringify(data), headers = {} } = {}) {
  return onRequest({ env, request: new Request(apiUrl, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, ...headers }, body,
  }) });
}

function database(context) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(readFileSync(new URL('../migrations/0001_leaderboard.sql', import.meta.url), 'utf8'));
  context.after(() => sqlite.close());
  return {
    sqlite,
    LEADERBOARD_DB: {
      prepare(sql) {
        return {
          bind(...values) {
            return {
              async all() { return { results: sqlite.prepare(sql).all(...values) }; },
              execute() {
                const stmt = sqlite.prepare(sql);
                return /^\s*SELECT/.test(sql)
                  ? { results: stmt.all(...values) }
                  : { meta: { changes: stmt.run(...values).changes } };
              },
            };
          },
        };
      },
      async batch(statements) {
        sqlite.exec('BEGIN IMMEDIATE');
        try {
          const data = statements.map(stmt => stmt.execute());
          sqlite.exec('COMMIT');
          return data;
        } catch (error) {
          sqlite.exec('ROLLBACK');
          throw error;
        }
      },
    },
  };
}

test('function handles absent D1, malformed requests, and cross-origin writes', async () => {
  assert.deepEqual(await (await get({})).json(), { mode: 'local', rows: [] });
  assert.deepEqual(await (await post({})).json(), { mode: 'local', rows: [] });
  assert.equal((await post({}, { body: '{"score":' })).status, 400);
  assert.equal((await post({}, { body: ' '.repeat(1024) + JSON.stringify(payload) })).status, 400);
  assert.equal((await post({}, { headers: { Origin: 'https://foreign.test' } })).status, 403);
  assert.equal((await post({}, { headers: { 'Content-Type': 'text/plain' } })).status, 415);
  assert.equal((await onRequest({ env: {}, request: new Request(apiUrl + '?game=unknown') })).status, 400);
  assert.equal((await onRequest({ env: {}, request: new Request(apiUrl, { method: 'DELETE' }) })).status, 405);
});

test('D1 SQL stores sanitized entries, returns rank outside Top 10, and handles ties', async context => {
  const { sqlite, ...env } = database(context);
  const insert = sqlite.prepare('INSERT INTO leaderboard_scores VALUES (?, ?, ?, ?, ?, ?)');
  for (let i = 0; i < 12; i++) insert.run('seed-' + i, game, 'Pilot ' + i, 800 + i, 3, i);
  insert.run('tie', game, 'Earlier tie', 811, 3, 9);
  const response = await post(env);
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.rank, 14);
  assert.equal(body.rows.length, 10);
  assert.deepEqual(body.rows.slice(0, 3).map(row => row.player_name), ['Earlier tie', 'Pilot 11', 'Pilot 10']);
  assert.equal(sqlite.prepare('SELECT player_name FROM leaderboard_scores WHERE score = 420').get().player_name, 'Pilot');
  assert.deepEqual(await (await get(env)).json(), { mode: 'global', rows: body.rows });
  assert.deepEqual(await (await onRequest({ env, request: new Request(apiUrl) })).json(),
    { mode: 'global', rows: body.rows });
  assert.match(sqlite.prepare('EXPLAIN QUERY PLAN SELECT * FROM leaderboard_scores WHERE game_slug = ? ORDER BY score DESC, created_at ASC, id ASC LIMIT 10')
    .all(game)[0].detail, /leaderboard_rank/);
});

test('D1 limiter is shared across concurrent requests and resets by window', async context => {
  context.mock.timers.enable({ apis: ['Date'], now: 120_000 });
  const { sqlite, ...env } = database(context);
  env.LEADERBOARD_RATE_SECRET = 'test-secret';
  const batch = await Promise.all(Array.from({length: 9}, () => post(env)));
  assert.equal(batch.filter(response => response.status === 201).length, 5);
  assert.equal(batch.filter(response => response.status === 429).length, 4);
  assert.equal(batch.find(response => response.status === 429).headers.get('Retry-After'), '60');
  assert.equal((await post(env, { ip: '192.0.2.2' })).status, 201);
  assert.equal(sqlite.prepare('SELECT count(*) AS count FROM leaderboard_scores').get().count, 6);
  assert.notEqual(sqlite.prepare('SELECT client_key FROM leaderboard_limits LIMIT 1').get().client_key, '192.0.2.1');
  context.mock.timers.tick(120_000);
  assert.equal((await post(env)).status, 201);
  assert.equal(sqlite.prepare('SELECT count(*) AS count FROM leaderboard_limits').get().count, 1);
});
