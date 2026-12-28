// firebase-rules.test.js
//
// Shared Access Hardening V1 — authorization proof for firebase.rules.json.
//
// The full Firebase Emulator Suite needs a JDK + the Firebase CLI, neither of
// which is available in this environment. `targaryen` is the standard pure-JS
// interpreter for Realtime Database security rules — it parses the same
// firebase.rules.json the project deploys and evaluates reads/writes against
// mock auth + mock data, with no Java, no network, no emulator process.
//
// Run: node --test firebase-rules.test.js   (also part of `npm test`)

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import targaryen from 'targaryen';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const rules = JSON.parse(readFileSync(path.join(HERE, 'firebase.rules.json'), 'utf8'));

const A = { uid: 'alice_uid' };
const B = { uid: 'bob_uid' };
const C = { uid: 'carol_uid' }; // unrelated attacker

const db = (data) => targaryen.database(rules, data);
const canRead = (data, who, at) => db(data).as(who).read(at).allowed;
const canWrite = (data, who, at, value) => db(data).as(who).write(at, value).allowed;

// A <-> B linked reciprocally; C has self-claimed A as partner (attacker move).
const LINKED = {
  uid_alice_uid: { partnerUid: 'bob_uid', public: { deepHrsToday: 2 }, shared: { version: 1 } },
  uid_bob_uid:   { partnerUid: 'alice_uid', public: { deepHrsToday: 1 }, shared: { version: 1 } },
  uid_carol_uid: { partnerUid: 'alice_uid' },
  pairs: { ABC123: { creator: 'alice_uid', partner: 'bob_uid', createdAt: 1000 } }
};

test('shared node — write is owner-only', () => {
  assert.equal(canWrite(LINKED, A, '/uid_alice_uid/shared', { version: 2 }), true, 'owner writes own');
  assert.equal(canWrite(LINKED, B, '/uid_alice_uid/shared', { version: 9 }), false, 'linked partner cannot write');
  assert.equal(canWrite(LINKED, C, '/uid_alice_uid/shared', { version: 9 }), false, 'unrelated cannot write');
  assert.equal(canWrite(LINKED, null, '/uid_alice_uid/shared', { version: 9 }), false, 'unauth cannot write');
});

test('shared node — read is owner + reciprocally-linked partner only', () => {
  assert.equal(canRead(LINKED, A, '/uid_alice_uid/shared'), true, 'owner reads own');
  assert.equal(canRead(LINKED, B, '/uid_alice_uid/shared'), true, 'reciprocal partner reads');
  assert.equal(canRead(LINKED, C, '/uid_alice_uid/shared'), false, 'unrelated authed denied');
  assert.equal(canRead(LINKED, null, '/uid_alice_uid/shared'), false, 'unauthenticated denied');
});

test('shared node — attacker cannot self-grant by claiming the victim as their partner', () => {
  // C.partnerUid === alice_uid is already set in LINKED, but alice.partnerUid !== carol.
  assert.equal(canRead(LINKED, C, '/uid_alice_uid/shared'), false);
  // One-sided link (viewer claims owner, owner has not claimed viewer) is not enough.
  const oneSided = { uid_alice_uid: { shared: {} }, uid_bob_uid: { partnerUid: 'alice_uid' } };
  assert.equal(canRead(oneSided, B, '/uid_alice_uid/shared'), false);
});

test('partnerUid — a user may write only their own', () => {
  assert.equal(canWrite(LINKED, A, '/uid_alice_uid/partnerUid', 'bob_uid'), true, 'owner sets own');
  assert.equal(canWrite(LINKED, A, '/uid_alice_uid/partnerUid', null), true, 'owner clears own');
  assert.equal(canWrite(LINKED, C, '/uid_alice_uid/partnerUid', 'carol_uid'), false, 'attacker cannot write victim');
  assert.equal(canWrite(LINKED, B, '/uid_alice_uid/partnerUid', 'bob_uid'), false, 'even the real partner cannot write it');
  assert.equal(canWrite(LINKED, null, '/uid_alice_uid/partnerUid', 'x'), false, 'unauth cannot write');
  assert.equal(canRead(LINKED, C, '/uid_alice_uid/partnerUid'), false, 'partnerUid not readable by others');
});

test('pairs — record is readable only by its two participants, never enumerable', () => {
  assert.equal(canRead(LINKED, A, '/pairs/ABC123'), true, 'creator reads');
  assert.equal(canRead(LINKED, B, '/pairs/ABC123'), true, 'partner reads');
  assert.equal(canRead(LINKED, C, '/pairs/ABC123'), false, 'outsider denied — no UID directory');
  assert.equal(canRead(LINKED, null, '/pairs/ABC123'), false, 'unauth denied');
  assert.equal(canRead(LINKED, C, '/pairs'), false, 'collection not listable');
});

test('pairs — existing pair cannot be hijacked', () => {
  assert.equal(canWrite(LINKED, C, '/pairs/ABC123/partner', 'carol_uid'), false, 'cannot steal filled slot');
  assert.equal(canWrite(LINKED, C, '/pairs/ABC123/creator', 'carol_uid'), false, 'cannot rewrite creator');
  assert.equal(canWrite(LINKED, C, '/pairs/ABC123', null), false, 'cannot delete a pair it is not in');
  assert.equal(canWrite(LINKED, B, '/pairs/ABC123', null), false, 'partner cannot delete the record');
  assert.equal(canWrite(LINKED, A, '/pairs/ABC123', null), true, 'creator can delete own pair');
});

test('pairs — legitimate handshake works with owner-only writes', () => {
  const empty = { pairs: {} };
  assert.equal(canWrite(empty, A, '/pairs/NEW1', { creator: 'alice_uid', createdAt: 2000 }), true, 'A creates');
  assert.equal(canWrite(empty, C, '/pairs/NEW1', { creator: 'alice_uid', createdAt: 2000 }), false, 'C cannot forge a pair as A');
  assert.equal(canWrite(empty, A, '/pairs/NEW1', { creator: 'alice_uid', partner: 'x', createdAt: 2000 }), false, 'creator cannot pre-fill partner');

  const open = { pairs: { NEW1: { creator: 'alice_uid', createdAt: 2000 } } };
  assert.equal(canWrite(open, B, '/pairs/NEW1/partner', 'bob_uid'), true, 'B joins by claiming the open slot');
  assert.equal(canRead(open, B, '/pairs/NEW1'), false, 'B cannot read until it is a participant');
  assert.equal(canWrite(open, B, '/pairs/NEW1', { creator: 'bob_uid', partner: 'bob_uid', createdAt: 2000 }), false, 'joiner cannot rewrite creator');

  const filled = { pairs: { NEW1: { creator: 'alice_uid', partner: 'bob_uid', createdAt: 2000 } } };
  assert.equal(canRead(filled, B, '/pairs/NEW1'), true, 'B reads after joining to learn the creator UID');
  assert.equal(canWrite(filled, B, '/pairs/NEW1/partner', null), true, 'joiner can release its own slot on disconnect');
});

