/* TASK-151 - a link that opens ChronaSense and starts one planned task in Focus (DECISIONS #98).
   Format: <app address>#start=<plan day id>/<item id>, each part written with encodeURIComponent(). Only ids, never a title, a name or a token.
   What follows "#" is not sent to any server. It is removed from the address once the link is used or refused.
   Anyone can write such a link, so it can do no more than one press on My Day: start an open task of today's own plan. It never ends
   something that runs without asking, and never works inside another page's frame or in a tab nobody looks at. */
/* global accountingIdentity, accountingOnline, accountingHasPending, planStoresLoaded, currentPlanTarget, planItemsFor, planRawItemsFor,
  getActiveTimerOwnerSnapshot, shownTimer, isFocusSessionRunning, activeFocusPlanItemId, getFocusTaskLabel, enterFocusMode, showActionToast,
  timeAckBlocks, accountLocalKey, showView, history */
(function () {
  const PREFIX = '#start=', USED = 'ta3-focus-links-used', KEEP = 200;
  const LOOK_MS = 250, LOAD_MS = 30000, ARRIVE_MS = 5000, LINK_MS = 15 * 60000;
  const LATE = 'Your plan did not load in time. Nothing was started. Press the link again when you are online.';
  let pending = null, timer = null, busy = false; // `pending`: { day, item, at, since, told, agreed, missing }

  /** { day, item } of a start link, null for a broken one, undefined for any other address. */
  function read(hash) {
    if (!hash.startsWith(PREFIX)) return undefined;
    const parts = hash.slice(PREFIX.length).split('/');
    try {
      const [day, item] = parts.map(decodeURIComponent);
      // Both are only compared with the ids of today's plan, and never shown or used as a place to read or write.
      return parts.length === 2 && day && item && day.length <= 200 && item.length <= 200 ? { day, item } : null;
    } catch { return null; }
  }
  /** The address loses the instruction, without a new step for Back. */
  function clean() {
    if (location.hash.startsWith(PREFIX)) history.replaceState(history.state, '', location.pathname + location.search);
  }
  function finish(message) {
    pending = null; clearTimeout(timer); clean();
    if (message) showActionToast(message);
  }

  // ── Used links, for each account on this device ──
  function used() {
    try { const list = JSON.parse(localStorage.getItem(accountLocalKey(USED)) || '[]'); return Array.isArray(list) ? list : []; } catch { return []; }
  }
  const nameOf = link => `${link.day}/${link.item}`;
  function keepUsed(link, on) {
    const list = used().filter(name => name !== nameOf(link));
    if (on) list.push(nameOf(link));
    try { localStorage.setItem(accountLocalKey(USED), JSON.stringify(list.slice(-KEEP))); return true; } catch { return false; }
  }

  // ── When to look ──
  const shows = id => (document.getElementById(id)?.getClientRects().length || 0) > 0;
  /** Nobody looks at this tab, or the person has something else to answer first: that time does not count as loading. */
  const held = () => document.hidden || !accountingIdentity() || ['signin-overlay', 'recovery-overlay'].some(shows)
    || !!document.getElementById('ob-overlay')?.classList.contains('open');
  /** The plan and the running session are what the server says now, not what this device remembers. */
  const loaded = () => accountingOnline() && planStoresLoaded() && window._accountingSourcesSeen?.size === 4 && !accountingHasPending();
  /** A full device could not keep what the server sent, so it cannot tell whether the task is still open. */
  const unkept = () => [globalThis.PersonalDayBoundarySync, globalThis.CalendarPlanSync].some(source => source?.historyKept?.() === false);
  /** Counted from the moment the page read the link, also while the page itself is slow. */
  const late = link => Date.now() - link.at > LINK_MS;

  function look() {
    clearTimeout(timer);
    if (!pending || busy) return;
    const now = Date.now();
    if (late(pending)) { finish('This start link waited too long. Nothing was started. Press it again.'); return; }
    if (document.readyState !== 'complete' || held()) pending.since = null;
    else {
      pending.since ??= now;
      if (loaded()) { act(pending); return; }
      if (unkept()) { finish('This device is full, so your plan could not be checked. Start the task on My Day.'); return; }
      if (now - pending.since > LOAD_MS) {
        const blocked = accountingOnline() && timeAckBlocks('Starting Focus'); // it says what is in the way
        finish(blocked ? null : LATE);
        return;
      }
      if (!pending.told && now - pending.since > 1000) { pending.told = true; showActionToast('Opening your task in Focus…', [], null, LOAD_MS); }
    }
    timer = setTimeout(look, LOOK_MS);
  }

  /** One tab at a time, so that the same link pressed twice at once starts once. */
  async function act(link) {
    busy = true;
    try {
      // Busy in another tab: look again a moment later, so that the time limit goes on counting.
      if (navigator.locks) await navigator.locks.request('ta3-focus-link', { ifAvailable: true }, lock => lock && start(link));
      else await start(link);
    } catch (error) {
      console.warn('Start link failed', error);
      if (pending === link) finish('Focus could not start. Start the task on My Day.');
    } finally { busy = false; }
    clearTimeout(timer);
    if (pending) timer = setTimeout(look, LOOK_MS);
  }
  /** Something that can still be on its way from the server gets a few seconds from the moment it is missed. */
  const arriving = link => Date.now() - (link.missing ??= Date.now()) < ARRIVE_MS;
  /** A task name that was typed in an idle Focus screen and not started. */
  function draft() {
    return document.getElementById('focus-overlay')?.classList.contains('open') ? document.getElementById('focus-task-input')?.value.trim() || '' : '';
  }

  /** What the link would do now: { refuse }, { show } when its own Focus runs already, { wait }, or { item, ask }. */
  function judge(link) {
    const target = currentPlanTarget();
    if (!target) return { wait: true };
    const item = target.id === link.day ? planItemsFor(target).find(candidate => candidate.id === link.item) : null;
    if (!item) {
      // A task added a moment ago can still be on its way.
      const gone = target.id !== link.day || planRawItemsFor(target).some(candidate => candidate.id === link.item);
      return !gone && arriving(link) ? { wait: true } : { refuse: 'This task is not in your plan for today. Nothing was started.' };
    }
    const elsewhere = getActiveTimerOwnerSnapshot();
    if (elsewhere) return { refuse: `“${elsewhere.task}” is running on ${elsewhere.ownerName}. Take over or stop it here, then press the link again.`, myDay: true };
    if (isFocusSessionRunning()) {
      return activeFocusPlanItemId === link.item ? { show: true }
        : { refuse: `Focus is already running: “${getFocusTaskLabel()}”. End it first, then press the link again.` };
    }
    if (item.done) return { refuse: `“${item.task}” is already done. Nothing was started.` };
    // Its prepared session gives the length, so that must be here too. When it does not come, ordinary Focus starts, as on My Day.
    if (globalThis.LearningUI?.sessionMissing(item) && arriving(link)) return { wait: true };
    if (['pomo-work-min', 'pomo-break-min'].some(id => parseInt(document.getElementById(id)?.value, 10) < 0)) {
      return { refuse: 'The work or break length in Focus is below zero. Correct it there, then press the link again.' };
    }
    const now = shownTimer(), typed = draft();
    const ask = now.pause ? `Your break is running. End it and start Focus on “${item.task}”?`
      : now.away ? `Away is running. End it and start Focus on “${item.task}”?`
      : now.running ? `“${now.task}” is running. Stop and save it, and start Focus on “${item.task}”?`
      : typed && typed !== item.task ? `“${typed}” is typed in Focus and not started. Replace it, and start Focus on “${item.task}”?`
      : used().includes(nameOf(link)) ? `This link was used before. Start Focus on “${item.task}” again?` : null;
    return { item, ask };
  }
  async function start(link) {
    if (pending !== link || late(link) || held() || !loaded()) return; // changed in the meantime: look again
    const next = judge(link);
    if (next.wait) return;
    if (next.refuse) { if (next.myDay) showView('today'); finish(next.refuse); return; }
    if (next.show) { finish(); await enterFocusMode(); return; }
    // Kept before the start: if the page closes in between, the next press asks instead of starting a second time.
    const before = used().includes(nameOf(link)), kept = keepUsed(link, true);
    const ask = next.ask || (kept ? null : `This device is full and cannot note that this link was used. Start Focus on “${next.item.task}”?`);
    if (ask && ask !== link.agreed) {
      keepUsed(link, before);
      clean(); // a reload while the question is open drops the link instead of asking twice
      if (!window.confirm(ask)) { finish(); return; }
      // The question was open for as long as the person liked, so everything is looked at again. Another question is asked only if the answer no longer fits.
      Object.assign(link, { agreed: ask, at: Date.now(), since: null });
      return;
    }
    finish();
    document.getElementById('toast')?.classList.remove('show');
    const options = { fromCard: true }; // a session that runs is kept in full, and only ends if Focus can follow it
    const began = await (globalThis.LearningUI?.startFocus(next.item, options)
      || enterFocusMode({ ...options, task: next.item.task, planItemId: next.item.id, autoStart: true }));
    if (!began) keepUsed(link, before); // refused, and the app said why: the link is as it was before
  }

  /** Back, or another address, before the start: the person has left the link. */
  function left() {
    if (!pending || read(location.hash) !== undefined) return;
    if (pending.told) document.getElementById('toast')?.classList.remove('show');
    pending = null; clearTimeout(timer);
  }
  function open() {
    const link = read(location.hash);
    if (link === undefined) { left(); return; }
    if (window.top !== window) return; // inside another page's frame: nothing
    if (!link) { finish('This start link is not complete. Nothing was started.'); return; }
    clearTimeout(timer);
    pending = { ...link, at: Date.now(), since: null, told: false, agreed: null, missing: null };
    look();
  }
  window.addEventListener('hashchange', open);
  window.addEventListener('popstate', left);
  window.addEventListener('load', look);
  document.addEventListener('visibilitychange', look);
  open();
})();
