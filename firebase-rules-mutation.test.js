// firebase-rules-mutation.test.js
//
// Mutation proof for the fence rules. firebase-rules-emulator.test.js says the real rules refuse every
// attack; this says it is not by accident. scripts/firebase-rules-builder.mjs builds the rules from NAMED
// predicates, so each predicate can be switched off in a rebuilt rule set. For every one, the attack it
// exists to stop must (a) be REFUSED by the real rules and (b) SUCCEED against the mutant, on the real
// Realtime Database emulator. A predicate whose removal changes nothing would be dead weight, and an
// attack the matrix does not cover would let its mutant survive: this fails either way.
//
// Needs Java + the cached emulator jar (see rtdb-emulator-support.js). Run: npm run test:rules-mutation

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { MALLORY, ROOM, startEmulator, token } from './rtdb-emulator-support.js';
import { PREDICATES, artifactMatchesBuilder, buildRules, serializeRules } from './scripts/firebase-rules-builder.mjs';
import { ITEM_ID, STORES, T, capture, captureAt, claim, expired, fencedItem, planRecord, promotedCapture,
  ACTION_A, ACTION_B, ACTION_OTHER_PLAN, ACTION_PLAN, actionItem, actionItemAt, actionItemId, planActionToken, seedCalendarAuthority,
  FENCES_AT, moveToken, movePatch, relocation, lockedItem, SERVER_TIME,
  REVIEW_ACTION, REVIEW_ACTION_B, REVIEW_DATE, REVIEW_OTHER_DATE, reviewToken, reviewWrite, reviewsAt, sampleReview } from './fence-rules-fixtures.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const COMMITTED = readFileSync(path.join(HERE, 'firebase.rules.json'), 'utf8');
const CAL = STORES.calendar;
const LEGACY = STORES.legacy;
const revoked = (def, extra = {}) => capture({ promotionClaim: claim(def, { revokedAt: T + 5 }), ...extra });

// TASK-075 Execution Review Log: r1 stored (as the admin, so a mutant's own gaps cannot shape the starting state), and the
// model's next revision. Each attack is otherwise a well-formed update.
const REVIEWS = reviewsAt();
async function seedReview(db) {
  const r1 = await reviewWrite();
  for (const [at, value] of Object.entries(r1.patch)) if (value !== null) await db.seed(`${REVIEWS}/${at}`, value);
  return r1;
}
// The next revision is written by its own action (a token cannot write two consecutive revisions: reviewOneRevisionPerAction).
const nextReview = (r1, actionId = REVIEW_ACTION_B) => reviewWrite({ previous: r1.head, actionId, review: sampleReview({ note: 'Corrected' }) });
const nextToken = () => reviewToken({ actionId: REVIEW_ACTION_B });
const omit = (patch, prefix) => Object.fromEntries(Object.entries(patch).filter(([at]) => !at.startsWith(prefix)));
const tamper = (patch, head, edit) => {
  const copy = structuredClone(patch);
  edit(copy[`days/${head.date}`]);
  edit(copy[`revisions/${head.date}/r${head.revision}`]);
  return copy;
};

const learningPath = kind => 'uid_alice/learning/' + kind;
const learningDoc = kind => JSON.stringify({ v: 1, c: kind, s: {} });
/** A document holding one register written by `writer` (a learning command writes its action id there). */
const learningDocBy = (kind, writer = ACTION_A, title = 'x') => JSON.stringify({ v: 1, c: kind, s: { k: { p: { f: { title: [title, 0, writer] } } } } });
async function readsLearning(db, kind, auth) {
  await db.seed(learningPath(kind), learningDoc(kind));
  return (await fetch(`${emulator.base}/${learningPath(kind)}.json?ns=${db.name}&auth=${auth}`)).status === 200;
}
const readsAs = async (db, at, auth) => (await fetch(`${emulator.base}/${at}.json?ns=${db.name}&auth=${auth}`)).status === 200;
const captureIdOf = actionId => `bdc1_${actionId.slice(5)}`;
/** Every action kind the backend mints, each as alice's own token (TASK-091). */
const ownActionTokens = () => [planActionToken(ACTION_A, { kind: null, target: null }), planActionToken(), moveToken(), reviewToken(), learningActionToken('plans'), learningActionToken('sessions')];
/** True iff EVERY action kind reads `at` (all kinds must agree, so one mutant proves the grant for each of them). */
async function everyActionKindReads(db, at) {
  const reads = await Promise.all(ownActionTokens().map(auth => readsAs(db, at, auth)));
  assert.equal(new Set(reads).size, 1, `the action kinds disagree at ${at}: ${reads}`);
  return reads[0];
}
const learningActionToken = (target, { kind = 'learning', uid = 'alice' } = {}) => planActionToken(ACTION_A, { target, kind, uid });

