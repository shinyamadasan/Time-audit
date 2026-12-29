// TASK-065 (M2): send-time classification of stale timer commands. Classic script, no DOM, no storage, no time
// arithmetic beyond interval coverage. Loaded after accounting-command.js. Design: M2_DESIGN_20261207.md §2.
//
// A stale command is one whose frozen basis B (the server timer/Away/Break it was planned on) no longer equals the
// fresh authoritative read R made under the account lock. classify() decides, from R alone, what the command's
// ORIGINAL intent means now:
//   applied    its own write is on the server (L): settle through the normal ACK/projection path;
//   rebase     never sent (N1) and the change is time-neutral or only pings of the same session: plan the same intent,
//              same op id, against R;
//   superseded proven overtaken (another device's session or its logged Stop): archive the original, fence, follow R;
//   held       ambiguous (time may be at stake): keep it durable and visible, never re-send, let the user decide.
// null means "not a stale timer command": the caller keeps its previous behaviour unchanged.
(function (root) {
  'use strict';
  const VERSION = 1;
  const TIMER_PATHS = ['timer', 'awayState', 'breakState'];
  // Fields a ping (or the owner re-stamping the same session) may change without changing the session.
  const PING_FIELDS = new Set(['startedAt', 'blockStartTime', 'updatedAt', '_csWrite']);
  // Prepare/settle reasons that mean "the basis is stale". Any other conflict reason is not classified here.
  const STALE_REASONS = new Set(['ordinary-timer-source-changed', 'ordinary-auxiliary-source-changed',
    'ordinary-predecessor-unproven', 'ordinary-continuation-changed', 'timer-revision-changed', 'timer-source-changed',
    'awayState-revision-changed', 'breakState-revision-changed', 'awayState-source-changed', 'breakState-source-changed',
    'active-timer-unproven', 'original-source-changed', 'observation-timer-source-changed', 'observation-session-changed',
    'automatic-task-source-changed']);
  // An entry edit planned on a record another writer changed since: no automatic rule (rebasing edits is M5).
  const EDIT_REASONS = new Set(['entry-source-changed', 'physical-source-changed', 'redemption-source-changed']);
  const OBSERVATION_TIMER = ['ping', 'automatic-log', 'recovery', 'break-end'];
  const sameDefault = (a, b) => root.TimeAckCore.same(a, b);
  const pathValue = (tree, path) => path.split('/').reduce((node, part) => node?.[part], tree) ?? null;
  const revision = value => value?._csWrite?.revision || 0;
  const entryKey = key => String(key).replace(/^e_/, '');
  const finite = value => typeof value === 'number' && Number.isFinite(value);

  /** The timer-command kind of an operation, or null when it is not one this module classifies. */
  function kind(op) {
    const input = op?.input || {};
    if (input.compacted) return null;
    if (input.ordinary?.v === 1 && ['start', 'stop', 'resume'].includes(input.ordinary.kind)) return input.ordinary.kind;
    if (input.name === 'takeover-timer' && input.timer) return 'takeover';
    if (input.name === 'stop-and-log' && input.timer && input.timer.running === false) return 'stop';
    if (input.observation && ['ping', 'automatic-log'].includes(input.name)) return input.name;
    // TASK-127: an answer to "Timer was running" logs the session until it was closed, or like a ping no time at all.
    if (input.observation && input.name === 'recovery') return input.observation.facts?.entry ? 'automatic-log' : 'ping';
    return null;
  }
  const isTimerCommand = op => !!op?.input && (!!kind(op) || !!op.input.timer || !!op.input.ordinary
    || OBSERVATION_TIMER.includes(op.input.name) || String(op.input.name || '').startsWith('focus-'));

  /** Paths an operation writes or guards (its domain). Unknown shapes claim everything ('*'). Entry aliases fold. */
  function domain(op) {
    const paths = new Set(), input = op?.input || {};
    for (const path of Object.keys(op?.proposal?.patch || {})) paths.add(path.startsWith('entries/') ? `entries/${entryKey(path.slice(8))}` : path);
    if (isTimerCommand(op)) TIMER_PATHS.forEach(path => paths.add(path));
    for (const record of input.records || []) {
      paths.add(record.store === 'entries' ? `entries/${entryKey(record.id)}` : `focusRedemptions/r_${record.id}`);
    }
    const entry = input.observation?.facts?.entry;
    if (entry?.id != null) paths.add(`entries/${entryKey(entry.id)}`);
    if (!paths.size) paths.add('*');
    return [...paths].sort();
  }
  function disjoint(a, b) {
    const left = new Set(a);
    if (left.has('*') || b.includes('*')) return false;
    return !b.some(path => left.has(path));
  }

  /** True when any timer, Away/Break, entry or redemption record on the server carries this operation id. */
  function namesOperation(raw, id) {
    const named = value => value?._csWrite?.operationId === id;
    if (TIMER_PATHS.some(path => named(raw?.[path]))) return true;
    return Object.values(raw?.entries || {}).some(named) || Object.values(raw?.focusRedemptions || {}).some(named);
  }

  /**
   * Did the operation's write land? { landed: true, proof: 'L-exact'|'L-id' } | { landed: false, proof: 'N1'|'N2'|'N3' }
   * | { landed: null, proof: 'U' } | { landed: null, proof: 'identity-ambiguous' } (an unsent op named on the server).
   * Every N proof is independent of clocks: N1 never sent; N2 a created entry is absent (entries are never removed,
   * the rules require newData.exists()); N3 the revision slot base+1 went to another writer (CAS forbids ours).
   */
  function landing(op, raw, same = sameDefault) {
    const patch = op?.proposal?.patch || null;
    if (patch && Object.keys(patch).length && Object.entries(patch).every(([path, value]) => same(pathValue(raw, path), value))) {
      return { landed: true, proof: 'L-exact' };
    }
    const named = namesOperation(raw, op.id);
    if (!patch) return named ? { landed: null, proof: 'identity-ambiguous' } : { landed: false, proof: 'N1' };
    if (named) return { landed: true, proof: 'L-id' };
    if (op.phase === 'sealed' && op.attempts === 0) return { landed: false, proof: 'N1' };
    for (const path of Object.keys(patch)) {
      if (!path.startsWith('entries/') || op.proposal.before?.[path] != null) continue;
      const key = entryKey(path.slice(8));
      if (!Object.hasOwn(raw?.entries || {}, key) && !Object.hasOwn(raw?.entries || {}, `e_${key}`)) return { landed: false, proof: 'N2' };
    }
    for (const [path, value] of Object.entries(patch)) {
      const meta = value?._csWrite, now = pathValue(raw, path)?._csWrite;
      if (meta && now && now.revision === meta.revision && now.operationId !== op.id) return { landed: false, proof: 'N3' };
    }
    return { landed: null, proof: 'U' };
  }

  /** Same running session: identical except for ping fields. Focus sessions are never "the same" here. */
  function sameSession(a, b, same = sameDefault) {
    if (!a?.running || !b?.running || a.mode === 'focus' || b.mode === 'focus') return false;
    if (!['ownerRoom', 'ownerDeviceId', 'taskStartTime', 'trackingStartedAt', 'lastTask'].every(field => same(a[field] ?? null, b[field] ?? null))) return false;
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].every(field => PING_FIELDS.has(field) || same(a[field] ?? null, b[field] ?? null));
  }
  // An Away/Break record changed only by an inactive re-stamp (inactive before and after, newer revision): no time.
  function auxNeutral(now, before, owner, same = sameDefault) {
    if (same(now ?? null, before ?? null)) return true;
    return !!now && now.active !== true && before?.active !== true
      && (now.ownerRoom == null || now.ownerRoom === owner) && revision(now) > revision(before);
  }
  /** R.timer equals B.timer exactly and Away/Break differ only by inactive re-stamps (the 87be0b4 shape). */
  function timeNeutral(basis, raw, owner, same = sameDefault) {
    return same(raw?.timer ?? null, basis.timer ?? null)
      && auxNeutral(raw?.awayState, basis.awayState, owner, same) && auxNeutral(raw?.breakState, basis.breakState, owner, same);
  }

  /** The frozen basis B the command was planned on. */
  function basisOf(op, ctx = {}) {
    const input = op.input || {}, before = op.proposal?.before;
    if (before) return { timer: before.timer ?? input.timerBefore ?? null,
      awayState: Object.hasOwn(before, 'awayState') ? before.awayState : input.auxBefore?.awayState ?? null,
      breakState: Object.hasOwn(before, 'breakState') ? before.breakState : input.auxBefore?.breakState ?? null };
    if (input.observation) return { timer: input.observation.source?.timer ?? null,
      awayState: input.observation.source?.awayState ?? null, breakState: input.observation.source?.breakState ?? null };
    const parent = op.dependsOn && input.ordinary ? (ctx.history || []).find(item => item.id === op.dependsOn) : null;
    const patch = parent?.phase === 'local-applied' ? parent.proposal?.patch : null;
    return { timer: patch?.timer || input.timerBefore || null,
      awayState: patch?.awayState || input.auxBefore?.awayState || null, breakState: patch?.breakState || input.auxBefore?.breakState || null };
  }

  /** Confirmed tracked intervals in R: non-deleted entries and the running session (open-ended). */
  function trackedIntervals(raw) {
    const intervals = [];
    for (const entry of Object.values(raw?.entries || {})) {
      if (!entry || entry.deleted || entry.missed || !finite(entry.ts)) continue;
      const start = finite(entry.tsStart) ? entry.tsStart : entry.ts - (entry.blockIntervalMin || 0) * 60000;
      if (entry.ts > start) intervals.push([start, entry.ts]);
    }
    const timer = raw?.timer;
    if (timer?.running) {
      const start = [timer.trackingStartedAt, timer.taskStartTime, timer.blockStartTime, timer.startedAt].filter(finite);
      if (start.length) intervals.push([Math.min(...start), Infinity]);
    }
    // TASK-128: an Away or a break that is on becomes an entry when it ends; until then its time is taken as well.
    for (const state of [raw?.awayState, raw?.breakState]) if (state?.active === true && finite(state.startedAt)) intervals.push([state.startedAt, Infinity]);
    return intervals.sort((a, b) => a[0] - b[0]);
  }
  /** Parts of [start, end] no confirmed tracked interval in R covers, longest first. */
  function uncoveredIntervals(start, end, raw) {
    if (!finite(start) || !finite(end) || end <= start) return [];
    const gaps = [];
    let cursor = start;
    for (const [from, to] of trackedIntervals(raw)) {
      if (to <= cursor) continue;
      if (from >= end) break;
      if (from > cursor) gaps.push([cursor, Math.min(from, end)]);
      cursor = Math.max(cursor, to);
      if (cursor >= end) break;
    }
    if (cursor < end) gaps.push([cursor, end]);
    return gaps.sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]) || a[0] - b[0]);
  }

  // TASK-065 rework (review must-fix 2): proofs an automatic archive needs. Q1 archives only a command PROVEN overtaken by
  // another device, so the outcome must be proven not landed (N1/N2/N3, never U) AND the server timer must have been
  // changed since the basis by a different device: its running session's owner, or the writer of its stop.
  const NOT_LANDED = new Set(['N1', 'N2', 'N3']);
  function peerOvertook(op, raw, basis) {
    const now = raw?.timer;
    if (!now || now._csWrite?.operationId === op.id || revision(now) <= revision(basis?.timer)) return false;
    const by = now.running ? now.ownerDeviceId : now.updatedBy;
    return typeof by === 'string' && !!by && by !== op.device;
  }
  // A conflict on a non-Focus timer command that comes from the server copy of one of its paths. Such a command is never
  // offered "Keep server version" (review must-fix 6): it is held for review instead of left as a blocking conflict.
  const SERVER_SOURCE = reason => typeof reason === 'string' && (EDIT_REASONS.has(reason) || /-(source|revision)-changed$/.test(reason));
  const isFocus = op => !!op?.input?.focus || String(op?.input?.name || '').startsWith('focus-') || op?.input?.timer?.mode === 'focus';

  /**
   * TASK-128 (DECISIONS #85): may a Start that follows a press which was not applied go on by itself, with its own start? Only when that
   * takes nothing from anybody: no session, Away, break or Focus on the server, and no logged time after its start (`cover`: what counts).
   * The work that goes on after a break (`break-end`) is begun at that end, so the same holds for it.
   * And only when a person's own press on that device began it. What began by itself is kept and offered: nobody may have been there.
   */
  const byItself = op => op?.input?.observation?.facts?.automatic === true || String(op?.eventKey || '').startsWith('auto-start:');
  function startStands(op, raw, cover = raw) {
    return !byItself(op) && (kind(op) === 'start' || op?.input?.name === 'break-end') && !!raw?.timer && raw.timer.running !== true && (raw.timer.ownerRoom == null || raw.timer.ownerRoom === op.owner)
      && raw.awayState?.active !== true && raw.breakState?.active !== true
      && !trackedIntervals({ entries: cover?.entries }).some(([, end]) => end > op.at);
  }

  const logged = op => (op.input.records || []).filter(record => record.store === 'entries' && record.after && !record.after.deleted
    && !record.before).map(record => record.after);
  const summarize = timer => timer ? { revision: revision(timer), operationId: timer._csWrite?.operationId ?? null,
    updatedBy: timer.updatedBy ?? null, running: !!timer.running, lastTask: timer.lastTask ?? null,
    taskStartTime: timer.taskStartTime ?? null, ownerDeviceId: timer.ownerDeviceId ?? null } : null;
  const verdict = (outcome, reason, proof, extra = {}) => ({ v: VERSION, outcome, reason, proof, ...extra });
  const held = (reason, proof, op, extra = {}) => verdict('held', reason, proof, { domain: domain(op), ...extra });

  /**
   * Classify a stale command against R. ctx: { same, reason (the conflict that brought it here), history,
   * observedAt (provisional observation of a Start), seamToleranceMs }.
   */
  function classify(op, raw, ctx = {}) {
    const result = classifyStale(op, raw, ctx);
    // Every part of the command's span that no confirmed tracked interval in R covers, exactly (no seam tolerance):
    // `gaps` (all of them) and `uncovered` (the longest, kept for the previous build's readers).
    if (result && Array.isArray(result.span) && result.span.every(finite)) {
      result.gaps = uncoveredIntervals(result.span[0], result.span[1], ctx.cover || raw).sort((a, b) => a[0] - b[0]);
      result.uncovered = [...result.gaps].sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]) || a[0] - b[0])[0] || null;
    } else if (result && (result.outcome === 'held' || result.outcome === 'superseded')) {
      result.gaps = result.gaps || []; if (!Object.hasOwn(result, 'uncovered')) result.uncovered = null;
    }
    return result;
  }
  /** Gaps of `span` in R (exact, sorted by start). Used to re-check coverage when the user logs held time. */
  function gapsIn(span, raw) {
    if (!Array.isArray(span) || !span.every(finite)) return null;
    return uncoveredIntervals(span[0], span[1], raw).sort((a, b) => a[0] - b[0]);
  }
  // A direct Switch also creates a Break entry. Keep that conflict for an explicit End.
  // A ticker carries no user intent, so it can follow any proven completion of its Break.
  function breakEndConfirmed(op, raw) {
    const { source, facts, frame } = op.input.observation || {};
    const timer = raw?.timer, current = raw?.breakState;
    // Older clients captured the resumed timer before the UI refreshed. Use the displayed
    // interval only when the server still has that same End or a ping on its resumed task.
    const received = source?.timer?.running === true;
    const pause = received ? { active: frame?.breakActive, ownerRoom: frame?._breakStateOwner,
      startedAt: frame?.breakStartTs, endsAt: frame?.breakEndsAt } : source?.breakState;
    if (!pause?.active || pause.ownerRoom !== op.owner || pause.startedAt !== facts?.startedAt
      || !finite(pause.startedAt) || !finite(pause.endsAt) || pause.endsAt <= pause.startedAt
      || (!received && source.timer?.running !== false) || source.timer.ownerRoom !== op.owner
      || current?.ownerRoom !== op.owner || timer?.ownerRoom !== op.owner) return false;

    const timerSteps = revision(timer) - revision(source.timer), breakSteps = revision(current) - revision(source.breakState);
    const stamp = current._csWrite?.operationId;
    if (!stamp || !finite(current.updatedAt)) return false;
    if (received) {
      if (timerSteps !== 0 || source.timer._csWrite?.operationId !== stamp) return false;
    } else if (breakSteps < 1 || timerSteps < 1) return false;
    const direct = received || timerSteps === 1;
    if (direct) {
      if ((!received && breakSteps !== 1) || current.active !== false || timer._csWrite?.operationId !== stamp) return false;
      const task = received ? frame.currentTask : source.timer.lastTask;
      if ((received || facts.automatic !== true) && (!timer.running || timer.mode || timer.lastTask !== task
        || timer.taskStartTime !== current.updatedAt || !timer.ownerDeviceId
        || timer.ownerDeviceId !== current.startedBy || timer.ownerDeviceId !== timer.updatedBy)) return false;
    }

    // A timer write re-stamps even a guard-only breakState. Stop can change updatedAt and a new
    // Break replaces the state altogether. The surviving receipt is the original, unedited row.
    const rows = Object.entries(raw.entries || {}).filter(([, row]) => row?.tsStart === pause.startedAt
      && row.activity === 'Break' && row.energy === 'recovery' && !row.deleted && !row.missed);
    if (!rows.length) return !received && direct && current.updatedAt === pause.startedAt;
    if (rows.length !== 1) return false;
    const [key, entry] = rows[0], end = entry.ts, write = entry._csWrite;
    if (entry.retro || entry.autoLogged || !finite(end) || end <= pause.startedAt || end > pause.endsAt || entry.id !== end
      || entryKey(key) !== String(end) || !write?.operationId || write.baseExists !== false || revision(entry) !== 1) return false;
    if (received || breakSteps === 1) {
      const pinged = received && timer.blockStartTime > current.updatedAt && timer.blockStartTime === timer.updatedAt
        && timer.startedAt === timer.blockStartTime;
      return current.active === false && (write.operationId === stamp || pinged) && end === Math.min(current.updatedAt, pause.endsAt)
        && (direct || timer.updatedAt > current.updatedAt);
    }
    return timerSteps > 1 && timer._csWrite?.operationId === stamp && write.operationId !== stamp
      && (current.active === false ? current.updatedAt >= end : current.active === true && current.startedAt >= end);
  }

  function classifyStale(op, raw, ctx) {
    const same = ctx.same || sameDefault, reason = Object.hasOwn(ctx, 'reason') ? ctx.reason : op?.reason ?? null;
    if (!op?.input || op.input.compacted || /^legacy-/.test(op.input.name || '') || op.input.name === 'hydrate-accounting') return null;
    const k = kind(op);
    const entrySpan = () => { const entry = logged(op)[0]; return entry ? [entry.tsStart, entry.ts] : null; };
    // A Start has no end of its own: the page says up to when this session ran here (`began`), else it was last seen running.
    const startSpan = () => (k !== 'start' ? null : Array.isArray(ctx.began) ? ctx.began : [op.at, Math.max(op.at, Number.isSafeInteger(ctx.observedAt) ? ctx.observedAt : op.at)]);
    if (!k && isFocus(op)) return overtakenFocus(op, raw, ctx, reason, same);
    if (!k) {
      if (op.input.name === 'break-end' && (STALE_REASONS.has(reason) || reason === 'break-source-changed')) {
        const land = landing(op, raw, same), over = NOT_LANDED.has(land.proof) && breakEndConfirmed(op, raw);
        // TASK-128: another device ended this break first, or went on with something else. The work that went on here is not that device's:
        // it goes on where nobody has any of its time (startStands), else it is kept with its known start. A break that two devices see end by itself at
        // the same moment is not that: the work must have run here for a minute.
        const ran = Array.isArray(ctx.began) && (!byItself(op) || ctx.began[1] - ctx.began[0] >= 60000);
        const peer = peerOvertook(op, raw, basisOf(op, ctx));
        if (NOT_LANDED.has(land.proof) && ran && (peer || !over)) {
          if (!peer) return held('not-overtaken-by-peer', land.proof, op, { serverTimer: summarize(raw.timer), span: ctx.began });
          if (land.proof === 'N1' && startStands(op, raw, ctx.cover || raw)) return verdict('rebase', 'server-idle', 'N1', { serverTimer: summarize(raw.timer) });
          if (uncoveredIntervals(ctx.began[0], ctx.began[1], ctx.cover || raw).length) {
            return held('session-ended-elsewhere', land.proof, op, { serverTimer: summarize(raw.timer), span: ctx.began });
          }
          return verdict('superseded', 'break-already-ended', land.proof, { serverTimer: summarize(raw.timer), span: null });
        }
        if (over) return verdict('superseded', 'break-already-ended', land.proof, { serverTimer: summarize(raw.timer), span: null });
      }
      // Entry edits planned on a record that changed since: no automatic rule; held, visible, non-blocking (T2).
      if (EDIT_REASONS.has(reason) && !isTimerCommand(op)) return held('edit-source-changed', 'U', op);
      // Any other staged timer change (switch, Away, Break, reset) planned on a stale timer, or whose own entry path
      // changed on the server: no automatic rule in M2. Held, never a blocking conflict with "Keep server version".
      // The end of an Away names no timer, but another device can have ended that Away too (TASK-120 round 4): what was pressed
      // after it here waits behind it, so it may not block either.
      if ((STALE_REASONS.has(reason) || SERVER_SOURCE(reason)) && (op.input.timer || op.input.name === 'end-away') && !isFocus(op)) {
        const land = landing(op, raw, same);
        if (land.landed === true) return verdict('applied', 'operation-on-server', land.proof, { serverTimer: summarize(raw?.timer) });
        return held('timer-command-stale', land.proof, op, { serverTimer: summarize(raw?.timer), span: entrySpan() });
      }
      return null;
    }
    const stale = STALE_REASONS.has(reason);
    if (!stale && !(SERVER_SOURCE(reason) && !isFocus(op))) return null;
    const land = landing(op, raw, same);
    const server = summarize(raw?.timer);
    if (land.landed === true) return verdict('applied', 'operation-on-server', land.proof, { serverTimer: server });
    if (land.proof === 'identity-ambiguous') return held('operation-identity-ambiguous', land.proof, op, { serverTimer: server, span: entrySpan() });
    // A conflict on one of the command's own entry paths (e.g. its endpoint id taken by another entry): never sent on a
    // wrong basis and never "Keep server version" (must-fix 6).
    if (!stale) return held('timer-command-conflict', land.proof, op, { serverTimer: server, span: entrySpan() });
    const owner = op.owner, basis = basisOf(op, ctx);
    // TASK-140: pressed while the screen still showed an older session than the server timer it was noted with. Planning it again renews the
    // block clock, never the session, so it would fail the same way for ever and hold up everything behind it.
    const guard = op.input.timerGuard, now = raw?.timer;
    // The same for a Start noted with a timer that already runs.
    const otherSession = reason === 'active-timer-unproven' && now?.running === true || reason === 'timer-source-changed' && !!guard && Object.keys(guard).some(field => !(field === 'blockStartTime' && now?.running)
      && !same(guard[field] ?? null, now?.[field] ?? null));
    const proven = NOT_LANDED.has(land.proof), peer = peerOvertook(op, raw, basis);
    // A chained ordinary command whose predecessor did not apply (superseded or not proven) is never planned alone.
    if (op.input.ordinary && op.dependsOn) {
      const parent = (ctx.history || []).find(item => item.id === op.dependsOn);
      // TASK-127: a check-in or an answer that carries no time and was itself overtaken takes nothing away from the Stop behind it.
      const empty = k === 'stop' && parent?.phase === 'fenced-reconciled' && parent.device === op.device && kind(parent) === 'ping';
      if (!parent || parent.phase !== 'local-applied' && !empty) {
        // TASK-128: the session before it is over anyway, so a Start goes on where nobody else has any of its time.
        if (land.proof === 'N1' && startStands(op, raw, ctx.cover || raw)) return verdict('rebase', 'server-idle', 'N1', { serverTimer: server });
        return held('predecessor-not-applied', land.proof, op, { serverTimer: server, span: startSpan() || entrySpan() });
      }
    }
    if (k === 'start' || k === 'resume' || k === 'takeover') {
      if (op.input.records?.length) return null; // never true for these kinds; fail closed to previous behaviour
      if (land.proof === 'N1' && !otherSession && timeNeutral(basis, raw, owner, same)) return verdict('rebase', 'time-neutral-change', 'N1', { serverTimer: server });
      if (k === 'resume' && land.proof === 'N1' && !otherSession && sameSession(raw?.timer, basis.timer, same)
        && auxNeutral(raw?.awayState, basis.awayState, owner, same) && auxNeutral(raw?.breakState, basis.breakState, owner, same)) {
        return verdict('rebase', 'same-session', 'N1', { serverTimer: server });
      }
      const span = k === 'start' ? [op.at, Math.max(op.at, Number.isSafeInteger(ctx.observedAt) ? ctx.observedAt : op.at)] : null;
      // Q1: archived automatically only when PROVEN overtaken by another device. A lost ACK (U) or a change this device
      // made itself proves nothing: held, durable and visible, with its time loggable (Q2).
      if (!proven) return held('outcome-unknown', land.proof, op, { serverTimer: server, span });
      if (!peer) return held('not-overtaken-by-peer', land.proof, op, { serverTimer: server, span });
      // Any part of the span no confirmed session covers stays loggable ("Log this time") on the archived record.
      return verdict('superseded', `${k}-overtaken`, land.proof, { serverTimer: server, span });
    }
    if (k === 'stop') {
      const entry = logged(op)[0] || null;
      const end = op.input.ordinary?.endpoint ?? entry?.ts ?? op.at;
      const r = raw?.timer, b = basis.timer;
      const auxOk = auxNeutral(raw?.awayState, basis.awayState, owner, same) && auxNeutral(raw?.breakState, basis.breakState, owner, same);
      if (land.proof === 'N1' && !otherSession && sameSession(r, b, same) && auxOk && (!entry || entry.tsStart === r.taskStartTime && end >= r.taskStartTime)) {
        return verdict('rebase', 'same-session', 'N1', { serverTimer: server });
      }
      const span = entry ? [entry.tsStart, entry.ts] : null;
      const ended = !(r?.running && r.ownerRoom === b?.ownerRoom && r.taskStartTime === b?.taskStartTime && r.lastTask === b?.lastTask);
      if (!ended) return held('session-changed', land.proof, op, { serverTimer: server, span });
      if (!proven || !peer) return held(proven ? 'not-overtaken-by-peer' : 'outcome-unknown', land.proof, op, { serverTimer: server, span });
      if (!entry) return verdict('superseded', 'session-ended-elsewhere', land.proof, { serverTimer: server });
      // Logged by the other device only if its confirmed time covers this Stop's whole interval, exactly: no seam.
      if (uncoveredIntervals(entry.tsStart, end, ctx.cover || raw).length) return held('session-ended-elsewhere', land.proof, op, { serverTimer: server, span: [entry.tsStart, end] });
      const other = Object.values(raw?.entries || {}).find(item => item && !item.deleted && !item.missed && finite(item.ts)
        && finite(item.tsStart) && item.tsStart <= entry.tsStart && item.ts >= end) || null;
      return verdict('superseded', 'already-logged-by-another-device', land.proof, { serverTimer: server, span: [entry.tsStart, end],
        loggedBy: other?._csWrite?.operationId ?? null, loggedTo: other?.ts ?? null, loggedDevice: r?.updatedBy ?? null });
    }
    // ping / automatic-log observed by the owner device after another device ended or replaced its session. Nothing is
    // written for it unless its whole observed span is covered by confirmed time; otherwise it is held with that span.
    const facts = op.input.observation?.facts || {}, r = raw?.timer, b = basis.timer;
    const session = facts.session ?? b?.trackingStartedAt ?? b?.taskStartTime ?? null;
    // Both buttons were pressed (an earlier version left the question open offline): the first answer, "I closed it", ended the session.
    const first = op.input.name === 'recovery' && proven && (ctx.history || []).find(item => item.id === op.dependsOn);
    if (first && first.input?.name === 'recovery' && first.phase === 'local-applied' && first.device === op.device
      && first.input.observation?.facts?.intentional && first.input.observation.facts.session === session) {
      return verdict('superseded', 'answered-before', land.proof, { serverTimer: server, span: null });
    }
    if (r?.running && r.ownerDeviceId === op.device && (r.trackingStartedAt || r.taskStartTime) === session) {
      // A quick save in another tab of this device came first and began a new block of this session. A check-in carries no time: it is settled.
      return op.input.name === 'ping' && proven && r.updatedBy === op.device && r.taskStartTime > b?.taskStartTime
        ? verdict('superseded', 'block-already-renewed', land.proof, { serverTimer: server, span: null }) : null;
    }
    const span = k === 'automatic-log' && facts.entry ? [facts.entry.tsStart, facts.entry.ts] : [session ?? op.at, op.at];
    if (!finite(span[0]) || !finite(span[1])) return held('session-ended-elsewhere', land.proof, op, { serverTimer: server });
    // TASK-128: "No, it was accidental" said that the session still ran, after another device had ended it: it ran on here (`began`).
    if (op.input.name === 'recovery' && k === 'ping' && Array.isArray(ctx.began) && uncoveredIntervals(span[0], span[1], ctx.cover || raw).length) span[1] = Math.max(span[1], ctx.began[1]);
    if (!uncoveredIntervals(span[0], span[1], ctx.cover || raw).length) return verdict('superseded', 'session-ended-elsewhere', land.proof, { serverTimer: server, span });
    return held('session-ended-elsewhere', land.proof, op, { serverTimer: server, span });
  }

  /**
   * TASK-128 (DECISIONS #85): a Focus command whose timer another change has replaced. "Keep server version" compares with that same timer, so it
   * could never finish, and everything pressed after it stayed behind it. It is kept for review instead, like every other timer command,
   * with the time it would have logged; or settled, when another device ended that Focus and the server has all of that time.
   */
  function overtakenFocus(op, raw, ctx, reason, same) {
    // TASK-140: an entry conflict counts only when this device itself replaced the timer (Focus ended in two tabs); otherwise it keeps its own decision.
    const replaced = EDIT_REASONS.has(reason) && !!op.device && raw?.timer?.updatedBy === op.device && !same(raw?.timer ?? null, op.input.timerBefore ?? null);
    if (!STALE_REASONS.has(reason) && !replaced && !['focus-timer-source-changed', 'focus-session-changed'].includes(reason)) return null;
    const land = landing(op, raw, same), server = summarize(raw?.timer), input = op.input, r = raw?.timer;
    if (land.landed === true) return verdict('applied', 'operation-on-server', land.proof, { serverTimer: server });
    const entry = logged(op)[0] || input.observation?.facts?.entry || null;
    const span = entry ? [entry.tsStart, entry.ts] : Array.isArray(ctx.began) ? ctx.began : null;
    const proven = NOT_LANDED.has(land.proof), peer = peerOvertook(op, raw, basisOf(op, ctx));
    if (!proven || !peer) return held(proven ? 'not-overtaken-by-peer' : 'outcome-unknown', land.proof, op, { serverTimer: server, span });
    if (r?.running && r.mode === 'focus') return held('session-changed', land.proof, op, { serverTimer: server, span });
    if (span && uncoveredIntervals(span[0], span[1], ctx.cover || raw).length) return held('session-ended-elsewhere', land.proof, op, { serverTimer: server, span });
    return verdict('superseded', span ? 'already-logged-by-another-device' : 'session-ended-elsewhere', land.proof, { serverTimer: server, span });
  }

  /**
   * MF6 fallback (owner, 2026-12-09): would M2 classify a conflict with this reason at all? A stale basis, a server-source
   * change or an edit conflict is classified on the next drain (settled, rebased or held); anything else is not, and a
   * non-Focus timer command stuck on it may be given the backed-up "Keep server version".
   */
  function classifiable(op, reason = op?.reason ?? null) {
    return typeof reason === 'string' && (STALE_REASONS.has(reason) || EDIT_REASONS.has(reason) || SERVER_SOURCE(reason));
  }
  /** The time a command observed or would log: a Start's provisional observation, else the entry it writes; or null. */
  function spanOf(op, observedAt = null) {
    const input = op?.input || {};
    if (kind(op) === 'start') return [op.at, Math.max(op.at, Number.isSafeInteger(observedAt) ? observedAt : op.at)];
    const record = (input.records || []).find(item => item.store === 'entries' && item.after && !item.after.deleted
      && finite(item.after.tsStart) && finite(item.after.ts) && item.after.ts > item.after.tsStart);
    if (record) return [record.after.tsStart, record.after.ts];
    const entry = input.observation?.facts?.entry;
    return entry && finite(entry.tsStart) && finite(entry.ts) && entry.ts > entry.tsStart ? [entry.tsStart, entry.ts] : null;
  }

  // TASK-066 (owner 2026-12-09): automatic recovery for a non-Focus timer command whose conflict classify() could NOT
  // classify (it returned null). Deterministic only; anything else keeps its previous behaviour (re-planned on every
  // drain, the MF6 backed-up fallback available):
  //   superseded  a Save or automatic log that only ADDS time, proven never landed (N1/N2/N3), and every entry it would
  //               write is already fully held in R by confirmed entries of the SAME activity and energy: archiving it
  //               loses no time (the coordinator archives and reads back the original before the fence);
  //   held        a command refused because this device's clock ran backwards (CLOCK_REASONS): planning it again can
  //               never succeed and its time is not known to be held elsewhere, so it is preserved (durable, visible,
  //               never re-sent, blocks nothing) for the owner to log or archive;
  //   null        everything else, including a command whose own write is or may be on the server.
  // ctx: { same, reason, span, observedAt }.
  const ADDITIVE = ['quick-save', 'automatic-log'];
  // TASK-066 rework: the shared page clock guard (behind the block start, Away/Break start or the newest confirmed entry
  // of the session) reports 'clock-behind-recorded-time' (staged and observed commands) or 'ordinary-clock-behind'; a staged
  // command refused only at send time reports 'recorded-elsewhere-after-press' (rework 3).
  const CLOCK_REASONS = new Set(['observation-end-precedes-source', 'ordinary-end-precedes-start', 'ordinary-clock-behind',
    'clock-behind-recorded-time', 'recorded-elsewhere-after-press']);
  function addedEntries(op) {
    const input = op.input || {};
    if (input.name === 'automatic-log') { const entry = input.observation?.facts?.entry; return entry ? [entry] : null; }
    const records = (input.records || []).filter(record => record.store === 'entries');
    if (!records.length || records.some(record => !record.after || record.after.deleted)) return null;
    return records.map(record => record.after);
  }
  // Confirmed entries in R of the same activity and energy (not deleted/missed, not this command's own write).
  const sameWork = (raw, entry, id) => ({ entries: Object.fromEntries(Object.entries(raw?.entries || {}).filter(([, item]) => item
    && !item.deleted && !item.missed && item.activity === entry.activity && item.energy === entry.energy
    && item._csWrite?.operationId !== id)), timer: null });
  // TASK-066 rework (re-review should-fix 3): a command held as clock-behind is archived automatically once that is
  // deterministic: proven never landed (N1/N2/N3) and either a ping (it carries no time) or a Stop whose session R shows
  // over (stopped, or another session running) and whose own span, if any, R already holds as confirmed time of the
  // same activity and energy. Anything else stays held. ctx.held = true selects this rule (coordinator reclassifyHeld).
  function settleHeld(op, raw, land) {
    const what = kind(op);
    if (op.hold?.reason !== 'clock-behind' || !NOT_LANDED.has(land.proof) || !['stop', 'ping'].includes(what)) return null;
    const server = summarize(raw?.timer);
    if (what === 'ping') return verdict('superseded', 'held-clock-ping', land.proof, { serverTimer: server, span: null, gaps: [], uncovered: null });
    const before = op.input.before || {}, session = before.trackingStartedAt || before.taskStartTime, timer = raw?.timer;
    if (!finite(session)) return null;
    if (timer?.running && (timer.trackingStartedAt || timer.taskStartTime) === session) return null;
    const records = (op.input.records || []).filter(record => record.store === 'entries');
    if (records.some(record => !record.after || record.after.deleted)) return null;
    const covered = records.every(({ after: entry }) => finite(entry.tsStart) && finite(entry.ts) && entry.ts > entry.tsStart
      && typeof entry.activity === 'string' && !uncoveredIntervals(entry.tsStart, entry.ts, sameWork(raw, entry, op.id)).length);
    if (!covered) return null;
    const span = spanOf(op);
    return verdict('superseded', 'held-session-ended', land.proof, { serverTimer: server, span, gaps: [], uncovered: null });
  }
  function recover(op, raw, ctx = {}) {
    const input = op?.input;
    if (!input || input.compacted || /^legacy-/.test(input.name || '') || input.name === 'hydrate-accounting') return null;
    if (isFocus(op) || !isTimerCommand(op)) return null;
    const land = landing(op, raw, ctx.same || sameDefault);
    if (land.landed === true || land.proof === 'identity-ambiguous') return null;
    if (ctx.held) return settleHeld(op, raw, land);
    const span = Array.isArray(ctx.span) && ctx.span.length === 2 && ctx.span.every(finite) ? ctx.span : spanOf(op, ctx.observedAt ?? null);
    const server = summarize(raw?.timer);
    if (NOT_LANDED.has(land.proof) && ADDITIVE.includes(input.name)) {
      const added = addedEntries(op);
      const covered = !!added?.length && added.every(entry => entry && finite(entry.tsStart) && finite(entry.ts) && entry.ts > entry.tsStart
        && typeof entry.activity === 'string' && !uncoveredIntervals(entry.tsStart, entry.ts, sameWork(raw, entry, op.id)).length);
      if (covered) return verdict('superseded', 'unclassified-covered', land.proof, { serverTimer: server, span, gaps: [], uncovered: null });
    }
    const reason = Object.hasOwn(ctx, 'reason') ? ctx.reason : op.reason ?? null;
    if (!CLOCK_REASONS.has(reason)) return null;
    // An Undo restores or removes time: its span is not time to log. Rework 3 (re-review SF-B): a staged command whose
    // press check passed but whose server floor is time recorded elsewhere after the press is held with that cause.
    const cause = reason === 'recorded-elsewhere-after-press' ? 'recorded-elsewhere' : 'clock-behind';
    return held(cause, land.proof, op, { serverTimer: server, span: input.name === 'undo' ? null : span });
  }

  root.TimerCommand = { VERSION, STALE_REASONS, EDIT_REASONS, kind, isTimerCommand, isFocus, domain, disjoint, namesOperation, landing,
    sameSession, auxNeutral, timeNeutral, startStands, byItself, basisOf, uncoveredIntervals, gapsIn, peerOvertook, classify, classifiable, spanOf, recover };
})(globalThis);