test('F2 rule fix — a claimant cannot combine "claim partner" with "set accepted" in one write', () => {
  // The exact discovered vector: an open pair (creator=A, no partner/accepted yet). B sends
  // ONE write to pairs/<code> that both claims the slot and sets accepted:true, trying to
  // suppress A's pending Accept/Reject prompt. Must be denied outright.
  const open = { pairs: { NEW1: { creator: 'alice_uid', createdAt: 2000 } } };
  assert.equal(
    canWrite(open, B, '/pairs/NEW1', { creator: 'alice_uid', partner: 'bob_uid', accepted: true, createdAt: 2000 }),
    false,
    'combined claim+accept forgery must be denied'
  );
  // Same attack via update() semantics at the record root.
  assert.equal(
    canWrite(open, B, '/pairs/NEW1', { ...open.pairs.NEW1, partner: 'bob_uid', accepted: true }),
    false,
    'combined claim+accept forgery denied regardless of write shape'
  );

  // A — normal claim (partner only) still works.
  assert.equal(canWrite(open, B, '/pairs/NEW1/partner', 'bob_uid'), true, 'A: plain claim still allowed');

  // B — claimant cannot alter accepted while claiming, even to false-ish/other values.
  assert.equal(
    canWrite(open, B, '/pairs/NEW1', { creator: 'alice_uid', partner: 'bob_uid', accepted: true, createdAt: 2000 }),
    false, 'B: claim + accepted=true denied'
  );

  // C — claimant cannot alter createdAt while claiming.
  assert.equal(
    canWrite(open, B, '/pairs/NEW1', { creator: 'alice_uid', partner: 'bob_uid', createdAt: 9999 }),
    false, 'C: claim + forged createdAt denied'
  );

  // D — claimant can still clear THEIR OWN pending claim without touching accepted/createdAt.
  const claimed = { pairs: { NEW1: { creator: 'alice_uid', partner: 'bob_uid', createdAt: 2000 } } };
  assert.equal(canWrite(claimed, B, '/pairs/NEW1/partner', null), true, 'D: claimant self-cancel still allowed');
  assert.equal(
    canWrite(claimed, B, '/pairs/NEW1', { creator: 'alice_uid', createdAt: 2000 }),
    true, 'D: claimant self-cancel via full-record write still allowed'
  );

  // E — the creator retains sole authority to set accepted through explicit Accept.
  assert.equal(canWrite(claimed, A, '/pairs/NEW1/accepted', true), true, 'E: creator explicit Accept still allowed');
  assert.equal(
    canWrite(claimed, A, '/pairs/NEW1', { creator: 'alice_uid', partner: 'bob_uid', accepted: true, createdAt: 2000 }),
    true, 'E: creator accept via full-record write still allowed'
  );
});

test('F2 — the acceptance handshake flag cannot be forged by the joiner', () => {
  const claimed = { pairs: { NEW1: { creator: 'alice_uid', partner: 'bob_uid', createdAt: 2000 } } };
  assert.equal(canWrite(claimed, B, '/pairs/NEW1/accepted', true), false, 'joiner cannot self-accept');
  assert.equal(canWrite(claimed, C, '/pairs/NEW1/accepted', true), false, 'outsider cannot accept');
  assert.equal(canWrite(claimed, A, '/pairs/NEW1/accepted', true), true, 'only the creator sets the accepted flag');
});

test('F2 — a claim alone grants no read; both partnerUids are still required', () => {
  // Bob has claimed Alice's code and Alice has even set the accepted flag, but neither
  // partnerUid is written yet. Authorization must still be denied both ways.
  const midHandshake = {
    uid_alice_uid: { shared: { version: 1 }, public: { deepHrsToday: 2 } },
    uid_bob_uid: {},
    pairs: { NEW1: { creator: 'alice_uid', partner: 'bob_uid', accepted: true, createdAt: 2000 } }
  };
  assert.equal(canRead(midHandshake, B, '/uid_alice_uid/shared'), false, 'no read before Alice writes her partnerUid');
  assert.equal(canRead(midHandshake, B, '/uid_alice_uid/public'), false);
  assert.equal(canRead(midHandshake, A, '/uid_bob_uid/shared'), false, 'no read before Bob writes his partnerUid');
});

test('disconnect — clearing the owner partnerUid revokes partner read immediately', () => {
  const afterA = JSON.parse(JSON.stringify(LINKED));
  delete afterA.uid_alice_uid.partnerUid;
  assert.equal(canRead(afterA, B, '/uid_alice_uid/shared'), false, 'ex-partner loses shared read');
  assert.equal(canRead(afterA, B, '/uid_alice_uid/public'), false, 'ex-partner loses public read');
  assert.equal(canRead(afterA, A, '/uid_alice_uid/shared'), true, 'owner still reads own');
});

test('legacy public node — no longer world-readable', () => {
  assert.equal(canRead(LINKED, B, '/uid_alice_uid/public'), true, 'linked partner still sees the partner card data');
  assert.equal(canRead(LINKED, C, '/uid_alice_uid/public'), false, 'unrelated user no longer reads deep-hours');
  assert.equal(canRead(LINKED, null, '/uid_alice_uid/public'), false, 'unauth denied');
  assert.equal(canWrite(LINKED, C, '/uid_alice_uid/public', {}), false, 'write still owner-only');
});

test('nudges — only the linked partner may write, only the owner may read', () => {
  assert.equal(canWrite(LINKED, B, '/uid_alice_uid/nudges/n1', { from: 'Bob', ts: 5 }), true, 'partner nudge allowed');
  assert.equal(canWrite(LINKED, C, '/uid_alice_uid/nudges/n1', { from: 'Carol', ts: 5 }), false, 'stranger cannot inject a toast');
  assert.equal(canWrite(LINKED, null, '/uid_alice_uid/nudges/n1', {}), false, 'unauth denied');
  assert.equal(canRead(LINKED, B, '/uid_alice_uid/nudges'), false, 'partner cannot read the inbox');
  assert.equal(canRead(LINKED, A, '/uid_alice_uid/nudges'), true, 'owner reads own inbox');
});

test('nudges — recipient cleanup grants no create/edit/parent or self-link authority', () => {
  const data = structuredClone(LINKED);
  data.uid_alice_uid.nudges = { n1: { from: 'Bob', ts: 5 }, n2: { from: 'Bob', ts: 6 } };
  assert.equal(canWrite(data, A, '/uid_alice_uid/nudges/n1', null), true);
  assert.equal(canWrite(data, A, '/uid_alice_uid/nudges/new', { ts: 5 }), false);
  assert.equal(canWrite(data, A, '/uid_alice_uid/nudges/n1/ts', 7), false);
  assert.equal(canWrite(data, A, '/uid_alice_uid/nudges/n1/from', null), false);
  assert.equal(canWrite(data, A, '/uid_alice_uid/nudges', null), false);
  assert.equal(canWrite(data, C, '/uid_alice_uid/nudges/n1', null), false);
  data.uid_alice_uid.partnerUid = A.uid;
  assert.equal(canWrite(data, A, '/uid_alice_uid/nudges/new', { ts: 5 }), false);
});

