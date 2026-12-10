// functions/src/partner-plan-update.js
//
// TASK-067: after an APPLIED plan command, refresh what the caller's linked partner sees, so a plan made through
// Claude/MCP no longer reads as "no current-day shared update" until the publisher next opens the app.
//
// It writes ONE node: the caller's own `uid_<uid>/shared/planUpdate` (PartnerPlanUpdateModel), containing only plan
// facts the publisher already chose to share in Settings › Partner (`settings.partnerShareDailyTasks`): the full
// current-day list when on, the top priorities (3-item belt) when off. It never writes time, progress, timeline,
// so-far or tomorrow data, and never another account's node (user-scoped-rtdb.js derives every URL from the bound
// UID and the ordinary owner token is checked by the unchanged rules).
//
// Ordering, so a newer app publish is never overwritten and a planUpdate is never older than the publish it sits by:
//   1. read `/shared` WITH its ETag            (the app publish this update will be bound to: `basedOn`)
//   2. read the current authoritative plan     (Plan Authority's server read; at least as new as step 1)
//   3. PUT `/shared` if-match that ETag        (all keys written back exactly as read + `planUpdate`; atomic)
// A 412 (an app publish or another refresh landed in between) restarts from step 1, at most MAX_ATTEMPTS times.
// When the app-published partnerView already shows exactly this plan, nothing is written: a live app's richer
// labels are never shadowed. The app's next full publish `.set()`s `/shared` and so removes any planUpdate.
//
// Best-effort by design: the plan command's own result is decided before this runs and never depends on it.

import { buildPartnerPlanUpdate, partnerViewAlreadyShows, samePlanUpdateContent, validatePartnerPlanUpdate }
  from '../shared/partner-plan-update-model.js';
import { createPlanRead } from './plan-read.js';

export const MAX_ATTEMPTS = 3;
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

/**
 * @param {{firebaseUid:string, roomId:string}} identity  the bound caller (never a request parameter)
 * @param {{domain:object, now?:()=>number}} deps
 * @returns {Promise<'written'|'unchanged'|'not-linked'|'contended'|'unsupported'>}
 */
export async function refreshPartnerPlanUpdate(identity, { domain, now = Date.now }) {
  if (typeof domain?.readOwnPartnerLink !== 'function' || typeof domain.readOwnSharedWithEtag !== 'function'
    || typeof domain.putOwnSharedIfMatch !== 'function') return 'unsupported';
  // Data minimization, as on the client (publishSharedAccountability needs a linked partner): no partner, no write.
  const partner = await domain.readOwnPartnerLink(identity);
  if (typeof partner !== 'string' || !partner) return 'not-linked';
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const shared = await domain.readOwnSharedWithEtag(identity);
    const node = object(shared.value) ? shared.value : null;
    const basedOn = appPublishedAt(node);
    const nowMs = now();
    // One settings read serves both the plan read (timezone, boundaries) and the sharing choice.
    let settingsRead = null;
    const readRoomCollection = (scope, name) => name === 'settings'
      ? (settingsRead ||= domain.readRoomCollection(scope, name)) : domain.readRoomCollection(scope, name);
    const planRead = await createPlanRead(identity, { domain: { readRoomCollection }, nowMs });
    const settings = (await settingsRead) || {};
    const current = await planRead.read(undefined, { recordOrder: true });
    const update = buildPartnerPlanUpdate({
      timezone: planRead.timezone, // the account timezone the app publishes as `publisher.timezone`
      dateKey: planRead.today, // localPlanDate(now, timezone): the app's getDateInTZ(Date.now(), settings.timezone)
      updatedAt: nowMs, basedOn, dailyTasksShared: settings.partnerShareDailyTasks === true, items: current.items,
    });
    if (!update) return 'unchanged';
    if (partnerViewAlreadyShows(update, node?.partnerView)) return 'unchanged';
    if (samePlanUpdateContent(validatePartnerPlanUpdate(node?.planUpdate), validatePartnerPlanUpdate(update))) return 'unchanged';
    const next = { ...(node || {}), planUpdate: update };
    if (await domain.putOwnSharedIfMatch(identity, next, shared.etag) === 'written') return 'written';
  }
  return 'contended';
}