let emulator;
test.before(async () => { emulator = await startEmulator(); });
test.after(() => emulator?.stop());

test('the committed firebase.rules.json is exactly the builder\'s output (no hand edit can drift from the named predicates)', () => {
  // CRLF-vs-LF is the only tolerated difference (a Windows autocrlf checkout); the comparison is the builder's own.
  assert.ok(artifactMatchesBuilder(COMMITTED, serializeRules(buildRules())), 'firebase.rules.json is not the builder output');
});

/** predicate -> the attack it stops. Each returns true iff the SERVER ALLOWED the forbidden write. */
const ATTACKS = {
  async accountingRevision(db) {
    return db.write(`${ROOM}/entries/e_1`, { id: 1, _csWrite: { v: 1, protocol: 'staged-command-v1', operationId: 'accounting_mutation', baseExists: false, baseRevision: 0, revision: 9 } });
  },
  async accountingCancellation(db) {
    await db.seed(`${ROOM}/timeAckCancellations/accounting_mutation`, true);
    return db.write(`${ROOM}/timer`, { running: false, _csWrite: { v: 1, protocol: 'staged-command-v1', operationId: 'accounting_mutation', baseExists: false, baseRevision: 0, revision: 1 } });
  },
  async accountingPhysicalBinding(db) {
    await db.seed(`${ROOM}/entries/1`, { id: 1, ts: 10 });
    return db.write(`${ROOM}/entries/e_1`, { id: 1, ts: 10, _csWrite: { v: 1, protocol: 'staged-command-v1', operationId: 'accounting_mutation', baseExists: false, baseRevision: 0, revision: 1 } });
  },
  async accountingMarkerPermanent(db) {
    await db.seed(`${ROOM}/timeAckCancellations/accounting_mutation`, true);
    return db.write(`${ROOM}/timeAckCancellations/accounting_mutation`, null);
  },
  async accountingProtocol(db) {
    return db.write(`${ROOM}/timer`, { running: false, _csWrite: { v: 1, operationId: 'accounting_mutation', baseExists: false, baseRevision: 0, revision: 1 } });
  },
  async claimSourcePreserved(db) {
    await db.seed(captureAt(),capture({text:'Newer source',status:'triaged',important:true,urgent:false}));
    return db.write(captureAt(),capture({text:'Stale source',status:'triaged',important:true,urgent:true,promotionClaim:claim(CAL)}));
  },
  async targetBinding(db) { await db.seed(captureAt(), capture({ promotionClaim: claim(CAL) })); return db.write(CAL.fenceAt(CAL.otherKey), fencedItem(CAL)); },
  async storeBinding(db) {
    // A calendar claim whose physical key happens to read as a legacy date: only the store check can refuse it in planFences.
    const lookalike = { targetId: CAL.targetId, targetKey: LEGACY.key };
    await db.seed(captureAt(), capture({ promotionClaim: claim(CAL, lookalike) }));
    return db.write(LEGACY.itemAt, fencedItem(CAL, { origin: { targetKey: LEGACY.key } }));
  },
  async originImmutability(db) {
    await db.seed(captureAt(), promotedCapture(CAL));
    await db.seed(CAL.itemAt, fencedItem(CAL));
    return db.write(CAL.itemAt, fencedItem(CAL, { origin: { type: 'schedule' } }));
  },
  async itemIdBinding(db) { await db.seed(captureAt(), capture({ promotionClaim: claim(CAL) })); return db.write(CAL.itemAt, fencedItem(CAL, { id: 'bdp1|bother001' })); },
  async revokeMonotonic(db) { await db.seed(captureAt(), revoked(CAL)); return db.write(captureAt(), capture({ promotionClaim: claim(CAL) })); },
  async epochMonotonic(db) { await db.seed(captureAt(), capture({ claimEpoch: 2 })); return db.write(captureAt(), capture({ claimEpoch: 1 })); },
  async tombstoneMonotonic(db) {
    await db.seed(captureAt(), promotedCapture(CAL));
    await db.seed(CAL.itemAt, fencedItem(CAL, { deleted: true }));
    return db.write(CAL.itemAt, fencedItem(CAL, { deleted: false, updatedAt: T + 99 }));
  },
  async stableKeyFormat(db) {
    const bogus = 'cal1:not-a-date';
    await db.seed(captureAt(), capture({ promotionClaim: claim(CAL, { targetKey: bogus }) }));
    return db.write(`${ROOM}/${CAL.fence}/${bogus}/${ITEM_ID}`, fencedItem(CAL, { origin: { targetKey: bogus } }));
  },
  async parentOverwriteClosed(db) {
    await db.seed(captureAt(), capture({ promotionClaim: claim(CAL) }));
    return db.write(`${ROOM}/${CAL.fence}/${CAL.key}`, { [ITEM_ID]: fencedItem(CAL, { origin: { claimEpoch: 5 } }) });
  },
  async epochBinding(db) { await db.seed(captureAt(), capture({ promotionClaim: claim(CAL) })); return db.write(CAL.itemAt, fencedItem(CAL, { origin: { claimEpoch: 1 } })); },
  async claimIdentity(db) { await db.seed(captureAt(), capture({ promotionClaim: claim(CAL) })); return db.write(captureAt(), capture({ promotionClaim: claim(CAL, { targetKey: CAL.otherKey, targetId: CAL.otherId }) })); },
  async recoveryAbsence(db) {
    await db.seed(captureAt(), revoked(CAL));
    await db.seed(CAL.itemAt, fencedItem(CAL));
    return db.write(captureAt(), capture({ claimEpoch: 1, expiredClaim: expired(CAL) }));
  },
  async finalizePresence(db) { await db.seed(captureAt(), revoked(CAL)); return db.write(captureAt(), promotedCapture(CAL, { updatedAt: T + 7 })); },
  async claimDeletionClosed(db) { await db.seed(captureAt(), capture({ promotionClaim: claim(CAL) })); return db.write(captureAt(), capture({})); },
  async relocationRefused(db) {
    await db.seed(captureAt(), promotedCapture(CAL));
    return db.write(CAL.itemAt, fencedItem(CAL, { relocationRevision: { schemaVersion: 1, sequence: 1, fromDayId: CAL.targetId, toDayId: CAL.otherId, updatedBy: 'd' } }));
  },
  // ── Action API plan items (TASK-011) ──
  async actionKindBinding(db) { await seedCalendarAuthority(db); return db.write(actionItemAt(), actionItem(), planActionToken(ACTION_A, { kind: 'brain_dump_add' })); },
  async actionTargetBinding(db) { await seedCalendarAuthority(db); return db.write(actionItemAt(), actionItem(), planActionToken(ACTION_A, { target: ACTION_OTHER_PLAN })); },
  async actionMarkerBinding(db) {
    // A self-consistent item of ANOTHER action, written with this action's token.
    await seedCalendarAuthority(db);
    return db.write(actionItemAt(ACTION_B), actionItem({ id: actionItemId(ACTION_B), creationActionId: ACTION_B }), planActionToken(ACTION_A));
  },
  async actionIdMarkerConsistency(db) {
    // The token's own marker, at an item id that does not derive from it.
    await seedCalendarAuthority(db);
    return db.write(actionItemAt(ACTION_B), actionItem({ id: actionItemId(ACTION_B) }), planActionToken(ACTION_A));
  },
  async actionCreateOnly(db) {
    // The action token re-"creating" over its own tombstone would resurrect it.
    await seedCalendarAuthority(db);
    await db.seed(actionItemAt(), actionItem({ deleted: true }));
    return db.write(actionItemAt(), actionItem(), planActionToken());
  },
  async actionAuthorityRequired(db) { return db.write(actionItemAt(), actionItem(), planActionToken()); },
  async actionTombstoneMonotonic(db) {
    await seedCalendarAuthority(db);
    await db.seed(actionItemAt(), actionItem({ deleted: true }));
    return db.write(actionItemAt(), actionItem({ deleted: false, updatedAt: T + 99 }));
  },
  async actionRelocationRefused(db) {
    // A plan_create token cannot create an item that claims to have moved already.
    await seedCalendarAuthority(db);
    return db.write(actionItemAt(), actionItem({ relocationRevision: relocation({ fromDayId: ACTION_OTHER_PLAN, toDayId: ACTION_PLAN }) }), planActionToken());
  },
  // ── TASK-012 api1_ move: each attack is otherwise a well-formed atomic move ──
  async actionMoveBinding(db) {
    await seedCalendarAuthority(db);
    await db.seed(actionItemAt(), lockedItem());
    return db.patch(FENCES_AT, movePatch(), moveToken({ item: actionItemId(ACTION_B) })); // a token minted for another item
  },
  async actionMoveSourceLive(db) {
    await seedCalendarAuthority(db);
    await db.seed(actionItemAt(), lockedItem({ deleted: true })); // a deleted task "moved" back to life on another day
    return db.patch(FENCES_AT, movePatch(), moveToken());
  },
  async actionMoveLocked(db) {
    await seedCalendarAuthority(db);
    await db.seed(actionItemAt(), actionItem()); // R1: no lock = no proof the source is still the pre-image the move was built from
    return db.patch(FENCES_AT, movePatch(), moveToken());
  },
  async actionMoveLockExclusive(db) {
    await seedCalendarAuthority(db);
    await db.seed(actionItemAt(), lockedItem({}, { actionId: ACTION_B })); // another action holds an active lock
    return db.write(actionItemAt(), lockedItem({}, { at: SERVER_TIME }), moveToken());
  },
  async actionMoveLockServerTime(db) {
    await seedCalendarAuthority(db);
    await db.seed(actionItemAt(), actionItem());
    return db.write(actionItemAt(), lockedItem({}, { at: Date.now() + 30 * 86_400_000 }), moveToken()); // a lock "taken" a month from now would freeze the task
  },
  async actionMoveLockRespected(db) {
    await seedCalendarAuthority(db);
    await db.seed(actionItemAt(), lockedItem());
    const { moveLock: lock } = await db.read(actionItemAt());
    return db.write(actionItemAt(), actionItem({ task: 'Strength', moveLock: lock })); // R1: a same-stamp owner edit under the lock
  },
  async actionMoveLinked(db) {
    await seedCalendarAuthority(db);
    await db.seed(actionItemAt(), lockedItem());
    return db.patch(FENCES_AT, movePatch({ omitSource: true }), moveToken()); // a destination copy with the source still live
  },
  async actionMoveSequence(db) {
    await seedCalendarAuthority(db);
    await db.seed(actionItemAt(), lockedItem());
    return db.patch(FENCES_AT, movePatch({ reloc: { sequence: 7 } }), moveToken()); // a forged relocation order
  },
  async actionRelocationImmutable(db) {
    await seedCalendarAuthority(db);
    await db.seed(actionItemAt(), actionItem());
    return db.write(actionItemAt(), actionItem({ relocationRevision: relocation(), updatedAt: T + 1 })); // an ordinary owner write fabricating a move
  },
  async actionCaptureKind(db) {
    const id = `bdc1_${ACTION_A.slice(5)}`;
    return db.write(captureAt(id), capture({ id, creationActionId: ACTION_A }), planActionToken());
  },
  async arrayActionRefused(db) { return db.write(CAL.planAt, planRecord([actionItem()])); },
  // ── TASK-075 Execution Review Log ──
  async reviewOwnerRead(db) {
    await seedReview(db);
    return (await fetch(`${emulator.base}/${REVIEWS}.json?ns=${db.name}&auth=${MALLORY}`)).status === 200; // another user reads alice's reviews
  },
  async reviewOwnerWrite(db) { return db.patch(REVIEWS, (await reviewWrite()).patch, reviewToken({ uid: 'mallory' })); }, // the second user's own token
  async reviewActionKind(db) {
    // A token minted for another action kind that happens to carry this action id and date.
    return db.patch(REVIEWS, (await reviewWrite()).patch, token('alice', { chronasenseActionId: REVIEW_ACTION, chronasenseActionKind: 'plan_create', chronasenseActionTarget: REVIEW_DATE }));
  },
  async reviewTargetBinding(db) { return db.patch(REVIEWS, (await reviewWrite()).patch, reviewToken({ date: REVIEW_OTHER_DATE })); }, // a token for another day
  async reviewActionIdBinding(db) { return db.patch(REVIEWS, (await reviewWrite()).patch, reviewToken({ actionId: REVIEW_ACTION_B })); }, // provenance of another action
  async reviewDateKey(db) {
    // The review of another waking day, stored under this date (its own date field still says the other day).
    const other = await reviewWrite({ date: REVIEW_OTHER_DATE, review: sampleReview({ date: REVIEW_OTHER_DATE }) });
    return db.patch(REVIEWS, Object.fromEntries(Object.entries(other.patch).map(([at, value]) => [at.replace(REVIEW_OTHER_DATE, REVIEW_DATE), value])), reviewToken());
  },
  async reviewRevisionNext(db) {
    // History rewritten in place: the head's content changed at the same revision, token and hash.
    const r1 = await seedReview(db);
    const head = structuredClone(r1.patch[`days/${REVIEW_DATE}`]);
    head.facts.reflection = 'Rewritten without a new revision';
    // By another action's token, so the in-place rewrite is not also a replay of the r1 token (reviewOneRevisionPerAction).
    head.provenance.actionId = REVIEW_ACTION_B;
    return db.write(`${REVIEWS}/days/${REVIEW_DATE}`, head, nextToken());
  },
  async reviewRevisionLinked(db) { const r1 = await seedReview(db); return db.patch(REVIEWS, omit((await nextReview(r1)).patch, 'revisions/'), nextToken()); }, // r2 with no r2 copy
  async reviewRevisionBinding(db) {
    // A junk revision copy r5 injected next to a head that is at r1.
    const r1 = await seedReview(db);
    const copy = { ...structuredClone(r1.patch[`revisions/${REVIEW_DATE}/r1`]), revision: 5, revisionToken: `err1:5:${r1.head.contentHash}` };
    return db.write(`${REVIEWS}/revisions/${REVIEW_DATE}/r5`, copy, reviewToken());
  },
  async reviewRevisionCreateOnly(db) {
    const r1 = await seedReview(db);
    const copy = structuredClone(r1.patch[`revisions/${REVIEW_DATE}/r1`]);
    copy.facts.reflection = 'Rewritten r1';
    return db.write(`${REVIEWS}/revisions/${REVIEW_DATE}/r1`, copy, reviewToken());
  },
  async reviewSummaryLinked(db) { const r1 = await seedReview(db); return db.patch(REVIEWS, omit((await nextReview(r1)).patch, 'summaries/'), nextToken()); }, // r2 leaving a stale summary
  async reviewSummaryBinding(db) {
    const r1 = await seedReview(db);
    const summary = structuredClone(r1.patch[`summaries/${REVIEW_DATE}`]);
    summary.counts.completed = 9; summary.reviewState = 'complete';
    return db.write(`${REVIEWS}/summaries/${REVIEW_DATE}`, summary, reviewToken()); // forged counts, no head change
  },
  async reviewIndexLinked(db) {
    const r1 = await seedReview(db);
    const [entry] = Object.entries(r1.patch).filter(([at]) => at.startsWith('taskIndex/')).map(([, value]) => value);
    return db.write(`${REVIEWS}/taskIndex/tk1_${'F'.repeat(43)}/${REVIEW_DATE}`, { ...entry, status: 'completed' }, reviewToken()); // forged history entry
  },
  async reviewSeriesLinked(db) {
    const r1 = await seedReview(db);
    const [entry] = Object.entries(r1.patch).filter(([at]) => at.startsWith('seriesIndex/')).map(([, value]) => value);
    return db.write(`${REVIEWS}/seriesIndex/forged-series/${REVIEW_DATE}/tk1_${'F'.repeat(43)}`, entry, reviewToken());
  },
  async reviewNoDelete(db) { await seedReview(db); return db.write(`${REVIEWS}/revisions/${REVIEW_DATE}/r1`, null, reviewToken()); }, // history erased
  async reviewClosedShape(db) { const r1 = await reviewWrite(); return db.patch(REVIEWS, tamper(r1.patch, r1.head, head => { head.unexpected = 'x'; }), reviewToken()); },
  async reviewSizeBound(db) { const r1 = await reviewWrite(); return db.patch(REVIEWS, tamper(r1.patch, r1.head, head => { head.facts.tasks[0].userReason = 'r'.repeat(601); }), reviewToken()); },
  async reviewOneRevisionPerAction(db) {
    // The r1 token replayed: it advances the head it already wrote to a well-formed r2 that names the same action.
    const r1 = await seedReview(db);
    return db.patch(REVIEWS, (await nextReview(r1, REVIEW_ACTION)).patch, reviewToken());
  },
  // TASK-084 Learning Plans and SOPs (DECISIONS #62).
  async learningOwnerRead(db, kind) {
    // Another account's ordinary token, and (TASK-088) another account's learning action token.
    const reads = await Promise.all([MALLORY, learningActionToken(kind, { uid: 'mallory' })].map(auth => readsLearning(db, kind, auth)));
    assert.equal(reads[0], reads[1]);
    return reads[0];
  },
  async learningOwnerWrite(db, kind) {
    const writes = [await db.write(learningPath(kind), learningDoc(kind), MALLORY), await db.write(learningPath(kind), learningDocBy(kind), learningActionToken(kind, { uid: 'mallory' }))];
    assert.equal(writes[0], writes[1]);
    return writes[0];
  },
  async learningNormalToken(db, kind) { return db.write(learningPath(kind), learningDoc(kind), planActionToken()); },
  async learningNoDelete(db, kind) { await db.seed(learningPath(kind), learningDoc(kind)); return db.write(learningPath(kind), null); },
  async learningShape(db, kind) { return db.write(learningPath(kind), learningDoc(kind).replace('"v":1', '"v":2')); },
  async learningSizeBound(db, kind) { return db.write(learningPath(kind), learningDoc(kind).padEnd(2_000_001, ' ')); },
  // TASK-088 the backend's learning commands (DECISIONS #66). Each attack is otherwise the exact write a command makes.
  async learningActionKind(db, kind) { return db.write(learningPath(kind), learningDocBy(kind), learningActionToken(kind, { kind: 'plan_create' })); },
  async learningActionTarget(db, kind) { return db.write(learningPath(kind), learningDocBy(kind), learningActionToken(kind === 'plans' ? 'sessions' : 'plans')); },
  async learningActionAttributed(db, kind) { return db.write(learningPath(kind), learningDocBy(kind, ACTION_B), learningActionToken(kind)); },
  async learningActionReadKind(db, kind) { return readsLearning(db, kind, learningActionToken(kind, { kind: 'plan_create' })); },
  async learningActionReadTarget(db, kind) { return readsLearning(db, kind, learningActionToken(kind === 'plans' ? 'sessions' : 'plans')); },
  async learningActionOnce(db, kind) { await db.seed(learningPath(kind), learningDocBy(kind)); return db.write(learningPath(kind), learningDocBy(kind, ACTION_A, 'again'), learningActionToken(kind)); },
  // TASK-091 (DECISIONS #68): no broad read grant is an action token's ...
  async roomReadNormalToken(db) { await db.seed(`${ROOM}/settings`, { x: 1 }); return everyActionKindReads(db, `${ROOM}/settings`); },
  async pairsReadNormalToken(db) { await db.seed('pairs/p1', { creator: 'alice', partner: 'bob' }); return everyActionKindReads(db, 'pairs/p1'); },
  async publicReadNormalToken(db) { return linkedReads(db, 'public'); },
  async sharedReadNormalToken(db) { return linkedReads(db, 'shared'); },
  async partnerUidReadNormalToken(db) { return everyActionKindReads(db, 'uid_alice/partnerUid'); },
  async pairCodeReadNormalToken(db) { return everyActionKindReads(db, 'uid_alice/pairCode'); },
  async nudgesReadNormalToken(db) { return everyActionKindReads(db, 'uid_alice/nudges'); },
  async reviewReadNormalToken(db) { await seedReview(db); return everyActionKindReads(db, REVIEWS); },
  // ... and the one child it conditionally writes is bound to the owner, the kind and the exact address.
  async actionReadOwner(db) {
    // Another account's token with exactly the claims that name alice's child, at each child an action token may read.
    const reads = await Promise.all([[captureAt(captureIdOf(ACTION_A)), planActionToken(ACTION_A, { kind: null, target: null, uid: 'mallory' })],
      [actionItemAt(), planActionToken(ACTION_A, { uid: 'mallory' })], [actionItemAt(), moveToken({ uid: 'mallory' })]].map(([at, auth]) => readsAs(db, at, auth)));
    assert.equal(new Set(reads).size, 1, String(reads));
    return reads[0];
  },
  async actionCaptureReadKind(db) { return readsAs(db, captureAt(captureIdOf(ACTION_A)), planActionToken()); }, // a plan_create token of the same action
  async actionCaptureReadId(db) { return readsAs(db, captureAt(), planActionToken(ACTION_A, { kind: null, target: null })); }, // an unrelated capture
  async actionItemReadKind(db) { return readsAs(db, actionItemAt(), planActionToken(ACTION_A, { kind: 'learning' })); },
  async actionItemReadTarget(db) { return readsAs(db, actionItemAt(ACTION_A, ACTION_OTHER_PLAN), planActionToken()); }, // its item id under another plan
  async actionItemReadId(db) { return readsAs(db, actionItemAt(ACTION_B), planActionToken()); }, // another item of its plan
  async actionMoveReadKind(db) { return readsAs(db, actionItemAt(), moveToken({ kind: 'execution_review' })); },
  async actionMoveReadSource(db) { return readsAs(db, actionItemAt(ACTION_A, ACTION_OTHER_PLAN), moveToken()); }, // the destination end
  async actionMoveReadItem(db) { return readsAs(db, actionItemAt(ACTION_B), moveToken()); }, // another item of the source plan
};
/** Both grants of a partner-visible node: alice's own action tokens, and the linked partner's. */
async function linkedReads(db, node) {
  await db.seed('uid_alice/partnerUid', 'bob');
  await db.seed('uid_bob/partnerUid', 'alice');
  const own = await everyActionKindReads(db, `uid_alice/${node}`);
  assert.equal(await everyActionKindReads(db, `uid_bob/${node}`), own, `the partner branch of ${node}`);
  return own;
}

