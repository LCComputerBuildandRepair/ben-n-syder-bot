'use strict';
/**
 * Offline sanity check: loads every module, validates every slash command,
 * and tests the date/iCal/level maths. No Discord login needed.   npm run check
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

process.env.DISCORD_TOKEN ||= 'x';
const root = path.join(__dirname, '..');
let fails = 0;
const ok = (name, fn) => { try { fn(); console.log(`  ✓ ${name}`); } catch (e) { fails++; console.log(`  ✗ ${name}\n    ${e.stack.split('\n').slice(0, 3).join('\n    ')}`); } };

console.log('modules');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []));
for (const f of walk(path.join(root, 'src')).filter((f) => !/deploy\.js$|set-avatar\.js$/.test(f))) ok(path.relative(root, f), () => require(f));

console.log('commands');
const cmds = require('../src/loadCommands')();
const names = new Set();
for (const c of cmds) {
  ok(`/${c.data.name}`, () => {
    const j = c.data.toJSON();
    assert(!names.has(j.name), 'duplicate name');
    names.add(j.name);
    assert(JSON.stringify(j).length < 8000, 'too big');
    const autos = JSON.stringify(j).includes('"autocomplete":true');
    assert(!autos || typeof c.autocomplete === 'function', 'has autocomplete option but no handler');
  });
}
ok(`${cmds.length} commands ≤ 100`, () => assert(cmds.length <= 100));

console.log('logic');
const { zonedToUtc, parseDuration } = require('../src/utils/helpers');
ok('zonedToUtc EST', () => assert.strictEqual(new Date(zonedToUtc('2026-12-05', '20:00', 'America/New_York')).toISOString(), '2026-12-06T01:00:00.000Z'));
ok('zonedToUtc EDT', () => assert.strictEqual(new Date(zonedToUtc('2026-07-04', '09:30', 'America/New_York')).toISOString(), '2026-07-04T13:30:00.000Z'));
ok('parseDuration', () => { assert.strictEqual(parseDuration('1h30m'), 5400e3); assert.strictEqual(parseDuration('nope'), null); });

const { levelFromXp } = require('../src/services/levels');
ok('levels', () => { assert.strictEqual(levelFromXp(0).level, 0); assert.strictEqual(levelFromXp(100).level, 1); assert.strictEqual(levelFromXp(99).level, 0); });

const { parseICal } = require('../src/services/schedule');
ok('iCal weekly recurrence', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  const ics = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:abc', 'DTSTART;TZID=America/New_York:20261124T200000', 'DTEND;TZID=America/New_York:20261124T230000',
    'SUMMARY:GTA RP night', 'CATEGORIES:Grand Theft Auto V', 'RRULE:FREQ=WEEKLY;BYDAY=TU', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const segs = parseICal(ics, 14, now);
  assert.strictEqual(segs.length, 2, `got ${segs.length}`);
  assert.strictEqual(new Date(segs[0].start).toISOString(), '2026-12-02T01:00:00.000Z');
  assert.strictEqual(segs[0].title, 'GTA RP night');
});

const panels = require('../src/panels');
for (const k of panels.keys) ok(`panel ${k} builds`, () => { const p = panels.builders[k](); assert(p.embeds?.length || p.content); JSON.stringify(p.embeds.map((e) => e.toJSON?.() || e)); });

console.log(fails ? `\n${fails} failed` : '\nall good');
process.exit(fails ? 1 : 0);
