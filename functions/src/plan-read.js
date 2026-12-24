// Read-only server projection of the same calendar/legacy/operational routing facts used by PlanAuthority.
// Every collection name is fixed here and enforced again by user-scoped-rtdb.js. No request supplies a path.
import { createHash } from 'node:crypto';

import { calendarAuthorityForDate, calendarItemInstants, calendarPlanId, calendarPlanInterval, mergeCalendarPlanRecords,
  effectiveActivation, parseCalendarPlanId, validateActivationFact, validateCalendarPlanItem } from '../shared/calendar-plan-model.js';
import { activeBoundaryRevision, legacyBoundaryRevision, normalizeBoundaryRevisionHistory,
  operationalDayContaining, operationalDayId, operationalDayInterval, parseOperationalDayId, resolveLocalWallClock } from '../shared/personal-day-boundary-model.js';
import { decodeWireMap } from '../shared/personal-day-boundary-wire.js';
import { mergeOperationalPlanRecords, resolvePlanAuthority, validateOperationalPlanItemRange } from '../shared/operational-plan-model.js';
import { localPlanDate, mergeDatePlans, planItemActivityFields, validPlanDate, validPlanTimezone } from '../shared/plan-tomorrow-model.js';
import { captureIdOfPlanItem, isActionPlanItem, isFencedItem, mergeFencedItem, physicalTargetKey } from '../shared/plan-item-origin.js';
import { canonicalPlanItemRelocations, normalizePlanItemRelocation, planItemIsActiveInDay } from '../shared/plan-item-relocation.js';
import { collectRecoveryConflicts, collectStaleUnfinished } from '../shared/stale-plan-recovery-model.js';
import { canonicalize } from './canonical-json.js';
import { ApiError } from './errors.js';

const malformed = what => new ApiError('CONFLICT', `The ${what} authority contains incompatible data.`, { reason: `malformed-${what.replaceAll(' ', '-')}` });
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
export const revision = value => `rev1:${createHash('sha256').update(canonicalize(value), 'utf8').digest('base64url')}`;
/** An item's rev1 revision. A TASK-012 move lock (`moveLock`) is transient coordination, not item content: a revision read
 *  while a move holds its lock equals the one read before it (DECISIONS #38). For every unlocked item this is unchanged. */
export const itemRevision = (store, targetKey, item) => {
  if (!item || typeof item !== 'object' || !Object.hasOwn(item, 'moveLock')) return revision({ v: 1, store, targetKey, item });
  const { moveLock: _lock, ...content } = item;
  return revision({ v: 1, store, targetKey, item: content });
};
const validDate = value => { try { return validPlanDate(value); } catch { return false; } };

async function collection(domain, identity, name) {
  const value = await domain.readRoomCollection(identity, name);
  if (value !== null && !object(value)) throw malformed(name);
  return value || {};
}

function rawPlanItems(record, fences, store, targetId, targetKey) {
  const raw = record?.items ?? [];
  if (!Array.isArray(raw) && !object(raw)) throw malformed('plan items');
  const byId = new Map();
  for (const item of Object.values(raw)) {
    if (item === null) continue; // Firebase prunes empty array slots.
    if (!object(item) || typeof item.id !== 'string' || !item.id || typeof item.task !== 'string' || !item.task.trim()
        || (item.done !== undefined && typeof item.done !== 'boolean') || (item.deleted !== undefined && typeof item.deleted !== 'boolean')) throw malformed('plan items');
    if (byId.has(item.id)) throw malformed('plan item identity');
    byId.set(item.id, item);
  }
  if (fences !== undefined) {
    if (!object(fences)) throw malformed('plan fences');
    for (const [id, item] of Object.entries(fences)) {
      // A Brain Dump item names its location in its origin; an Action API item (TASK-011) is located by its
      // calendar fence path alone, which the rules bind at creation and never let it leave.
      const located = object(item) && (isActionPlanItem(item)
        ? store === 'calendar' && item.brainDumpOrigin === undefined
        : isFencedItem(item) && item.brainDumpOrigin.store === store && item.brainDumpOrigin.targetKey === targetKey);
      if (!located || item.id !== id) throw malformed('plan fences');
      const old = byId.get(id);
      const choose = (a, b) => (store === 'calendar' ? mergeCalendarPlanRecords({ items: [a] }, { items: [b] }, targetId)
        : store === 'operational' ? mergeOperationalPlanRecords({ items: [a] }, { items: [b] }, targetId)
          : mergeDatePlans({ items: [a] }, { items: [b] }, targetId)).items[0];
      byId.set(id, old ? mergeFencedItem(old, item, choose) : item);
    }
  }
  return [...byId.values()];
}

