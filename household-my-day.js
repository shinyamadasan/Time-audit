/* global PlanAuthority, isViewingToday, toggleTimelinePlanDone, accountLocalKey, isTimelineTargetEditable,
  showView, openPlanTomorrow, getPlanItemStatus, planTrackedMinFor, showToast, stopAndLog, shownTimer, waitingStartWords,
  currentTaskPlanItemId, focusModeOn, activeFocusPlanItemId, currentUser, partnerShared, partnerViewShared, partnerPlanUpdateShared,
  partnerSharedReadState, _partnerSharedListener, settings, getDateInTZ,
  runningPlanItemId, longTimerShownStart, getActiveTimerOwnerSnapshot, todayGuidedAction, getNextPlanItem, planDisplayOrder,
  openRoutineDayDialog, withShownTick */
// Household execution home: one presentation over existing authorities:
//   • My daily tasks  — ChronaSense PlanAuthority + the existing Start / Stop / Mark done handlers.
//   • Partner's tasks — the partner's own `/shared` projection (reciprocal-partner rules), full list
//                       only when the partner opted in. Read only.
//   • Food at home    — the viewer's own Meal Prep account (separate Firebase project), via the
//                       Meal Prep ready-food projection. Read only.
// No new task or food store, no write to the partner or to Meal Prep.
(() => {
  const byId = id => document.getElementById(id);
  const model = globalThis.HouseholdMyDayModel;
  const foodSource = globalThis.HouseholdFoodSource;
  const owner = () => globalThis.getChronaSenseRoomCode?.() || null;
  const ownerEmail = () => (typeof currentUser !== 'undefined' && currentUser && currentUser.email) || '';
  const viewerZone = () => (typeof settings !== 'undefined' && settings.timezone) || Intl.DateTimeFormat().resolvedOptions().timeZone;
  let mounted = false;
  let captureOwner;
  const captureDrafts = new Map(); // Page-only drafts: never transfer an account's unsent thought to another account.
  const node = (tag, text, className) => {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (className) el.className = className;
    return el;
  };
  const action = (label, handler, className = '') => {
    const el = node('button', label, `btn sm ${className}`.trim()); el.type = 'button';
    el.addEventListener('click', handler); return el;
  };
  function details(target) {
    byId('household-secondary').open = true;
    const destination = byId(target);
    for (let el = destination; el; el = el.parentElement) if (el.tagName === 'DETAILS') el.open = true;
    destination?.scrollIntoView({block:'start'});
  }
  const editHost = node('div');
  function mount() {
    const today = byId('view-today'), overview = byId('command-overview');
    if (!today || !overview) return false;
    today.classList.add('household-enabled'); document.body.classList.add('household-on');
    const root = node('section'); root.id = 'household-dashboard'; root.setAttribute('aria-label','Household My Day');
    const header = node('div',null,'household-planning'); header.id = 'household-planning';
    const status = node('span'); status.id = 'household-planning-status';
    header.append(status, action('Plan Tomorrow', () => openPlanTomorrow()),
      action('Start timer', () => { details('up-next'); globalThis.chooseTodayWork(); }, 'ghost'),
      action('Focus', () => globalThis.focusTodayAction(), 'ghost')); // the same as "Focus mode" in the tools
    root.append(header);
    const timer = node('section',null,'household-timer'); timer.id = 'household-timer';
    timer.setAttribute('aria-label','Active tracking'); timer.hidden = true; root.append(timer);
    const grid = node('div',null,'household-grid'); root.append(grid);
    // TASK-116: the first column holds what the morning needs: priorities with "+ Add", yesterday's open tasks, the tools.
    const column = node('div',null,'household-column'); grid.append(column);
    for (const [id,title] of [['mine','My priorities'],['partner','Partner’s shared tasks']]) {
      const card = node('section',null,'command-tile household-card'); card.id = `household-${id}`;
      const heading = node('h2',title); heading.id = `${card.id}-title`; card.setAttribute('aria-labelledby',heading.id);
      if (id === 'mine') {
        const first = node('section',null,'household-next'); first.id = 'household-next'; first.setAttribute('aria-label','Do first');
        card.append(heading, first);
      } else card.append(heading);
      const body = node('div'); body.id = `${card.id}-body`; body.setAttribute('aria-live','polite'); card.append(body);
      (id === 'mine' ? column : grid).append(card);
      if (id === 'mine') {
        // The button and the form's place are made once, so a redraw of the list never takes them away.
        const add = node('div',null,'household-add'); add.id = 'household-add'; add.hidden = true;
        const button = action('+ Add a task for today', () => globalThis.PlanningContinuityUI?.addForToday(), 'ghost'); button.id = 'household-add-button';
        const form = node('div'); form.id = 'household-add-form';
        editHost.id = 'household-edit-form'; editHost.setAttribute('aria-live','off'); // it moves into the row of the task being edited
        add.append(button,form,editHost); card.append(add);
        // Filled by planning-continuity-ui.js from the same list as Unfinished.
        const yesterday = node('section',null,'command-tile household-card'); yesterday.id = 'household-yesterday'; yesterday.hidden = true;
        yesterday.setAttribute('aria-labelledby','household-yesterday-title');
        const toolbar = node('nav',null,'household-toolbar'); toolbar.setAttribute('aria-label','My Day tools');
        toolbar.append(action('Log past time', () => globalThis.openRetroLog()), action('Review day', () => globalThis.openReview()),
          action('Timeline & tracking', () => details('timeline-section')), action('Brain Dump', () => showView('braindump')));
        column.append(yesterday,toolbar);
      }
    }
    root.append(planningCard());
    const remember = node('section',null,'command-tile household-remember'); remember.id = 'household-remember';
    remember.setAttribute('aria-label','Don’t forget'); root.append(remember);
    // Move the original capture form, preserving its handler, focus and any unsaved text.
    byId('command-preparation-state')?.parentElement.classList.add('household-legacy-summary');
    const captureForm = byId('command-capture-form');
    if (captureForm) {
      captureForm.parentElement.classList.add('household-legacy-summary');
      const capture = node('section',null,'command-tile household-capture');
      capture.append(node('h2','Quick capture'),captureForm,byId('command-capture-status')); root.append(capture);
    }
    const foodCard = node('section',null,'command-tile household-card'); foodCard.id = 'household-food';
    const foodHeading = node('h2','Food at home'); foodHeading.id = 'household-food-title';
    foodCard.setAttribute('aria-labelledby',foodHeading.id);
    const foodBody = node('div'); foodBody.id = 'household-food-body'; foodBody.setAttribute('aria-live','polite');
    foodCard.append(foodHeading,foodBody); root.append(foodCard);
    const secondary = node('details'); secondary.id = 'household-secondary';
    secondary.append(node('summary','Timeline, tracking, planning and other tools'));
    overview.before(root,secondary);
    for (const id of ['status-banner','day-bar','daily-summary','command-overview','timeline-details','log-time-details','yesterday-review-prompt','intelligence-panel','so-far','accountability-details',
      'calendar-plan-section','operational-plan-section','planning-continuity-section','bd-plan-tray','today-commitments','unfinished-recovery-section']) {
      const el = byId(id); if (el) secondary.append(el);
    }
    // Safety nudges stay outside collapsed tools. The existing empty-plan carry actions stay explicit.
    const needs = byId('needs-you'); if (needs) remember.after(needs);
    const carry = byId('unfinished-carry'); if (carry) byId('household-add').before(carry);
    return true;
  }
  /** TASK-116: a day that is not today opens with its timeline, above the closed tools. Today it goes back to its place in them.
   *  Only the place changes; the element, its handlers and its content are the same. */
  const timelinePlace = document.createComment('timeline-details');
  function placeTimeline(today) {
    const timeline = byId('timeline-details'), tools = byId('household-secondary');
    if (!timeline || !tools || timeline.isConnected === false || tools.contains(timeline) === today) return;
    const active = timeline.contains(document.activeElement) ? document.activeElement : null, before = active?.getBoundingClientRect().top;
    if (today) timelinePlace.replaceWith(timeline);
    else { timeline.replaceWith(timelinePlace); tools.before(timeline); timeline.open = true; }
    if (!active) return;
    // ‹ and › stand in the timeline: keep the keyboard on them, and them where they were on the screen.
    active.focus({preventScroll:true}); window.scrollBy({top:active.getBoundingClientRect().top - before, behavior:'instant'});
  }
  function captureAccount() {
    const input = byId('command-capture-text'), form = byId('command-capture-form');
    if (!input || !form) return;
    const account = owner();
    if (captureOwner !== undefined && account !== captureOwner) {
      captureDrafts.set(captureOwner,input.value);
      input.value = captureDrafts.get(account) || '';
      byId('command-capture-status').textContent = '';
    }
    captureOwner = account;
    input.disabled = !account;
    form.querySelector('button').disabled = !account;
  }
  // TASK-148: the running time with seconds. Only this text changes between two redraws. Four looks a second, so no second is skipped.
  let runningSince = null, runningTicker = null;
  function clockText(ms) {
    const total = Math.max(0, Math.floor(ms / 1000)), hours = Math.floor(total / 3600), minutes = Math.floor(total / 60) % 60;
    const two = number => String(number).padStart(2,'0');
    return `${hours ? `${hours}:${two(minutes)}` : minutes}:${two(total % 60)}`;
  }
  function tickRunning() {
    const el = byId('household-timer-elapsed'), text = clockText(Date.now() - runningSince);
    if (el && el.textContent !== text) el.textContent = text;
  }
  function showRunningSince(start) {
    runningSince = start;
    if (start == null) { clearInterval(runningTicker); runningTicker = null; return; }
    tickRunning();
    runningTicker ||= setInterval(tickRunning, 250);
  }
  /** Focus on the task that runs: enterFocusMode() ends and saves the session, then starts Focus with the same plan item. */
  let focusPressed = false;
  async function focusOnRunning() {
    const {running, waits, stopHeld, task, planItemId} = shownTimer();
    if (focusPressed || !running || waits || stopHeld) return;
    focusPressed = true;
    try {
      await (planItemId && globalThis.LearningUI?.startFocus(planItemId, {fromCard: true})
        || globalThis.enterFocusMode({task: task || 'Work block', planItemId, autoStart: true, fromCard: true}));
    } catch (err) { showToast(err.message); } finally { focusPressed = false; refresh(); }
  }
  function planningAndTimer() {
    const status = byId('household-planning-status');
    let prepared = null, streak = null, target = null;
    if (owner()) {
      target = globalThis.PlanAuthority?.upcoming();
      if (target) prepared = PlanAuthority.preparation(target);
      try { streak = globalThis.planningStreakForDisplay?.(); } catch { /* unavailable is honest */ }
    }
    const preparation = !owner() ? 'Sign in to plan' : !target ? 'Tomorrow: checking plan…'
      : prepared?.intentionalBlank ? 'Tomorrow: Open day' : prepared ? 'Tomorrow: Planned' : 'Tomorrow: Not planned';
    status.textContent = `${preparation}${streak ? ` · ${streak.text}` : owner() ? ' · Planning streak unavailable' : ''}`;
    // The plan strip, the partner card and Settings draw the streak only when they render. Keep them on the same number.
    if (streak) for (const el of document.querySelectorAll('[data-planning-streak]')) if (el.textContent !== streak.text) el.textContent = streak.text;
    const bar = byId('household-timer'), remote = getActiveTimerOwnerSnapshot();
    const shell = byId('up-next')?.dataset.state;
    const timer = shownTimer(), waiting = timer.waits && timer.running; // a Start that waits here; after a waiting Stop nothing runs
    const active = owner() && (remote || timer.running || focusModeOn || ['away','break'].includes(shell));
    bar.hidden = !active || !isViewingToday();
    for (const idle of [...byId('household-planning').querySelectorAll('button')].slice(1)) idle.hidden = !!active; // Start timer and Focus
    byId('household-planning').lastElementChild.disabled = timer.waits; // a Stop that still waits: Focus could not start yet
    if (!active) { showRunningSince(null); bar.replaceChildren(); delete bar.dataset.renderKey; return; }
    const guided = todayGuidedAction();
    const mode = remote ? 'remote' : focusModeOn ? 'focus' : shell === 'away' ? 'away' : shell === 'break' ? 'break' : 'work';
    const title = mode === 'remote' ? remote.task : mode === 'focus' ? guided.sub
      : mode === 'away' ? byId('hero-away-label')?.textContent || 'Away' : mode === 'break' ? 'Break'
      : waiting && timer.task || byId('today-action-title')?.textContent || byId('hero-task-name')?.textContent || 'Tracking';
    const state = mode === 'remote' ? 'Running on another device' : mode !== 'work' && timer.endHeld ? `${timer.endHeld} is not saved yet · keep this page open`
      : mode === 'focus' ? 'Focus session'
      : mode === 'away' ? 'Away' : mode === 'break' ? 'Break'
      : timer.stopHeld ? 'Stop not saved yet · keep this page open' : waiting ? waitingStartWords() : byId('today-action-sub')?.textContent || 'Tracking now';
    // TASK-065 T3 (review must-fix 7): a non-Focus session running on another device can be stopped from this card.
    const remoteStop = !!remote && !!guided?.remoteStop;
    const focusWaits = waiting || timer.stopHeld; // Focus can follow only a confirmed session
    if (changed(bar,[owner(),title,state,!!remote,remoteStop,mode,focusWaits])) {
      const account = owner();
      const guard = fn => () => { if (owner() === account && isViewingToday()) return fn(); refresh(); };
      const text = node('div',null,'household-timer-copy');
      text.append(node('strong',title),node('span',state,'household-item-meta'));
      const elapsed = node('span','', 'household-timer-elapsed'); elapsed.id = 'household-timer-elapsed'; text.append(elapsed);
      bar.append(text);
      // Dispatch through the existing primary control or native Stop, never a second timer path.
      if (remote) {
        bar.append(action('Take over', guard(() => byId('active-device-takeover-btn')?.click())));
        // The same one-press Stop as the Today action strip (stopAndLog plans it from the server at send time).
        if (remoteStop) {
          const stop = action('Stop', guard(async () => {
            stop.disabled = true;
            try { await stopAndLog(); } catch (err) { showToast(err.message); }
            refresh();
          }), 'primary');
          stop.id = 'household-timer-stop';
          bar.append(stop);
        }
      }
      else if (mode === 'work') {
        bar.append(action('Stop', guard(async () => {
          const focused = bar.contains(document.activeElement);
          try { await stopAndLog(); } catch (err) { showToast(err.message); }
          refresh();
          if (focused) byId('household-next').querySelector('button:not(.household-task-open)')?.focus({preventScroll:true});
        }), 'primary'));
        const focus = action('Focus', guard(focusOnRunning)); focus.disabled = !!focusWaits; bar.append(focus);
      }
      else if (mode === 'away') bar.append(action('Back to work',guard(() => globalThis.toggleAway()),'primary'));
      else if (mode === 'break') bar.append(action('End break',guard(() => globalThis.endBreak()),'primary'));
      else if (mode === 'focus') bar.append(action('Open focus',guard(() => globalThis.enterFocusMode()),'primary'));
      bar.append(action('Tracking tools', () => details('up-next'),'ghost'));
    }
    const elapsed = mode === 'remote' ? '' : mode === 'away' ? byId('hero-away-elapsed')?.textContent
      : mode === 'focus' ? `Remaining ${byId('focus-countdown')?.textContent || '—'}`
      : mode === 'break' ? `Remaining ${byId('break-countdown-text')?.textContent || '—'}` : byId('hero-elapsed')?.textContent;
    const since = mode !== 'work' ? null : timer.waits ? timer.startedAt : longTimerShownStart();
    showRunningSince(Number.isFinite(since) ? since : null);
    if (runningSince == null) byId('household-timer-elapsed').textContent = elapsed || '';
  }
  function remember() {
    const body = byId('household-remember'), M = globalThis.CommitmentsModel, repo = globalThis.CommitmentsRepository;
    const target = owner() && globalThis.PlanAuthority?.current();
    let records = null;
    try { if (target && M && repo) records = Object.values(repo.listAllRaw()); } catch { /* never show stale account content */ }
    if (!records) {
      if (changed(body,[owner(),'unavailable'])) { body.append(node('h2','Don’t forget')); note(body, owner() ? 'Commitments are loading or unavailable.' : 'Sign in to see your commitments.'); }
      return;
    }
    // Legacy targets have no interval bounds. Ask the existing authority which day owns the instant.
    const active = M.activeCommitments(records);
    const current = active.filter(item => PlanAuthority.containing(item.startMs)?.id === target.id);
    const upcoming = M.upcomingCommitments(records,Date.now());
    const all = [...new Map([...current,...upcoming].map(item => [item.id,item])).values()];
    const currentIds = new Set(current.map(item => item.id));
    const earlier = active.filter(item => !currentIds.has(item.id) && M.commitmentWindow(item).endMs < Date.now()).length;
    if (!changed(body,[owner(),target.id,all,earlier])) return;
    body.append(node('h2','Don’t forget'));
    if (!all.length) note(body,'No current or upcoming commitments recorded.');
    const list = node('ul',null,'household-list'); body.append(list);
    for (const item of all.slice(0,3)) {
      // Date-only commitments must never expose the model's synthetic noon anchor as a real time.
      const time = M.formatCommitmentTime(item);
      const row = taskRow(item.title, `${item.date}${time ? ` · ${time}` : ' · Date only'} · ${item.timezone}`,false);
      list.append(row);
    }
    if (earlier) note(body,`${earlier} earlier ${earlier === 1 ? 'commitment' : 'commitments'} recorded. Review if still relevant.`);
    body.append(action('All commitments & planning', () => details('planning-continuity-section'), 'ghost'));
  }
  // A re-render keeps keyboard focus on the equivalent control (same id or accessible name).
  let pendingFocus = null, byKeyboard = false;
  document.addEventListener('click', event => { byKeyboard = event.detail === 0; }, true); // Enter, Space or a screen reader
  // Mark done / Reopen and Start / Stop are toggles whose label flips, so each pair shares a focus key.
  const focusKey = el => el.id ? `#${el.id}` : `${el.tagName}|${(el.getAttribute('aria-label') || el.textContent)
    .replace(/^(Mark done|Reopen):/, 'toggle:').replace(/^(Start|Stop):/, 'track:')}`;
  function changed(body, key) {
    const encoded = JSON.stringify(key);
    if (body.dataset.renderKey === encoded) return false;
    const active = document.activeElement;
    if (active && active !== body && body.contains(active)) pendingFocus = {body, key: focusKey(active), row: (active.closest('li[data-item-id]') || body).dataset.itemId, keys: byKeyboard};
    body.dataset.renderKey = encoded; body.replaceChildren(); return true;
  }
  function restoreFocus() {
    if (!pendingFocus) return;
    const {body, key, row, keys} = pendingFocus; pendingFocus = null;
    const controls = [...body.querySelectorAll('button,input,select,textarea,a[href]')];
    // TASK-156: a task takes its focus along, from "Do first" to the list and back. Two tasks can have the same name, so its id decides. When it is
    // nowhere, the focus goes to a name and never to ✓ or ▶ of another task: the next Enter would act on that one.
    const home = row && [byId('household-next'), ...byId('household-mine').querySelectorAll('li[data-item-id]')].find(el => el.dataset.itemId === row && !el.closest('[hidden]'));
    const match = row ? home ? [...home.querySelectorAll('button')].find(el => focusKey(el) === key) || home.querySelector('button') : controls.find(el => el.matches('.household-task-open'))
      : controls.find(el => focusKey(el) === key) || controls.find(el => !el.matches('.household-task-open')) || controls[0];
    const fold = match?.closest('details:not([open])'); // TASK-156: ticked with the keyboard, the task is among the completed ones now
    if (fold && keys) fold.open = true;
    match?.focus({preventScroll: true});
    if (keys) match?.scrollIntoView({block: 'nearest', behavior: 'instant'}); // it can be among the completed ones, far down
  }
  const note = (body, message) => body.append(node('p', message, 'household-note'));
  // Compact task row: [done toggle] [title + meta] [start/stop]. Names stay on aria-label.
  function iconButton(label, glyph, handler, className = '') {
    const el = node('button', null, `household-icon ${className}`.trim()); el.type = 'button';
    el.setAttribute('aria-label', label); el.title = label.replace(/:.*/, '');
    el.append(node('span', glyph, 'household-glyph')); el.firstChild.setAttribute('aria-hidden','true');
    el.addEventListener('click', handler); return el;
  }
  /** TASK-150: the name and the line under it. With `edit` they are one button that opens the edit form at this task. */
  function taskCopy(title, meta, look, edit) {
    const el = node(edit ? 'button' : 'div', null, edit ? 'household-task-open' : 'household-task-copy'), line = node('span', meta, `${look}-meta`);
    el.append(node('span', title, `${look}-title`), line);
    if (edit) {
      el.type = 'button'; el.dataset.edit = edit.id; line.id = `${look}-meta-${edit.id}`;
      el.setAttribute('aria-label', `Edit: ${title}`); el.setAttribute('aria-describedby', line.id); el.setAttribute('aria-expanded','false');
      el.addEventListener('click', edit.open);
    }
    return el;
  }
  function taskRow(title, meta, done, edit) {
    const item = node('li', null, `household-task${done ? ' is-done' : ''}`);
    const text = node('div', null, 'household-task-text');
    text.append(taskCopy(title, meta, 'household-item', edit));
    item.append(text); return item;
  }
  // "Updated … ago" text ticks every minute without rebuilding (and re-announcing) the live list.
  function stamp(body, prefix, ms) {
    const el = node('p', '', 'household-note household-stamp'); el.setAttribute('aria-live','off');
    el.dataset.prefix = prefix; el.dataset.at = String(ms); body.append(el); tickStamps(body);
  }
  function tickStamps(body) {
    for (const el of body.querySelectorAll('.household-stamp')) {
      const text = `${el.dataset.prefix}${ago(Number(el.dataset.at))}`;
      if (el.textContent !== text) el.textContent = text;
    }
  }
  function ago(ms) {
    const min = Math.max(0, Math.floor((Date.now() - ms) / 60000));
    return min < 1 ? 'just now' : min < 60 ? `${min} min ago` : min < 1440 ? `${Math.floor(min/60)} h ago` : `${Math.floor(min/1440)} d ago`;
  }

  // ── Column 1: my tasks (authoritative ChronaSense plan, existing handlers) + Up Next ──
  // Up Next reuses the app's own choice: the running/focused item, else the hero's guided plan
  // item, else getNextPlanItem(). It never invents an order of its own.
  function pickNext(items, target, timerItem, focusItem) {
    const open = id => items.find(item => item.id === id && !item.done);
    if (timerItem) return items.find(item => item.id === timerItem) || null;
    if (focusItem && open(focusItem)) return open(focusItem);
    try { const guided = todayGuidedAction()?.planItemId; if (open(guided)) return open(guided); } catch { /* fall through */ }
    try { const next = getNextPlanItem(target); if (next && open(next.id)) return open(next.id); } catch { /* fall through */ }
    return items.find(item => !item.done) || null;
  }
  const openers = () => [...byId('household-mine').querySelectorAll('.household-task-open')].filter(el => !el.closest('[hidden]'));
  /** Keeps the open edit form in the row of its task while the rows are redrawn, with the keyboard where it was. */
  function ownTasks() {
    const field = editHost.contains(document.activeElement) ? document.activeElement : null;
    drawTasks();
    const id = globalThis.PlanningContinuityUI?.editedInRow?.() || null, rows = openers(), row = id && rows.find(el => el.dataset.edit === id);
    for (const el of rows) el.setAttribute('aria-expanded', String(el === row));
    // No row any more (moved or deleted elsewhere): the form stays in the card, so what was typed is not lost.
    const place = row?.closest('li, #household-next') || byId('household-add');
    if (editHost.parentElement !== place || !editHost.isConnected) {
      const fold = row?.closest('details'); if (fold) fold.open = true;
      place.append(editHost);
    }
    if (field && document.activeElement !== field && field.isConnected) { pendingFocus = null; field.focus({preventScroll:true}); }
    // "Do first" has its own Focus button for the same task: one is enough.
    const hero = byId('household-next');
    if (!hero.hidden && hero.querySelector('[aria-label^="Focus: "]')) byId('household-planning').lastElementChild.hidden = true;
  }
  function focusTask(itemId) {
    refresh();
    const row = openers().find(el => el.dataset.edit === itemId);
    row?.focus({preventScroll:true}); row?.scrollIntoView({block:'nearest', behavior:'instant'});
    return !!row;
  }
  function drawTasks() {
    const body = byId('household-mine-body'), hero = byId('household-next');
    const idle = (key, message, heroMessage) => {
      if (changed(body,key)) note(body,message);
      if (byId('unfinished-carry')) byId('unfinished-carry').hidden = true;
      byId('household-add').hidden = true;
      if (changed(hero,key)) { hero.hidden = !heroMessage; if (heroMessage) hero.append(node('p',heroMessage,'household-next-empty')); }
      };
    if (!owner()) return idle('signed-out','Sign in to see your tasks.', null);
    const target = globalThis.PlanAuthority?.current();
    if (!target) return idle('loading','Loading your plan…', null);
    // TASK-158: a tick whose timer is still being stopped looks done; `left` counts what the plan says.
    const left = PlanAuthority.items(target).filter(item => !item.done).length;
    let items = PlanAuthority.items(target).map(item => withShownTick(item, target.id));
    try { items = planDisplayOrder(items); } catch { /* keep stored order */ }
    const labels = items.map(item => getPlanItemStatus(item,target,planTrackedMinFor(target,item.task,item.id)).label);
    // Same test the hero and Mark done use, so an offline (provisional) Start also shows Stop.
    const runningId = runningPlanItemId(), timerItem = items.find(item => item.id === runningId)?.id || null;
    const focusItem = focusModeOn ? activeFocusPlanItemId : null;
    let remote = null;
    try { remote = getActiveTimerOwnerSnapshot(); } catch { remote = null; }
    const elsewhere = !!remote;
    const next = pickNext(items, target, timerItem, focusItem);
    const guided = todayGuidedAction();
    const routineAction = guided.action === 'startTodayRoutineAction()' || !!guided.open;
    const active = !byId('household-timer').hidden;
    const carry = byId('unfinished-carry'); if (carry) carry.hidden = !carry.textContent.trim();
    // One main button per screen: it is this one only while the day is empty and nothing runs.
    const main = !items.length && !active && !elsewhere && !routineAction;
    byId('household-add').hidden = false;
    byId('household-add-button').classList.toggle('primary', main);
    byId('household-add-button').classList.toggle('ghost', !main);
    const scope = owner(), account = accountLocalKey('command-center');
    const current = item => owner() === scope && accountLocalKey('command-center') === account
      && PlanAuthority.current()?.id === target.id && isViewingToday() && isTimelineTargetEditable(target)
      && PlanAuthority.items(target).some(candidate => candidate.id === item.id);
    async function invoke(item, fn) {
      const fromHero = byId('household-mine').contains(document.activeElement);
      if (!current(item)) { refresh(); return; }
      try { await fn(); } catch (err) { showToast(err.message); } finally {
        refresh();
        // The task that was started is not in the list any more: on to its card. A task that is still there keeps the focus.
        if (fromHero && !byId('household-mine').contains(document.activeElement) && !byId('household-timer').hidden) byId('household-timer').querySelector('button')?.focus({preventScroll:true});
      }
    }
    // TASK-095: a learning item says whether its session is ready, and its Start opens that session in Focus.
    const learning = item => (item && globalThis.LearningUI?.startLabel(item)) || null;
    const start = (item, focus = !!learning(item)) => () => invoke(item, () => globalThis.DailyCommandCenter.startTask(target.id,item.id,account,focus));
    const stop = item => () => invoke(item, () => stopAndLog()); // the hero's own Stop path
    const editable = isTimelineTargetEditable(target);
    const edit = item => editable && {id: item.id, open: () => { if (current(item)) globalThis.PlanningContinuityUI?.editInRow(target.id,item.id); else refresh(); }};
    const toggle = item => () => invoke(item, () => toggleTimelinePlanDone(target.id,item.id));
    const status = (item, index) => item.done ? 'Done'
      : item.id === timerItem ? (elsewhere ? 'Tracking on another device' : shownTimer().stopHeld ? 'Stop not saved yet' : 'Tracking now')
      : item.id === focusItem ? 'In focus session' : labels[index];

    // Up Next hero.
    if (changed(hero,[owner(),target.id,editable,next,next && status(next, items.indexOf(next)),timerItem,focusItem,elsewhere && [remote.ownerName, remote.task],shownTimer().waits,left,active,routineAction && guided,learning(next) && [learning(next),globalThis.LearningUI.badgeHtml({itemId:next.id,dayId:target.id},false)]])) {
      hero.hidden = active; hero.dataset.itemId = elsewhere || routineAction ? '' : next?.id || '';
      if (elsewhere) {
        hero.classList.remove('is-tracking');
        hero.append(node('p','Tracking on another device','household-next-label'),
          node('div', remote.task || 'Another task', 'household-next-title'),
          node('div', remote.ownerName ? `On ${remote.ownerName}. Take over in Time tracking.` : 'Take over in Time tracking.', 'household-next-meta'));
        const row = node('div',null,'household-next-actions');
        const take = action('Time tracking', () => details('up-next'), 'primary');
        take.setAttribute('aria-label','Open Time tracking to take over (Up next)'); row.append(take); hero.append(row);
      } else if (routineAction) {
        hero.append(node('p','Do first','household-next-label'),node('div',guided.task || guided.title,'household-next-title'),node('p',guided.sub,'household-note'),
          action(guided.button || 'Start', () => guided.open ? openRoutineDayDialog() : globalThis.startTodayRoutineAction(guided.instanceId),'primary'));
      } else if (!next) {
        hero.classList.remove('is-tracking');
        hero.append(node('p', items.length ? 'All done for today.' : 'Nothing planned for today yet.', 'household-next-empty'));
      } else {
        const tracking = next.id === timerItem;
        hero.classList.toggle('is-tracking', tracking);
        hero.append(node('p', tracking ? shownTimer().stopHeld ? 'Stop not saved yet' : 'Tracking now' : next.id === focusItem ? 'In focus session' : 'Do first', 'household-next-label'),
          taskCopy(next.task, `${next.when || 'Anytime'} · ${status(next, items.indexOf(next))} · ${left} ${left === 1 ? 'task' : 'tasks'} left in full plan`, 'household-next', edit(next)));
        if (learning(next)) hero.insertAdjacentHTML('beforeend', globalThis.LearningUI.badgeHtml({itemId:next.id,dayId:target.id},false));
        const row = node('div',null,'household-next-actions');
        if (tracking) { const b = action('■ Stop', stop(next), 'primary'); b.setAttribute('aria-label', `Stop: ${next.task}`); row.append(b); }
        else if (next.id !== focusItem) { const label = learning(next) || 'Start', b = action(`▶ ${label}`, start(next), 'primary'); b.setAttribute('aria-label', `${label}: ${next.task}`); row.append(b); }
        // A learning item's own Start opens Focus already.
        if (!tracking && next.id !== focusItem && !learning(next)) { const f = action('Focus', start(next, true)); f.setAttribute('aria-label', `Focus: ${next.task}`); f.disabled = shownTimer().waits; row.append(f); }
        const d = action('✓ Done', toggle(next)); d.setAttribute('aria-label', `Mark done: ${next.task}`); row.append(d);
        hero.append(row);
      }
    }

    // Full list: compact rows.
    const restOpen = byId('household-rest')?.dataset.day === target.id && byId('household-rest')?.dataset.owner === owner() && byId('household-rest').open;
    if (!changed(body,[owner(),target.id,editable,items,labels,timerItem,!!shownTimer().stopHeld,focusItem,elsewhere,next?.id,active,routineAction,items.map(item => learning(item) && [learning(item),globalThis.LearningUI.chipHtml(item)])])) return;
    if (!items.length) { if (active || routineAction || elsewhere) note(body,'Nothing planned for today yet.'); return; }
    const list = node('ul',null,'household-list household-tasks'); body.append(list);
    const rest = node('details',null,'household-rest'); rest.id = 'household-rest';
    rest.dataset.day = target.id; rest.dataset.owner = owner(); rest.open = !!restOpen;
    rest.append(node('summary',`Completed (${items.length - left})`));
    const remaining = node('ul',null,'household-list household-tasks'); rest.append(remaining);
    // TASK-156 (DECISIONS #101): every task that is left stands open with its ▶; only completed ones are folded.
    for (const [index,item] of items.entries()) {
      if (!active && !routineAction && item.id === next?.id) continue;
      const row = taskRow(item.task, `${item.when || 'Anytime'} · ${status(item, index)}`, item.done, edit(item));
      row.dataset.itemId = item.id;
      if (learning(item)) row.querySelector('.household-task-text').insertAdjacentHTML('beforeend', globalThis.LearningUI.chipHtml(item));
      if (item.id === timerItem && !elsewhere) row.classList.add('is-active');
      if (item.id === next?.id && !elsewhere) row.classList.add('is-next');
      row.prepend(iconButton(`${item.done ? 'Reopen' : 'Mark done'}: ${item.task}`, item.done ? '✓' : '', toggle(item), 'household-check'));
      if (item.tickWaits) {
        // Its timer is being stopped: nothing more to press until that is known. It stays in its place, and is not counted as completed yet.
        row.querySelector('.household-check').setAttribute('aria-disabled', 'true');
      } else if (item.id === timerItem && elsewhere) {
        // Owned by another device: only the existing takeover flow (Time tracking) may act on it.
      } else if (item.id === timerItem) {
        row.append(iconButton(`Stop: ${item.task}`, '■', stop(item), 'household-play is-stop'));
      } else if (!item.done && item.id !== focusItem && !elsewhere) {
        row.append(iconButton(`${learning(item) || 'Start'}: ${item.task}`, '▶', start(item), 'household-play'));
      }
      (item.done && !item.tickWaits ? remaining : list).append(row);
    }
    if (remaining.children.length) body.append(rest);
  }

  // ── Column 2: partner tasks (their own /shared projection; strictly read only — no controls here;
  //    the viewer's own sharing consent lives only in Settings › Partner) ──
  function partnerInput() {
    const partnerUid = localStorage.getItem('ta3-partner-uid');
    const listener = typeof _partnerSharedListener !== 'undefined' ? _partnerSharedListener : null;
    const read = typeof partnerSharedReadState !== 'undefined' ? partnerSharedReadState : null;
    const live = !!(read && listener && read.ref === listener && read.uid === partnerUid);
    return {linked: !!(owner() && partnerUid), readState: live ? read.state : 'loading',
      summary: live && typeof partnerShared !== 'undefined' ? partnerShared : null,
      view: live && typeof partnerViewShared !== 'undefined' ? partnerViewShared : null,
      update: live && typeof partnerPlanUpdateShared !== 'undefined' ? partnerPlanUpdateShared : null, nowMs: Date.now()};
  }
  /** A calendar date in words, with the day of the month: it can be weeks ago. */
  const dayName = dateKey => new Date(`${dateKey}T00:00:00Z`).toLocaleDateString('en-US', {weekday:'short', month:'short', day:'numeric', timeZone:'UTC'});
  /** A calendar date's weekday. The date is the partner's, so no timezone is applied to it. */
  const weekday = dateKey => new Date(`${dateKey}T00:00:00Z`).toLocaleDateString('en-US', {weekday:'long', timeZone:'UTC'});
  function partnerTasks() {
    const body = byId('household-partner-body');
    const view = model.partner(partnerInput());
    if (!changed(body,[owner(),view])) return tickStamps(body);
    const name = view.name || 'Your partner';
    // TASK-104: after the partner's midnight their previous day's plan stays until noon. The heading names its day.
    const previous = view.state === 'previous';
    byId('household-partner-title').textContent = `${view.name || 'Partner'}’s ${previous ? `plan for ${weekday(view.dateKey)}` : 'daily tasks'}`;
    const messages = {
      'not-linked':'Connect a partner in Settings › Partner to see their day here.',
      loading:`Loading ${name}’s shared day…`,
      unavailable:`${name}’s shared day is unavailable. Partner sharing has to be connected on both sides in Settings › Partner.`,
      'not-published':`${name} hasn’t shared a day yet.`,
      stale:`${name} has no current-day shared update. The previous list is not shown as today’s work.`,
      'not-shared':`Not shared. ${name} isn’t sharing their tasks and activities, so this card can’t say what they planned or did. “View day”, under “Timeline, tracking, planning and other tools” below, shows their deep work and waste time. They can share the rest in their own Settings › Partner.`,
      error:'The shared list could not be read safely. Nothing is shown rather than a partial list.'
    };
    if (view.state === 'ready' || previous) {
      // TASK-067: a plan-only refresh written after a plan change made outside the app. It knows the plan, not
      // the time: rows say Done or Planned, and the card says when progress will appear.
      const fromPlan = view.source === 'plan-update';
      if (previous) note(body, `This is not today’s plan. ${name} hasn’t shared a plan for ${weekday(view.today)} yet.`);
      stamp(body, fromPlan ? 'Read only · Plan updated: ' : 'Read only · Last shared update: ', view.updatedAt);
      const completed = view.items.filter(item => item.done).length;
      // Only the current day has a completion count: an old plan is not progress.
      if (!previous) note(body, `${completed} of ${view.items.length} shared tasks completed.`);
      if (fromPlan && !previous) note(body, `Progress appears when ${view.name || 'your partner'} opens ChronaSense.`);
      if (!view.items.length) note(body, previous ? `Nothing was planned for ${weekday(view.dateKey)}.` : 'Nothing planned for their current day.');
      const list = node('ul',null,'household-list household-tasks'); body.append(list);
      const completedList = node('details',null,'household-completed'); completedList.append(node('summary',`Completed (${completed})`));
      const doneList = node('ul',null,'household-list household-tasks'); completedList.append(doneList);
      if (!previous && view.items.length && completed === view.items.length) note(body,'All shared tasks completed.');
      for (const item of view.items) {
        const row = taskRow(item.title,`${item.when || 'Anytime'} · ${item.done ? 'Done' : item.status}`, item.done);
        const mark = node('span', item.done ? '✓' : '', 'household-check household-check-static'); mark.setAttribute('aria-hidden','true');
        row.prepend(mark); (item.done ? doneList : list).append(row);
      }
      if (completed) body.append(completedList);
    } else {
      note(body, messages[view.state] || messages.error);
      if (view.state === 'stale' && view.updatedAt) stamp(body, 'Last update ', view.updatedAt);
    }
  }

  // ── Planning numbers for both people (TASK-107). Counts and dates only; the rules live in planning-numbers.js. ──
  const HOW_COUNTED = [
    'A plan counts when it was made before noon of its day, by hand or by AI. If you saved a Plan-by deadline in Settings, that time is used instead of noon.',
    'Done means finished before noon of the next day. After that it is “done late”. So a day is counted once the next noon has passed.',
    'A task that you delete before noon does not count. Deleted later, it still counts as planned. A moved task counts only on its new day, but the day it was planned for first keeps its place in the streak. Routines are not counted.',
    'Open days keep the streak. They are left out of the task counts, and so are days without a plan.',
    'AI and Brain Dump tasks do not record when they were added. If the day already had a plan before noon, they count as planned, also when added in the afternoon.',
    '“Unknown” means that older records do not show when the plan was made. Such a day is left out of the task counts. It adds nothing to the streak and does not count as missed: the count stops there and says “At least”.'
  ];
  function planningCard() {
    const card = node('section',null,'command-tile household-card household-numbers'); card.id = 'household-numbers';
    const heading = node('h2','Planned and done'); heading.id = 'household-numbers-title'; card.setAttribute('aria-labelledby',heading.id);
    const columns = node('div',null,'household-grid');
    for (const who of ['mine','partner']) { const el = node('div'); el.id = `household-numbers-${who}`; columns.append(el); }
    const help = node('details',null,'household-rest'), list = node('ul',null,'household-help');
    help.append(node('summary','How this is counted'), list);
    for (const line of HOW_COUNTED) list.append(node('li',line));
    card.append(heading,columns,help); return card;
  }
  function numbersColumn(body, title, numbers) {
    const words = globalThis.PlanningNumbers;
    const streak = node('p',words.planningStreakText(numbers),'household-numbers-streak');
    const best = words.planningBestText(numbers), unknown = words.planningUnknownText(numbers, dayName);
    if (best) streak.append(' ', node('span',best));
    body.append(node('h3',title,'household-numbers-name'), streak);
    if (unknown) note(body, unknown);
    const list = node('dl',null,'household-numbers-list');
    for (const [label,window] of [['Last 7 days',numbers.days7],['Last 30 days',numbers.days30]]) {
      const line = words.planningWindowText(window), value = node('dd');
      value.append(node('span',line.main,'household-numbers-main'));
      if (line.percent !== null) value.append(' ', node('strong',`${line.percent}%`));
      if (line.notes.length) value.append(node('span',line.notes.join(' · '),'household-item-meta household-numbers-notes'));
      list.append(node('dt',label),value);
    }
    body.append(list);
  }
  function planningNumbers() {
    const mine = byId('household-numbers-mine'), theirs = byId('household-numbers-partner');
    let own = null;
    if (owner()) try { own = PlanAuthority.planningNumbers(); } catch { /* unavailable is honest */ }
    const shown = own?.status === 'ready' ? {streak:own.streak, days7:own.days7, days30:own.days30} : own?.status || null;
    if (changed(mine,[owner(),shown])) {
      if (own?.status === 'ready') numbersColumn(mine,'You',own);
      else {
        mine.append(node('h3','You','household-numbers-name'));
        note(mine, !owner() ? 'Sign in to see your numbers.'
          : own?.status === 'loading' ? 'Loading your plans. The numbers appear when all of them are on this device.'
          : own?.status === 'paused' ? 'Paused: your devices saved different Plan-by deadlines. Save one in Settings to continue.' : 'Your numbers are not available yet.');
      }
    }
    const view = model.partnerNumbers(partnerInput());
    if (!changed(theirs,[owner(),view])) return tickStamps(theirs);
    const name = view.name || 'Partner', they = view.name || 'Your partner';
    if (view.state === 'ready') {
      numbersColumn(theirs,name,view.planning);
      if (view.old) note(theirs, `These are not today’s numbers. ${they} hasn’t sent new ones today.`);
      stamp(theirs,'Updated ',view.updatedAt);
      return;
    }
    const messages = {
      'not-linked':'Connect a partner in Settings › Partner to see their numbers here.',
      loading:'Loading…',
      unavailable:'Not available. Partner sharing has to be connected on both sides in Settings › Partner.',
      'not-published':`${they} hasn’t shared a day yet.`,
      'not-shared':`${they} isn’t sharing planning numbers. They come with their tasks and activities, in their own Settings › Partner.`,
      none:`No numbers from ${view.name || 'your partner'} yet. They appear after ChronaSense is opened and updated on their side.`
    };
    theirs.append(node('h3',name,'household-numbers-name'));
    note(theirs, messages[view.state] || 'The shared numbers could not be read safely.');
  }

  // ── Column 3: food (viewer's own Meal Prep account; read only) ──
  function connectForm(body) {
    const form = node('form',null,'household-connect');
    form.setAttribute('aria-label','Connect Meal Prep');
    const email = node('input'); email.type = 'email'; email.autocomplete = 'username'; email.required = true;
    email.value = ownerEmail(); email.setAttribute('aria-label','Meal Prep email');
    const password = node('input'); password.type = 'password'; password.autocomplete = 'current-password'; password.required = true;
    password.setAttribute('aria-label','Meal Prep password'); password.placeholder = 'Meal Prep password';
    const submit = node('button','Connect Meal Prep','btn sm primary'); submit.type = 'submit';
    form.append(email,password,submit);
    form.addEventListener('submit', async event => {
      event.preventDefault(); submit.disabled = true;
      try { await foodSource.connect(email.value, password.value); }
      catch (err) { showToast(err.message); submit.disabled = false; }
      password.value = '';
    });
    body.append(form);
  }
  function food() {
    const body = byId('household-food-body');
    if (!owner()) { if (changed(body,'signed-out')) note(body,'Sign in to see food at home.'); return; }
    const today = getDateInTZ(Date.now(), viewerZone());
    const view = model.food(foodSource ? foodSource.snapshot(today) : {state:'not-configured'});
    if (!changed(body,[owner(),view])) return tickStamps(body);
    const messages = {
      'not-configured':'Meal Prep is not connected on this device yet.',
      connecting:'Connecting to Meal Prep…', loading:'Loading food from Meal Prep…',
      mismatch:'That Meal Prep account does not match this ChronaSense account. Use the same email.',
      refused:'Meal Prep refused access to this account’s food.',
      stale:'Offline: Meal Prep could not confirm current food. Nothing is shown until it reconnects.',
      'no-account-data':'This Meal Prep account has no kitchen data yet.',
      error:'Food could not be read safely from Meal Prep. Nothing is shown rather than a partial list.'
    };
    if (view.state === 'signed-out' || view.state === 'mismatch') {
      if (view.state === 'mismatch') note(body, messages.mismatch);
      note(body,'Sign in with your Meal Prep account to see the food at home. Read only.');
      connectForm(body); return;
    }
    if (view.state !== 'ready') { note(body, messages[view.state] || messages.error); return; }
    if (view.updatedAt) stamp(body,'Read only · Meal Prep updated ',view.updatedAt); else note(body,'Read only · from your Meal Prep account');
    body.append(node('h3','Ready to eat'));
    if (!view.meals.length) note(body,'No prepared meals available.');
    const meals = node('ul',null,'household-list household-meals'); body.append(meals);
    for (const meal of view.meals.slice(0,3)) {
      const freshness = meal.daysLeft == null ? 'Freshness unknown' : meal.daysLeft === 0 ? 'Use today' : `${meal.daysLeft} ${meal.daysLeft === 1 ? 'day' : 'days'} left`;
      const urgency = meal.daysLeft == null ? '' : meal.daysLeft <= 0 ? ' is-urgent' : meal.daysLeft <= 1 ? ' is-soon' : '';
      const portions = meal.portions == null ? 'Portions unknown' : `${meal.portions} ${meal.portions === 1 ? 'portion' : 'portions'}`;
      const row = node('li', null, 'household-meal');
      row.append(node('div', meal.name, 'household-item-title'), node('span', freshness, `household-badge${urgency}`),
        node('div', `${portions} · ${meal.storage}`, 'household-item-meta'));
      meals.append(row);
    }
    const openMeal = node('a','Open Meal Prep ↗','household-meal-link');
    openMeal.href = 'https://shinyamadasan.github.io/Meal-Prep/'; openMeal.target = '_blank'; openMeal.rel = 'noopener noreferrer';
    body.append(openMeal);
    body.append(action('Disconnect Meal Prep', () => foodSource.disconnect(), 'ghost household-disconnect'));
  }

  // One hold for each start of the app, 3 s at most: coming back to My Day never hides the cards again, also when no answer ever comes.
  let hold = 'none';
  function holdBack(root, waiting) {
    if (waiting && hold === 'none') { hold = 'on'; setTimeout(() => { hold = 'over'; root.classList.remove('is-loading'); }, 3000); }
    if (!waiting && hold === 'on') hold = 'over';
    root.classList.toggle('is-loading', hold === 'on');
  }
  function refresh() {
    if (!mounted) mounted = mount();
    if (!mounted) return;
    foodSource?.bind(owner(), ownerEmail());
    const root = byId('household-dashboard'); root.hidden = !isViewingToday();
    placeTimeline(!root.hidden);
    // Until the plans are here the cards below would show an empty day and then jump. household-my-day.css holds them back.
    holdBack(root, owner() ? !globalThis.PlanAuthority?.current() || globalThis.planningHistoryState?.() === 'loading'
      : document.documentElement.dataset.signinState === 'restoring'); // that word stays after a sign-in, so it counts only while there is no account
    const yesterday = byId('household-yesterday'); // another account's tasks never wait here for the next redraw of the card
    if (yesterday.childElementCount && yesterday.dataset.pcOwner !== (owner() || '')) { yesterday.replaceChildren(); yesterday.hidden = true; }
    if (root.hidden) { showRunningSince(null); partnerTasks(); planningNumbers(); return; } // TASK-105: a withdrawn or signed-out partner's text never waits in the hidden card
    captureAccount(); planningAndTimer(); ownTasks(); partnerTasks(); planningNumbers(); remember(); food();
    const nudge = byId('partner-card')?.querySelector('[onclick="sendNudge()"]');
    if (nudge) { nudge.textContent = 'Nudge · live encouragement'; nudge.title = 'Short-lived in-app encouragement, not a task reminder or reliable offline delivery.'; }
    restoreFocus();
  }
  globalThis.HouseholdMyDay = Object.freeze({refresh, openTools: details, focusTask});
  foodSource?.subscribe(refresh);
  refresh();
  // Account rebinds refresh this view independently before other panels; normal renders refresh it too.
  // Day rollover, sign-out and running-timer labels are re-checked even without a source event.
  setInterval(refresh, 2000);
})();
