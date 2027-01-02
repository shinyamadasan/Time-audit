// shared-accountability-model.js
//
// Wife / Shared Accountability V1 — the allowlist boundary for the frame of what a linked partner receives: who sent it,
// for which day, and when. The tasks and numbers beside it are partner-view-model.js. Every function here is pure (no DOM,
// no Firebase, no globals read), so the privacy contract can be tested directly.
//
// TASK-160: no priority and nothing about tomorrow any more. An older app can still send them; they stop at
// validateSharedPayload(). `today.dateKey` stays: every reader needs it, also the Function of the plan updates.
//
// Written by storage.js (publishSharedAccountability) and read there from the partner's record: never trust a remote
// node's shape, even one written by the same client code, without checking it here.

const SCHEMA_VERSION = 1;

function cleanText(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

/**
 * Builds the frame — field by field, never by spreading an existing internal object. Anything not explicitly read here
 * cannot leak. With sharing OFF it is the whole record (TASK-124).
 */
export function buildSharedPayload({ displayName, timezone, dateKey, updatedAt } = {}) {
  if (typeof timezone !== 'string' || !timezone) throw new Error('A publisher timezone is required.');
  if (typeof dateKey !== 'string' || !dateKey) throw new Error('A publisher dateKey is required.');
  if (!Number.isFinite(updatedAt)) throw new Error('A publish timestamp is required.');
  const publisher = { timezone, dateKey, updatedAt: Math.trunc(updatedAt) };
  const name = cleanText(displayName, 80);
  if (name) publisher.displayName = name;
  return { schemaVersion: SCHEMA_VERSION, publisher, today: { dateKey } };
}

/** Content-only signature for write dedupe — deliberately excludes updatedAt so a
 *  timestamp alone can never force a repeated write; only a real change to what the
 *  partner would actually see triggers one. */
export function sharedPayloadSignature(payload) {
  if (!payload) return '';
  return JSON.stringify({
    publisher: {
      timezone: payload.publisher?.timezone || '',
      dateKey: payload.publisher?.dateKey || '',
      displayName: payload.publisher?.displayName || ''
    },
    today: payload.today
  });
}

/**
 * Re-validates an incoming (untrusted) `/shared` node before it is ever rendered. Returns only the frame, whatever an
 * older app sent beside it, or null when the node is missing or not this schema.
 */
export function validateSharedPayload(value) {
  if (!value || typeof value !== 'object' || value.schemaVersion !== SCHEMA_VERSION) return null;
  const publisher = value.publisher;
  if (!publisher || typeof publisher !== 'object') return null;
  if (typeof publisher.timezone !== 'string' || !publisher.timezone) return null;
  if (typeof publisher.dateKey !== 'string' || !publisher.dateKey) return null;
  if (!Number.isFinite(publisher.updatedAt)) return null;
  const today = value.today;
  if (!today || typeof today !== 'object' || typeof today.dateKey !== 'string' || !today.dateKey) return null;
  const out = {
    schemaVersion: SCHEMA_VERSION,
    publisher: { timezone: publisher.timezone, dateKey: publisher.dateKey, updatedAt: publisher.updatedAt },
    today: { dateKey: today.dateKey }
  };
  const name = cleanText(publisher.displayName, 80);
  if (name) out.publisher.displayName = name;
  return out;
}

/** TASK-160: does a stored record hold what is not sent any more? An own device with an older version can still put it there. */
export function holdsOldFields(shared) {
  const view = shared?.partnerView, today = view?.today;
  return !!(shared?.tomorrow || shared?.today?.priorities || view?.soFar || view?.tomorrow || today?.soFar || today?.timeline
    || Array.isArray(today?.priorities) && today.priorities.some(row => row?.title !== globalThis.PartnerViewModel?.OLD_PAGE_NOTE_TEXT));
}

const api = { buildSharedPayload, sharedPayloadSignature, validateSharedPayload, holdsOldFields };
globalThis.SharedAccountabilityModel = api;
