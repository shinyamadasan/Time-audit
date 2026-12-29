// TASK-067 — why a partner who already planned her day read as "no current-day shared update" on the viewer's
// My Day, and what the fix changed.
//
// Root cause (bf2f445): the viewer can read ONLY the publisher's own `uid_<uid>/shared` projection (reciprocal-partner
// rules), and that node had exactly one writer: publishSharedAccountability() in storage.js, inside the publisher's
// open, signed-in, partner-linked app. Plans written through the Action API (Claude/MCP) landed in `rooms/uid_<uid>/…`
// only, so until the publisher opened the app on the new day the viewer correctly saw the old projection as stale.
//
// Fix (option D, 2026-12-10): after an APPLIED plan command the Action API writes ONE extra child,
// `uid_<uid>/shared/planUpdate` (partner-plan-update-model.js), with plan facts only. The first test changed in that
// commit, as this file said it would. The open app is still the only CLIENT writer of `/shared` (second test), and
// the app-only cases below are unchanged: without a planUpdate the card still reads stale.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import './meal-ready-food.js';
import './household-my-day-model.js';
import { buildSharedPayload, validateSharedPayload } from './shared-accountability-model.js';
import { buildPartnerViewProjection, validatePartnerViewProjection } from './partner-view-model.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
// A path segment naming the `/shared` node: `${uid}/shared`, `/shared.json` or a bare 'shared' key.
// Module imports such as '../shared/plan-tomorrow-model.js' deliberately do not match.
const SHARED_NODE = /\}\/shared\b|\/shared\.json|['"`]shared['"`]/;

function sourceFiles(dir, { recurse = false } = {}) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (recurse && name !== 'node_modules' && name !== 'test') out.push(...sourceFiles(full, { recurse }));
      continue;
    }
    if ((name.endsWith('.js') || name.endsWith('.mjs') || name === 'index.html') && !/\.test\.(c?js|mjs)$/.test(name)) out.push(full);
  }
  return out;
}
const lf = file => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

