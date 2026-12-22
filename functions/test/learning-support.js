// functions/test/learning-support.js
//
// Test-only: the plan domain double (plan-domain-support.js) plus `uid_<uid>/learning/{plans,sessions}` under the TASK-088
// rules (one action writes a collection once, attributed, never deleted), an app device that merges the way
// learning-sync.js does, and signed learning commands and queries.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { COMMAND_PATH } from '../src/action-api.js';
import { actionActorRef } from '../src/envelope.js';
import { ApiError } from '../src/errors.js';
import { itemRevision } from '../src/plan-read.js';
import { decodeState, encodeState, materialize, mergeStates, stampLocal } from '../shared/learning-sync-model.js';
import { addCalendarDays, localPlanDate } from '../shared/plan-tomorrow-model.js';
import { ZONE, planDomain } from './plan-domain-support.js';
import { NOW_MS, OWNER, harness, signedRequest } from './support.js';

export const TODAY = localPlanDate(NOW_MS, ZONE);
export const TOMORROW = `cal1:${addCalendarDays(TODAY, 1)}`;
export const YESTERDAY = `cal1:${addCalendarDays(TODAY, -1)}`;
const ISO = '2026-09-01T00:00:00.000Z';
export const step = (id, completed = false) => ({ id, title: `Step ${id}`, completed, completedAt: completed ? ISO : null });
export const plan = (id = 'p1', steps = [step('s1', true), step('s2'), step('s3')]) => ({ id, title: `Plan ${id}`,
  phases: [{ id: `${id}-ph`, title: 'Phase', lessons: [{ id: `${id}-le`, title: 'Lesson', steps }] }], createdAt: ISO, updatedAt: ISO });
export const item = (id, extra = {}) => ({ id, task: `Task ${id}`, kind: 'task', done: false, when: '', updatedAt: 5, updatedBy: 'phone', ...extra });
export const record = items => ({ createdAt: 1, timezone: ZONE, updatedAt: 5, updatedBy: 'phone', items });
export const revisionOf = (value, target = TOMORROW, store = 'calendar') => itemRevision(store, target, value);

export const READY = Object.freeze({ objectives: ['Explain closures'], materials: [{ title: 'Guide', url: 'https://example.org/closures', kind: 'article', reachable: true, checkedAt: '2026-09-20T10:00:00Z' }],
  timebox: { learn: 20, do: 20, verify: 10 }, exercises: ['Write a counter'], verification: ['Explain it without notes'], expectedOutcome: 'Can write a closure' });

export function learningDomain({ plans, sessions, room } = {}, hooks = {}) {
  const base = planDomain(room);
  const docs = { plans: plans ? encodeState('plans', stampLocal('plans', null, plans, 'phone')) : null,
    sessions: sessions ? encodeState('sessions', stampLocal('sessions', null, sessions, 'phone')) : null };
  const versions = { plans: 1, sessions: 1 };
  const etag = kind => (docs[kind] === null ? 'null_etag' : `d${versions[kind]}`);
  const own = identity => assert.equal(identity.roomId, `uid_${OWNER.ownerFirebaseUid}`);
  const learningWrites = [];
  return Object.assign(base, {
    docs, learningWrites, hooks,
    state: kind => decodeState(kind, docs[kind]),
    shown: kind => (docs[kind] ? materialize(kind, decodeState(kind, docs[kind])) : []),
    /** One app device: edits what it last saw, then merges into the stored document (learning-sync.js's transaction). */
    device(name) {
      let state = null;
      const pull = kind => { state = mergeStates(state, decodeState(kind, docs[kind])); };
      return { pull, edit(kind, fn) { state = stampLocal(kind, state, fn(state ? materialize(kind, state) : []), name); },
        push(kind) { state = mergeStates(decodeState(kind, docs[kind]), state); docs[kind] = encodeState(kind, state); versions[kind]++; },
        shown: kind => materialize(kind, state) };
    },
    async readLearningWithEtag(identity, kind) {
      own(identity);
      if (hooks.beforeLearningRead) await hooks.beforeLearningRead(kind);
      return { value: docs[kind], etag: etag(kind) };
    },
    async putLearningIfMatch(identity, kind, { actionId, document, etag: tag }) {
      own(identity);
      if (hooks.beforeLearningPut) await hooks.beforeLearningPut(kind);
      if (tag !== etag(kind)) return 'changed';
      if (!document.includes(actionId) || docs[kind]?.includes(actionId)) throw new ApiError('FORBIDDEN', 'ChronaSense account access was refused.');
      docs[kind] = document; versions[kind]++; learningWrites.push(kind);
      if (hooks.afterLearningPut) await hooks.afterLearningPut(kind);
      return 'written';
    },
  });
}

export const lost = () => { throw new ApiError('RETRYABLE_TRANSPORT', 'unavailable', { reason: 'lost' }); };
/** Runs `fn` the first time only. */
export const once = fn => { let done = false; return (...args) => { if (done) return undefined; done = true; return fn(...args); }; };

export function api(seed, hooks) {
  const domain = learningDomain(seed, hooks);
  const h = harness({ domain });
  const newId = () => `act1_${randomUUID()}`;
  async function command(kind, parameters, { actionId = newId(), expectedRevision = null, scopes = ['chronasense:learning.write', 'chronasense:plan.write'], later = 0 } = {}) {
    const requestId = randomUUID();
    const nowMs = NOW_MS + later;
    const handle = later ? harnessAt(nowMs) : h.handle;
    const response = await handle(signedRequest({ path: COMMAND_PATH, requestId, signed: { path: COMMAND_PATH, scopes, timestamp: Math.floor(nowMs / 1000) },
      envelope: { contractVersion: 1, requestId, actionId, kind, parameters, expectedRevision,
        actionProvenance: { version: 1, sourceKind: 'chatgpt_plugin', actionId, actorRef: actionActorRef(OWNER.ownerSubject), capturedAt: new Date(NOW_MS).toISOString() } } }));
    return { actionId, response };
  }
  /** The same database and receipts, seen by a later instance (an expired lease). */
  function harnessAt(nowMs) {
    const later = harness({ domain, nowMs });
    for (const [key, value] of Object.entries(h.infra)) if (typeof value === 'function') later.infra[key] = value;
    return later.handle;
  }
  async function query(kind, parameters = {}, { scopes = ['chronasense:read'] } = {}) {
    const requestId = randomUUID();
    return h.handle(signedRequest({ requestId, signed: { scopes }, envelope: { contractVersion: 1, requestId, kind, parameters } }));
  }
  const receipt = actionId => h.infra.data.get(`serverActionReceipts/${OWNER.ownerFirebaseUid}/${actionId}`);
  return { ...h, domain, command, query, receipt, newId };
}

export const ok = response => { assert.equal(response.status, 200, `${response.reason} ${JSON.stringify(response.body).slice(0, 600)}`); return response.body.result; };
export const refused = (response, code, reason) => {
  assert.equal(response.body.error?.code, code, `${response.reason} ${JSON.stringify(response.body).slice(0, 600)}`);
  if (reason) assert.equal(response.reason, reason);
  return response.body.error;
};
