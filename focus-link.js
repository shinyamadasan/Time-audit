/* TASK-151 - a link that opens ChronaSense and starts one planned task in Focus, after one press on Start (DECISIONS #98).
   Format: <app address>#start=<plan day id>/<item id>, each part written with encodeURIComponent(). Only ids, never a title, a name or a token.
   What follows "#" is not sent to any server. It is taken out of the address at once, so that Back, Forward or a copied address cannot bring it back.
   Anyone can write such a link, so by itself it only asks. It never works inside another page's frame or in a tab nobody looks at. */
/* global accountingIdentity, accountingOnline, accountingHasPending, planStoresLoaded, currentPlanTarget, planItemsFor, planRawItemsFor,
  getActiveTimerOwnerSnapshot, shownTimer, isFocusSessionRunning, activeFocusPlanItemId, getFocusTaskLabel, enterFocusMode, confirmExitFocus,
  pendingFocusPlanItemId, pendingFocusLearningPlan, pendingFocusContext, showActionToast, timeAckBlocks, showView, history, performance, sessionStorage */
(function () {
  const PREFIX = '#start=', TAB = 'ta3-focus-link-waiting';
  const LOOK_MS = 250, LOAD_MS = 30000, ARRIVE_MS = 5000, SETTLE_MS = 500, LINK_MS = 15 * 60000;
  const LATE = 'Your plan did not load in time. Nothing was started. Press the link again when you are online.';
  const NOT_IN_PLAN = 'This task is not in your plan for today. Nothing was started.', done = item => `“${item.task}” is already done. Nothing was started.`;
  let pending = null, timer = null, busy = false, question = null; // `pending`: { day, item, at, since, told, agreed, owner (who agreed), missing }; `question`: { dialog, owner }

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
  function quiet() { if (pending?.told) document.getElementById('toast')?.classList.remove('show'); }
  function finish(message) {
    quiet(); closeQuestion();
    pending = null; clearTimeout(timer); waiting.take();
    if (message) showActionToast(message);
  }

  // ── The question ──
  function closeQuestion() {
    const open = question?.dialog; question = null;
    if (open) { open.close(); open.remove(); }
  }
  /** `list`: what the start would end or lose. The page stays alive behind it, so a press on Start looks at everything again. */
  function ask(link, item, list, text) {
    closeQuestion(); quiet();
    const node = (tag, words, className = '') => { const el = document.createElement(tag); el.textContent = words; el.className = className; return el; };
    const dialog = node('dialog', '', 'daily-routine-dialog long-timer-dialog'), shownAt = performance.now();
    dialog.id = 'focus-link-dialog'; dialog.tabIndex = -1; dialog.setAttribute('aria-labelledby', 'focus-link-title');
    const title = node('h2', `Start Focus on “${item.task}”?`); title.id = 'focus-link-title';
    const button = (words, className, press) => { const el = node('button', words, `btn ${className}`); el.type = 'button'; el.onclick = press; return el; };
    dialog.append(title, ...list.map(line => node('p', line)),
      button('Start', 'primary', () => {
        if (performance.now() - shownAt < SETTLE_MS) return; // a second tap that was meant for what was here before
        const { owner } = question;
        if (!late(link) && accountingIdentity()?.owner === owner) { closeQuestion(); Object.assign(link, { agreed: text, owner, at: Date.now(), since: null }); }
        look(); // too late, or another account: it says so or asks anew
      }),
      button('Not now', 'ghost', () => finish()));
    dialog.addEventListener('cancel', event => { event.preventDefault(); finish(); });
    dialog.addEventListener('close', () => { if (question?.dialog === dialog) finish(); }); // closed by the browser itself
    dialog.addEventListener('keydown', event => event.stopPropagation()); // the page's own shortcuts stay out of it
    question = { dialog, owner: accountingIdentity()?.owner };
    document.body.append(dialog); dialog.showModal();
    dialog.focus({ preventScroll: true }); // the container, not a button: a stray Space or Enter answers nothing
    dialog.scrollTop = 0; // a long question is read from its beginning
  }

  // ── When to look ──
  const shows = id => (document.getElementById(id)?.getClientRects().length || 0) > 0;
  const openOverlay = id => !!document.getElementById(id)?.classList.contains('open');
  /** Nobody looks at this tab, or the person has something else to answer first: that time does not count as loading. */
  const held = () => document.readyState !== 'complete' || document.hidden || !accountingIdentity() || ['signin-overlay', 'recovery-overlay'].some(shows) || openOverlay('ob-overlay')
    || !!document.querySelector('dialog[open]:not(#focus-link-dialog)'); // also another question of the app, and the forms: first that one, then this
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
    if (question) {
      if (accountingIdentity()?.owner === question.owner) { timer = setTimeout(look, LOOK_MS); return; }
      closeQuestion(); // another account, or signed out: it named a task of the one before
    }
    if (pending.agreed && accountingIdentity()?.owner !== pending.owner) pending.agreed = null; // signed out since: it asks anew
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

  async function act(link) {
    busy = true;
    try { await start(link); } catch (error) {
      console.warn('Start link failed', error);
      if (!pending || pending === link) finish('Focus could not start. Start the task on My Day.');
    } finally { busy = false; }
    clearTimeout(timer);
    if (pending) timer = setTimeout(look, LOOK_MS);
  }
  /** What can still be on its way from the server gets a few seconds from the moment it is missed; the task and its session each their own. */
  const arriving = (link, what) => Date.now() - (link.missing[what] ??= Date.now()) < ARRIVE_MS;

  /** What was typed in a Focus screen of this tab that is open and not started. */
  const draft = () => (openOverlay('focus-overlay') && !isFocusSessionRunning() ? document.getElementById('focus-task-input')?.value.trim() || '' : '');
  /** What the person would lose or end by this start, in sentences. */
  function costs(item) {
    const now = shownTimer(), list = [];
    if (now.pause) list.push('Your break is running. It will end.');
    else if (now.away) list.push('Away is running. It will end.');
    else if (now.running) list.push(`“${now.task}” is running. It will be stopped and saved.`);
    // A Focus screen that was filled in and not started: by hand, or by a start that was refused.
    const typed = draft();
    if (typed && (typed !== item.task || pendingFocusLearningPlan || pendingFocusContext || pendingFocusPlanItemId && pendingFocusPlanItemId !== item.id)) {
      list.push(`“${typed}” is waiting in Focus, not started. It will be replaced.`);
    }
    const place = globalThis.LearningUI?.placeLost(item) ?? null;
    if (place !== null) list.push(`Your place in ${place ? `“${place}”` : 'another learning task'} is kept on this device only. It will be lost.`);
    return list;
  }
  /** What the link would do now: { refuse }, { show } when its own Focus runs already, { wait }, or { item }. */
  function judge(link) {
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
    return { item };
  }
  async function start(link) {
    if (pending !== link || late(link) || held() || !loaded()) return; // changed in the meantime: look again
    const next = judge(link);
    if (next.wait) return;
    if (next.refuse) { if (next.myDay) showView('today'); finish(next.refuse); return; }
    if (next.show) { finish(); await enterFocusMode(); return; }
    const owner = accountingIdentity()?.owner, list = costs(next.item), text = [...list, next.item.task].join('\n');
    // Asked again if the answer no longer fits what would happen now.
    if (link.agreed !== text) { ask(link, next.item, list, text); return; }
    finish();
    document.getElementById('toast')?.classList.remove('show');
    // Leaves a Focus screen that is open and not started the ordinary way: what it held, also a borrowed length, goes with it.
    if (openOverlay('focus-overlay') && !await confirmExitFocus()) return;
    /** Asked again right before the change is kept, also after the app's own question about a long timer. */
    const facts = item => JSON.stringify([item.task, item.activity, item.learningSessionId, !!globalThis.LearningUI?.sessionMissing(item)]), agreed = facts(next.item);
    const still = () => {
      const target = accountingIdentity()?.owner === owner ? currentPlanTarget() : null;
      const now = target?.id === link.day ? planItemsFor(target).find(candidate => candidate.id === link.item) : null;
      if (now && !now.done && facts(now) === agreed) return true;
      showActionToast(!now ? NOT_IN_PLAN : now.done ? done(now) : 'The task was changed in the meantime. Nothing was started. Press the link again.');
      return false;
    };
    const options = { fromCard: true, still }; // a session that runs is kept in full, and only ends if Focus can follow it
    // Refused, the app says why itself.
    await (globalThis.LearningUI?.startFocus(next.item, options)
      || enterFocusMode({ ...options, task: next.item.task, planItemId: next.item.id, autoStart: true }));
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
    clearTimeout(timer); closeQuestion();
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