test('fix: exactly one Action API source addresses /shared (the caller\'s own node, planUpdate only); no Worker does', () => {
  const serverSources = [
    ...sourceFiles(path.join(HERE, 'functions', 'src')),
    path.join(HERE, 'functions', 'index.js'),
    ...sourceFiles(path.join(HERE, 'workers', 'chronasense-conversational-bridge', 'src'), { recurse: true }),
  ];
  assert.ok(serverSources.length > 10, 'server sources were found');
  const hits = serverSources.filter(file => SHARED_NODE.test(lf(file))).map(file => path.relative(HERE, file).replaceAll('\\', '/'));
  assert.match(lf(path.join(HERE, 'storage.js')), SHARED_NODE, 'self-check: the pattern does find the client writer');
  // Before the fix this list was empty: a plan written through the Action API never refreshed the partner's view.
  assert.deepEqual(hits, ['functions/src/user-scoped-rtdb.js'], 'only the user-scoped transport names the node');

  // Every user-scoped URL is under the owner's room, except ONE builder for the caller's own partner nodes.
  const rtdb = lf(path.join(HERE, 'functions', 'src', 'user-scoped-rtdb.js'));
  const urls = [...rtdb.matchAll(/new URL\(`\$\{databaseUrl\}\/([^`]*)`/g)].map(m => m[1]);
  assert.ok(urls.length >= 8, 'user-scoped URL builders were found');
  const outside = urls.filter(url => !/^rooms\/\$\{identity\.roomId\}\//.test(url));
  // TASK-076 (DECISIONS #58) adds exactly one more: the caller's own Execution Review Log, a fixed child of the bound
  // UID's node whose segments are checked against the review layout (never /shared, never a request path).
  // TASK-088 (DECISIONS #66) adds one more: the caller's own learning document, plans or sessions only.
  assert.deepEqual(outside, ['uid_${identity.firebaseUid}/${node}.json', 'uid_${identity.firebaseUid}/executionReviews${segments.map(part => ',
    'uid_${identity.firebaseUid}/learning/${kind}.json'],
    'the bound UID\'s own nodes, never a request value');
  assert.match(rtdb, /\['partnerUid', 'shared'\]\.includes\(node\)/, 'and only partnerUid (read) or shared');
  assert.match(rtdb, /collection === 'summaries'\)\n\s*\|\| \(segments\.length === 2 && \(\(\['days', 'revisions'\]\.includes\(collection\) && reviewDateKey\(key\)\)/,
    'and the review builder only addresses the review layout');
  assert.match(rtdb, /const learningKind = value => value === 'plans' \|\| value === 'sessions';/, 'and the learning builder only plans or sessions');
  assert.match(rtdb, /function learningUrl\([^)]*\) \{\n[^\n]*!learningKind\(kind\)\) \{/, 'checked before the address is built');
  // The one caller that writes it is the plan refresh, which only ADDS planUpdate (putOwnSharedIfMatch requires one)
  // or REMOVES it (removeOwnPlanUpdateIfMatch requires the node read to hold one): it never changes another key.
  for (const writer of [/putOwnSharedIfMatch\(/, /removeOwnPlanUpdateIfMatch\(/]) {
    const callers = serverSources.filter(file => writer.test(lf(file))).map(file => path.basename(file)).sort();
    assert.deepEqual(callers, ['partner-plan-update.js', 'user-scoped-rtdb.js'], String(writer));
  }
});

test('root cause: the open app\'s publishSharedAccountability() is the only writer of /shared', () => {
  const clientSources = [...sourceFiles(HERE), path.join(HERE, 'index.html')];
  const writers = [];
  for (const file of clientSources) {
    const text = lf(file);
    for (const match of text.matchAll(/ref\(`uid_\$\{[^}]+\}\/shared`\)\.(set|update|transaction|push)\(/g)) {
      const before = text.slice(0, match.index);
      const fn = [...before.matchAll(/\nfunction (\w+)\(/g)].pop()?.[1];
      writers.push(`${path.relative(HERE, file)}:${fn}:${match[1]}`);
    }
    // The same with the place kept under a name first: `x = fbDb.ref(`uid_…/shared`)`, then `x.transaction(` in that function.
    for (const match of text.matchAll(/([\w.]+) = (?:\w+\.)?ref\(`uid_\$\{[^}]+\}\/shared`\)(?!\.)/g)) {
      const fn = [...text.slice(0, match.index).matchAll(/\nfunction (\w+)\(/g)].pop()?.[1], rest = text.slice(match.index).split('\nfunction ')[0];
      for (const use of rest.matchAll(/([\w.]+)\.(set|update|transaction|push|remove)\(/g)) if (use[1] === match[1]) writers.push(`${path.relative(HERE, file)}:${fn}:${use[2]}`);
    }
  }
  // Without the day: a set() in that function. With the day (TASK-124): a transaction in sendSharedDay(), which only that function calls;
  // everything, or (TASK-107) everything except planning numbers that are not known yet.
  // Before her entries are here (TASK-141): an update() that only removes the day.
  assert.deepEqual(writers, ['storage.js:publishSharedAccountability:update', 'storage.js:publishSharedAccountability:set', 'storage.js:sendSharedDay:transaction']);
  const removal = lf(path.join(HERE, 'storage.js')).match(/\/shared`\)\.update\(\{([^}]*)\}\)/)[1];
  assert.deepEqual(removal.split(',').map(part => part.split(':').map(text => text.trim().replace(/'/g, ''))), ['planUpdate', 'today/priorities', 'partnerView/today', 'partnerView/tomorrow', 'partnerView/previousDay', 'partnerView/planning'].map(place => [place, 'null']));
  const callers = clientSources.flatMap(file => { const text = lf(file);
    return [...text.matchAll(/(?<!function )\bsendSharedDay\(/g)].map(match => [...text.slice(0, match.index).matchAll(/\nfunction (\w+)\(/g)].pop()?.[1]); });
  assert.deepEqual(callers, ['publishSharedAccountability']);
  // …and that writer runs only with a signed-in user and a linked partner on THIS device.
  const storage = lf(path.join(HERE, 'storage.js'));
  const body = storage.slice(storage.indexOf('function publishSharedAccountability()'));
  assert.match(body.slice(0, 400), /if \(!fbDb \|\| !currentUser\) return;/);
  assert.match(body.slice(0, 400), /if \(!localStorage\.getItem\('ta3-partner-uid'\)\) return;/);
});

// The owner-reported state: the last publish is four days old although the partner has a plan today.
const M = globalThis.HouseholdMyDayModel;
const ZONE = 'Asia/Manila';
const NOW_MS = Date.parse('2026-12-07T01:30:00Z'); // 09:30 on 2026-12-07 in Manila
const TODAY = '2026-12-07';

function publishedNode({ dateKey, updatedAt, dailyTasks, tomorrowDateKey, tomorrowPriorities = [] }) {
  // Exactly what the partner's client publishes, round-tripped through JSON as RTDB stores it.
  const raw = JSON.parse(JSON.stringify({
    ...buildSharedPayload({ displayName: 'Alyssa', timezone: ZONE, dateKey, updatedAt, todayItems: [],
      tomorrowDateKey, tomorrowPrepStatus: tomorrowPriorities.length ? 'prepared' : 'not-prepared' }),
    partnerView: buildPartnerViewProjection({ dateKey, priorities: [], dailyTasks, tomorrowDateKey, tomorrowPriorities }),
  }));
  return { summary: validateSharedPayload(raw), view: validatePartnerViewProjection(raw.partnerView) };
}
const viewerCard = node => M.partner({ linked: true, readState: 'received', nowMs: NOW_MS, ...node });

test('owner report: a projection last published four days ago reads as stale, whatever was planned since', () => {
  const fourDaysAgo = Date.parse('2026-12-03T12:00:00Z');
  const card = viewerCard(publishedNode({ dateKey: '2026-12-03', updatedAt: fourDaysAgo,
    dailyTasks: [{ id: 'old1', title: 'Old task', done: false }] }));
  assert.deepEqual(card, { state: 'stale', name: 'Alyssa', updatedAt: fourDaysAgo });
  assert.equal(card.items, undefined, 'the previous list is never shown as today\'s work');
});

test('a plan prepared in the app the evening before is still not shown the next morning until the app republishes', () => {
  const lastEvening = Date.parse('2026-12-06T13:00:00Z'); // 21:00 on 2026-12-06 in Manila
  const node = publishedNode({ dateKey: '2026-12-06', updatedAt: lastEvening, dailyTasks: [],
    tomorrowDateKey: TODAY, tomorrowPriorities: [{ title: 'Groceries', plannedTime: '10:00' }] });
  assert.equal(node.view.tomorrow.dateKey, TODAY, 'last night\'s "upcoming" block names today');
  // TASK-104: until noon the card holds yesterday's (empty) list, labelled; it still never reads the "upcoming" block.
  const card = viewerCard(node);
  assert.deepEqual([card.state, card.dateKey, card.items], ['previous', '2026-12-06', []], 'the card judges only today.dateKey');
  assert.ok(!JSON.stringify(card).includes('Groceries'));
});

test('counterfactual: the same plan, published with today\'s dateKey, is shown immediately', () => {
  const card = viewerCard(publishedNode({ dateKey: TODAY, updatedAt: NOW_MS - 60_000,
    dailyTasks: [{ id: 'api1_x', title: 'Groceries', when: '10:00', done: false }] }));
  assert.equal(card.state, 'ready');
  assert.deepEqual(card.items, [{ id: 'api1_x', title: 'Groceries', done: false, when: '10:00', status: 'Not started' }]);
});