// MF-1 (TASK-075 rework): the immutable revision copy has the head's closed, bounded shape. Each attack leaves the head a
// correct model head and tampers ONLY with the copy written beside it, so the shape predicates are proven on the copy too.
const COPY_ATTACKS = {
  reviewClosedShape: copy => { copy.facts.forged = { history: 'FORGED' }; },
  reviewSizeBound: copy => { copy.facts.reflection = 'F'.repeat(2001); },
};
for (const [predicate, edit] of Object.entries(COPY_ATTACKS)) {
  test(`mutant: without "${predicate}" a tampered revision copy beside a correct head is ACCEPTED (and refused by the real rules)`, async () => {
    const attack = async db => {
      const r1 = await reviewWrite();
      const patch = structuredClone(r1.patch);
      edit(patch[`revisions/${REVIEW_DATE}/r1`]);
      return db.patch(REVIEWS, patch, reviewToken());
    };
    assert.equal(await attack(await emulator.fresh(COMMITTED)), false, `the real rules must refuse a copy-only "${predicate}" attack`);
    assert.equal(await attack(await emulator.fresh(serializeRules(buildRules({ without: [predicate] })))), true, `with "${predicate}" removed the copy-only attack must get through`);
  });
}

test('every named predicate has an attack in this suite (a new predicate cannot ship unproven)', () => {
  assert.deepEqual(Object.keys(ATTACKS).sort(), [...PREDICATES].sort());
});

