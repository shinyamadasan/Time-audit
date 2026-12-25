// TASK-115 B: Settings › "Clear a day" counts the entries per day in ONE pass. renderSettings() itself runs here, with every
// other part of the page replaced by a stand-in, and its list is compared with the list the earlier code made (kept below).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8').replace(/\r/g, '');
const from = html.indexOf('\nfunction renderSettings() {'), source = html.slice(from + 1, html.indexOf('\n}', from) + 2);
const dayOf = (ts, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts));

/** The list exactly as the code before TASK-115 made it. */
function before({ entries, tz, todayKey }) {
  const dates = [...new Set(entries.filter(e => !e.deleted).map(e => dayOf(e.tsStart || e.ts, tz)))].sort().reverse();
  return dates.length ? dates.map(d => {
    const label = d === todayKey ? 'Today' : new Date(d + 'T12:00:00').toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
    const count = entries.filter(e => !e.deleted && dayOf(e.tsStart || e.ts, tz) === d).length;
    return `<option value="${d}">${label} (${count} entries)</option>`;
  }).join('') : '<option value="">No entries</option>';
}
function render({ entries, tz, todayKey }) {
  let asked = 0; const elements = new Map(), anything = new Proxy(function () {}, { get: () => anything, apply: () => anything });
  const world = {
    entries, settings: { timezone: tz, presets: [] }, Intl, Date, Map, Set, String, Object, toDateKey: () => todayKey, getWeekEntries: () => [], closeoutTimeValue: () => '', APP_BUILD: 'test',
    getDateInTZ: (ts, zone) => { asked++; return dayOf(ts, zone); },
    document: { getElementById: id => { if (!elements.has(id)) elements.set(id, { style: {}, dataset: {}, classList: { toggle() {}, add() {}, remove() {} }, querySelectorAll: () => [] }); return elements.get(id); }, querySelectorAll: () => [] },
  };
  const scope = new Proxy(world, { has: (_, key) => typeof key === 'string', get: (target, key) => (key in target ? target[key] : key === Symbol.unscopables ? undefined : anything) });
  new Function('scope', `with (scope) { ${source}; return renderSettings(); }`)(scope);
  return { asked, list: elements.get('clear-day-select').innerHTML };
}
const manila = (date, time) => Date.parse(`${date}T${time}+08:00`);

test('the days, their order, labels and counts are the ones of before, with deleted entries and across midnight in Manila', () => {
  const entries = [
    { tsStart: manila('2026-12-23', '23:59:59'), ts: manila('2026-12-24', '00:30:00') }, // starts before midnight: the 23rd
    { tsStart: manila('2026-12-24', '00:00:00'), ts: manila('2026-12-24', '01:00:00') },
    { tsStart: manila('2026-12-24', '07:59:00'), ts: manila('2026-12-24', '08:10:00') }, // still the 23rd in UTC
    { ts: manila('2026-12-25', '00:05:00') }, // an old entry without a start
    { tsStart: manila('2026-12-25', '09:00:00'), ts: manila('2026-12-25', '10:00:00'), deleted: true },
    { tsStart: manila('2026-12-22', '09:00:00'), ts: manila('2026-12-22', '10:00:00'), deleted: true }, // the only entry of its day
    { tsStart: manila('2026-11-30', '12:00:00'), ts: manila('2026-11-30', '13:00:00') },
  ];
  for (const tz of ['Asia/Manila', 'UTC', 'America/New_York']) for (const list of [entries, [...entries].reverse(), entries.filter(e => e.deleted), []]) {
    const world = { entries: list, tz, todayKey: '2026-12-25' };
    assert.equal(render(world).list, before(world), `${tz}, ${list.length} entries`);
  }
  const { list } = render({ entries, tz: 'Asia/Manila', todayKey: '2026-12-25' });
  assert.deepEqual([...list.matchAll(/value="([^"]+)">[^(]*\((\d+)/g)].map(m => [m[1], Number(m[2])]), [['2026-12-25', 1], ['2026-12-24', 2], ['2026-12-23', 1], ['2026-11-30', 1]]);
  assert.match(list, /^<option value="2026-12-25">Today \(1 entries\)/);
});

test('each entry is asked for its day once, however many days there are', () => {
  const entries = Array.from({ length: 600 }, (_, i) => ({ tsStart: manila('2026-06-01', '08:00:00') + i * 6 * 3600000, deleted: i % 10 === 0 }));
  const { asked, list } = render({ entries, tz: 'Asia/Manila', todayKey: '2026-12-25' });
  assert.ok(list.split('<option').length > 140);
  assert.ok(asked <= entries.length, `${asked} questions for ${entries.length} entries`);
});