function planItems(rawItems, canonical, targetId, store, targetKey, date, ref, history, { recordOrder = false } = {}) {
  const projected = [];
  for (const item of rawItems) {
    let instants = null;
    if (store === 'calendar') {
      if (!validateCalendarPlanItem(date, item).ok) throw malformed('calendar plan item');
      const result = calendarItemInstants(date, item);
      if (result.timed) instants = { startMs: result.startMs, endMs: result.endMs };
    } else if (store === 'operational') {
      const result = validateOperationalPlanItemRange(ref, item, history);
      if (!result.ok) throw malformed('operational plan item');
      if (Number.isFinite(result.startMs)) instants = { startMs: result.startMs, endMs: result.endMs ?? null };
    }
    if (!planItemIsActiveInDay(item, targetId, canonical)) continue;
    projected.push({ itemId: item.id, task: item.task, kind: item.kind || 'priority', done: item.done === true,
      when: item.when || null, whenDayOffset: item.whenDayOffset || 0, whenTz: item.whenTz || null,
      durationMinutes: item.durationMinutes ?? null, startMs: instants?.startMs ?? null, endMs: instants?.endMs ?? null,
      sourceCaptureId: isFencedItem(item) ? captureIdOfPlanItem(item.id) : null,
      revision: itemRevision(store, targetKey, item) });
  }
  // TASK-067: the partner plan refresh needs the record's own order (the app's priority order); every API read sorts.
  return recordOrder ? projected : projected.sort((a, b) => compare(a.itemId, b.itemId));
}

function validateRelocations(dayRecords) {
  const validDay = id => validDate(id) || !!parseCalendarPlanId(id) || !!parseOperationalDayId(id);
  const claims = new Map();
  for (const [dayId, record] of Object.entries(dayRecords)) {
    for (const item of record.items) {
      if (!Object.hasOwn(item, 'relocationRevision')) continue;
      const relocation = normalizePlanItemRelocation(item);
      if (!relocation || !validDay(relocation.fromDayId) || !validDay(relocation.toDayId)
          || (dayId !== relocation.fromDayId && dayId !== relocation.toDayId)
          || (item.movedToDayId !== undefined && item.movedToDayId !== relocation.toDayId)
          || (item.carriedFromDayId !== undefined && item.carriedFromDayId !== relocation.fromDayId)) {
        throw malformed('plan relocation');
      }
      if (dayId === relocation.fromDayId && !dayRecords[relocation.toDayId]?.items.some(candidate =>
        candidate.id === item.id && normalizePlanItemRelocation(candidate))) throw malformed('plan relocation');
      if (dayId === relocation.toDayId && !dayRecords[relocation.fromDayId]?.items.some(candidate =>
        candidate.id === (item.carriedFromId || item.id))) throw malformed('plan relocation');
      const current = claims.get(item.id);
      if (!current || relocation.sequence > current.sequence) claims.set(item.id, {
        sequence: relocation.sequence, fromDayId: relocation.fromDayId, toDayId: relocation.toDayId, conflict: false });
      else if (relocation.sequence === current.sequence &&
          (relocation.fromDayId !== current.fromDayId || relocation.toDayId !== current.toDayId)) current.conflict = true;
    }
  }
  if ([...claims.values()].some(claim => claim.conflict)) throw malformed('plan relocation');
}