test('rooms and root — unchanged and locked', () => {
  assert.equal(canRead({}, A, '/rooms/uid_alice_uid/timer'), true, 'owner reads own room');
  assert.equal(canRead({}, C, '/rooms/uid_alice_uid/timer'), false, 'outsider denied');
  assert.equal(canRead(LINKED, C, '/'), false, 'root not readable');
  assert.equal(canWrite(LINKED, C, '/', {}), false, 'root not writable');
});

const CUTOVER = {
  schemaVersion: 1,
  id: 'ca1-cutover',
  activatedAtMs: 1790480400000,
  timezone: 'Asia/Manila',
  activationDate: '2026-09-27',
  deviceId: 'device-a',
};

test('calendar cutover barrier — legacy writes are allowed before cutover and denied after it, while history stays readable', () => {
  const before = { rooms: { uid_alice_uid: { plans: {}, operationalPlans: {} } } };
  assert.equal(canWrite(before, A, '/rooms/uid_alice_uid/plans/2026-09-27', { items: [] }), true);
  assert.equal(canWrite(before, A, '/rooms/uid_alice_uid/operationalPlans/day-1', { items: [] }), true);

  const after = { rooms: { uid_alice_uid: { calendarPlanAuthority: { [CUTOVER.id]: CUTOVER }, plans: { old: { items: [] } }, operationalPlans: { old: { items: [] } } } } };
  assert.equal(canWrite(after, A, '/rooms/uid_alice_uid/plans/new', { items: [] }), false, 'old client plans write denied');
  assert.equal(canWrite(after, A, '/rooms/uid_alice_uid/operationalPlans/new', { items: [] }), false, 'old client operational write denied');
  assert.equal(canWrite(after, A, '/rooms/uid_alice_uid/calendarPlans/cal1:2026-09-27', { items: [] }), true, 'calendar owner write allowed');
  assert.equal(canRead(after, A, '/rooms/uid_alice_uid/plans/old'), true, 'legacy history remains readable');
  assert.equal(canRead(after, A, '/rooms/uid_alice_uid/operationalPlans/old'), true);
  assert.equal(canWrite(after, C, '/rooms/uid_alice_uid/calendarPlans/cal1:2026-09-27', { items: [] }), false, 'other account denied');
});

test('calendar authority facts — exact owner-create contract and immutable children', () => {
  const empty = { rooms: { uid_alice_uid: {} } };
  assert.equal(canWrite(empty, A, `/rooms/uid_alice_uid/calendarPlanAuthority/${CUTOVER.id}`, CUTOVER), true);
  const second = { ...CUTOVER, id: 'ca1-second', activatedAtMs: CUTOVER.activatedAtMs + 1, deviceId: 'device-b' };
  const withFirst = { rooms: { uid_alice_uid: { calendarPlanAuthority: { [CUTOVER.id]: CUTOVER } } } };
  assert.equal(canWrite(withFirst, A, `/rooms/uid_alice_uid/calendarPlanAuthority/${second.id}`, second), true, 'multiple distinct immutable facts are allowed');
  assert.equal(canWrite(empty, C, `/rooms/uid_alice_uid/calendarPlanAuthority/${CUTOVER.id}`, CUTOVER), false);
  assert.equal(canWrite(empty, A, `/rooms/uid_alice_uid/calendarPlanAuthority/${CUTOVER.id}`, { ...CUTOVER, id: 'wrong' }), false, 'fact id must match its immutable child key');
  assert.equal(canWrite(empty, A, `/rooms/uid_alice_uid/calendarPlanAuthority/${CUTOVER.id}`, { ...CUTOVER, activatedAtMs: 'soon' }), false, 'activatedAtMs must be numeric');
  assert.equal(canWrite(empty, A, `/rooms/uid_alice_uid/calendarPlanAuthority/${CUTOVER.id}`, { ...CUTOVER, activatedAtMs: 0 }), false, 'activatedAtMs must be a positive Date-range instant');
  assert.equal(canWrite(empty, A, `/rooms/uid_alice_uid/calendarPlanAuthority/${CUTOVER.id}`, { ...CUTOVER, activatedAtMs: 8640000000000001 }), false, 'activatedAtMs beyond JavaScript Date range is denied');
  assert.equal(canWrite(empty, A, `/rooms/uid_alice_uid/calendarPlanAuthority/${CUTOVER.id}`, { ...CUTOVER, activationDate: 'not-a-date' }), false, 'malformed date denied');
  assert.equal(canWrite(empty, A, `/rooms/uid_alice_uid/calendarPlanAuthority/${CUTOVER.id}`, { ...CUTOVER, activationDate: '2026-9-7' }), false, 'noncanonical date denied');
  assert.equal(canWrite(empty, A, `/rooms/uid_alice_uid/calendarPlanAuthority/${CUTOVER.id}`, { ...CUTOVER, activationDate: '2026-13-40' }), false, 'structurally impossible month/day denied');
  assert.equal(canWrite(empty, A, `/rooms/uid_alice_uid/calendarPlanAuthority/${CUTOVER.id}`, { ...CUTOVER, timezone: '' }), false, 'empty timezone denied');
  assert.equal(canWrite(empty, A, `/rooms/uid_alice_uid/calendarPlanAuthority/${CUTOVER.id}`, { ...CUTOVER, timezone: 'not a timezone' }), false, 'timezone must match the stable IANA-name shape');
  assert.equal(canWrite(empty, A, `/rooms/uid_alice_uid/calendarPlanAuthority/${CUTOVER.id}`, { ...CUTOVER, deviceId: '' }), false, 'empty device id denied');
  assert.equal(canWrite(empty, A, `/rooms/uid_alice_uid/calendarPlanAuthority/${CUTOVER.id}`, { ...CUTOVER, deviceId: 'x'.repeat(201) }), false, 'overlong device id denied');
  assert.equal(canWrite(empty, A, `/rooms/uid_alice_uid/calendarPlanAuthority/${CUTOVER.id}`, { ...CUTOVER, schemaVersion: 2 }), false, 'wrong schema denied');
  const { deviceId: _missingDeviceId, ...missingRequired } = CUTOVER;
  assert.equal(canWrite(empty, A, `/rooms/uid_alice_uid/calendarPlanAuthority/${CUTOVER.id}`, missingRequired), false, 'missing required field denied');
  assert.equal(canWrite(empty, A, `/rooms/uid_alice_uid/calendarPlanAuthority/${CUTOVER.id}`, { ...CUTOVER, surprise: true }), false, 'unexpected field denied');
  const existing = { rooms: { uid_alice_uid: { calendarPlanAuthority: { [CUTOVER.id]: CUTOVER } } } };
  assert.equal(canWrite(existing, A, `/rooms/uid_alice_uid/calendarPlanAuthority/${CUTOVER.id}`, { ...CUTOVER, deviceId: 'changed' }), false);
  assert.equal(canWrite(existing, A, `/rooms/uid_alice_uid/calendarPlanAuthority/${CUTOVER.id}`, null), false);
});