for (const predicate of PREDICATES) {
  for (const kind of predicate.startsWith('learning') ? ['plans', 'sessions'] : [null]) {
    test(`mutant${kind ? " " + kind : ""}: without "${predicate}" the attack it stops is ACCEPTED by the server (and refused by the real rules)`, async () => {
      const real = await emulator.fresh(COMMITTED);
      assert.equal(await ATTACKS[predicate](real, kind), false, `the real rules must refuse the "${predicate}" attack`);
      const mutant = await emulator.fresh(serializeRules(buildRules({ without: [predicate] })));
      assert.equal(await ATTACKS[predicate](mutant, kind), true, `with "${predicate}" removed the attack must get through, or the predicate is not load-bearing`);
    });
  }
}

test('the legacy-array authorization is load-bearing too: with it removed, a forged unfenced bdp1 item lands in an ordinary array', async () => {
  const forged = { id: 'bdp1|bforged01', task: 'forged', when: '', done: false, updatedAt: T, updatedBy: 'x' };
  const attack = db => db.write(CAL.planAt, planRecord([forged]));
  assert.equal(await attack(await emulator.fresh(COMMITTED)), false, 'refused: no such capture');
  const rules = buildRules();
  const items = rules.rules.rooms.$roomId.calendarPlans.$planId.items.$i;
  items['.validate'] = '!newData.child(\'brainDumpOrigin\').exists()'; // the array rule without any capture authorization
  assert.equal(await attack(await emulator.fresh(JSON.stringify(rules))), true, 'accepted once the capture authorization is gone');
});