export async function createPlanRead(identity, { domain, nowMs }) {
  const settings = await collection(domain, identity, 'settings');
  const timezone = settings.timezone;
  if (!validPlanTimezone(timezone)) throw new ApiError('CONFLICT', 'The account timezone is unavailable.', { reason: 'timezone-unknown' });
  const facts = await collection(domain, identity, 'calendarPlanAuthority');
  for (const [key, fact] of Object.entries(facts)) if (key !== fact?.id || !validateActivationFact(fact)) throw malformed('calendar activation');
  const activation = effectiveActivation(Object.values(facts));
  const storedHistory = await collection(domain, identity, 'dayBoundaryRevisions');
  for (const [key, value] of Object.entries(storedHistory)) if (key !== value?.id) throw malformed('day boundary');
  let history;
  try { history = normalizeBoundaryRevisionHistory(Object.keys(storedHistory).length
    ? Object.values(decodeWireMap(storedHistory)) : [legacyBoundaryRevision(timezone)]); }
  catch { throw malformed('day boundary'); }
  const today = localPlanDate(nowMs, timezone);
  let dayRecordsPromise;

  function resolveCurrent() {
    if (calendarAuthorityForDate(today, activation) === 'calendar') return { store: 'calendar', id: calendarPlanId(today), date: today };
    const ref = operationalDayContaining(nowMs, history);
    const authority = resolvePlanAuthority(ref, history);
    return authority.store === 'legacy'
      ? { store: 'legacy', id: authority.dateKey, date: authority.dateKey, ref }
      : { store: 'operational', id: authority.operationalDayId, date: ref.boundaryStartDate, ref };
  }

  function resolveExact(target) {
    if (!object(target) || Object.keys(target).sort().join(',') !== 'id,store' || typeof target.id !== 'string') throw new ApiError('INVALID_INPUT', 'An exact plan target is required.', { reason: 'plan-target' });
    if (target.store === 'calendar') {
      const date = parseCalendarPlanId(target.id);
      if (!date || calendarAuthorityForDate(date, activation) !== 'calendar') throw new ApiError('NOT_FOUND', 'That plan target is not authoritative.', { reason: 'plan-target' });
      return { store: 'calendar', id: target.id, date };
    }
    if (target.store === 'operational') {
      const ref = parseOperationalDayId(target.id);
      if (!ref) throw new ApiError('INVALID_INPUT', 'Invalid operational plan identity.', { reason: 'plan-target' });
      try {
        const interval = operationalDayInterval(ref, history);
        if (resolvePlanAuthority(ref, history).store !== 'operational' || operationalDayId(ref) !== target.id
            || !Number.isFinite(interval.startMs)) throw new Error('wrong authority');
      } catch { throw new ApiError('NOT_FOUND', 'That plan target is not authoritative.', { reason: 'plan-target' }); }
      return { store: 'operational', id: target.id, date: ref.boundaryStartDate, ref };
    }
    if (target.store === 'legacy' && validDate(target.id)) {
      return { store: 'legacy', id: target.id, date: target.id };
    }
    throw new ApiError('INVALID_INPUT', 'Unsupported plan target.', { reason: 'plan-target' });
  }

  function loadDayRecords() {
    if (dayRecordsPromise) return dayRecordsPromise;
    dayRecordsPromise = (async () => {
    const [allLegacy, allOperational, allCalendar,
      allLegacyFences, allOperationalFences, allCalendarFences] = await Promise.all([
      collection(domain, identity, 'plans'), collection(domain, identity, 'operationalPlans'),
      collection(domain, identity, 'calendarPlans'), collection(domain, identity, 'planFences'),
      collection(domain, identity, 'operationalPlanFences'), collection(domain, identity, 'calendarPlanFences'),
    ]);
    const stores = { legacy: allLegacy, operational: allOperational, calendar: allCalendar };
    const fences = { legacy: allLegacyFences, operational: allOperationalFences, calendar: allCalendarFences };
    const dayRecords = {};
    for (const [kind, stored, fenced] of [
      ['legacy', stores.legacy, fences.legacy], ['operational', stores.operational, fences.operational],
      ['calendar', stores.calendar, fences.calendar],
    ]) {
      for (const physicalKey of new Set([...Object.keys(stored), ...Object.keys(fenced)])) {
        let id = physicalKey;
        if (kind === 'operational') {
          try { id = Buffer.from(physicalKey, 'base64url').toString('utf8'); } catch { throw malformed('operational plan identity'); }
          if (!parseOperationalDayId(id) || physicalTargetKey(kind, id) !== physicalKey) throw malformed('operational plan identity');
        } else if (kind === 'calendar' ? !parseCalendarPlanId(id) : !validDate(id)) throw malformed('plan identity');
        if (stored[physicalKey] !== undefined && !object(stored[physicalKey])) throw malformed('plan record');
        dayRecords[id] = { items: rawPlanItems(stored[physicalKey], fenced[physicalKey], kind, id, physicalKey) };
      }
    }
    validateRelocations(dayRecords);
    if (collectRecoveryConflicts(dayRecords).length) throw malformed('plan recovery');
    const canonical = canonicalPlanItemRelocations(dayRecords);
    return { stores, fences, dayRecords, canonical };
    })();
    return dayRecordsPromise;
  }

  /** `recordOrder` (internal, TASK-067 partner refresh only) keeps items in record order instead of by itemId. */
  async function read(targetParameter, { recordOrder = false } = {}) {
    const target = targetParameter ? resolveExact(targetParameter) : resolveCurrent();
    const key = physicalTargetKey(target.store, target.id);
    if (!key) throw malformed('plan target');
    const { stores, fences: allFences, canonical } = await loadDayRecords();
    const records = stores[target.store];
    const fences = allFences[target.store];
    const record = records[key] ?? null;
    if (record !== null && !object(record)) throw malformed('plan record');
    const homeZone = target.store === 'calendar' ? record?.timezone || timezone : target.ref?.timezone || timezone;
    if (!validPlanTimezone(homeZone)) throw malformed('plan timezone');
    let interval;
    try { interval = target.store === 'operational'
      ? operationalDayInterval(target.ref, history) : calendarPlanInterval(target.date, homeZone); }
    catch { throw malformed('plan interval'); }
    const items = planItems(rawPlanItems(record, fences[key], target.store, target.id, key), canonical,
      target.id, target.store, key, target.date, target.ref, history, { recordOrder });
    return { target: { store: target.store, id: target.id, date: target.date, timezone: homeZone,
      startMs: interval.startMs, endMs: interval.endMs,
      boundaryTime: target.store === 'operational' ? activeBoundaryRevision(history, interval.startMs).boundaryTime : '00:00' },
      items, state: record === null && fences[key] === undefined ? 'absent' : 'present',
      revision: revision({ v: 1, store: target.store, targetKey: key, record, fences: fences[key] ?? null }) };
  }

  async function stale() {
    const { dayRecords, canonical, stores } = await loadDayRecords();
    const days = [];
    for (const [id, record] of Object.entries(dayRecords)) {
      let store, dateKey, homeZone, interval;
      if (parseCalendarPlanId(id)) {
        store = 'calendar'; dateKey = parseCalendarPlanId(id);
        homeZone = stores.calendar[id]?.timezone || timezone;
        if (!validPlanTimezone(homeZone)) throw malformed('plan timezone');
        interval = calendarPlanInterval(dateKey, homeZone);
        if (record.items.some(item => !validateCalendarPlanItem(dateKey, item).ok)) throw malformed('calendar plan item');
      } else if (parseOperationalDayId(id)) {
        store = 'operational';
        const ref = parseOperationalDayId(id);
        dateKey = ref.boundaryStartDate; homeZone = ref.timezone;
        try { interval = operationalDayInterval(ref, history); } catch { throw malformed('operational plan interval'); }
        if (record.items.some(item => !validateOperationalPlanItemRange(ref, item, history).ok)) throw malformed('operational plan item');
      } else {
        store = 'legacy'; dateKey = id; homeZone = timezone;
        interval = calendarPlanInterval(dateKey, homeZone);
      }
      const target = { id, store, dateKey, timezone: homeZone, ...interval,
        ...(store !== 'calendar' && activation ? { supersededAtMs: activation.activatedAtMs } : {}) };
      days.push({ target, record: { items: record.items.filter(item => item.deleted || planItemIsActiveInDay(item, id, canonical)) } });
    }
    const result = collectStaleUnfinished({ nowMs, days,
      dayRecords: Object.fromEntries(days.map(day => [day.target.id, day.record])),
      itemEndMs: (target, item) => {
        if (target.store !== 'calendar') return null;
        const instant = calendarItemInstants(target.dateKey, item);
        if (!instant.ok) throw malformed('calendar plan item');
        return instant.timed ? instant.endMs ?? instant.startMs : null;
      } });
    return { items: result.items.map(({ item, target }) => ({ id: `${target.id}:${item.id}`,
      itemId: item.id, planId: target.id, task: item.task, date: target.dateKey })),
    notes: result.unresolvable.length ? ['Some unfinished plans have unresolved day boundaries.'] : [] };
  }

  async function inactiveItem(targetParameter, itemId) {
    const target = resolveExact(targetParameter);
    const { dayRecords, canonical } = await loadDayRecords();
    const raw = dayRecords[target.id]?.items.find(item => item.id === itemId);
    if (!raw) return null;
    if (raw.deleted === true) return { state: 'tombstoned', itemId };
    const selected = canonical.get(itemId)?.relocationRevision;
    if (selected && selected.toDayId !== target.id) return { state: 'relocated', itemId, destinationTargetId: selected.toDayId };
    return { state: 'inactive', itemId };
  }

  /** TASK-036: the legacy day `dateKey` exactly as Plan Authority routes it — its interval while that date's plan is
   *  still the legacy record, null once a Personal Day boundary owns it (the interval ends early where a boundary
   *  revision began, in the anchor's own zone). Writes use this; reads keep resolveExact's projection unchanged. */
  function legacyDay(dateKey) {
    const anchor = history.find(entry => entry.effectiveFromInstant === null);
    if (!validDate(dateKey) || !anchor) return null;
    try {
      const ref = operationalDayContaining(calendarPlanInterval(dateKey, anchor.timezone).startMs, history);
      const authority = resolvePlanAuthority(ref, history);
      return authority.store === 'legacy' && authority.dateKey === dateKey ? operationalDayInterval(ref, history) : null;
    } catch { return null; }
  }

  /** TASK-076: the ONE plan target Plan Authority routes the plan day `dateKey` to — the calendar plan once that date is
   *  calendar-authoritative, otherwise the legacy record or the operational day that starts on that date (resolved at
   *  local noon, so any boundary up to 12:00 names its own date). Null when no plan day starts on that date. Read-only. */
  function dayTarget(dateKey) {
    if (!validDate(dateKey)) return null;
    if (calendarAuthorityForDate(dateKey, activation) === 'calendar') return { store: 'calendar', id: calendarPlanId(dateKey) };
    try {
      const noon = calendarPlanInterval(dateKey, timezone).startMs + 12 * 3_600_000;
      const ref = operationalDayContaining(noon, history);
      if (ref.boundaryStartDate !== dateKey) return null;
      const authority = resolvePlanAuthority(ref, history);
      return authority.store === 'legacy' ? { store: 'legacy', id: authority.dateKey } : { store: 'operational', id: authority.operationalDayId };
    } catch { return null; }
  }

  /** TASK-105: the plan target whose day contains local noon of `dateKey`, exactly as the app's
   *  PlanAuthority.dayForCalendarDate() answers it. Unlike dayTarget() it also names a personal day that starts in the
   *  evening before. Null when it cannot be resolved. Read-only. */
  function dayAtNoon(dateKey) {
    if (!validDate(dateKey)) return null;
    if (calendarAuthorityForDate(dateKey, activation) === 'calendar') return { store: 'calendar', id: calendarPlanId(dateKey) };
    try {
      const noon = resolveLocalWallClock(dateKey, '12:00', timezone);
      if (noon.kind !== 'unique') return null;
      const authority = resolvePlanAuthority(operationalDayContaining(noon.instantMs, history), history);
      return authority.store === 'legacy' ? { store: 'legacy', id: authority.dateKey } : { store: 'operational', id: authority.operationalDayId };
    } catch { return null; }
  }

  /** TASK-076: EVERY stored item of one exact target — active ('present'), deleted or moved away ('tombstoned'), or
   *  superseded by a relocation elsewhere ('relocated') — exactly as stored (record items with fences folded in), for
   *  the execution review's plan snapshots. Read-only; validated by the same day-record load as `read`. */
  async function itemsWithState(targetParameter) {
    const target = resolveExact(targetParameter);
    const { dayRecords, canonical } = await loadDayRecords();
    return (dayRecords[target.id]?.items || []).map(item => ({ item,
      state: item.deleted === true ? 'tombstoned' : planItemIsActiveInDay(item, target.id, canonical) ? 'present' : 'relocated' }));
  }

  /** TASK-088: every ACTIVE plan item linked to one learning session (`activity: 'learn'` + `learningSessionId`), wherever it is
   *  now: a moved or carried item keeps its link, so the link is followed by content, not by a stored location. Read-only. */
  async function itemsLinkedToSession(sessionId) {
    const { dayRecords, canonical } = await loadDayRecords();
    const linked = [];
    for (const [id, record] of Object.entries(dayRecords)) {
      const store = parseCalendarPlanId(id) ? 'calendar' : parseOperationalDayId(id) ? 'operational' : 'legacy';
      const date = parseCalendarPlanId(id) || parseOperationalDayId(id)?.boundaryStartDate || id;
      for (const item of record.items) {
        if (planItemActivityFields(item).learningSessionId !== sessionId || !planItemIsActiveInDay(item, id, canonical)) continue;
        linked.push({ target: { store, id, date }, item, revision: itemRevision(store, physicalTargetKey(store, id), item) });
      }
    }
    return linked.sort((a, b) => compare(b.target.date, a.target.date) || compare(a.item.id, b.item.id));
  }

  // TASK-036: once any activation fact exists every legacy day is ended (DECISIONS #29); a legacy write is then refused.
  return { today, timezone, calendarActivated: activation !== null, legacyDay, read, stale, inactiveItem, dayTarget, dayAtNoon, itemsWithState, itemsLinkedToSession };
}
