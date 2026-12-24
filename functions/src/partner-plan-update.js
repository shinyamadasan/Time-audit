// functions/src/partner-plan-update.js
//
// TASK-067: after an APPLIED plan command, refresh what the caller's linked partner sees, so a plan made through
// Claude/MCP no longer reads as "no current-day shared update" until the publisher next opens the app.
//
// It writes ONE node: the caller's own `uid_<uid>/shared/planUpdate` (PartnerPlanUpdateModel), and only while the
// publisher shares the full daily list in Settings › Partner (`settings.partnerShareDailyTasks === true`): then it
// carries exactly that current-day list. A priorities-only publisher gets no planUpdate (any earlier one is removed),
// so the card keeps the app's own "not sharing" state. It never writes time, progress, timeline, so-far or tomorrow
// data, and never another account's node (user-scoped-rtdb.js derives every URL from the bound UID and the ordinary
// owner token is checked by the unchanged rules).
//
// Ordering, so a newer app publish is never overwritten and a planUpdate is never older than the publish it sits by:
//   1. read `/shared` WITH its ETag            (the app publish this update will be bound to: `basedOn`)
//   2. read the current authoritative plan     (Plan Authority's server read; at least as new as step 1)
//   3. PUT `/shared` if-match that ETag        (all keys written back exactly as read, +/- `planUpdate`; atomic)
// A 412 (an app publish or another refresh landed in between) restarts from step 1, at most MAX_ATTEMPTS times.
//
// The desired planUpdate is NONE when the app-published partnerView already shows exactly this plan (compared as a
// set keyed by id: the app folds Claude/MCP items in by id, so its order differs) or when the daily list is not
// shared. Then an existing planUpdate is REMOVED with the same conditional write (TASK-067 review MF-1): otherwise a
// task un-done or deleted back to what the app last published would stay "Done" or visible on the partner's card.
// The app's next full publish `.set()`s `/shared` and so removes any planUpdate as well.
//
// Cost (TASK-067 review): after `/shared` and the consent setting, every plan read starts at once (one parallel
// stage; a priorities-only publisher costs no plan read at all). The Action API runs the command and this refresh in
// one token scope (withRequestTokenScope: ONE ordinary owner token for both), and runs the whole refresh under
// one deadline (REFRESH_BUDGET_MS): when it passes, nothing more is written and the command answers. The plan read
// still loads every day's plan collections: an item's relocation is canonical across days (a stale-plan recovery
// rewrites only the chosen day), so a single-day read could show an item the app hides.
//
// TASK-105: while the current day is still empty, and only before noon in the account's timezone, the update also carries
// the immediately previous day's list (`previousDay`), so a command on an empty new day does not erase last night's plan
// from the partner's card. It comes from the same loaded plan records: no extra database read.
//
// Best-effort by design: the plan command's own result is decided before this runs and never depends on it.

import { buildPartnerPlanUpdate, keptPreviousDateKey, partnerViewAlreadyShows, samePlanUpdateContent, validatePartnerPlanUpdate }
  from '../shared/partner-plan-update-model.js';
import { createPlanRead } from './plan-read.js';

export const MAX_ATTEMPTS = 3;
/** The refresh's whole budget, every attempt included: past it, nothing more is written and the command answers. */
export const REFRESH_BUDGET_MS = 2500;
/** The room collections createPlanRead() reads after `settings`, all started together once sharing is confirmed. */
export const PLAN_READ_COLLECTIONS = Object.freeze(['calendarPlanAuthority', 'dayBoundaryRevisions', 'plans',
  'operationalPlans', 'calendarPlans', 'planFences', 'operationalPlanFences', 'calendarPlanFences']);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);

/** `publisher.updatedAt` of a summary the viewer's validateSharedPayload() accepts (the same checks), else 0: the
 *  viewer binds a planUpdate to exactly that value (PartnerPlanUpdateModel.isPlanUpdateCurrent). */
export function appPublishedAt(node) {
  const text = value => typeof value === 'string' && value.length > 0;
  const publisher = node?.publisher;
  return object(node) && node.schemaVersion === 1 && object(publisher) && text(publisher.timezone) && text(publisher.dateKey)
    && Number.isFinite(publisher.updatedAt) && object(node.today) && text(node.today.dateKey) ? publisher.updatedAt : 0;
}

/** The plan command kinds after which the refresh runs (every Action API plan write). */
export const PLAN_REFRESH_KINDS = Object.freeze(['plan_create', 'plan_set_completion', 'plan_edit', 'plan_move', 'plan_delete']);

/** TASK-105: the previous day's active items, from the records `planRead` already loaded. Nothing left there, or that day
 *  still running (a personal day that ends after midnight), is an empty list. Null = not kept now, or not readable: the
 *  current day's refresh never waits for, or fails with, yesterday's record. */
