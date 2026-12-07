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
    // A held command's span: the longest part no confirmed tracked interval in R covers ("Log this time" offers only that).
    if (result?.outcome === 'held' && Array.isArray(result.span) && !Object.hasOwn(result, 'uncovered')) {
      result.uncovered = uncoveredIntervals(result.span[0], result.span[1], raw)[0] || null;
    }
    return result;
  }
  function classifyStale(op, raw, ctx) {
    const same = ctx.same || sameDefault, reason = Object.hasOwn(ctx, 'reason') ? ctx.reason : op?.reason ?? null;
    if (!op?.input || op.input.compacted || /^legacy-/.test(op.input.name || '') || op.input.name === 'hydrate-accounting') return null;
    const k = kind(op);
    if (!k) {
      // Entry edits planned on a record that changed since: no automatic rule; held, visible, non-blocking (T2).
      if (EDIT_REASONS.has(reason) && !isTimerCommand(op)) return held('edit-source-changed', 'U', op);
      // Any other staged timer change (switch, Away, Break, reset) planned on a stale timer: no automatic rule in M2.
      // Held instead of a blocking conflict, because Keep server version is no longer offered for timer commands.
      if (STALE_REASONS.has(reason) && op.input.timer && !op.input.focus && !String(op.input.name || '').startsWith('focus-')) {
        const land = landing(op, raw, same);
        if (land.landed === true) return verdict('applied', 'operation-on-server', land.proof, { serverTimer: summarize(raw?.timer) });
        const entry = logged(op)[0];
        return held('timer-command-stale', land.proof, op, { serverTimer: summarize(raw?.timer), span: entry ? [entry.tsStart, entry.ts] : null });
      }
      return null;
    }
    if (!STALE_REASONS.has(reason)) return null;
    const land = landing(op, raw, same);
    const server = summarize(raw?.timer);
    if (land.landed === true) return verdict('applied', 'operation-on-server', land.proof, { serverTimer: server });
    if (land.proof === 'identity-ambiguous') return held('operation-identity-ambiguous', land.proof, op, { serverTimer: server });
    const owner = op.owner, basis = basisOf(op, ctx), tolerance = ctx.seamToleranceMs ?? 60000;
    // A chained ordinary command whose predecessor did not apply (superseded or not proven) is never planned alone.
    if (op.input.ordinary && op.dependsOn) {
      const parent = (ctx.history || []).find(item => item.id === op.dependsOn);
      if (!parent || parent.phase !== 'local-applied') {
        const entry = logged(op)[0];
        return held('predecessor-not-applied', land.proof, op, { serverTimer: server,
          span: entry ? [entry.tsStart, entry.ts] : null });
      }
    }
    if (k === 'start' || k === 'resume' || k === 'takeover') {
      if (op.input.records?.length) return null; // never true for these kinds; fail closed to previous behaviour
      if (land.proof === 'N1' && timeNeutral(basis, raw, owner, same)) return verdict('rebase', 'time-neutral-change', 'N1', { serverTimer: server });
      if (k === 'resume' && land.proof === 'N1' && sameSession(raw?.timer, basis.timer, same)
        && auxNeutral(raw?.awayState, basis.awayState, owner, same) && auxNeutral(raw?.breakState, basis.breakState, owner, same)) {
        return verdict('rebase', 'same-session', 'N1', { serverTimer: server });
      }
      const extra = { serverTimer: server };
      if (k === 'start') {
        const end = Math.max(op.at, Number.isSafeInteger(ctx.observedAt) ? ctx.observedAt : op.at);
        extra.span = [op.at, end];
        extra.uncovered = uncoveredIntervals(op.at, end, raw)[0] || null;
      }
      return verdict('superseded', `${k}-overtaken`, land.proof, extra);
    }
    if (k === 'stop') {
      const entry = logged(op)[0] || null;
      const end = op.input.ordinary?.endpoint ?? entry?.ts ?? op.at;
      const r = raw?.timer, b = basis.timer;
      const auxOk = auxNeutral(raw?.awayState, basis.awayState, owner, same) && auxNeutral(raw?.breakState, basis.breakState, owner, same);
      if (land.proof === 'N1' && sameSession(r, b, same) && auxOk && (!entry || entry.tsStart === r.taskStartTime && end >= r.taskStartTime)) {
        return verdict('rebase', 'same-session', 'N1', { serverTimer: server });
      }
      const ended = !(r?.running && r.ownerRoom === b?.ownerRoom && r.taskStartTime === b?.taskStartTime && r.lastTask === b?.lastTask);
      if (!ended) return held('session-changed', land.proof, op, { serverTimer: server, span: entry ? [entry.tsStart, entry.ts] : null });
      if (!entry) return verdict('superseded', 'session-ended-elsewhere', land.proof, { serverTimer: server });
      const other = Object.values(raw?.entries || {}).find(item => item && !item.deleted && !item.missed
        && item.tsStart === entry.tsStart && item.activity === entry.activity && finite(item.ts) && Math.abs(item.ts - end) <= tolerance);
      if (other) return verdict('superseded', 'already-logged-by-another-device', land.proof, { serverTimer: server,
        loggedBy: other._csWrite?.operationId ?? null, loggedTo: other.ts, loggedDevice: r?.updatedBy ?? null });
      return held('session-ended-elsewhere', land.proof, op, { serverTimer: server, span: [entry.tsStart, entry.ts] });
    }
    // ping / automatic-log observed by the owner device after another device ended or replaced its session.
    const facts = op.input.observation?.facts || {}, r = raw?.timer, b = basis.timer;
    const session = facts.session ?? b?.trackingStartedAt ?? b?.taskStartTime ?? null;
    if (r?.running && r.ownerDeviceId === op.device && (r.trackingStartedAt || r.taskStartTime) === session) return null;
    // The observed span: an auto-logged block, or a ping's claim that the session still ran from its start to `at`.
    const span = k === 'automatic-log' && facts.entry ? [facts.entry.tsStart, facts.entry.ts] : [session ?? op.at, op.at];
    if (!finite(span[0]) || !finite(span[1])) return held('session-ended-elsewhere', land.proof, op, { serverTimer: server });
    if (!uncoveredIntervals(span[0], span[1], raw).length) return verdict('superseded', 'session-ended-elsewhere', land.proof, { serverTimer: server });
    return held('session-ended-elsewhere', land.proof, op, { serverTimer: server, span: k === 'automatic-log' ? span : null });
  }

  root.TimerCommand = { VERSION, STALE_REASONS, EDIT_REASONS, kind, isTimerCommand, domain, disjoint, namesOperation, landing,
    sameSession, auxNeutral, timeNeutral, basisOf, uncoveredIntervals, classify };
})(globalThis);
