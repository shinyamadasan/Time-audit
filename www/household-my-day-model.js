// Household My Day V1 — pure state model for the partner and food columns.
// Inputs are the ALREADY-AUTHORIZED reads: the partner's validated `/shared` projection
// (ChronaSense RTDB, reciprocal-partner rules) and the viewer's own Meal Prep user
// document (Meal Prep Firestore, owner-only rules). Nothing here fetches or writes.
// Every non-ready state carries no data, so unavailable data is never shown as empty
// or current.
(() => {
  const object = v => v && typeof v === 'object' && !Array.isArray(v);
  const text = (v, max = 200) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
  function validDate(v) {
    return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
      && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
  }
  function dateIn(nowMs, timezone) {
    return new Intl.DateTimeFormat('en-CA', {timeZone: timezone, year:'numeric', month:'2-digit', day:'2-digit'}).format(nowMs);
  }
  const fail = state => ({state});

  /**
   * Partner column. `readState` is the storage.js listener state for the CURRENT link
   * ('loading' | 'received' | 'denied'); `summary`/`view` are the validated
   * SharedAccountabilityModel / PartnerViewModel results from that same node.
   * TASK-067: `update` is the validated PartnerPlanUpdateModel result from the same node's
   * `planUpdate` (a plan-only refresh the Action API writes after a plan change made outside
   * the app). It is used only when it describes the publisher's current day AND was computed
   * after the app publish beside it, carries the full daily list (a priorities-only publisher has
   * none), and its own stamp is sane (isPlanUpdateCurrent: finite, at most 5 min ahead). Its rows
   * say "Done" or "Planned", never a time or progress.
   * TASK-104: from the publisher's midnight until their noon, the immediately previous day's plan is returned as its
   * own state, `previous` ({dateKey, today, items}), never as `ready`: a reader of the current day cannot mistake it.
   * It is derived from the same two records on every read; nothing is stored.
   * TASK-105: a new day replaces it only once it has a task. While the new day is empty, its publisher sends the previous
   * day's list beside it (`previousDay`); the source that decides today also decides that list, so an older one never returns.
   */
  function partner({linked, readState, summary, view, update, nowMs}) {
    if (!linked) return fail('not-linked');
    if (!readState || readState === 'loading') return fail('loading');
    if (readState === 'denied') return fail('unavailable');
    const planned = fromPlanUpdate(update, summary, nowMs);
    if (planned && planned.dateKey === planned.today) {
      // An app publish beside it that does not share the list keeps nothing (fails closed, as for TASK-104).
      const quiet = (object(view) || object(summary)) && view?.today?.dailyTasksShared !== true; // not shared: no view at all (TASK-160)
      const kept = planned.items.length || quiet ? null : previousDayOf(planned, planned.previousDay, nowMs);
      if (kept) return kept;
      return {state:'ready', source:planned.source, name:planned.name, updatedAt:planned.updatedAt, items:planRows(planned.items)};
    }
    if (!object(summary) || !object(summary.publisher) || !object(summary.today)) return planned ? notCurrent(planned, nowMs) : fail('not-published');
    // TASK-124: a day that is not shared comes without `today` in the view (PartnerViewModel); its date is in the summary.
    const shares = object(view) && object(view.today) && view.today.dailyTasksShared === true;
    const tz = summary.publisher.timezone;
    let today;
    try { today = dateIn(nowMs, tz); } catch { return fail('error'); }
    if (!Number.isFinite(summary.publisher.updatedAt) || summary.publisher.updatedAt > nowMs + 5 * 60000) return fail('error');
    const name = text(summary.publisher.displayName, 80) ? summary.publisher.displayName : null;
    // An app publish that does not share the day keeps nothing, not even a plan update beside it (fails closed).
    if (!shares) return summary.today.dateKey === today ? {state:'not-shared', name} : {state:'stale', name, updatedAt:summary.publisher.updatedAt};
    if (view.today.dateKey !== today) {
      // `planned` was computed after this app publish, so it is the newer of the two unless it names an earlier day.
      return notCurrent(planned && planned.dateKey >= view.today.dateKey ? planned
        : {dateKey:view.today.dateKey, today, timezone:tz, name, updatedAt:summary.publisher.updatedAt, items:view.today.dailyTasks}, nowMs);
    }
    const items = Array.isArray(view.today.dailyTasks) ? view.today.dailyTasks : [];
    if (!validItems(items)) return fail('error');
    const kept = items.length ? null
      : previousDayOf({today, timezone:tz, name, updatedAt:summary.publisher.updatedAt}, view.previousDay, nowMs);
    if (kept) return kept;
    return {state:'ready', name, updatedAt:summary.publisher.updatedAt,
      items:items.map(item => ({id:item.id, title:item.title, done:item.done, when:item.when || '', status:item.statusLabel || (item.done ? 'Done' : 'Not started')}))};
  }

  /**
   * TASK-107: the partner's planning numbers, from the same authorized node and only beside a shared daily list. They may be
   * from an earlier day (`old`), because only the partner's own app sends them, and only once it has all plans: the task list
   * beside them can be newer. So their own time counts, not the publisher's. `none`: shared, but no usable numbers.
   */
  function partnerNumbers({linked, readState, summary, view, nowMs}) {
    if (!linked) return fail('not-linked');
    if (!readState || readState === 'loading') return fail('loading');
    if (readState === 'denied') return fail('unavailable');
    if (!object(summary) || !object(summary.publisher)) return fail('not-published');
    const {timezone, displayName} = summary.publisher, sane = ms => Number.isFinite(ms) && ms <= nowMs + 5 * 60000;
    let today;
    try { today = dateIn(nowMs, timezone); } catch { return fail('error'); }
    if (!sane(summary.publisher.updatedAt)) return fail('error');
    const name = text(displayName, 80) ? displayName : null;
    if (!object(view) || view.today?.dailyTasksShared !== true) return {state:'not-shared', name};
    if (!object(view.planning)) return {state:'none', name};
    const {updatedAt} = view.planning;
    if (!sane(updatedAt)) return fail('error');
    return {state:'ready', name, updatedAt, old:dateIn(updatedAt, timezone) !== today, planning:view.planning};
  }

  function validItems(items) {
    const ids = new Set();
    for (const item of items) {
      if (!object(item) || !text(item.id) || ids.has(item.id) || !text(item.title) || typeof item.done !== 'boolean') return false;
      ids.add(item.id);
    }
    return true;
  }
  /** Rows of a plan whose progress is not known: Done or Planned only. */
  const planRows = items => items.map(item => ({id:item.id, title:item.title, done:item.done, when:item.when || '', status:item.done ? 'Done' : 'Planned'}));

  const dayBefore = dateKey => new Date(Date.parse(dateKey) - 86400000).toISOString().slice(0, 10); // calendar arithmetic: no zone, no DST
  const hourIn = (nowMs, timezone) => Number(new Intl.DateTimeFormat('en-GB', {timeZone: timezone, hour:'2-digit', hourCycle:'h23'}).format(nowMs));

  /** TASK-104: the newest plan is not for the publisher's current day. Yesterday's is kept until their noon; any other is stale. */
  function notCurrent({dateKey, today, timezone, source, name, updatedAt, items}, nowMs) {
    if (dateKey !== dayBefore(today) || hourIn(nowMs, timezone) >= 12) return {state:'stale', name, updatedAt};
    const list = Array.isArray(items) ? items : [];
    if (!validItems(list)) return fail('error');
    return {state:'previous', ...(source ? {source} : {}), dateKey, today, name, updatedAt, items:planRows(list)};
  }

  /** TASK-105: beside an EMPTY current day, the previous day's plan its publisher sent, while it is still kept; else null. */
  function previousDayOf(plan, previousDay, nowMs) {
    if (!object(previousDay) || !Array.isArray(previousDay.tasks) || !previousDay.tasks.length) return null;
    const kept = notCurrent({...plan, dateKey:previousDay.dateKey, items:previousDay.tasks}, nowMs);
    return kept.state === 'previous' ? kept : null;
  }

  /** The plan update, when it is usable beside this app publish, with the day it describes and the publisher's today. */
  function fromPlanUpdate(update, summary, nowMs) {
    const PU = globalThis.PartnerPlanUpdateModel;
    if (!object(update) || !PU || update.dailyTasksShared !== true) return null;
    const summaryUpdatedAt = object(summary) && object(summary.publisher) && Number.isFinite(summary.publisher.updatedAt)
      ? summary.publisher.updatedAt : null;
    let today;
    try { today = dateIn(nowMs, update.timezone); } catch { return null; }
    // The one gate (bound to this app publish, sane stamp) with the day question taken out: the caller compares the days.
    if (!PU.isPlanUpdateCurrent({...update, dateKey: today}, {summaryUpdatedAt, nowMs})) return null;
    const items = Array.isArray(update.tasks) ? update.tasks : [];
    if (!validItems(items)) return null;
    const name = summaryUpdatedAt !== null && text(summary.publisher.displayName, 80) ? summary.publisher.displayName : null;
    return {source:'plan-update', dateKey:update.dateKey, today, timezone:update.timezone, name, updatedAt:update.updatedAt, items,
      previousDay:update.previousDay};
  }

  function quantityLabel(p) {
    const q = typeof p.quantity === 'number' ? (Number.isInteger(p.quantity) ? String(p.quantity) : String(+p.quantity.toFixed(2))) : '';
    const unit = typeof p.unit === 'string' ? p.unit.trim().slice(0, 20) : '';
    return q ? (unit ? `${q} ${unit}` : q) : 'Quantity unknown';
  }

  /**
   * Food column from the viewer's own Meal Prep `users/{uid}` document.
   * `source` = {state, doc, exists, fromCache, today}. `today` is the viewer's local
   * calendar date (the food is at home, on this device's day).
   */
  function food(source) {
    if (!object(source)) return fail('error');
    if (source.state !== 'ready') return fail(source.state || 'error');
    if (!validDate(source.today)) return fail('error');
    if (source.fromCache) return fail('stale');
    if (!source.exists) return fail('no-account-data');
    const doc = source.doc;
    if (!object(doc)) return fail('error');
    const cooked = doc.cookedMeals == null ? [] : doc.cookedMeals;
    const pantry = doc.pantry == null ? [] : doc.pantry;
    if (!Array.isArray(cooked) || !Array.isArray(pantry) || cooked.length > 1000 || pantry.length > 2000) return fail('error');
    for (const meal of cooked) {
      if (!object(meal) || (meal.storage != null && !['fridge','freezer'].includes(meal.storage))
        || (meal.cookedDate != null && meal.cookedDate !== '' && !validDate(meal.cookedDate))
        || ['fridgeLife','freezerLife'].some(k => meal[k] != null && (!Number.isFinite(meal[k]) || meal[k] < 0))) return fail('error');
    }
    if (pantry.some(p => !object(p))) return fail('error');
    const ingredients = pantry
      .filter(p => text(p.name) && !(typeof p.quantity === 'number' && p.quantity <= 0))
      .map(p => ({name:p.name, quantity:quantityLabel(p)}))
      .sort((a, b) => a.name.localeCompare(b.name));
    const stamp = [doc.lastSaved, doc.lastUpdated, doc.updatedAt].map(v => typeof v === 'number' ? v : Date.parse(v)).find(Number.isFinite);
    return {state:'ready', updatedAt:stamp ?? null,
      meals:globalThis.MealReadyFood.project(cooked, source.today), ingredients};
  }

  globalThis.HouseholdMyDayModel = Object.freeze({partner, partnerNumbers, food, dateIn});
})();