async function previousDayFor(planRead, current, nowMs) {
  const dateKey = current.items.length ? null : keptPreviousDateKey(nowMs, planRead.timezone);
  const target = dateKey && planRead.dayAtNoon(dateKey);
  if (!target) return null;
  if (target.store === current.target.store && target.id === current.target.id) return { dateKey, items: [] };
  try { return { dateKey, items: (await planRead.read(target, { recordOrder: true })).items }; } catch { return null; }
}

/** One attempt's plan reads, all started at once (memoized: each collection is read once, `settings` reused). */
function prefetchedRoom(domain, identity, settingsRead) {
  const reads = new Map([['settings', settingsRead], ...PLAN_READ_COLLECTIONS.map(name => {
    const read = domain.readRoomCollection(identity, name);
    read.catch(() => {}); // an unread failure is never unhandled; the plan read rethrows the one it awaits
    return [name, read];
  })]);
  return { readRoomCollection: (scope, name) => reads.get(name) ?? domain.readRoomCollection(scope, name) };
}

/**
 * @param {{firebaseUid:string, roomId:string}} identity  the bound caller (never a request parameter)
 * @param {{domain:object, now?:()=>number, signal?:AbortSignal}} deps  `signal` aborted = the budget passed: no write
 * @returns {Promise<'written'|'cleared'|'unchanged'|'not-shared'|'not-linked'|'contended'|'unsupported'|'timeout'>}
 */
export async function refreshPartnerPlanUpdate(identity, { domain, now = Date.now, signal } = {}) {
  if (typeof domain?.readOwnPartnerLink !== 'function' || typeof domain.readOwnSharedWithEtag !== 'function'
    || typeof domain.putOwnSharedIfMatch !== 'function' || typeof domain.removeOwnPlanUpdateIfMatch !== 'function') return 'unsupported';
  // Data minimization, as on the client (publishSharedAccountability needs a linked partner): no partner, no write.
  const partner = await domain.readOwnPartnerLink(identity);
  if (typeof partner !== 'string' || !partner) return 'not-linked';
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (signal?.aborted) return 'timeout';
    const shared = await domain.readOwnSharedWithEtag(identity);
    const node = object(shared.value) ? shared.value : null;
    const basedOn = appPublishedAt(node);
    const nowMs = now();
    // Consent is read AFTER `/shared`, like the plan: a publish made when sharing was turned off is never followed
    // by a full list read under the old setting.
    const settingsRead = domain.readRoomCollection(identity, 'settings');
    const settings = await settingsRead;
    const dailyTasksShared = object(settings) && settings.partnerShareDailyTasks === true;
    let update = null;
    if (dailyTasksShared) {
      const planRead = await createPlanRead(identity, { domain: prefetchedRoom(domain, identity, settingsRead), nowMs });
      const current = await planRead.read(undefined, { recordOrder: true });
      update = buildPartnerPlanUpdate({
        timezone: planRead.timezone, // the account timezone the app publishes as `publisher.timezone`
        dateKey: planRead.today, // localPlanDate(now, timezone): the app's getDateInTZ(Date.now(), settings.timezone)
        updatedAt: nowMs, basedOn, dailyTasksShared, items: current.items,
        previousDay: await previousDayFor(planRead, current, nowMs),
      });
      if (!update) return 'unchanged'; // a shape the model refuses is never written, nor guessed into a removal
    }
    if (signal?.aborted) return 'timeout';
    const hasPlanUpdate = node !== null && node.planUpdate !== undefined;
    let outcome;
    if (!update || partnerViewAlreadyShows(update, node?.partnerView)) {
      // Nothing to show beyond the app's own view: remove a planUpdate that would now say something false.
      if (!hasPlanUpdate) return update ? 'unchanged' : 'not-shared';
      outcome = await domain.removeOwnPlanUpdateIfMatch(identity, node, shared.etag) === 'written' ? 'cleared' : null;
    } else {
      if (samePlanUpdateContent(validatePartnerPlanUpdate(node?.planUpdate), validatePartnerPlanUpdate(update))) return 'unchanged';
      outcome = await domain.putOwnSharedIfMatch(identity, { ...(node || {}), planUpdate: update }, shared.etag) === 'written'
        ? 'written' : null;
    }
    if (outcome) return outcome;
  }
  return 'contended';
}

/**
 * The Action API's entry point: the refresh under ONE deadline. Resolves 'timeout' when the budget passes first; the
 * refresh then stops before its next write (a conditional write already in flight stays safe: it is if-match).
 * Rejects only with the refresh's own error, which the caller logs as a code.
 */
export async function refreshPartnerPlanUpdateWithin(identity, { domain, now = Date.now, budgetMs = REFRESH_BUDGET_MS } = {}) {
  const controller = new AbortController();
  let timer;
  const deadline = new Promise(resolve => {
    timer = setTimeout(() => { controller.abort(); resolve('timeout'); }, budgetMs);
  });
  const refresh = refreshPartnerPlanUpdate(identity, { domain, now, signal: controller.signal });
  refresh.catch(() => {}); // after a timeout its late failure is nobody's to handle
  try { return await Promise.race([refresh, deadline]); } finally { clearTimeout(timer); }
}