// ═══════════════════════════════════════════════════════════════════════════
// Brain Dump + Eisenhower V1 — rooms/$roomId/brainDump/<captureId>
// Owner-only write, no calendar-cutover barrier (never day-scoped). Since the location-bound fence
// (DECISIONS #33) a capture is also a governed record: it is written only at its OWN key (there is no
// grant on the collection, so no parent overwrite), carries id === its key, and moves through the
// capture state machine proven against the real emulator in firebase-rules-emulator.test.js.
// ═══════════════════════════════════════════════════════════════════════════

/** A well-formed capture record (what every real client writes). */
const bd = (id, extra = {}) => ({ schemaVersion: 1, id, text: 'x', createdAt: 1, updatedAt: 1, updatedBy: 'd', status: 'untriaged', ...extra });

test('TASK-031 new claim preserves source facts even when an older client bypasses the UI guard', () => {
  const at='/rooms/uid_alice_uid/brainDump/cap1';
  const remote=bd('cap1',{text:'Newer source',status:'triaged',important:true,urgent:false,triagedAt:2,updatedAt:2});
  const state={rooms:{uid_alice_uid:{brainDump:{cap1:remote}}}};
  const promotionClaim={type:'do-today',store:'legacy',targetId:'2026-10-26',planItemId:'bdp1|cap1',claimedAt:3,claimedBy:'old-client',when:''};
  const next={...remote,schemaVersion:2,promotionClaim,updatedAt:3};
  assert.equal(canWrite(state,A,at,next),true,'matching source claims remain supported');
  for(const [field,value]of Object.entries({text:'Stale source',important:false,urgent:true,status:'untriaged'})) {
    assert.equal(canWrite(state,A,at,{...next,[field]:value}),false,`claim cannot change ${field}`);
  }
  assert.equal(canWrite(state,A,at,{...remote,text:'Ordinary edited source',important:false,urgent:true,updatedAt:3}),true,'ordinary source edits are unchanged');
});

test('brainDump — A. the rightful room owner may read and write its own captures', () => {
  const empty = { rooms: { uid_alice_uid: {} } };
  assert.equal(canWrite(empty, A, '/rooms/uid_alice_uid/brainDump/cap1', bd('cap1', { text: 'Call the vet' })), true, 'owner creates a capture');
  const withCapture = { rooms: { uid_alice_uid: { brainDump: { cap1: bd('cap1', { text: 'Call the vet' }) } } } };
  assert.equal(canRead(withCapture, A, '/rooms/uid_alice_uid/brainDump'), true, 'owner reads its own brainDump subtree');
  assert.equal(canRead(withCapture, A, '/rooms/uid_alice_uid/brainDump/cap1'), true, 'owner reads one capture');
  assert.equal(canWrite(withCapture, A, '/rooms/uid_alice_uid/brainDump/cap1', bd('cap1', { text: 'Call the vet', status: 'archived', disposedAt: 2, updatedAt: 2 })), true, 'owner updates its own capture');
  assert.equal(canWrite(withCapture, A, '/rooms/uid_alice_uid/brainDump/cap1', null), false, 'a capture is never deleted (no governed capture deletion exists)');
  assert.equal(canWrite(withCapture, A, '/rooms/uid_alice_uid/brainDump', { cap1: bd('cap1') }), false, 'no grant on the collection: a whole-collection overwrite is refused');
  assert.equal(canWrite(empty, A, '/rooms/uid_alice_uid/brainDump/cap1', bd('other')), false, "a capture's id must equal its key");
});

test('brainDump — B. a foreign account cannot read or write another room\'s brainDump', () => {
  const withCapture = { rooms: { uid_alice_uid: { brainDump: { cap1: bd('cap1', { text: 'Private thought' }) } } } };
  assert.equal(canRead(withCapture, C, '/rooms/uid_alice_uid/brainDump'), false, 'outsider cannot read the subtree');
  assert.equal(canRead(withCapture, C, '/rooms/uid_alice_uid/brainDump/cap1'), false, 'outsider cannot read one capture');
  assert.equal(canWrite(withCapture, C, '/rooms/uid_alice_uid/brainDump/cap1', bd('cap1', { text: 'Hijacked' })), false, 'outsider cannot overwrite');
  assert.equal(canWrite({ rooms: { uid_alice_uid: {} } }, C, '/rooms/uid_alice_uid/brainDump/cap2', bd('cap2', { text: 'Injected' })), false, 'outsider cannot create a new capture in A\'s room');
});

test('brainDump — C. unauthenticated writes are denied the same as every other owner-only room path', () => {
  const empty = { rooms: { uid_alice_uid: {} } };
  assert.equal(canWrite(empty, null, '/rooms/uid_alice_uid/brainDump/cap1', bd('cap1')), false, 'unauthenticated write denied');
  assert.equal(canRead(empty, null, '/rooms/uid_alice_uid/brainDump'), false, 'unauthenticated read denied');
  // No calendar-cutover barrier applies to brainDump (unlike plans/operationalPlans) — it is
  // never day-scoped, exactly like commitments. Confirmed by the same owner still writing
  // after a cutover fact exists.
  const afterCutover = { rooms: { uid_alice_uid: { calendarPlanAuthority: { [CUTOVER.id]: CUTOVER } } } };
  assert.equal(canWrite(afterCutover, A, '/rooms/uid_alice_uid/brainDump/cap1', bd('cap1', { text: 'still writable' })), true, 'brainDump is not subject to the calendar cutover barrier');
});

test('brainDump — D. adding this rule disturbs no other room path (see "calendar barrier preserves every audited ordinary owner-write room path" below, which now includes brainDump in its own enumerated list)', () => {
  // Explicit, narrow proof in addition to the shared enumerated-array test: a sibling path
  // (commitments) is unaffected by the brainDump rule's presence.
  const root = { rooms: { uid_alice_uid: { brainDump: { cap1: { text: 'x' } }, commitments: { c1: { title: 'y' } } } } };
  assert.equal(canWrite(root, A, '/rooms/uid_alice_uid/commitments/c1', { title: 'still owner-writable' }), true);
  assert.equal(canWrite(root, C, '/rooms/uid_alice_uid/commitments/c1', { title: 'hijack' }), false);
});

