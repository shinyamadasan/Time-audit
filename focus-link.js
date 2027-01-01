/* TASK-151 - a link that opens ChronaSense and starts one planned task in Focus (DECISIONS #98).
   Format: <app address>#start=<plan day id>/<item id>, each part written with encodeURIComponent(). Only ids, never a title, a name or a token.
   What follows "#" is not sent to any server. It is taken out of the address at once, so that Back, Forward or a copied address cannot bring it back.
   Anyone can write such a link, so it can do no more than one press on My Day: start an open task of today's own plan. It never ends
   something that runs without asking, and never works inside another page's frame or in a tab nobody looks at. */
/* global accountingIdentity, accountingOnline, accountingHasPending, planStoresLoaded, currentPlanTarget, planItemsFor, planRawItemsFor, BroadcastChannel,
  getActiveTimerOwnerSnapshot, shownTimer, isFocusSessionRunning, activeFocusPlanItemId, getFocusTaskLabel, enterFocusMode, confirmExitFocus,
  pendingFocusPlanItemId, pendingFocusLearningPlan, pendingFocusContext, showActionToast, timeAckBlocks, accountLocalKey, showView, history, performance, sessionStorage */
(function () {
  const PREFIX = '#start=', USED = 'ta3-focus-links-used', KEEP = 200, TAB = 'ta3-focus-link-waiting';
  const LOOK_MS = 250, LOAD_MS = 30000, ARRIVE_MS = 5000, TABS_MS = 250, LINK_MS = 15 * 60000;
  const LATE = 'Your plan did not load in time. Nothing was started. Press the link again when you are online.';
  const NOT_IN_PLAN = 'This task is not in your plan for today. Nothing was started.', done = item => `“${item.task}” is already done. Nothing was started.`;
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
  /** The waiting link of this tab, for a reload before it could start (a new version of the app reloads by itself). */
  const waiting = {
    keep(link) { try { sessionStorage.setItem(TAB, JSON.stringify({ day: link.day, item: link.item, at: link.at })); } catch { /* then only until a reload */ } },
    take() { try { const link = JSON.parse(sessionStorage.getItem(TAB)); sessionStorage.removeItem(TAB); return link; } catch { return null; } },
  };
  function finish(message) {
    if (pending?.told) document.getElementById('toast')?.classList.remove('show');
    pending = null; clearTimeout(timer); waiting.take();
    if (message) showActionToast(message);
  }

  // ── Used links, for each account on this device ──
  const unstored = new Set(); // used in this page while the device was too full to keep that
  const nameOf = link => `${link.day}/${link.item}`;
  function used(key) {
    try { const list = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(list) ? list : []; } catch { return []; }
  }
  const wasUsed = (key, link) => used(key).includes(nameOf(link)) || unstored.has(`${key} ${nameOf(link)}`);
  function keepUsed(key, link) {
    try { localStorage.setItem(key, JSON.stringify([...used(key).filter(name => name !== nameOf(link)), nameOf(link)].slice(-KEEP))); return true; } catch { return false; }
  }
  /** Room often comes back once the start is saved. Until then this page remembers it. */
  function keepLater(key, link, tries = 40) {
    unstored.add(`${key} ${nameOf(link)}`);
    if (!keepUsed(key, link) && tries) setTimeout(keepLater, 3000, key, link, tries - 1);
  }

  // ── When to look ──
  const shows = id => (document.getElementById(id)?.getClientRects().length || 0) > 0;
  const openOverlay = id => !!document.getElementById(id)?.classList.contains('open');
  /** Nobody looks at this tab, or the person has something else to answer first: that time does not count as loading. */
  const held = () => document.readyState !== 'complete' || document.hidden || !accountingIdentity() || ['signin-overlay', 'recovery-overlay'].some(shows) || openOverlay('ob-overlay');
  /** The plan and the running session are what the server says now, not what this device remembers. */
  const loaded = () => accountingOnline() && planStoresLoaded() && window._accountingSourcesSeen?.size === 4 && !accountingHasPending();
  /** A full device could not keep what the server sent, so it cannot tell whether the task is still open. */
  const unkept = () => [globalThis.PersonalDayBoundarySync, globalThis.CalendarPlanSync].some(source => source?.historyKept?.() === false);
  /** Counted from the press, also while the page itself is slow or is loaded again. */
  const late = link => Date.now() - link.at > LINK_MS;

  function look() {
    clearTimeout(timer);
    if (!pending || busy) return;
    const now = Date.now();
    if (late(pending)) { finish('This start link waited too long. Nothing was started. Press it again.'); return; }
    if (held()) pending.since = null;
    else {
      pending.since ??= now;
      if (loaded()) { act(pending); return; }
      if (unkept()) { finish('This device is full, so your plan could not be checked. Start the task on My Day.'); return; }
      if (now - pending.since > LOAD_MS) {
        finish();
        if (!accountingOnline() || !timeAckBlocks('Starting Focus')) showActionToast(LATE); // timeAckBlocks() says itself what is in the way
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
  /** What can still be on its way from the server gets a few seconds from the moment it is missed; the task and its session each their own. */
  const arriving = (link, what) => Date.now() - (link.missing[what] ??= Date.now()) < ARRIVE_MS;

  /** What was typed in a Focus screen of this tab that is open and not started. */
  const draft = () => (openOverlay('focus-overlay') && !isFocusSessionRunning() ? document.getElementById('focus-task-input')?.value.trim() || '' : '');
  /** The same of the other open tabs: every tab shows a Focus that starts, and would lose its own. */
  const tabs = typeof BroadcastChannel === 'function' ? new BroadcastChannel('ta3-focus-link') : null;
  let answers = null;
  tabs?.addEventListener('message', ({ data }) => {
    if (data?.ask) { const account = accountingIdentity()?.owner, typed = draft(); if (typed && account === data.ask) tabs.postMessage({ typed }); }
    else if (typeof data?.typed === 'string') answers?.push(data.typed);
  });
  async function draftElsewhere() {
    if (!tabs) return '';
    answers = [];
    tabs.postMessage({ ask: accountingIdentity()?.owner });
    await new Promise(heard => setTimeout(heard, TABS_MS));
    const [typed = ''] = answers; answers = null;
    return typed;
  }

  /** What the person would lose or end by this start, in sentences. `elsewhere`: a draft in another tab. */
  function costs(item, elsewhere) {
    const now = shownTimer(), list = [];
    if (now.pause) list.push('Your break is running. It will end.');
    else if (now.away) list.push('Away is running. It will end.');
    else if (now.running) list.push(`“${now.task}” is running. It will be stopped and saved.`);
    // A Focus screen that was filled in and not started: by hand, or by a start that was refused.
    const typed = draft();
    if (typed && (typed !== item.task || pendingFocusLearningPlan || pendingFocusContext || pendingFocusPlanItemId && pendingFocusPlanItemId !== item.id)) {
      list.push(`“${typed}” is waiting in Focus, not started. It will be replaced.`);
    }
    if (elsewhere) list.push(`“${elsewhere}” is waiting in Focus in another tab, not started. It will be replaced.`);
    const place = globalThis.LearningUI?.placeLost(item) ?? null;
    if (place !== null) list.push(`Your place in ${place ? `“${place}”` : 'another learning task'} is kept on this device only. It will be lost.`);
    return list;
  }
  /** What the link would do now: { refuse }, { show } when its own Focus runs already, { wait }, or { item, ask }. */
  function judge(link, key, elsewhereTyped) {
    const target = currentPlanTarget();
    if (!target) return { wait: true };
    const item = target.id === link.day ? planItemsFor(target).find(candidate => candidate.id === link.item) : null;
    if (!item) {
      const gone = target.id !== link.day || planRawItemsFor(target).some(candidate => candidate.id === link.item);
      return !gone && arriving(link, 'item') ? { wait: true } : { refuse: NOT_IN_PLAN };
    }
    const elsewhere = getActiveTimerOwnerSnapshot();
    if (elsewhere) return { refuse: `“${elsewhere.task}” is running on ${elsewhere.ownerName}. Take over or stop it here, then press the link again.`, myDay: true };
    if (isFocusSessionRunning()) {
      return activeFocusPlanItemId === link.item ? { show: true }
        : { refuse: `Focus is already running: “${getFocusTaskLabel()}”. End it first, then press the link again.` };
    }
    if (item.done) return { refuse: done(item) };
    // Its prepared session gives the length, so that must be here too. When it does not come, ordinary Focus starts, as on My Day.
    if (globalThis.LearningUI?.sessionMissing(item) && arriving(link, 'session')) return { wait: true };
    if (['pomo-work-min', 'pomo-break-min'].some(id => parseInt(document.getElementById(id)?.value, 10) < 0)) {
      return { refuse: 'The work or break length in Focus is below zero. Correct it there, then press the link again.' };
    }
    const list = costs(item, elsewhereTyped);
    return { item, ask: list.length ? `${list.join(' ')} Start Focus on “${item.task}”?`
      : wasUsed(key, link) ? `This link was used before. Start Focus on “${item.task}” again?` : null };
  }
  async function start(link) {
    if (pending !== link || late(link) || held() || !loaded()) return; // changed in the meantime: look again
    const key = accountLocalKey(USED);
    let next = judge(link, key, '');
    if (next.item) {
      const typed = await draftElsewhere();
      if (pending !== link || held() || !loaded()) return;
      next = judge(link, key, typed);
    }
    if (next.wait) return;
    if (next.refuse) { if (next.myDay) showView('today'); finish(next.refuse); return; }
    if (next.show) { finish(); await enterFocusMode(); return; }
    // Kept before the start: if the page closes in between, the next press asks instead of starting a second time.
    const before = localStorage.getItem(key), kept = keepUsed(key, link);
    const asBefore = () => { try { if (before === null) localStorage.removeItem(key); else localStorage.setItem(key, before); } catch { /* it stays noted: the next press asks */ } };
    const ask = next.ask || (kept ? null : `This device is full and cannot note that this link was used. Start Focus on “${next.item.task}”?`);
    if (ask && ask !== link.agreed) {
      asBefore();
      waiting.take(); // a reload while the question is open drops the link instead of asking twice
      if (!window.confirm(ask)) { finish(); return; }
      // The question was open for as long as the person liked, so everything is looked at again. Another question is asked only if the answer no longer fits.
      Object.assign(link, { agreed: ask, at: Date.now(), since: null });
      return;
    }
    finish();
    document.getElementById('toast')?.classList.remove('show');
    // Leaves a Focus screen that is open and not started the ordinary way: what it held, also a borrowed length, goes with it.
    if (openOverlay('focus-overlay') && !await confirmExitFocus()) { asBefore(); return; }
    /** Asked again right before the change is kept, also after the app's own question about a long timer. */
    const facts = item => JSON.stringify([item.task, item.activity, item.learningSessionId, !!globalThis.LearningUI?.sessionMissing(item)]), agreed = facts(next.item);
    const still = () => {
      const target = accountLocalKey(USED) === key ? currentPlanTarget() : null;
      const now = target?.id === link.day ? planItemsFor(target).find(candidate => candidate.id === link.item) : null;
      if (now && !now.done && facts(now) === agreed) return true;
      showActionToast(!now ? NOT_IN_PLAN : now.done ? done(now) : 'The task was changed in the meantime. Nothing was started. Press the link again.');
      return false;
    };
    const options = { fromCard: true, still }; // a session that runs is kept in full, and only ends if Focus can follow it
    const began = await (globalThis.LearningUI?.startFocus(next.item, options)
      || enterFocusMode({ ...options, task: next.item.task, planItemId: next.item.id, autoStart: true }));
    // Refused, and the app said why: the link is as it was before. A start that is kept and not confirmed yet can still run, so it counts as used.
    if (!began && !accountingHasPending()) asBefore();
    else if (!kept) keepLater(key, link);
  }

  /** Back, or another address, before the start: the person has left the link. */
  function left() {
    if (pending && read(location.hash) === undefined) finish();
  }
  function open(event) {
    let link = read(location.hash);
    if (link === undefined && event) { left(); return; }
    if (window.top !== window) return; // inside another page's frame: nothing
    // Without a clock of its own the page counts from its first byte, also when this file came late.
    let at = event ? Date.now() : Date.now() - performance.now();
    if (link !== undefined) history.replaceState(history.state, '', location.pathname + location.search);
    else {
      const kept = waiting.take();
      if (!kept || performance.getEntriesByType('navigation')[0]?.type !== 'reload') return;
      link = kept; at = kept.at;
    }
    if (!link) { finish('This start link is not complete. Nothing was started.'); return; }
    clearTimeout(timer);
    pending = { day: link.day, item: link.item, at, since: null, told: false, agreed: null, missing: {} };
    waiting.keep(pending);
    look();
  }
  window.addEventListener('hashchange', open);
  window.addEventListener('popstate', left);
  window.addEventListener('load', look);
  document.addEventListener('visibilitychange', look);
  open();
})();
