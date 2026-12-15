import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { BUILDINGS, TOTAL_SURVIVORS, SPEED, makeRun } from '../src/levels.js';

test('campaign and a year of daily shifts are repeatable and allow a full rescue', () => {
  function check(b, s, day = 0) {
    const route = makeRun(b, s, day);
    assert.deepEqual(route, makeRun(b, s, day));
    const { stops, building } = route;
    assert.equal(stops.flatMap(f => f.survivors).length, TOTAL_SURVIVORS);
    let last = 50;
    for (const stop of stops) {
      assert.ok(stop.floor < last && stop.floor > 1);
      last = stop.floor;
      const ready = Math.max(1.1, ...stop.survivors.map(p =>
        p.delay + 0.05 + Math.hypot(p.x * 0.6, p.z + 0.35) / (SPEED[p.kind] * 0.92)));
      for (const m of stop.monsters) {
        assert.ok(m.type);
        assert.ok(m.arrive - ready >= building.doorTime * 0.63 + 0.549);
        if (['lurker', 'double'].includes(m.type)) assert.ok(stop.survivors.length);
      }
    }
    if (b === 0) assert.equal(stops[1].monsters[0].type, 'collector');
  }
  BUILDINGS.forEach((_, b) => { for (let s = 0; s < 5; s++) check(b, s); });
  for (let day = 20803; day < 21169; day++) check(day % BUILDINGS.length, 0, day);
});

test('a returning visitor and retries only count once as a visitor and player', async () => {
  const script = readFileSync(new URL('../public/audience.js', import.meta.url), 'utf8');
  const storage = new Map(), events = [];
  let start;
  function visit(search) {
    runInNewContext(script, {
      location: { hostname: 'last-floor-down.vercel.app', search }, URLSearchParams,
      navigator: {}, localStorage: { getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v) },
      addEventListener(name, fn) { assert.equal(name, 'shift-start'); start = fn; },
      fetch: async (path, options) => {
        assert.equal(path, '/api/ping');
        events.push(JSON.parse(options.body));
        return { ok: true };
      }
    });
  }
  visit('?r=0-0-12');
  await start(); await start();
  visit('');
  await start();
  assert.deepEqual(events, [
    { event: 'visit', first: true, shared: true },
    { event: 'play', first: true, shared: true },
    { event: 'play', first: false, shared: true },
    { event: 'visit', first: false, shared: false },
    { event: 'play', first: false, shared: false }
  ]);
});