// Brain Dump Production UX Correction V1 FIX FIRST: a capture's schemaVersion is monotonic. A reopen
// upgrades that one record to generation 2; a client from before reopen existed cannot represent it and
// would push its stale archived/delegated copy back over it, so the server refuses any write that
// lowers the generation. Records that never reached generation 2 stay writable exactly as before.
test('brainDump — E. a capture\'s schemaVersion can never be lowered (old clients cannot downgrade a reopened record)', () => {
  const at = '/rooms/uid_alice_uid/brainDump/cap1';
  const withVersion = v => ({ rooms: { uid_alice_uid: { brainDump: { cap1: bd('cap1', { schemaVersion: v, status: 'triaged' }) } } } });
  const empty = { rooms: { uid_alice_uid: {} } };
  const rec = (v, status = 'triaged') => bd('cap1', { schemaVersion: v, status, ...(status === 'untriaged' || status === 'triaged' ? {} : { disposedAt: 2 }) });
  // creating: either generation
  assert.equal(canWrite(empty, A, at, rec(1)), true, 'a new generation-1 capture');
  assert.equal(canWrite(empty, A, at, rec(2)), true, 'a new generation-2 capture');
  // generation 1 keeps working exactly as before, including for old clients
  assert.equal(canWrite(withVersion(1), A, at, rec(1, 'archived')), true, 'gen 1 -> gen 1');
  assert.equal(canWrite(withVersion(1), A, at, rec(2)), true, 'gen 1 -> gen 2 (the reopen upgrade)');
  // generation 2 is never lowered
  assert.equal(canWrite(withVersion(2), A, at, rec(2, 'archived')), true, 'gen 2 -> gen 2');
  assert.equal(canWrite(withVersion(2), A, at, rec(1, 'delegated')), false, 'gen 2 -> gen 1 is a downgrade');
  const bare = bd('cap1', { status: 'delegated', disposedAt: 2 });
  delete bare.schemaVersion;
  assert.equal(canWrite(withVersion(2), A, at, bare), false, 'dropping schemaVersion is a downgrade');
  assert.equal(canWrite(withVersion(2), A, at, bd('cap1', { schemaVersion: '2', status: 'triaged' })), false, 'a non-numeric version is not a generation');
  // ownership still applies on top
  assert.equal(canWrite(withVersion(1), C, at, rec(2)), false, 'an outsider still cannot write');
  // the monotonic rule is per capture: another capture in the same room is unaffected
  const mixed = { rooms: { uid_alice_uid: { brainDump: { cap1: bd('cap1', { schemaVersion: 2, status: 'triaged' }), cap2: bd('cap2', { status: 'triaged' }) } } } };
  assert.equal(canWrite(mixed, A, '/rooms/uid_alice_uid/brainDump/cap2', bd('cap2', { status: 'archived', disposedAt: 2 })), true);
});

test('a weekly review and plan may carry the time of a clock that is a day or a year ahead, over an earlier or a later one (TASK-130)', () => {
  for (const ahead of [864e5, 365 * 864e5]) for (const before of [-1, 1]) {
    const T = Date.now() + ahead, saved = time => ({ overall: 'x', savedAt: time, _savedAt: time, plan: { p1: 'y', savedAt: time, _savedAt: time } });
    const root = { rooms: { uid_alice_uid: { weeklyReviews: { '2026-W53': saved(T + before) } } } };
    for (const [leaf, value] of [['savedAt', T], ['_savedAt', T], ['plan', saved(T).plan]]) {
      assert.equal(canWrite(root, A, `/rooms/uid_alice_uid/weeklyReviews/2026-W53/${leaf}`, value), true, leaf);
    }
  }
});

test('calendar barrier preserves every audited ordinary owner-write room path', () => {
  const ordinary = [
    'timer', 'intention', 'devices', 'settings', 'templates', 'templatesSavedAt',
    'breakState', 'awayState', 'reviews', 'weeklyReviews', 'coarseLifeEvidence',
    'dayBoundaryRevisions', 'commitments', 'planByDeadlineRevisions', 'intentionalOffDays', 'calendarPlans',
  ];
  const staged = value => ({ ...value, _csWrite: { v: 1, protocol: 'staged-command-v1', operationId: 'calendar_audit',
    baseExists: false, baseRevision: 0, revision: 1 } });
  const root = { rooms: { uid_alice_uid: { calendarPlanAuthority: { [CUTOVER.id]: CUTOVER } } } };
  for (const child of ordinary) {
    const protectedPath = ['timer', 'breakState', 'awayState'].includes(child);
    const value = protectedPath ? staged({ proof: child }) : { proof: child };
    assert.equal(canWrite(root, A, `/rooms/uid_alice_uid/${child}`, value), true, `${child} remains owner-writable`);
    assert.equal(canWrite(root, C, `/rooms/uid_alice_uid/${child}`, value), false, `${child} remains account-isolated`);
    if (protectedPath) assert.equal(canWrite(root, A, `/rooms/uid_alice_uid/${child}`, { proof: child }), false, `${child} refuses old unstaged writers`);
  }
  for (const leaf of ['entries/e_1', 'focusRedemptions/r_1']) {
    assert.equal(canWrite(root, A, `/rooms/uid_alice_uid/${leaf}`, staged({ id: 1, updatedAt: 1 })), true, `${leaf} remains owner-writable`);
    assert.equal(canWrite(root, C, `/rooms/uid_alice_uid/${leaf}`, staged({ id: 1, updatedAt: 1 })), false, `${leaf} remains account-isolated`);
    assert.equal(canWrite(root, A, `/rooms/uid_alice_uid/${leaf}`, { id: 1, updatedAt: 1 }), false, `${leaf} refuses unstaged writes`);
  }
  assert.equal(canWrite(root, A, '/rooms/uid_alice_uid/focusRedemptions', { r_1: staged({ id: 1 }) }), false, 'redemptions collection has no bypass grant');
  assert.equal(canWrite(root, A, '/rooms/uid_alice_uid/entries', { e_1: { id: 1, updatedAt: 1 } }), false, 'entries collection has no bypass grant');
  // brainDump is governed per capture (no collection grant), so it is audited at its record.
  assert.equal(canWrite(root, A, '/rooms/uid_alice_uid/brainDump/cap1', bd('cap1')), true, 'brainDump captures remain owner-writable');
  assert.equal(canWrite(root, C, '/rooms/uid_alice_uid/brainDump/cap1', bd('cap1')), false, 'brainDump captures remain account-isolated');
});

// Action API V1 Phase A1 (TASK-005): server-private infrastructure nodes.
test('action api: serverRequestNonces / serverActionReceipts are explicit nodes that grant nothing anywhere below', () => {
  const grants = node => Object.entries(node).flatMap(([key, child]) => ((key === '.read' || key === '.write') ? [child] : (child && typeof child === 'object' ? grants(child) : [])));
  for (const name of ['serverRequestNonces', 'serverActionReceipts']) {
    const node = rules.rules[name];
    assert.ok(node, `${name} is an explicit node, never matched by the $userNode wildcard`);
    assert.equal(node['.read'], false);
    assert.equal(node['.write'], false);
    assert.deepEqual(grants(node), [false, false], `${name}: no descendant .read/.write rule exists`);
  }
  assert.deepEqual(rules.rules.serverRequestNonces.$service['.indexOn'], ['expiresAt'], 'the bounded retention sweep is indexed');
  assert.equal(rules.rules['.read'], false);
  assert.equal(rules.rules['.write'], false);
  const data = { serverRequestNonces: { svc: { n1: { expiresAt: 1 } } }, serverActionReceipts: { alice_uid: { act1_x: { state: 'started' } } } };
  for (const who of [A, C, null]) {
    for (const at of ['/serverRequestNonces', '/serverRequestNonces/svc/n1', '/serverRequestNonces/public', '/serverActionReceipts/alice_uid', '/serverActionReceipts/alice_uid/act1_x', '/serverActionReceipts/public']) {
      assert.equal(canRead(data, who, at), false, `read ${at}`);
      assert.equal(canWrite(data, who, at, { forged: true }), false, `write ${at}`);
    }
  }
});

// TASK-036 (DECISIONS #41): the Action API's legacy completion writes, judged by the deployed rules. A whole-record
// compare-and-set of plans/<date> replacing one item, and a legacy fence-child update, as the ORDINARY owner.
test('TASK-036 legacy completion writes: owner record/fence updates allowed; refused after cutover and for another user', async () => {
  const { STORES, CAPTURE, ITEM_ID, T, capture, fencedItem, promotedCapture } = await import('./fence-rules-fixtures.js');
  const L = STORES.legacy;
  const roomOf = at => at.split('/')[1];
  const room = roomOf(L.planAt);
  const owner = { uid: room.replace(/^uid_/, '') };
  const ACT = 'act1_0b8f1c2e-3d4a-4b5c-8d6e-7f8091a2b3c4';
  const at = p => `/${p}`;
  const data = extra => ({ rooms: { [room]: { brainDump: { [CAPTURE]: promotedCapture(L) }, ...extra } } });
  const item = (id, extra = {}) => ({ id, task: id, when: '', done: false, kind: 'task', updatedAt: T, updatedBy: 'phone', ...extra });
  const record = { updatedAt: T, updatedBy: 'phone', preparation: { targetDate: L.key, firstPreparedAt: T - 1, timezone: 'Asia/Manila' }, items: [item('p1'), item('p2')] };
  const completed = { ...record, updatedAt: T + 1, updatedBy: ACT, items: [item('p1', { done: true, doneAt: T + 1, updatedAt: T + 1, updatedBy: ACT }), item('p2')] };
  const plain = data({ plans: { [L.key]: record } });
  assert.equal(canWrite(plain, owner, at(L.planAt), completed), true, 'one item replaced in place');
  assert.equal(canWrite(plain, owner, at(L.planAt), { ...completed, items: { 0: completed.items[0], 2: completed.items[1] } }), true, 'sparse items object');
  assert.equal(canWrite(plain, C, at(L.planAt), completed), false, 'never another user');
  const activated = data({ plans: { [L.key]: record }, calendarPlanAuthority: { f1: { schemaVersion: 1, id: 'f1', activatedAtMs: T, timezone: 'Asia/Manila', activationDate: '2026-10-01', deviceId: 'd' } } });
  assert.equal(canWrite(activated, owner, at(L.planAt), completed), false, 'no legacy write after the cutover');
  // A pre-fence Brain Dump item still in the array, its capture promoted to it, is re-validated and kept.
  const preFence = capture({ status: 'promoted', disposedAt: T + 3, promotion: { type: 'do-today', store: 'legacy', targetId: L.targetId, planItemId: ITEM_ID, intentRecorded: true, when: '', promotedAt: T + 3 } });
  const withBd = { rooms: { [room]: { brainDump: { [CAPTURE]: preFence }, plans: { [L.key]: { ...record, items: [...record.items, item(ITEM_ID)] } } } } };
  assert.equal(canWrite(withBd, owner, at(L.planAt), { ...completed, items: [...completed.items, item(ITEM_ID)] }), true);
  const fenced = fencedItem(L);
  const fence = data({ planFences: { [L.key]: { [ITEM_ID]: fenced } } });
  assert.equal(canWrite(fence, owner, at(L.itemAt), { ...fenced, done: true, doneAt: T + 1, updatedAt: T + 1, updatedBy: ACT }), true, 'fence child done');
  const { doneAt: _doneAt, ...undone } = { ...fenced, done: false, updatedAt: T + 2, updatedBy: ACT };
  assert.equal(canWrite(fence, owner, at(L.itemAt), undone), true, 'fence child undo');
  assert.equal(canWrite(fence, C, at(L.itemAt), undone), false, 'never another user');
});

// TASK-091 (DECISIONS #68): an action token reads only the child it conditionally writes. `withoutActionReadBoundary` takes
// exactly those clauses out, so the additive checks below still compare with the rules released before it.
const READ_CLOSED = " && auth.token.chronasenseActionId == null";
function withoutActionReadBoundary(built) {
  const { rooms, pairs, $userNode } = built.rules;
  for (const node of [rooms.$roomId, pairs.$pairId, ...['public', 'shared', 'partnerUid', 'pairCode', 'nudges', 'executionReviews'].map(key => $userNode[key]).filter(Boolean)]) {
    assert.ok(node['.read'].endsWith(READ_CLOSED), node['.read']);
    node['.read'] = node['.read'].slice(0, -READ_CLOSED.length);
  }
  for (const node of [rooms.$roomId.brainDump.$captureId, rooms.$roomId.calendarPlanFences.$targetKey.$itemId]) {
    assert.ok(node['.read'].startsWith("auth != null && $roomId === ('uid_' + auth.uid) && auth.token.chronasenseActionId != null && "), node['.read']);
    delete node['.read'];
  }
  return built;
}
test('TASK-091 action-token reads: read clauses only — without them the rules are byte-identical to the released rules', async () => {
  const { createHash } = await import('node:crypto');
  const { buildRules, serializeRules } = await import('./scripts/firebase-rules-builder.mjs');
  // 3969b946... = firebase.rules.json at 083613c (origin/main, live, the base of TASK-091).
  assert.equal(createHash('sha256').update(serializeRules(withoutActionReadBoundary(buildRules()))).digest('hex'), '3969b94649ef299a1fe5734679eeb1c39e404f39b6322f81256fd0c23d086193');
});

test('TASK-091 action-token reads: every read grant in the rules is the ordinary token\'s, or one child bound to the action', () => {
  const reads = (node, at = '') => Object.entries(node).flatMap(([key, child]) => (key === '.read' ? [[at, child]] : (child && typeof child === 'object' ? reads(child, `${at}/${key}`) : [])));
  const granted = reads(rules.rules).filter(([, rule]) => rule !== false);
  const bound = granted.filter(([, rule]) => rule.includes('auth.token.chronasenseActionId != null')).map(([at]) => at);
  assert.deepEqual(bound, ['/rooms/$roomId/brainDump/$captureId', '/rooms/$roomId/calendarPlanFences/$targetKey/$itemId', '/$userNode/learning/plans', '/$userNode/learning/sessions']);
  // A new node cannot ship with a read grant that forgets the token kind.
  for (const [at, rule] of granted) if (!bound.includes(at)) assert.ok(rule.endsWith(READ_CLOSED), `${at} must be closed to action tokens`);
});

// TASK-075 (DECISIONS #57): the Durable Execution Review Log node. The write matrix, the revision compare-and-set and the
// mutation proof of every named predicate run on the real emulator (firebase-rules-emulator.test.js,
// firebase-rules-mutation.test.js); these are the static guarantees.
test('TASK-075 executionReviews: additive only — without the new node the rules are byte-identical to the released rules', async () => {
  const { createHash } = await import('node:crypto');
  const { buildRules, serializeRules } = await import('./scripts/firebase-rules-builder.mjs');
  const built = withoutActionReadBoundary(buildRules());
  assert.ok(built.rules.$userNode.executionReviews, 'the node exists');
  delete built.rules.$userNode.executionReviews;
  delete built.rules.$userNode.learning; // TASK-084, a later additive node (its own check is below)
  // 93f0a774... = firebase.rules.json at b7b969b (the base of TASK-075, equal to origin/main when it was built).
  assert.equal(createHash('sha256').update(serializeRules(built)).digest('hex'), '93f0a77424e730aa5996825af4183e0d42d5f29251260b8f85eea3756645be00');
});

test('TASK-075 executionReviews: owner-only read, no collection-level write, every write needs the execution_review token of the owner', () => {
  const node = rules.rules.$userNode.executionReviews;
  assert.equal(node['.read'], "auth != null && $userNode === ('uid_' + auth.uid) && auth.token.chronasenseActionId == null");
  assert.equal(node['.write'], undefined, 'no grant on the node');
  const rulesOf = (value, kind, at = '') => Object.entries(value).flatMap(([key, child]) => (key === kind ? [[at, child]]
    : (child && typeof child === 'object' ? rulesOf(child, kind, `${at}/${key}`) : [])));
  assert.deepEqual(rulesOf(node, '.read'), [['', node['.read']]], 'no further read grant below the node (no partner branch)');
  const writes = rulesOf(node, '.write');
  assert.deepEqual(writes.map(([at]) => at), ['/days/$date', '/summaries/$date', '/revisions/$date/$rev', '/taskIndex/$taskKey/$date', '/seriesIndex/$seriesKey/$date/$taskKey'],
    'writes are granted only at the record level (a parent overwrite is never granted)');
  for (const [at, write] of writes) {
    assert.ok(write.startsWith("auth != null && $userNode === ('uid_' + auth.uid) && auth.token.chronasenseActionId != null && auth.token.chronasenseActionKind === 'execution_review' && $date === auth.token.chronasenseActionTarget"), at);
    assert.ok(!write.includes('partnerUid'), `${at}: no partner path`);
  }
  for (const at of ['/days/$date', '/summaries/$date', '/revisions/$date/$rev']) assert.ok(writes.find(([path]) => path === at)[1].includes('newData.exists()'), `${at}: never deleted`);
});

test('TASK-075 executionReviews: the owner reads; partner, other users and the unauthenticated do not; the app token cannot write', () => {
  const data = { ...LINKED, uid_alice_uid: { ...LINKED.uid_alice_uid, executionReviews: { summaries: { '2026-12-12': { date: '2026-12-12', revision: 1 } } } } };
  for (const at of ['/uid_alice_uid/executionReviews', '/uid_alice_uid/executionReviews/summaries', '/uid_alice_uid/executionReviews/days/2026-12-12']) {
    assert.equal(canRead(data, A, at), true, `owner reads ${at}`);
    assert.equal(canRead(data, B, at), false, `reciprocal partner denied ${at}`);
    assert.equal(canRead(data, C, at), false, `unrelated user denied ${at}`);
    assert.equal(canRead(data, null, at), false, `unauthenticated denied ${at}`);
  }
  assert.equal(canRead(data, B, '/uid_alice_uid/shared'), true, 'the partner grant on /shared is unchanged');
  assert.equal(canWrite(data, A, '/uid_alice_uid/executionReviews/summaries/2026-12-13', { date: '2026-12-13', revision: 1 }), false, 'the ordinary owner token never writes');
  assert.equal(canWrite(data, A, '/uid_alice_uid/executionReviews', {}), false, 'no parent overwrite');
});

// TASK-084 (DECISIONS #62): Learning Plans and SOPs at uid_<uid>/learning/{plans,sops}. The mutation proof of every
// predicate and the real-SDK two-device flows run on the emulator (firebase-rules-mutation.test.js,
// learning-sync-emulator.test.js); these are the static guarantees.
const LEARNING_DOC = kind => `{"v":1,"c":"${kind}","s":{"k":{}}}`;
test('TASK-084 learning: additive only — without the new node the rules are byte-identical to the released rules', async () => {
  const { createHash } = await import('node:crypto');
  const { buildRules, serializeRules } = await import('./scripts/firebase-rules-builder.mjs');
  const built = withoutActionReadBoundary(buildRules());
  assert.ok(built.rules.$userNode.learning, 'the node exists');
  delete built.rules.$userNode.learning;
  // c06c20ce... = firebase.rules.json at d2e498b (origin/main, the base of TASK-084).
  assert.equal(createHash('sha256').update(serializeRules(built)).digest('hex'), 'c06c20ce0197f8d859d8c46d72b3ef23a69456cd7676aa0907073b5c8b9cc478');
});

test('TASK-084 learning: only the owner reads and writes; partner, other accounts, signed-out and action tokens never do', () => {
  const data = { ...LINKED, uid_alice_uid: { ...LINKED.uid_alice_uid, learning: { plans: LEARNING_DOC('plans'), sops: LEARNING_DOC('sops'), sessions: LEARNING_DOC('sessions') } } };
  const action = { uid: 'alice_uid', token: { chronasenseActionId: 'act1_x', chronasenseActionKind: 'plan_create' } };
  for (const kind of ['plans', 'sops', 'sessions']) {
    const at = `/uid_alice_uid/learning/${kind}`;
    assert.equal(canRead(data, A, at), true); assert.equal(canWrite(data, A, at, LEARNING_DOC(kind)), true);
    for (const [who, name] of [[B, 'reciprocal partner'], [C, 'other account'], [null, 'signed out'], [action, 'action token']]) {
      assert.equal(canRead(data, who, at), false, `${name} read ${kind}`);
      assert.equal(canRead(data, who, '/uid_alice_uid/learning'), false, `${name} read all`);
      assert.equal(canWrite(data, who, at, LEARNING_DOC(kind)), false, `${name} write ${kind}`);
    }
  }
});

test('TASK-084 learning: never deleted, never another shape, collection or child', () => {
  const data = { uid_alice_uid: { learning: { plans: LEARNING_DOC('plans') } } }, at = '/uid_alice_uid/learning';
  for (const [path, value] of [[`${at}/plans`, null], [at, null], [at, { plans: LEARNING_DOC('plans') }], [`${at}/plans`, LEARNING_DOC('sops')], [`${at}/plans`, ''], [`${at}/plans`, 1],
    [`${at}/plans`, { a: 1 }], [`${at}/plans/x`, 'x'], [`${at}/plans`, '{"v":2,"c":"plans","s":{}}'], [`${at}/capability`, LEARNING_DOC('plans')], [`${at}/plans`, LEARNING_DOC('plans').padEnd(2000001, ' ')]]) {
    assert.equal(canWrite(data, A, path, value), false, `${path} <- ${String(JSON.stringify(value)).slice(0, 40)}`);
  }
});

// TASK-088 (DECISIONS #66): the backend's learning commands. `withoutLearningActions` takes exactly their clauses out.
const LEARNING_ACTION = kind => "(auth.token.chronasenseActionId == null || (auth.token.chronasenseActionId != null && auth.token.chronasenseActionKind === 'learning'"
  + ` && auth.token.chronasenseActionTarget === '${kind}' && newData.val().contains(auth.token.chronasenseActionId)`
  + ' && (!data.exists() || !data.val().contains(auth.token.chronasenseActionId))))';
function withoutLearningActions(built) {
  for (const kind of ['plans', 'sessions']) {
    const node = built.rules.$userNode.learning[kind];
    assert.ok(node['.write'].includes(LEARNING_ACTION(kind)), kind);
    node['.write'] = node['.write'].replace(LEARNING_ACTION(kind), 'auth.token.chronasenseActionId == null');
    assert.equal(node['.read'], "auth != null && $userNode === ('uid_' + auth.uid) && auth.token.chronasenseActionId != null"
      + ` && auth.token.chronasenseActionKind === 'learning' && auth.token.chronasenseActionTarget === '${kind}'`);
    delete node['.read'];
  }
  return built;
}
test('TASK-088 learning actions: one write and one read clause per collection; without them the rules are byte-identical to the released rules', async () => {
  const { createHash } = await import('node:crypto');
  const { buildRules, serializeRules } = await import('./scripts/firebase-rules-builder.mjs');
  // dd1408ef... = firebase.rules.json at ded5f80 (origin/main, the base of TASK-088).
  assert.equal(createHash('sha256').update(serializeRules(withoutLearningActions(withoutActionReadBoundary(buildRules())))).digest('hex'), 'dd1408efed7701e33e1e4f02847686b3f5739ae10f0216076e3fe3579f1b6e90');
});

test('TASK-088 learning actions: one action token writes its own collection of its own account, once, attributed, and reads only that one', () => {
  const ACT = 'act1_0b8f1c2e-3d4a-4b5c-8d6e-7f8091a2b3c4';
  const doc = (kind, writer) => `{"v":1,"c":"${kind}","s":{"k":{"p":{"f":{"title":["x",0,"${writer}"]}}}}}`;
  const as = (target, { uid = 'alice_uid', kind = 'learning' } = {}) => ({ uid, token: { chronasenseActionId: ACT, chronasenseActionKind: kind, chronasenseActionTarget: target } });
  const data = { ...LINKED, uid_alice_uid: { ...LINKED.uid_alice_uid, learning: { plans: doc('plans', 'phone') } } };
  const at = kind => `/uid_alice_uid/learning/${kind}`;
  assert.equal(canWrite(data, as('plans'), at('plans'), doc('plans', ACT)), true, 'over an existing document');
  assert.equal(canWrite(data, as('sessions'), at('sessions'), doc('sessions', ACT)), true, 'the first document of a collection');
  for (const [who, kind, value, why] of [
    [as('sessions'), 'plans', doc('plans', ACT), 'another collection'], [as('sops'), 'sops', doc('sops', ACT), 'SOPs have no action path'],
    [as('plans', { uid: 'bob_uid' }), 'plans', doc('plans', ACT), 'the linked partner'], [as('plans', { uid: 'carol_uid' }), 'plans', doc('plans', ACT), 'another account'],
    [as('plans', { kind: 'execution_review' }), 'plans', doc('plans', ACT), 'another action kind'], [as('plans'), 'plans', doc('plans', 'phone'), 'unattributed'],
    [as('plans'), 'plans', null, 'a delete'], [as('plans'), 'plans', doc('sessions', ACT), 'another shape']]) {
    assert.equal(canWrite(data, who, at(kind), value), false, why);
  }
  const landed = { uid_alice_uid: { learning: { plans: doc('plans', ACT) } } };
  assert.equal(canWrite(landed, as('plans'), at('plans'), doc('plans', ACT)), false, 'a second write by the same action');
  assert.equal(canWrite(landed, A, at('plans'), doc('plans', 'phone')), true, 'the app is not limited by it');
  // A conditional write needs read access to its path (RTDB REST), and only to that.
  assert.equal(canRead(data, as('plans'), at('plans')), true);
  for (const [who, path] of [[as('plans'), at('sessions')], [as('plans'), at('sops')], [as('sops'), at('sops')], [as('plans'), '/uid_alice_uid/learning'], [as('plans', { uid: 'bob_uid' }), at('plans')],
    [as('plans', { kind: 'plan_create' }), at('plans')]]) assert.equal(canRead(data, who, path), false, `${who.uid} ${path}`);
  // Nothing outside its own collection, in the room or beside it.
  for (const path of ['/uid_alice_uid/learning', '/uid_alice_uid/shared', '/rooms/uid_alice_uid/calendarPlans', '/rooms/uid_alice_uid/entries/e_1']) assert.equal(canWrite(data, as('plans'), path, doc('plans', ACT)), false, path);
});

test('TASK-087 sessions are the only rules addition and inherit all L0 bounds', async () => {
  const { createHash } = await import('node:crypto');
  const { buildRules, serializeRules } = await import('./scripts/firebase-rules-builder.mjs');
  const built = withoutActionReadBoundary(buildRules());
  const learning = withoutLearningActions(built).rules.$userNode.learning;
  assert.deepEqual(learning.sessions, JSON.parse(JSON.stringify(learning.plans).replaceAll('plans', 'sessions')));
  delete learning.sessions;
  assert.equal(createHash('sha256').update(serializeRules(built)).digest('hex'), '35cd2b2580dad0e309c2e834c2f8041324569190ae7eb9fc11e6babd49f81250');
});
