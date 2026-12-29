// Unified accounting lifecycle. Classic script; domain reducers supply all time calculations.
(function (root) {
  'use strict';
  const VERSION = 1;
  const PROTOCOL = 'staged-command-v1';
  const BASE = 'ta3-accounting-state-v1';
  const INTAKE = 'ta3-accounting-capture-v1';
  const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const pathValue = (tree, path) => path.split('/').reduce((node, part) => node?.[part], tree) ?? null;
  const pathAllowed = path => /^(timer|awayState|breakState)$/.test(path)
    || /^(entries|focusRedemptions)\/[^\x00-\x1f\x7f.#$\[\]/]+$/.test(path);

  // ── Compacted inputs (storage-growth release N) ─────────────────────────────────────────────
  // A compacted history input keeps its name and a digest of the original input in place of large
  // bodies. The digest is SHA-256 over the exact bytes TimeAckCore.same() compares
  // (JSON.stringify(canonical(stored(x)))), so "same()" and "equal digest" agree. A digest version this
  // build does not know is never equal to anything (fail closed). Callers that would otherwise throw on
  // inequality must check unknownDigest() first and retain instead of throwing.
  const DIGEST_V = 1;
  const SHA_K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  /** Synchronous SHA-256 of a string's UTF-8 bytes, as lowercase hex. */
  function sha256Hex(text) {
    const bytes = new TextEncoder().encode(text);
    const length = bytes.length, padded = new Uint8Array(((length + 9 + 63) >> 6) << 6);
    padded.set(bytes); padded[length] = 0x80;
    const view = new DataView(padded.buffer);
    view.setUint32(padded.length - 8, Math.floor(length / 0x20000000)); view.setUint32(padded.length - 4, (length << 3) >>> 0);
    const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const w = new Uint32Array(64), rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let offset = 0; offset < padded.length; offset += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4);
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, k] = h;
      for (let i = 0; i < 64; i++) {
        const t1 = (k + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + SHA_K[i] + w[i]) >>> 0;
        const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        k = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      [a, b, c, d, e, f, g, k].forEach((value, i) => { h[i] = (h[i] + value) >>> 0; });
    }
    return h.map(value => value.toString(16).padStart(8, '0')).join('');
  }
  function inputDigest(input) {
    const core = root.TimeAckCore;
    if (!core?.stored || !core?.canonical) throw Error('Accounting digest unavailable');
    return sha256Hex(JSON.stringify(core.canonical(core.stored(input))));
  }
  const unknownDigest = input => !!input?.compacted && input.digestV !== DIGEST_V;
  /** same() over two operation inputs, where either may be compacted (compared by digest). */
  function sameInputWith(same, a, b) {
    if (!a?.compacted && !b?.compacted) return same(a, b);
    if (unknownDigest(a) || unknownDigest(b)) return false;
    const digestOf = input => input.compacted ? input.digest : inputDigest(input);
    return digestOf(a) === digestOf(b);
  }
  /** The facts a repeated eventKey must agree on; compacted inputs carry it as semanticDigest. */
  function semanticInput(operation) {
    const facts = clone(operation.input.observation?.facts);
    if (!facts) return operation.input;
    if (operation.input.name === 'scheduled-log' && facts.entry) delete facts.entry.updatedAt;
    return { name: operation.input.name, facts };
  }
  // ── Bounded history (storage-growth C; flag compaction.historyCut, default off) ─────────────────
  // Old settled records leave `history`. What readers still need survives as:
  //   droppedIds[id]          -> id of a checkpoint record (phase fenced-reconciled, dependsOn null)
  //   droppedEventKeys[key]   -> semantic digest of the dropped occurrence (a re-fire with other facts is a conflict)
  // A checkpoint's settledWrites hold the observation-ancestry walk from its edge as DIGEST markers, because the
  // walk's only consumers compare a value with the ancestor's write; they never read it.
  const ANCESTOR_DIGEST = '$ancestorDigest';
  const isAncestorDigest = value => !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === 1 && typeof value[ANCESTOR_DIGEST] === 'string';
  const ancestorDigest = value => isAncestorDigest(value) ? value : { [ANCESTOR_DIGEST]: inputDigest(value) };
  /** same() where the ancestor side may be a digest marker. */
  function ancestorSameWith(same, ancestor, value) {
    if (isAncestorDigest(ancestor)) return !isAncestorDigest(value) ? inputDigest(value) === ancestor[ANCESTOR_DIGEST]
      : value[ANCESTOR_DIGEST] === ancestor[ANCESTOR_DIGEST];
    if (isAncestorDigest(value)) return ancestorSameWith(same, value, ancestor);
    return same(ancestor, value);
  }
  /** A dropped id resolves to its checkpoint; anything else to itself. */
  const resolveDropped = (state, id) => id != null && state?.droppedIds && Object.hasOwn(state.droppedIds, id) ? state.droppedIds[id] : id;
  const isCheckpoint = op => op?.input?.name === 'checkpoint';
  function sameSemanticWith(same, a, b) {
    if (!a.input?.compacted && !b.input?.compacted) return same(semanticInput(a), semanticInput(b));
    if (unknownDigest(a.input) || unknownDigest(b.input)) return false;
    const digestOf = op => op.input.compacted ? op.input.semanticDigest : inputDigest(semanticInput(op));
    return digestOf(a) === digestOf(b);
  }

  // The fields a hold changes on a queued command (TASK-065); everything else stays byte-identical.
  const HOLD_FIELDS = ['phase', 'reason', 'replannable'];
  const disjointDomains = (a, b) => {
    const left = new Set(a || ['*']);
    return !left.has('*') && !(b || ['*']).includes('*') && !(b || []).some(path => left.has(path));
  };
  const isQuotaError = error => !!error && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED'
    || error.code === 22 || error.code === 1014 || /quota/i.test(String(error.message || '')));

  // ── Room for presses (TASK-120, DECISIONS #79) ──────────────────────────────────────────────────────────────────
  // A browser gives one site 5 Mi characters of local storage. The accounting record may not use the last KEEP_FREE of
  // them: a write that would is refused as "storage full" (nothing changes, the command waits and is retried). A press is
  // captured in its own small slot and may use that room, so it is on this device even when nothing more can be sent.
  //   ROOM_SLOT  this device's kept room as a number. Written once the device comes near the line. A device that was past the
  //              line already (written by an earlier version) keeps half of what it has left, at least MIN_KEEP, so what
  //              worked yesterday does not stop today.
  const ROOM_SLOT = 'ta3-accounting-room-v1';
  const ROOM = Object.freeze({ limit: 5 * 1024 * 1024, keep: 200_000, minKeep: 60_000, low: 600_000, finish: 30_000 });
  /** Characters stored for this site: `used` without the captured presses of any account, `presses` = those. */
  function storageUse(storage) {
    let used = 0, presses = 0;
    for (let i = 0, n = storage.length; i < n; i++) {
      const slot = storage.key(i);
      if (slot == null) continue;
      let size = slot.length;
      // Counting must never be the reason that a write fails: a key that cannot be read counts by its name.
      try { size += storage.getItem(slot)?.length || 0; } catch { /* its owner reports it */ }
      if (slot.startsWith(`${INTAKE}:`)) presses += size; else used += size;
    }
    return { used, presses };
  }

  // TASK-065 (M2) options, all optional (absent = the previous behaviour exactly):
  //   classify(op, raw, ctx)  -> TimerCommand verdict | null  (send-time classification of a stale command)
  //   domain(op)              -> paths an op writes or guards (disjoint dependents of a held op may proceed)
  //   retain(owner, record, slot) -> Promise<the copy READ BACK from IndexedDB> ('original' | 'evidence' slot); the
  //                              coordinator itself compares it byte for byte (JSON text, so a dropped null, an empty
  //                              object, an extra or a missing field, or any changed value is a mismatch)
  //   settleProjection(raw, original, committed, pending) -> the confirmed-read projection of R
  //   uncovered(span, raw)    -> exact gaps of `span` no confirmed tracked time in R covers (re-checked after the fence
  //                              and before "Log this time" resolves a held command)
  //   audit(raw, operation)   -> evidence of coverage another client added between the plan and an ACKed write, or null
  //   cancellable(operation)  -> false refuses "Keep server version" for that command, checked under the lock; true keeps
  //                              the pre-M2 cancellation; 'backed-up' = the MF6 emergency fallback (owner, 2026-12-09):
  //                              only for a command still unclassified on a fresh read, originals archived first
  //   spanOf(op, observedAt)  -> the [start, end] a command observed or would log, or null (kept as evidence)
  //   recover(op, raw, ctx)   -> TASK-066: a superseded/held verdict for a stale command classify() could NOT classify
  //                              (null = keep the conflict; the MF6 fallback stays available for it)
  //   room                    -> TASK-120: { limit, keep, minKeep, low, finish } in characters (AccountingCommand.ROOM)
  //   lightInput(op, others)  -> TASK-120: the input of a first download without its copy of the server's entries, or null when
  //                              it must stay complete (the device had local time of its own; `others` = every other record)
  //   release(owner)          -> TASK-120: true if the page freed derived local copies (the spare entry cache) for the record
  function createCoordinator({ storage, lock, transport, identity, randomId, same, prepare, project, reconcile, apply, validateLocal = () => {}, validateProjection = () => {}, compaction = {},
    classify = null, domain = null, retain = null, settleProjection = null, uncovered = null, audit = null, cancellable = null, spanOf = null, recover = null, room = null, release = null, lightInput = null }) {
    // Storage fix F2: intake slots that could not be imported because local storage is full. Kept untouched.
    const stuck = new Map();
    const drains = new Map();
    const failed = new Map();
    // Perf (stabilization 2026-11-19): validation below is a pure function of the stored string, so a string
    // that already passed it is not re-validated. Every caller still gets its own freshly parsed object.
    const validatedRaw = new Map();
    const idleRaw = new Map(); // owner -> the validated text found with an empty queue (waitingSnapshot, TASK-115)
    const elided = new Set(); // no-op hydrates settled by this coordinator without a history record
    const sameInput = (a, b) => sameInputWith(same, a, b);
    function readStored(slot) {
      try { return storage.getItem(slot); }
      catch (error) { error.accountingStorageRead = true; throw error; }
    }
    const key = owner => `${BASE}:${owner}`;
    const prefix = owner => `${INTAKE}:${owner}:`;
    const validEffect = (effect, operation) => effect?.v === 1 && effect.operationId === operation.id
      && effect.owner === operation.owner && effect.device === operation.device
      && /^[a-z-]+$/.test(effect.kind) && effect.id === `${operation.id}:${effect.kind}`;
    const validSource = source => source && Array.isArray(source.outcomes)
      && source.outcomes.every(outcome => /^[A-Za-z0-9_-]{8,100}$/.test(outcome?.id) && typeof outcome.result?.ok === 'boolean')
      && new Set(source.outcomes.map(outcome => outcome.id)).size === source.outcomes.length
      && (source.result == null || source.result.ok === true);
    const attached = captured => {
      const current = identity();
      return !!current && ['owner', 'uid', 'device', 'generation'].every(field => current[field] === captured[field])
        && captured.owner === `uid_${captured.uid}`;
    };
    function load(owner) {
      const raw = readStored(key(owner));
      if (raw != null && validatedRaw.get(owner) === raw) return JSON.parse(raw);
      const state = raw == null ? { v: VERSION, owner, generation: 0, committed: null, queue: [], history: [] } : JSON.parse(raw);
      validateEnvelope(state, owner);
      if (raw != null) validatedRaw.set(owner, raw);
      return state;
    }
    function validateEnvelope(state, owner) {
      if (state?.v !== VERSION || state.owner !== owner || !Array.isArray(state.queue)
        || !Array.isArray(state.history) || !Number.isSafeInteger(state.generation) || state.generation < 0
        || state.sources != null && !Array.isArray(state.sources)
        || state.provisionalObserved != null && (typeof state.provisionalObserved !== 'object' || Array.isArray(state.provisionalObserved)
          || Object.entries(state.provisionalObserved).some(([id, at]) => !Number.isSafeInteger(at) || at <= 0
            || ![...state.queue, ...state.history].some(op => op.id === id && op.input.ordinary?.v === 1
              && op.input.ordinary.kind === 'start' && at >= op.at)))
        || [...state.queue, ...state.history, ...state.sources || []].some(op => op.v !== VERSION || op.owner !== owner || owner !== `uid_${op.uid}`
          || !/^[A-Za-z0-9_-]{8,100}$/.test(op.id) || !op.input || typeof op.input !== 'object'
          || op.source != null && !validSource(op.source) || op.phase === 'awaiting-source' && !validSource(op.source)
          || op.proposal?.effects != null && (!Array.isArray(op.proposal.effects) || op.proposal.effects.some(effect => !validEffect(effect, op))
            || new Set(op.proposal.effects.map(effect => effect.id)).size !== op.proposal.effects.length))
        || new Set([...state.queue, ...state.history, ...state.sources || []].map(op => op.id)).size
          !== state.queue.length + state.history.length + (state.sources?.length || 0)
        || state.committed != null && (state.committed.generation !== state.generation
          || !state.history.some(op => op.id === state.committed.operationId && op.appliedGeneration === state.generation
            && ['local-applied', 'fenced-reconciled'].includes(op.phase)))
        || state.committed == null && state.generation !== 0
        || state.effects != null && (!Array.isArray(state.effects)
          || new Set(state.effects.map(effect => effect?.id)).size !== state.effects.length || state.effects.some(effect => !effect
          || Object.hasOwn(state.effectReceipts || {}, effect.id)
          || !state.history.some(op => op.id === effect.operationId && op.proposal?.effects?.some(original => same(effect, original)))))
        || state.effectReceipts != null && (typeof state.effectReceipts !== 'object' || Array.isArray(state.effectReceipts)
          || Object.entries(state.effectReceipts).some(([id, receipt]) => receipt?.v !== 1
            || !state.history.some(op => op.id === receipt.operationId && op.proposal?.effects?.some(effect => effect.id === id))))
        || !validDropMaps(state)) throw Error('Unreadable accounting envelope');
    }
    function validDropMaps(state) {
      const plain = value => value == null || typeof value === 'object' && !Array.isArray(value);
      if (!plain(state.droppedIds) || !plain(state.droppedEventKeys)) return false;
      const checkpoints = new Set(state.history.filter(isCheckpoint).map(op => op.id));
      for (const op of state.history.filter(isCheckpoint)) {
        if (op.phase !== 'fenced-reconciled' || op.dependsOn != null || op.aliasOf != null || op.input.compacted !== 1
          || op.input.digestV !== DIGEST_V || op.settledWrites == null || typeof op.settledWrites !== 'object'
          || Object.values(op.settledWrites).some(value => !isAncestorDigest(value))) return false;
      }
      const live = new Set([...state.queue, ...state.history, ...state.sources || []].map(op => op.id));
      for (const [id, target] of Object.entries(state.droppedIds || {})) {
        if (!/^[A-Za-z0-9_-]{8,100}$/.test(id) || live.has(id) || checkpoints.has(id) || !checkpoints.has(target)) return false;
      }
      return Object.values(state.droppedEventKeys || {}).every(digest => typeof digest === 'string' && /^[0-9a-f]{64}$/.test(digest));
    }
    // The room this device keeps free (see ROOM_SLOT), or null while that is not decided.
    function keptRoom() {
      let raw = null;
      try { raw = readStored(ROOM_SLOT); } catch { /* one unreadable key never stops accounting: not decided */ }
      const value = /^\d{1,9}$/.test(raw || '') ? Number(raw) : null;
      return value != null && value <= room.keep && value >= room.minKeep ? value : null;
    }
    // Free characters beside the record as it is stored now. Captured presses do not count: they live in the kept room.
    const freeNow = () => room.limit - storageUse(storage).used;
    function setKeptRoom(value) {
      // Only a preference: without it (storage is truly full) the strict line applies until it can be written.
      try { if (value == null) storage.removeItem(ROOM_SLOT); else storage.setItem(ROOM_SLOT, String(value)); } catch {}
    }
    // `finish`: the write completes something already sent to the server (or shrinks/settles one), so it may use a small part
    // of the kept room instead of leaving a landed command looking unsent.
    function guardRoom(slot, raw, finish) {
      if (!room) return;
      const stored = readStored(slot)?.length ?? null;
      if (stored != null && raw.length <= stored) return; // never refuse a write that takes no more room
      const free = freeNow(), kept = keptRoom();
      if (free >= room.low) { if (kept != null) setKeptRoom(null); }
      else if (kept == null && free >= room.keep) setKeptRoom(room.keep);
      const keep = kept ?? room.keep;
      if (free - raw.length + (stored ?? -slot.length) >= keep - (finish ? Math.min(room.finish, keep / 2) : 0)) return;
      const error = Error('Accounting keeps the last room for presses');
      error.name = 'QuotaExceededError'; error.accountingRoom = true;
      throw error;
    }
    // Everything that could be freed was freed and the record still does not fit. A device that is past the line without this
    // version having decided a line for it was past it before: it keeps half of what is left and goes on.
    function settleKeptRoom() {
      if (!room || keptRoom() != null) return false;
      const free = freeNow();
      if (free >= room.keep) return false;
      const keep = Math.min(room.keep, Math.max(room.minKeep, Math.floor(free / 2)));
      setKeptRoom(keep);
      return keptRoom() === keep && free > keep;
    }
    /** Characters the record may still grow by; null = no line. */
    function recordRoom() { return room ? freeNow() - (keptRoom() ?? room.keep) : null; }
    function save(state, finish = false) {
      const raw = JSON.stringify(state);
      guardRoom(key(state.owner), raw, finish);
      storage.setItem(key(state.owner), raw);
      if (readStored(key(state.owner)) !== raw) throw Error('Accounting envelope readback failed');
    }
    function captures(owner) {
      return Array.from({ length: storage.length }, (_, i) => storage.key(i))
        .filter(slot => slot?.startsWith(prefix(owner))).map(slot => {
          const captured = JSON.parse(readStored(slot));
          if (captured?.v !== VERSION || captured.owner !== owner || owner !== `uid_${captured.uid}`
            || !/^[A-Za-z0-9_-]{8,100}$/.test(captured.id) || !captured.input || typeof captured.input !== 'object'
            || !['captured', 'awaiting-source', 'source-result', 'provisional-observation'].includes(captured.phase)
            || captured.source != null && !validSource(captured.source)
            || captured.phase === 'awaiting-source' && !validSource(captured.source)
            || captured.phase === 'source-result' && (typeof captured.result?.ok !== 'boolean'
              || !/^[A-Za-z0-9_-]{8,100}$/.test(captured.sourceId))) throw Error('Unreadable accounting capture');
          return { slot, captured };
        }).sort((a, b) => a.captured.at - b.captured.at
          || Number(a.captured.phase === 'source-result') - Number(b.captured.phase === 'source-result') || a.slot.localeCompare(b.slot));
    }
    function recoverOrphanObservations(context) {
      const owner = context.owner, raw = readStored(key(owner));
      if (raw == null || validatedRaw.get(owner) === raw) return;
      const state = JSON.parse(raw);
      let unreadable;
      try { validateEnvelope(state, owner); validatedRaw.set(owner, raw); return; }
      catch (error) { unreadable = error; }
      if (!Array.isArray(state?.queue) || !Array.isArray(state.history)
        || !state.provisionalObserved || typeof state.provisionalObserved !== 'object'
        || Array.isArray(state.provisionalObserved)) throw unreadable;
      const held = [...state.queue, ...state.history];
      const orphans = Object.entries(state.provisionalObserved).filter(([id]) => !held.some(operation => operation?.id === id));
      if (!orphans.length) throw unreadable;
      const candidate = clone(state);
      for (const [id] of orphans) delete candidate.provisionalObserved[id];
      validateEnvelope(candidate, owner);
      const intake = captures(owner), observations = [];
      const live = [...held, ...state.sources || []];
      for (const [id, at] of orphans) {
        const source = intake.find(item => item.slot === prefix(owner) + id);
        const start = source?.captured;
        if (!start || start.id !== id || start.phase !== 'captured' || start.source != null
          || start.input.ordinary?.v !== 1 || start.input.ordinary.kind !== 'start' || start.input.compacted != null
          || !Number.isSafeInteger(start.at) || start.at <= 0 || !Number.isSafeInteger(at) || at < start.at
          || typeof start.device !== 'string' || !start.device || !Number.isSafeInteger(start.generation) || start.generation < 0
          || live.some(operation => operation.id === id) || Object.hasOwn(state.droppedIds || {}, id)
          || start.eventKey && (Object.hasOwn(state.droppedEventKeys || {}, start.eventKey)
            || live.some(operation => operation.eventKey === start.eventKey))) throw unreadable;
        const observationId = `orphan-${sha256Hex(`${owner}\n${id}\n${at}`).slice(0, 40)}`;
        if (live.some(operation => operation.id === observationId) || Object.hasOwn(state.droppedIds || {}, observationId)) throw unreadable;
        const observation = { v: VERSION, owner, uid: start.uid, device: start.device, generation: start.generation,
          id: observationId, at, eventKey: null, dependsOn: null, input: { name: 'ordinary-heartbeat', sourceId: id },
          local: null, phase: 'provisional-observation' };
        const sourceRaw = readStored(source.slot);
        if (sourceRaw == null || !same(JSON.parse(sourceRaw), start)) throw Error('Accounting recovery Start changed');
        observations.push({ slot: prefix(owner) + observationId, raw: JSON.stringify(observation), sourceSlot: source.slot, sourceRaw });
      }
      for (const observation of observations) {
        const existing = readStored(observation.slot);
        if (existing != null && existing !== observation.raw) throw Error('Accounting recovery observation identity changed');
        if (existing == null) storage.setItem(observation.slot, observation.raw);
        if (readStored(observation.slot) !== observation.raw) throw Error('Accounting recovery observation readback failed');
      }
      if (!attached(context)) throw Error('Accounting recovery detached');
      if (readStored(key(owner)) !== raw) throw Error('Accounting recovery envelope changed');
      for (const observation of observations) {
        if (readStored(observation.sourceSlot) !== observation.sourceRaw) throw Error('Accounting recovery Start changed');
      }
      save(candidate);
    }
    // Unique intake slots avoid an unlocked read/modify/write race before the first Web Lock await.
    // Their removal follows durable import into the single authoritative projection/command envelope.
    function capture(input, { eventKey = null, local = null, dependsOn = null, at = Date.now(), source = false, provisionalObservation = false, onCaptured = null } = {}) {
      const context = clone(identity());
      if (!context || context.owner !== `uid_${context.uid}`) throw Error('Accounting requires an authenticated owner');
      const id = randomId();
      if (!/^[A-Za-z0-9_-]{8,100}$/.test(id)) throw Error('Invalid accounting operation identity');
      const slot = prefix(context.owner) + id;
      if (readStored(slot) != null || failed.has(id)) throw Error('Accounting identity already used');
      const record = { v: VERSION, ...context, id, at, eventKey, dependsOn, input: clone(input), local: clone(local),
        phase: provisionalObservation ? 'provisional-observation' : source ? 'awaiting-source' : 'captured', ...(source ? { source: { outcomes: [] } } : {}) };
      const raw = JSON.stringify(record);
      try {
        storage.setItem(slot, raw);
        if (readStored(slot) !== raw) throw Error('Accounting capture readback failed');
      } catch (error) {
        failed.set(id, { record, raw, onCaptured });
        throw error;
      }
      return clone(record);
    }
    // A failed synchronous capture remains an original page-held fact. No later command may
    // send until this fact has passed durable readback in its original account/device partition.
    function failedCaptureCount(owner = null) {
      if (owner == null) return failed.size;
      let count = 0;
      for (const { record } of failed.values()) if (record.owner === owner) count++;
      return count;
    }
    function failedCaptures(owner) {
      return [...failed.values()].map(item => clone(item.record)).filter(item => item.owner === owner)
        .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
    }
    function flushFailedCaptures(context) {
      for (const record of failedCaptures(context.owner)) {
        if (record.uid !== context.uid || record.device !== context.device) throw Error('Failed capture belongs to another device');
        const item = failed.get(record.id), slot = prefix(record.owner) + record.id;
        const existing = readStored(slot);
        if (existing != null && existing !== item.raw) throw Error('Accounting capture identity changed');
        if (existing == null) storage.setItem(slot, item.raw);
        if (readStored(slot) !== item.raw) throw Error('Accounting capture readback failed');
        failed.delete(record.id);
        item.onCaptured?.(clone(record));
      }
    }
    // Results are immutable intake records, including failed queries. They can be retained after
    // detach in the original partition without applying anything to the newly attached account.
    function completeSource(reservation, result, { dependsOn = reservation.dependsOn } = {}) {
      const state = load(reservation.owner);
      const original = [...state.sources || [], ...state.queue, ...state.history,
        ...captures(reservation.owner).map(item => item.captured)].find(item => item.id === reservation.id && item.source);
      // C2: the original was settled and later dropped from history. Its result was already accounted for.
      if (!original && Object.hasOwn(state.droppedIds || {}, reservation.id)) return null;
      if (!original || !sameInput(original.input, reservation.input)
        || !['owner', 'uid', 'device', 'generation', 'at'].every(field => original[field] === reservation[field])
        || typeof result?.ok !== 'boolean') throw Error('Unproven accounting source reservation');
      const id = randomId();
      if (!/^[A-Za-z0-9_-]{8,100}$/.test(id)) throw Error('Invalid accounting result identity');
      const slot = `${prefix(original.owner)}result:${id}`;
      if (readStored(slot) != null) throw Error('Accounting result identity already used');
      const record = { ...clone(reservation), id, dependsOn, phase: 'source-result', sourceId: original.id, result: clone(result) };
      const raw = JSON.stringify(record);
      storage.setItem(slot, raw);
      if (readStored(slot) !== raw) throw Error('Accounting result readback failed');
      return clone(record);
    }
    // Another tab may have imported and removed a slot this tab saw stuck: forget slots that no longer exist.
    function pruneStuck() {
      // A read failure keeps the entry: fail toward 'still stuck', never throw from a storage-full path.
      for (const slot of [...stuck.keys()]) { try { if (readStored(slot) == null) stuck.delete(slot); } catch { /* keep */ } }
      return [...stuck.values()];
    }
    function importCaptures(state) {
      pruneStuck();
      let left = recordRoom();
      for (const item of captures(state.owner)) {
        // Many presses can wait on a full device: one that cannot fit is not tried (each try rewrites the whole record).
        if (left != null && item.captured.phase === 'captured' && readStored(item.slot).length > left
          && ![...state.queue, ...state.history].some(op => op.id === item.captured.id || item.captured.eventKey && op.eventKey === item.captured.eventKey)
          && !Object.hasOwn(state.droppedIds || {}, item.captured.id) && !Object.hasOwn(state.droppedEventKeys || {}, item.captured.eventKey || '')) {
          stuck.set(item.slot, { id: item.captured.id, name: item.captured.input?.name || null, chars: readStored(item.slot).length });
          continue;
        }
        try { importOne(state, item); stuck.delete(item.slot); left = recordRoom(); }
        catch (error) {
          if (!isQuotaError(error)) throw error;
          // save() failed, so nothing reached storage: reload the durable envelope and leave this slot as it is.
          for (const field of Object.keys(state)) delete state[field];
          Object.assign(state, load(state.owner || item.captured.owner));
          stuck.set(item.slot, { id: item.captured.id, name: item.captured.input?.name || null, chars: (readStored(item.slot) || '').length });
        }
      }
    }
    function importOne(state, { slot, captured }) {
      {
        if (captured.phase === 'provisional-observation') {
          const source = [...state.queue, ...state.history, ...captures(state.owner).map(item => item.captured)]
            .find(item => item.id === captured.input.sourceId);
          if (!source && Object.hasOwn(state.droppedIds || {}, captured.input?.sourceId)) { storage.removeItem(slot); return; } // C2
          if (captured.input.name !== 'ordinary-heartbeat' || source?.input.ordinary?.v !== 1
            || source.input.ordinary.kind !== 'start' || source.device !== captured.device || source.uid !== captured.uid
            || !Number.isSafeInteger(captured.at) || captured.at < source.at) throw Error('Unreadable provisional observation');
          // Storage wall: a Start that could not enter the full envelope is still held in intake. The envelope must
          // never reference an op it does not hold (load() rejects it permanently), so the observation stays in intake
          // until its Start is imported. Readers already merge intake observations (ordinaryProvisionalState).
          if (![...state.queue, ...state.history].includes(source)) {
            // TASK-120: only the newest of them counts (exactly the maximum kept below), and one arrives every 15 seconds:
            // an older one is removed once a newer one is read back, so they never use up the room kept for presses.
            if (captures(state.owner).some(other => other.slot !== slot && other.captured.phase === 'provisional-observation'
              && other.captured.input.sourceId === source.id && other.captured.device === captured.device
              && (other.captured.at > captured.at || other.captured.at === captured.at && other.slot > slot))) storage.removeItem(slot);
            return;
          }
          state.provisionalObserved ||= {};
          state.provisionalObserved[source.id] = Math.max(state.provisionalObserved[source.id] || source.at, captured.at);
          save(state); storage.removeItem(slot); return;
        }
        if (captured.phase === 'awaiting-source' || captured.phase === 'source-result') {
          state.sources ||= [];
          const originalId = captured.sourceId || captured.id;
          const original = [...state.sources, ...state.queue, ...state.history].find(item => item.id === originalId);
          if (!original && Object.hasOwn(state.droppedIds || {}, originalId)) { storage.removeItem(slot); return; }
          if (captured.phase === 'awaiting-source') {
            if (!original) state.sources.push(captured);
            else if (unknownDigest(original.input)) return; // retained in intake, never thrown (see DIGEST_V)
            else if (!sameInput(original.input, captured.input)) throw Error('Accounting source identity changed');
          } else {
            if (original && unknownDigest(original.input)) return;
            if (!original?.source || !sameInput(original.input, captured.input)
              || !['owner', 'uid', 'device', 'generation', 'at'].every(field => original[field] === captured[field])
              || typeof captured.result?.ok !== 'boolean') throw Error('Unreadable accounting source result');
            if (!original.source.outcomes.some(item => item.id === captured.id)) {
              original.source.outcomes.push({ id: captured.id, result: clone(captured.result) });
              if (captured.result.ok && !original.source.result) {
                original.source.requestDependency = original.dependsOn;
                original.dependsOn = captured.dependsOn;
                original.source.result = clone(captured.result); original.phase = 'captured';
                state.sources = state.sources.filter(item => item.id !== original.id); state.queue.push(original);
              } else if (captured.result.ok && !same(original.source.result, captured.result)) {
                state.queue.push({ ...captured, phase: 'conflict', reason: 'source-result-changed' });
              }
            }
          }
          save(state); storage.removeItem(slot); return;
        }
        if (Object.hasOwn(state.droppedIds || {}, captured.id)) { storage.removeItem(slot); return; } // replay of a settled, dropped op
        if (captured.eventKey && Object.hasOwn(state.droppedEventKeys || {}, captured.eventKey)
          && ![...state.queue, ...state.history].some(op => op.eventKey === captured.eventKey)) {
          // A re-fired occurrence of a dropped op: identical facts are settled; different facts are evidence.
          if (state.droppedEventKeys[captured.eventKey] !== inputDigest(semanticInput(captured))) {
            if (!state.queue.some(op => op.id === captured.id)) state.queue.push({ ...captured, phase: 'conflict', reason: 'occurrence-changed' });
            save(state);
          }
          storage.removeItem(slot); return;
        }
        const known = [...state.queue, ...state.history].find(op => op.id === captured.id
          || (captured.eventKey && op.eventKey === captured.eventKey));
        if (known && unknownDigest(known.input)) {
          // An exact replay against a compacted record of a digest version this build cannot read stays in
          // intake (retained evidence) instead of throwing on every drain.
          if (known.id === captured.id) return;
          // A NEW capture sharing an eventKey with such a record can be neither de-duplicated nor compared:
          // it is held for resolution, never silently dropped or re-executed.
          if (!state.queue.some(op => op.id === captured.id)) state.queue.push({ ...captured, phase: 'conflict', reason: 'digest-version-unknown' });
          save(state); storage.removeItem(slot); return;
        }
        if (known?.id === captured.id && (!sameInput(known.input, captured.input)
          || !['owner', 'uid', 'device', 'generation', 'at', 'eventKey', 'dependsOn'].every(field => known[field] === captured[field]))) {
          throw Error('Accounting capture identity changed');
        }
        if (known && captured.eventKey && !sameSemanticWith(same, known, captured)) {
          // A repeated source identity with different facts is evidence, never silent deduplication.
          if (!state.queue.some(op => op.id === captured.id)) state.queue.push({ ...captured, phase: 'conflict', reason: 'occurrence-changed' });
        } else if (!known) state.queue.push(captured);
        else if (known.id !== captured.id && !state.history.some(op => op.id === captured.id)) {
          state.history.push({ ...captured, phase: 'coalesced', aliasOf: known.id });
        }
        save(state);
        storage.removeItem(slot);
      }
    }
    function update(state, operation, fields) {
      // Planning and sending a command need full room; whatever records an outcome may finish (see guardRoom).
      Object.assign(operation, fields); save(state, !['sealed', 'pending'].includes(fields.phase)); return operation;
    }
    function retained(operation) {
      return { status: operation.phase, id: operation.id, reason: operation.reason || null, retained: true };
    }
    async function inspect(context) {
      if (!attached(context)) throw Error('Account detached');
      const raw = await transport.inspect(context.owner);
      if (!attached(context)) throw Error('Account detached');
      return raw || {};
    }
    function exact(raw, records) {
      return Object.entries(records).every(([path, value]) => same(pathValue(raw, path), value));
    }
    function proposalShape(proposal, operation, sealing = false) {
      const record = value => value && typeof value === 'object' && !Array.isArray(value);
      if (!record(proposal) || !record(proposal.patch) || !record(proposal.before) || !record(proposal.local)) return false;
      const paths = Object.keys(proposal.patch);
      if (!paths.length || !same(paths.slice().sort(), Object.keys(proposal.before).sort()) || paths.some(path => !pathAllowed(path))) return false;
      const metadata = value => record(value) && value.v === 1 && Number.isSafeInteger(value.revision) && value.revision > 0
        && Number.isSafeInteger(value.baseRevision) && value.baseRevision >= 0 && value.revision === value.baseRevision + 1
        && typeof value.baseExists === 'boolean' && (value.baseExists || value.baseRevision === 0)
        && typeof value.operationId === 'string' && /^[A-Za-z0-9_-]{8,100}$/.test(value.operationId)
        && (value.protocol == null || value.protocol === PROTOCOL)
        && Object.keys(value).every(field => ['v', 'protocol', 'revision', 'baseRevision', 'baseExists', 'operationId'].includes(field));
      return paths.every(path => {
        const before = proposal.before[path], after = proposal.patch[path], meta = after?._csWrite;
        if (before != null && !record(before) || before?._csWrite !== undefined && !metadata(before._csWrite)
          || !record(after) || !metadata(meta)) return false;
        const base = before?._csWrite?.revision || 0;
        return (sealing || meta.protocol === PROTOCOL) && meta.operationId === operation.id
          && meta.baseExists === (before != null) && meta.baseRevision === base && meta.revision === base + 1;
      });
    }
    function validProposal(proposal, raw, operation) {
      const paths = Object.keys(proposal?.patch || {});
      if (!proposalShape(proposal, operation, true) || !paths.length || !proposal.local || !proposal.before
        || !same(paths.slice().sort(), Object.keys(proposal.before).sort())
        || paths.some(path => !pathAllowed(path) || proposal.patch[path] == null)
        || !exact(raw, proposal.before)) throw Error('Invalid accounting proposal');
      for (const record of Object.values(proposal.patch)) {
        if (record._csWrite?.v !== 1 || record._csWrite.operationId !== operation.id) throw Error('Invalid accounting command stamp');
        record._csWrite.protocol = PROTOCOL;
      }
      if (proposal.effects && (!Array.isArray(proposal.effects) || proposal.effects.some(effect => !validEffect(effect, operation))
        || new Set(proposal.effects.map(effect => effect.id)).size !== proposal.effects.length)) throw Error('Invalid accounting effects');
      return proposal;
    }
    // Storage-growth A1 (flag compaction.stripFirstHydrate, default off): a first hydrate's frame and raw
    // source caches are read only by its own prepare. Once it commits with a coherent account read they are
    // replaced by a digest in the SAME save, unless any queued, sourced, captured or page-held operation
    // still depends on it (e.g. the legacy-bootstrap capture made during its prepare).
    function dependedOn(state, id) {
      return [...state.queue, ...state.sources || [], ...captures(state.owner).map(item => item.captured),
        ...[...failed.values()].map(item => item.record)].some(item => item.dependsOn === id);
    }
    function strippableHydrate(state, operation, receipt) {
      return operation.input.name === 'hydrate-accounting' && receipt.phase === 'local-applied'
        && receipt.authority === 'coherent-account-read' && !operation.input.compacted
        && (operation.input.frame != null || operation.input.sourceCaches != null) && !dependedOn(state, operation.id);
    }
    function compactedHydrateInput(operation) {
      const input = operation.input, length = value => value == null ? 0 : JSON.stringify(value).length;
      return { name: input.name, confirmedOnly: input.confirmedOnly, compacted: 1, digestV: DIGEST_V,
        digest: inputDigest(input), semanticDigest: inputDigest(semanticInput(operation)),
        bytes: { frame: length(input.frame), sourceCaches: Object.fromEntries(Object.entries(input.sourceCaches || {}).map(([key, raw]) => [key, length(raw)])) } };
    }
    // Storage-growth B (flag compaction.elideNoopHydrate, default off): a hydrate after the first commit that
    // changes nothing is settled without a history record or a generation bump. "Nothing" means the whole
    // projection (view fields included) equals committed.value, it carries no evidence, nothing depends on it,
    // and the server is unchanged since the last commit: every settled write equals the newest value history
    // already holds for that path. (That last check is redundant with projection equality, and fail-safe.)
    function noopHydrate(state, operation, proposal) {
      if (operation.input.name !== 'hydrate-accounting' || !state.committed || proposal.evidence != null
        || dependedOn(state, operation.id) || !same(proposal.projection, state.committed.value)) return false;
      const latest = {};
      for (const item of [...state.history].reverse()) {
        for (const [path, value] of Object.entries(item.settledWrites || item.proposal?.patch || {})) {
          if (!Object.hasOwn(latest, path)) latest[path] = value;
        }
      }
      return Object.entries(proposal.settledWrites || {}).every(([path, value]) => Object.hasOwn(latest, path) && ancestorSameWith(same, latest[path], value));
    }
    // Storage-growth C writer (flag compaction.historyCut.enabled, default off). Drops settled records older than
    // the newest `keepOps`, ONLY when the page holds a verified archive copy of each one
    // (compaction.historyCut.archived(owner) -> Set of ids read back equal from IndexedDB).
    // Never dropped: the committed op, effect/receipt/provisional owners, the op that wrote the current server
    // timer, legacy-* evidence, user resolutions, unsettled phases, and anything a queued, sourced, captured or
    // page-held item names. Each kept record that names a dropped id gets a checkpoint holding the exact
    // observation walk from that id (prepareAccountingObservation semantics), as digests. A walk that cannot
    // complete (missing, cyclic, unsettled) aborts the whole cut, so nothing is dropped.
    const SETTLED = ['local-applied', 'fenced-reconciled'];
    function walkFrom(state, startId) {
      const ancestry = {}, visited = [], chain = new Set();
      let id = startId;
      while (id) {
        id = resolveDropped(state, id);
        if (chain.has(id)) return null;
        chain.add(id);
        const parent = state.history.find(op => op.id === id);
        if (!parent) return null;
        visited.push(id);
        if (parent.aliasOf) { id = parent.aliasOf; continue; }
        if (!SETTLED.includes(parent.phase)) return null;
        for (const [path, value] of Object.entries(parent.settledWrites || parent.proposal?.patch || {})) {
          if (!Object.hasOwn(ancestry, path)) ancestry[path] = ancestorDigest(value);
        }
        id = parent.dependsOn;
      }
      return { ancestry, visited };
    }
    // A record may leave history only if the page holds an archived copy EQUAL to it now. The page passes a Map of
    // id -> archived copy; a mismatched, stale or late-mutated copy fails here and is offered for re-archiving.
    // (A plain Set of ids is accepted for the unit harness only.)
    function archivedCopyMatches(archived, op) {
      if (archived instanceof Map) return archived.has(op.id) && same(archived.get(op.id), op);
      return typeof archived.has === 'function' && archived.has(op.id);
    }
    // atQuota (TASK-050): the same cut, run on its own after a real quota failure so a page-held or stuck capture can
    // find room. It ignores the envelope threshold and drops verified records in batches of one; nothing else differs.
    function cutHistory(state, { atQuota = false } = {}) {
      const config = compaction.historyCut;
      const keep = Math.max(50, Number.isSafeInteger(config.keepOps) ? config.keepOps : 200);
      const batch = atQuota ? 1 : Number.isSafeInteger(config.batch) ? Math.max(1, config.batch) : 50;
      const plain = state.history.filter(op => !isCheckpoint(op));
      if (plain.length <= keep + batch) return 0;
      if (!atQuota && config.minEnvelopeChars && (readStored(key(state.owner))?.length || 0) < config.minEnvelopeChars) return 0;
      const pinned = new Set([state.committed?.operationId, state.committed?.value?.serverTimer?._csWrite?.operationId,
        ...(state.effects || []).map(effect => effect.operationId),
        ...Object.values(state.effectReceipts || {}).map(receipt => receipt.operationId),
        ...Object.keys(state.provisionalObserved || {})]);
      const pending = [...state.queue, ...state.sources || [], ...captures(state.owner).map(entry => entry.captured),
        ...[...failed.values()].map(entry => entry.record)];
      for (const item of pending) {
        for (const id of [item.dependsOn, item.aliasOf, item.source?.requestDependency, item.sourceId, item.input?.sourceId]) if (id) pinned.add(id);
      }
      const nativeNewest = {};
      for (const op of plain) {
        if (op.input?.name === 'native-usage' && op.source?.result?.ok && (!nativeNewest[op.device] || op.at >= nativeNewest[op.device].at)) nativeNewest[op.device] = op;
      }
      for (const op of Object.values(nativeNewest)) pinned.add(op.id);
      const newest = new Set(plain.slice(-keep).map(op => op.id));
      let eligible = plain.filter(op => !newest.has(op.id) && !pinned.has(op.id) && !op.resolution
        && !/^legacy-/.test(op.input?.name || '') && (SETTLED.includes(op.phase) || op.phase === 'coalesced' && !!op.aliasOf)
        && (!config.eligible || config.eligible(op)));
      if (eligible.length < batch) return 0;
      // The page names further records its readers still walk (config.protect). It reads state, candidates and the
      // pending items without changing them (they are not cloned: the envelope is large). Any failure keeps everything.
      if (typeof config.protect === 'function') {
        let kept;
        try { kept = config.protect(state, eligible, pending); } catch { return 0; }
        if (!(kept instanceof Set)) return 0;
        eligible = eligible.filter(op => !kept.has(op.id));
        if (eligible.length < batch) return 0;
      }
      let archived = null;
      try { archived = config.archived?.(state.owner) || null; } catch { archived = null; }
      try { config.onCandidates?.(state.owner, clone(eligible.filter(op => !archived || !archivedCopyMatches(archived, op)))); } catch {}
      if (!archived) return 0;
      const drop = new Set(eligible.filter(op => archivedCopyMatches(archived, op)).map(op => op.id));
      if (drop.size < batch) return 0;
      // Edges: kept records (old checkpoints never name anything) naming a dropped id.
      const starts = [];
      for (const op of state.history) {
        if (drop.has(op.id)) continue;
        for (const id of [op.dependsOn, op.aliasOf, op.source?.requestDependency]) if (id && drop.has(id) && !starts.includes(id)) starts.push(id);
      }
      const checkpoints = [], visitedBy = new Map();
      // A checkpoint id is new to this envelope. A commit cut is the only cut at its generation, so this is the
      // original `ckpt-<generation>-<n>`; a quota cut at the same generation gets a numeric suffix instead.
      const taken = new Set([...state.history, ...state.queue, ...state.sources || []].map(op => op.id)
        .concat(Object.keys(state.droppedIds || {})));
      const freshId = (base, tail = '') => {
        let id = base + tail;
        for (let n = 1; taken.has(id); n++) id = `${base}-${n}${tail}`;
        taken.add(id); return id;
      };
      for (const [n, start] of starts.entries()) {
        const walk = walkFrom(state, start);
        if (!walk) return 0; // fail safe: an incomplete walk means nothing is dropped
        const id = freshId(`ckpt-${state.generation}-${n}`);
        checkpoints.push({ v: VERSION, id, owner: state.owner, uid: state.owner.slice(4), device: 'checkpoint', at: Date.now(),
          phase: 'fenced-reconciled', input: { name: 'checkpoint', compacted: 1, digestV: DIGEST_V, covers: walk.visited.length },
          settledWrites: walk.ancestry, dependsOn: null });
        for (const visited of walk.visited) if (!visitedBy.has(visited)) visitedBy.set(visited, id);
      }
      // A dropped record no edge reaches still needs a target: a later replay of it is retired against it.
      // One sink for the envelope's lifetime: reuse the existing one so cuts never accumulate sinks.
      // A sink a new walk passed through is folded below, so it cannot receive new ids.
      let sink = state.history.find(op => isCheckpoint(op) && op.id.endsWith('-sink') && !visitedBy.has(op.id))?.id || null;
      const target = id => visitedBy.get(id) || (sink ||= (() => {
        const record = { v: VERSION, id: freshId(`ckpt-${state.generation}`, '-sink'), owner: state.owner, uid: state.owner.slice(4),
          device: 'checkpoint', at: Date.now(), phase: 'fenced-reconciled',
          input: { name: 'checkpoint', compacted: 1, digestV: DIGEST_V, covers: 0 }, settledWrites: {}, dependsOn: null };
        checkpoints.push(record); return record.id;
      })());
      const droppedIds = { ...state.droppedIds || {} }, droppedEventKeys = { ...state.droppedEventKeys || {} };
      // An old checkpoint that a new walk passed through is folded in: its ids are re-pointed and it is removed.
      const folded = new Set(state.history.filter(op => isCheckpoint(op) && visitedBy.has(op.id)).map(op => op.id));
      for (const [id, checkpoint] of Object.entries(droppedIds)) if (folded.has(checkpoint)) droppedIds[id] = visitedBy.get(checkpoint);
      for (const op of state.history) {
        if (!drop.has(op.id)) continue;
        droppedIds[op.id] = target(op.id);
        if (op.eventKey) droppedEventKeys[op.eventKey] = op.input.compacted ? op.input.semanticDigest : inputDigest(semanticInput(op));
      }
      state.history = [...checkpoints, ...state.history.filter(op => !drop.has(op.id) && !folded.has(op.id))];
      state.droppedIds = droppedIds; state.droppedEventKeys = droppedEventKeys;
      return drop.size;
    }
    // ── TASK-065 (M2): classification, superseded settlement, held evidence ─────────────────────────────────────
    const SUPERSEDED = ['archive-unconfirmed-start', 'superseded-command'];
    const superseding = operation => SUPERSEDED.includes(operation?.resolution) && !!operation.evidence?.originalOperation;
    const heldRecheck = new Map(); // owner -> last read-only re-classification of held commands (ms)
    // op id -> the outcome of its last classification in this page (null = M2 could not classify it). In memory only:
    // the page uses it to offer the MF6 fallback exactly for unclassified commands; the action re-checks under the lock.
    const verdicts = new Map();
    function verdictFor(state, operation, raw, reason) {
      if (typeof classify !== 'function') return null;
      const parentId = resolveDropped(state, operation.dependsOn);
      let result;
      try {
        result = classify(clone(operation), raw, { reason, history: clone(state.history.filter(item => item.id === parentId)),
          observedAt: state.provisionalObserved?.[operation.id] ?? null }) || null;
      } catch { result = null; }
      verdicts.set(operation.id, result ? result.outcome : null);
      return result;
    }
    // TASK-066 (owner 2026-12-09): a conflict classify() left unclassified is recovered automatically when the page's
    // `recover` proves it safe (superseded: archive + byte read-back + fence) or preserves it (held: non-blocking). If
    // that settlement cannot complete (e.g. the archive copy is not verified), nothing changed and the command is again
    // "unclassified" for the page, so the MF6 backed-up fallback stays available.
    async function recoverStale(state, operation, context, raw, reason) {
      if (typeof recover !== 'function' || typeof classify !== 'function') return null;
      let verdict;
      try {
        verdict = recover(clone(operation), clone(raw), { reason, span: spanFor(state, operation),
          observedAt: state.provisionalObserved?.[operation.id] ?? null }) || null;
      } catch { verdict = null; }
      if (!verdict || !['superseded', 'held'].includes(verdict.outcome)) return null;
      verdicts.set(operation.id, verdict.outcome);
      const settled = await settleStale(state, operation, context, verdict);
      if (!settled) verdicts.set(operation.id, null);
      return settled;
    }
    const spanFor = (state, operation) => {
      if (typeof spanOf !== 'function') return null;
      try { const span = spanOf(clone(operation), state.provisionalObserved?.[operation.id] ?? null); return Array.isArray(span) ? span : null; } catch { return null; }
    };
    // The original (non-alias, non-dropped) id a dependency names.
    function originalId(state, id) {
      const aliases = new Set();
      id = resolveDropped(state, id);
      while (state.history.find(op => op.id === id)?.aliasOf) {
        if (aliases.has(id)) return null;
        aliases.add(id); id = resolveDropped(state, state.history.find(op => op.id === id).aliasOf);
      }
      return id;
    }
    const envelopeIs = (owner, raw) => { try { return readStored(key(owner)) === raw; } catch { return false; } };
    // Review must-fix 1: the copy read back from IndexedDB must be byte-identical to the record (JSON text: same keys in
    // the same order, explicit nulls and empty objects kept, same values). The RTDB-normalising comparator is NOT used.
    const exactCopy = (copy, record) => { try { return copy != null && JSON.stringify(copy) === JSON.stringify(record); } catch { return false; } };
    async function archived(owner, record, slot = 'evidence') {
      if (typeof retain !== 'function') return false;
      const expected = clone(record);
      try { return exactCopy(await retain(owner, clone(record), slot), expected); } catch { return false; }
    }
    // Every automatic change to a stale command (apply, rebase, hold, archive) first stores its exact original bytes.
    const archivedOriginal = (owner, operation) => archived(owner, operation, 'original');
    // The owner confirmed "Log this time" for this command: its kept:<id>:<gaps> command settled (logged, or archived
    // because that time was already covered at send time).
    const keptEvent = (state, id) => state.history.some(item => typeof item.eventKey === 'string' && item.eventKey.startsWith(`kept:${id}:`)
      && ['local-applied', 'fenced-reconciled'].includes(item.phase)) || Object.keys(state.droppedEventKeys || {}).some(key => key.startsWith(`kept:${id}:`));
    // Union of gap lists (sorted, merged): coverage re-checked after the fence never shrinks what stays loggable.
    function mergeGaps(...lists) {
      const all = lists.flat().filter(gap => Array.isArray(gap) && gap[1] > gap[0]).sort((a, b) => a[0] - b[0]), out = [];
      for (const [from, to] of all) { const last = out.at(-1); if (last && from <= last[1]) last[1] = Math.max(last[1], to); else out.push([from, to]); }
      return out;
    }
    // A verdict that is neither rebase nor applied: superseded -> settle; held -> hold. null = keep previous behaviour.
    async function settleStale(state, operation, context, verdict) {
      if (verdict?.outcome === 'superseded') {
        const settled = await settleSuperseded(state, operation, context, verdict);
        return settled && settled.status !== 'archive-unconfirmed' ? settled : null;
      }
      if (verdict?.outcome === 'held') return holdOperation(state, operation, context, verdict);
      return null;
    }
    // Held evidence (T2): the command stays in `queue` (readable by the previous build as an ordinary conflict, which it
    // never re-sends), plus `hold`. Its exact bytes are archived and read back BEFORE it is changed; with no verified
    // archive copy nothing changes. No fence is written while held.
    // The command as it was before it was held: same keys, same order, same values.
    function heldOriginal(operation) {
      const was = operation.hold?.was || {}, out = {};
      for (const [field, value] of Object.entries(operation)) {
        if (field === 'hold') continue;
        if (!HOLD_FIELDS.includes(field)) out[field] = clone(value);
        else if (Object.hasOwn(was, field)) out[field] = clone(was[field]);
      }
      return out;
    }
    async function holdOperation(state, operation, context, verdict) {
      if (operation.hold) return { status: 'held', id: operation.id, reason: operation.hold.reason, retained: true };
      const before = JSON.stringify(state), original = clone(operation);
      if (!await archivedOriginal(context.owner, original)) return null;
      if (!attached(context) || !envelopeIs(context.owner, before)) return { status: 'held-unconfirmed', id: operation.id, retained: true };
      update(state, operation, { phase: 'conflict', replannable: false, reason: original.reason ?? verdict.reason,
        hold: { v: 1, reason: verdict.reason, proof: verdict.proof || null, domain: verdict.domain || (typeof domain === 'function' ? domain(original) : ['*']),
          span: verdict.span || null, uncovered: verdict.uncovered || null, gaps: verdict.gaps || null, serverTimer: verdict.serverTimer || null, classifiedAt: Date.now(),
          // Exactly the fields the hold changes, as they were (absent keys stay absent), so the original is recoverable.
          was: Object.fromEntries(HOLD_FIELDS.filter(field => Object.hasOwn(original, field)).map(field => [field, clone(original[field])])) } });
      return { status: 'held', id: operation.id, reason: verdict.reason, retained: true };
    }
    // Design §2.4, generalising archiveSupersededStart: archive the original and read it back byte-exact, durable
    // marker, fence (the only server write), re-read, then commit fenced-reconciled with the confirmed projection of R.
    // Every step before the marker is local and a failure leaves the command unchanged; a failure after it resumes from
    // it. Returns null when settlement cannot start (capability unproven): the caller keeps its previous behaviour.
    async function settleSuperseded(state, operation, context, verdict) {
      if (typeof retain !== 'function' || typeof settleProjection !== 'function' || transport.enforcesAccounting !== true
        || transport.enforcesCancellation !== true || typeof transport.cancel !== 'function') return null;
      if (!attached(context)) return { status: 'detached', id: operation.id, retained: true };
      const id = operation.id, resumed = superseding(operation);
      const original = resumed ? clone(operation.evidence.originalOperation) : operation.hold ? heldOriginal(operation) : clone(operation);
      const resolution = resumed ? operation.resolution
        : original.input?.ordinary?.kind === 'start' ? 'archive-unconfirmed-start' : 'superseded-command';
      const evidence = resumed ? clone(operation.evidence) : { v: 1, originalOperation: original,
        provisionalObservedAt: state.provisionalObserved?.[id] ?? original.at,
        classification: { ...clone(verdict), readAt: Date.now() },
        disposition: verdict.disposition || 'archived-unconfirmed-attempt', automatic: verdict.automatic !== false };
      const before = JSON.stringify(state);
      // The exact original first (its own slot), then the record that carries it with its evidence; both read back
      // byte-identical before anything changes.
      if (!await archived(context.owner, original, 'original')) return { status: 'archive-unconfirmed', id, retained: true };
      if (!await archived(context.owner, { ...original, evidence, resolution })) return { status: 'archive-unconfirmed', id, retained: true };
      // Intake writers do not take this lock: re-check the local facts after every async boundary.
      if (!attached(context) || !envelopeIs(context.owner, before)) return { status: 'superseded-unconfirmed', id, retained: true };
      if (!resumed) update(state, operation, { resolution, evidence, replannable: false });
      const marked = JSON.stringify(state);
      try { await transport.cancel(context.owner, id); } catch { /* the authoritative read decides */ }
      if (!attached(context)) return { status: 'detached', id, retained: true };
      let raw;
      try { raw = await inspect(context); } catch { return { status: 'superseded-unconfirmed', id, reason: 'fence-read-unconfirmed', retained: true }; }
      if (raw.timeAckCancellations?.[id] !== true) return { status: 'superseded-unconfirmed', id, reason: 'fence-unconfirmed', retained: true };
      if (!envelopeIs(context.owner, marked)) return { status: 'superseded-unconfirmed', id, retained: true };
      // A delayed landing (its own write is on the server after all) settles as applied, never as superseded.
      const patch = original.proposal?.patch || {};
      if (Object.keys(patch).some(path => pathValue(raw, path)?._csWrite?.operationId === id)) {
        delete operation.resolution; delete operation.evidence; delete operation.hold;
        update(state, operation, { phase: 'accepted', authority: 'operation-landed', reason: null, replannable: false });
        let projection;
        try { projection = project(clone(raw), clone(operation), clone(state.committed)); } catch { projection = null; }
        if (!projection || !attached(context)) return retained(operation);
        const generation = commitProjection(state, operation, projection, context, { phase: 'local-applied' });
        return { status: 'applied', id, generation };
      }
      // Coverage re-checked on the post-fence read: what stays loggable is the union of both reads' gaps (never less).
      const span = evidence.classification?.span;
      let recheck = null;
      if (typeof uncovered === 'function' && Array.isArray(span)) {
        let after = null;
        try { after = uncovered(clone(span), clone(raw)); } catch { after = null; }
        if (!Array.isArray(after)) return { status: 'superseded-unconfirmed', id, reason: 'coverage-recheck-unconfirmed', retained: true };
        recheck = { v: 1, readAt: Date.now(), gaps: mergeGaps(evidence.classification.gaps || [], after) };
      }
      let projection;
      try { projection = await settleProjection(clone(raw), clone(original), clone(state.committed), clone(state.queue.filter(item => item.id !== id))); }
      catch (error) { return { status: 'superseded-unconfirmed', id, reason: error.message, retained: true }; }
      if (!projection) return { status: 'superseded-unconfirmed', id, reason: 'projection-unconfirmed', retained: true };
      if (!attached(context) || !envelopeIs(context.owner, marked)) return { status: 'superseded-unconfirmed', id, retained: true };
      const target = state.queue.find(item => item.id === id);
      const generation = commitProjection(state, target, projection, context, { phase: 'fenced-reconciled', deliverEffects: false,
        effectName: resolution, authority: 'permanent-operation-fence', settledWrites: {}, evidence, ...(recheck ? { recheck } : {}) });
      return { status: 'fenced-reconciled', id, generation, superseded: true, retained: !!state.queue.length };
    }
    // "Log this time" was confirmed for a held command (its `kept:<id>` log is local-applied): the command is resolved as
    // logged only once a fresh read shows its whole span covered by confirmed time. Otherwise it stays held, and only
    // the remaining gaps stay loggable. Also resumes after a crash between the log and the fence (review must-fix 3).
    async function resolveLogged(state, operation, context, raw = null) {
      if (!keptEvent(state, operation.id)) return { status: 'resolution-unavailable', reason: 'logged-time-unconfirmed', retained: true };
      const span = operation.hold?.span;
      if (Array.isArray(span) && typeof uncovered === 'function') {
        try { raw ||= await inspect(context); } catch { return { status: 'resolution-unavailable', reason: 'inspection-unconfirmed', retained: true }; }
        let gaps;
        try { gaps = uncovered(clone(span), clone(raw)); } catch { gaps = null; }
        if (!Array.isArray(gaps) || gaps.length) return { status: 'resolution-unavailable', reason: 'span-not-covered', gaps: gaps || null, retained: true };
      }
      const settled = await settleSuperseded(state, operation, context, { v: 1, outcome: 'superseded', reason: 'logged-by-user',
        proof: operation.hold?.proof ?? null, span: span || null, gaps: [], disposition: 'logged-by-user', automatic: false });
      return settled || { status: 'resolution-unavailable', reason: 'cancellation-fence-unproven', retained: true };
    }
    // ── MF6 emergency fallback (owner decision 2026-12-09): backed-up "Keep server version" ──────────────────────────
    // Only for a non-Focus timer command M2 cannot classify (the page decides the kind; this re-checks the rest under the
    // lock on a fresh read). Refused, with nothing changed, when: the read fails (offline); M2 classifies it now (the drain
    // settles or holds it instead); it can simply be sent as pressed; or any original cannot be archived and read back
    // byte-exact. The exact original and every queued command that depends on it go to IndexedDB FIRST. A command whose
    // own write is on the server is adopted (applied), never discarded. Otherwise it settles through the superseded
    // protocol (marker, fence, re-read, the confirmed projection of R): nothing of it counts as confirmed time.
    // Its dependents are then planned again on their own against R (CAS-guarded): one that needed the discarded command
    // conflicts and is classified by its own row (held, visible), never sent on a basis it lost.
    const KEPT_SERVER = 'kept-server-by-user';
    function dependentsOf(state, id) {
      const out = [], seen = new Set([id]);
      for (let grew = true; grew;) {
        grew = false;
        for (const item of state.queue) {
          if (seen.has(item.id) || !item.dependsOn || !seen.has(originalId(state, item.dependsOn))) continue;
          seen.add(item.id); out.push(item); grew = true;
        }
      }
      return out;
    }
    async function keepServerBackedUp(state, operation, context) {
      const id = operation.id, refuse = reason => ({ status: 'resolution-unavailable', id, reason, retained: true });
      if (typeof retain !== 'function' || typeof settleProjection !== 'function' || transport.enforcesAccounting !== true
        || transport.enforcesCancellation !== true || typeof transport.cancel !== 'function') return refuse('cancellation-fence-unproven');
      const before = JSON.stringify(state);
      let raw;
      try { raw = await inspect(context); } catch { return refuse('inspection-unconfirmed'); }
      if (!attached(context)) return { status: 'detached', id, retained: true };
      if (!envelopeIs(context.owner, before)) return refuse('command-changed');
      const verdict = verdictFor(state, operation, raw, operation.reason ?? null);
      if (verdict && verdict.outcome !== 'applied') return refuse('classified');
      const patch = operation.proposal?.patch || null;
      const landed = operation.phase === 'accepted' || verdict?.outcome === 'applied'
        || !!patch && Object.keys(patch).some(path => pathValue(raw, path)?._csWrite?.operationId === id);
      const resend = ['sealed', 'pending'].includes(operation.phase) || operation.phase === 'unknown' && operation.reason === 'write-unconfirmed';
      if (!landed && patch && resend && raw.timeAckCancellations?.[id] !== true && exact(raw, operation.proposal.before)) return refuse('sendable');
      const dependents = dependentsOf(state, id);
      for (const item of [operation, ...dependents]) {
        if (!await archived(context.owner, item, 'original')) return refuse('archive-unconfirmed');
        if (!attached(context)) return { status: 'detached', id, retained: true };
      }
      if (!envelopeIs(context.owner, before)) return refuse('command-changed');
      if (landed) {
        // Its own write is on the server: the server version IS this command. Adopted through the normal projection.
        update(state, operation, { phase: 'accepted', authority: operation.authority || 'operation-landed', reason: null });
        let projection;
        try { projection = project(clone(raw), clone(operation), clone(state.committed)); } catch { projection = null; }
        if (!projection || !attached(context)) return retained(operation);
        const generation = commitProjection(state, operation, projection, context, { phase: 'local-applied' });
        return { status: 'applied', id, generation, retained: !!state.queue.length };
      }
      const span = spanFor(state, operation);
      let gaps = [];
      if (span && typeof uncovered === 'function') { try { gaps = uncovered(clone(span), clone(raw)) || []; } catch { gaps = []; } }
      const settled = await settleSuperseded(state, operation, context, { v: 1, outcome: 'superseded', reason: KEPT_SERVER,
        proof: null, span, gaps, disposition: KEPT_SERVER, automatic: false, dependents: dependents.map(item => item.id),
        serverTimer: raw.timer ? { revision: raw.timer._csWrite?.revision || 0, running: !!raw.timer.running, lastTask: raw.timer.lastTask ?? null,
          taskStartTime: raw.timer.taskStartTime ?? null, updatedBy: raw.timer.updatedBy ?? null } : null });
      return settled || refuse('cancellation-fence-unproven');
    }
    // Held commands are re-classified read-only (one shared read, at most once a minute): a late landing settles as
    // applied, a proof of being overtaken settles as superseded, a confirmed "Log this time" resolves as logged;
    // anything else stays held and blocks nothing.
    async function reclassifyHeld(state, context) {
      const held = state.queue.filter(item => item.hold && !superseding(item));
      if (!held.length || transport.enforcesAccounting !== true) return false;
      const now = Date.now();
      if (now - (heldRecheck.get(context.owner) || 0) < 60000) return false;
      heldRecheck.set(context.owner, now);
      let raw;
      try { raw = await inspect(context); } catch { return false; }
      let changed = false;
      for (const operation of held) {
        if (!state.queue.includes(operation) || !attached(context)) continue;
        if (keptEvent(state, operation.id)) {
          const settled = await resolveLogged(state, operation, context, raw);
          if (settled?.status === 'fenced-reconciled') { changed = true; continue; }
        }
        if (typeof classify !== 'function') continue;
        const verdict = verdictFor(state, operation, raw, operation.hold.was?.reason ?? operation.reason);
        // TASK-066 rework: a clock-behind hold the page's `recover` now proves deterministic (a ping, or a Stop whose
        // session ended and whose span is already held as confirmed time) is archived through the superseded protocol
        // (exact original read back before the fence). Anything else stays held.
        if (!verdict && typeof recover === 'function' && operation.hold.reason === 'clock-behind') {
          let settle = null;
          try { settle = recover(clone(operation), clone(raw), { held: true, reason: operation.hold.was?.reason ?? operation.reason }) || null; }
          catch { settle = null; }
          if (settle?.outcome === 'superseded') {
            const settled = await settleSuperseded(state, operation, context, settle);
            if (settled?.status === 'fenced-reconciled') changed = true;
          }
          continue;
        }
        if (verdict?.outcome === 'superseded') {
          const settled = await settleSuperseded(state, operation, context, verdict);
          if (settled?.status === 'fenced-reconciled') changed = true;
        } else if (verdict?.outcome === 'applied' && operation.proposal) {
          // The original bytes (as they were before the hold) are archived and read back before the hold is lifted.
          if (!await archivedOriginal(context.owner, heldOriginal(operation))) continue;
          delete operation.hold;
          update(state, operation, { phase: 'accepted', authority: 'operation-landed', reason: null });
          changed = true;
        }
      }
      return changed;
    }
    function commitProjection(state, operation, projection, context, details) {
      validateProjection(clone(projection), operation.owner);
      const generation = state.generation + 1;
      const committed = { generation, operationId: operation.id,
        effectName: details.effectName || operation.input.name || null,
        effectFacts: clone(operation.input.observation?.facts || null), value: clone(projection) };
      const next = clone(state);
      next.generation = generation; next.committed = committed;
      next.queue = next.queue.filter(item => item.id !== operation.id);
      if (details.deliverEffects !== false && operation.proposal?.effects?.length) {
        next.effects ||= [];
        for (const effect of operation.proposal.effects) {
          if (!next.effects.some(item => item.id === effect.id) && !Object.hasOwn(next.effectReceipts || {}, effect.id)) next.effects.push(clone(effect));
        }
      }
      const { effectName, deliverEffects, ...receipt } = details;
      const record = { ...clone(operation), ...clone(receipt), appliedGeneration: generation };
      if (compaction.stripFirstHydrate === true && strippableHydrate(next, operation, receipt)) record.input = compactedHydrateInput(operation);
      next.history.push(record);
      if (compaction.historyCut?.enabled === true) cutHistory(next);
      save(next, operation.attempts > 0 || operation.phase === 'accepted' || details.phase === 'fenced-reconciled'); Object.assign(state, next);
      if (attached(context)) apply(clone(projection), clone(committed));
      return generation;
    }
    async function settleCancellation(state, operation, context) {
      if (!attached(context)) return { status: 'detached', id: operation.id, retained: true };
      if (operation.uid !== context.uid || operation.device !== context.device) {
        return retained(update(state, operation, { reason: 'captured-owner-device' }));
      }
      if (transport.enforcesAccounting !== true || transport.enforcesCancellation !== true || typeof transport.cancel !== 'function') {
        return retained(update(state, operation, { reason: 'cancellation-fence-unproven' }));
      }
      // A lost PUT response does not invalidate a later authoritative permanent-fence read.
      try { await transport.cancel(operation.owner, operation.id); } catch {}
      if (!attached(context)) return { status: 'detached', id: operation.id, retained: true };
      let raw;
      try { raw = await inspect(context); }
      catch { return retained(update(state, operation, { reason: 'cancellation-read-unconfirmed' })); }
      if (raw.timeAckCancellations?.[operation.id] !== true) {
        return retained(update(state, operation, { reason: 'cancellation-read-unconfirmed' }));
      }
      let projection;
      try { projection = reconcile && await reconcile(clone(raw), clone(operation), clone(state.committed)); }
      catch (error) {
        // TASK-128: a Focus whose timer another device changed can never be settled here. It is kept for review, and nothing waits behind it.
        const verdict = /^focus-/.test(operation.input.name || '') ? verdictFor(state, operation, raw, 'focus-session-changed') : null;
        if (['held', 'superseded'].includes(verdict?.outcome)) {
          update(state, operation, { reason: 'focus-session-changed' });
          const settled = await settleStale(state, operation, context, verdict);
          if (settled) return settled;
        }
        return retained(update(state, operation, { reason: error.message }));
      }
      if (!projection) return retained(update(state, operation, { reason: 'fenced-reconciliation-unconfirmed' }));
      if (!attached(context)) return { status: 'detached', id: operation.id, retained: true };
      const paths = Object.keys(operation.proposal?.patch || {});
      const generation = commitProjection(state, operation, projection, context, { phase: 'fenced-reconciled',
        deliverEffects: ['exact-server-ack', 'all-authoritative-post-images'].includes(operation.authority) || operation.proposal && exact(raw, operation.proposal.patch),
        effectName: 'keep-server', authority: 'permanent-operation-fence',
        settledWrites: Object.fromEntries(paths.map(path => [path, clone(pathValue(raw, path))])) });
      return { status: 'fenced-reconciled', id: operation.id, generation, retained: !!state.queue.length };
    }
    const heldReasons = ['occurrence-changed', 'source-result-changed', 'captured-owner-device', 'cyclic-command-dependency', 'digest-version-unknown'];
    const plannedAgain = op => !op.proposal && !!(op.replannable || op.replannable === undefined && !heldReasons.includes(op.reason));
    // TASK-133: a refresh that may be read although something before it cannot settle. Also one captured before anything waited
    // (confirmedOnly false, no local time in it: this account already has a confirmed record), and one whose last read met an
    // unclear server state. Left waiting it is never read, and it stops every newer refresh as well.
    const readableNow = (state, op) => op.input.name === 'hydrate-accounting' && !op.dependsOn
      && (op.phase === 'captured' || op.phase === 'conflict' && plannedAgain(op))
      && (op.input.confirmedOnly === true
        || op.input.confirmedOnly === false && !!state.committed && op.input.frame === null && op.input.sourceCaches === null);
    // `asConfirmed`: a refresh taken while a blocked command stands before it is planned as a confirmed read, whatever it was
    // captured as. Its own record keeps the input as it was captured (TASK-133).
    async function settleOne(state, operation, context, { asConfirmed = false } = {}) {
      if (!attached(context)) return { status: 'detached', id: operation.id, retained: true };
      if (operation.uid !== context.uid || operation.device !== context.device) {
        return retained(update(state, operation, { phase: 'conflict', reason: 'captured-owner-device' }));
      }
      if (operation.input.confirmedOnly && operation.proposal) {
        return retained(update(state, operation, { phase: 'conflict', reason: 'confirmed-refresh-must-be-read-only' }));
      }
      // M2: a durable superseded marker (written before the fence) resumes its settlement after a crash or a failed step.
      // (A command the MF6 fallback marked while it was `cancelling` under a previous build resumes here too.)
      if (superseding(operation)) {
        const settled = await settleSuperseded(state, operation, context, operation.evidence.classification || { v: 1, outcome: 'superseded' });
        return settled || retained(operation);
      }
      // M2: a held command is never re-sent; it is only re-classified read-only (see reclassifyHeld).
      if (operation.hold) return { status: 'held', id: operation.id, reason: operation.hold.reason, retained: true };
      if (operation.proposal && !proposalShape(operation.proposal, operation)) {
        const unproven = proposalShape(operation.proposal, operation, true);
        return retained(update(state, operation, { phase: unproven ? 'unknown' : 'conflict',
          reason: unproven ? 'sealed-protocol-unproven' : 'sealed-proposal-unreadable' }));
      }
      if (operation.proposal) {
        try { validateLocal(clone(operation.proposal.local), operation.owner, clone(operation)); }
        catch (error) { return retained(update(state, operation, { phase: 'conflict', reason: error.message })); }
      }
      // A conflict found while planning (nothing sealed or sent) is planned again on the next drain, so it clears
      // once the data no longer conflicts. Intake, device and sealed-proposal conflicts stay held. Conflicts stored by
      // the first accounting release carry no flag, so they are judged by reason.
      if (operation.phase === 'conflict' && !plannedAgain(operation)) return retained(operation);
      if (transport.enforcesAccounting !== true) {
        return retained(update(state, operation, { reason: 'accounting-fence-unproven' }));
      }
      let raw;
      try { raw = await inspect(context); }
      catch {
        // Review must-fix 1: a command already retained as stale (conflict/unknown) stays byte-identical when the read
        // fails (offline first drain); only the result reports why nothing happened.
        if (['conflict', 'unknown'].includes(operation.phase)) return { ...retained(operation), reason: attached(context) ? 'inspection-unconfirmed' : 'account-detached' };
        return retained(update(state, operation, { reason: attached(context) ? 'inspection-unconfirmed' : 'account-detached' }));
      }
      const plan = replan => prepare(replan ? { ...clone(operation), replan: clone(replan) }
        : asConfirmed ? { ...clone(operation), input: { ...clone(operation.input), confirmedOnly: true } } : clone(operation), clone(raw), clone(state.committed),
        clone(state.history), clone(state.queue), clone({ droppedIds: state.droppedIds || {}, droppedEventKeys: state.droppedEventKeys || {},
          held: state.queue.filter(item => item.hold).map(item => item.id) }));
      // A sealed proposal that was NEVER sent (attempts 0) whose basis moved only by pings or a time-neutral re-stamp is
      // planned again on R with the same op id and intent (review must-fix 4: the sealed branch had no rebase handler).
      if (operation.proposal && operation.phase === 'sealed' && operation.attempts === 0 && !exact(raw, operation.proposal.before)
        && !exact(raw, operation.proposal.patch) && (typeof classify === 'function' || operation.input.remoteStop)) {
        // A one-press Stop is always planned by the page from R's current session (its anchor, its revision).
        const verdict = operation.input.remoteStop ? { v: 1, outcome: 'rebase', reason: 'remote-stop', proof: 'N1' }
          : verdictFor(state, operation, raw, 'original-source-changed');
        if (verdict?.outcome === 'rebase') {
          let replanned;
          try { replanned = await plan(verdict); } catch { replanned = null; }
          if (!attached(context)) return { status: 'detached', id: operation.id, retained: true };
          if (replanned?.status === 'held') {
            const held = await holdOperation(state, operation, context, { v: 1, outcome: 'held', reason: replanned.reason, proof: 'N1',
              domain: typeof domain === 'function' ? domain(operation) : ['*'], ...clone(replanned.verdict || {}) });
            return held || retained(operation);
          }
          if (replanned && !replanned.status) {
            try { validProposal(replanned, raw, operation); validateLocal(clone(replanned.local), operation.owner, clone(operation)); } catch { replanned = null; }
          } else replanned = null;
          if (replanned) {
            const before = JSON.stringify(state);
            if (!await archivedOriginal(context.owner, operation)) return retained(operation);
            if (!attached(context) || !envelopeIs(context.owner, before)) return retained(operation);
            update(state, operation, { proposal: clone(replanned), localGeneration: state.generation, reason: null });
          }
        }
      }
      if (!operation.proposal) {
        let proposal, failure = null;
        try { proposal = await plan(null); }
        catch (error) { failure = error.message; }
        if (!attached(context)) return { status: 'detached', id: operation.id, retained: true };
        // M2 (Q4): the page proved this command is overtaken (e.g. a scheduled block whose slot R already covers).
        if (failure == null && proposal?.status === 'superseded' && typeof classify === 'function') {
          const settled = await settleSuperseded(state, operation, context, { v: 1, outcome: 'superseded', reason: proposal.reason, proof: 'N1',
            ...clone(proposal.verdict || {}) });
          if (settled && settled.status !== 'archive-unconfirmed') return settled;
          return retained(update(state, operation, { phase: 'conflict', reason: proposal.reason, replannable: true }));
        }
        if (failure == null && proposal?.status === 'superseded') return retained(update(state, operation, { phase: 'conflict', reason: proposal.reason, replannable: true }));
        // The page proved the command cannot be planned as pressed and time may be at stake (e.g. a one-press Stop whose
        // endpoint precedes the session's current start): held, durable and visible, never sent, never Keep server.
        if (failure == null && proposal?.status === 'held') {
          const held = await holdOperation(state, operation, context, { v: 1, outcome: 'held', reason: proposal.reason, proof: 'N1',
            domain: typeof domain === 'function' ? domain(operation) : ['*'], ...clone(proposal.verdict || {}) });
          return held || retained(update(state, operation, { phase: 'conflict', reason: proposal.reason, replannable: true }));
        }
        const conflictReason = failure ?? (proposal?.status === 'conflict' ? proposal.reason : null);
        if (conflictReason != null) {
          const conflict = () => retained(update(state, operation, { phase: 'conflict', reason: conflictReason, replannable: true }));
          const verdict = verdictFor(state, operation, raw, conflictReason);
          if (verdict?.outcome !== 'rebase') {
            return (await settleStale(state, operation, context, verdict))
              || (!verdict && await recoverStale(state, operation, context, raw, conflictReason)) || conflict();
          }
          // Rebase: the same intent and op id, planned again on R (the page re-derives only the CAS basis). The exact
          // original is archived and read back first; without that copy nothing changes.
          try { proposal = await plan(verdict); } catch { return conflict(); }
          if (!attached(context)) return { status: 'detached', id: operation.id, retained: true };
          if (!proposal || proposal.status) return conflict();
          const before = JSON.stringify(state);
          if (!await archivedOriginal(context.owner, operation)) return conflict();
          if (!attached(context)) return { status: 'detached', id: operation.id, retained: true };
          if (!envelopeIs(context.owner, before)) return conflict();
        }
        if (proposal?.status === 'wait') return retained(update(state, operation, { reason: proposal.reason }));
        if (operation.input.confirmedOnly && (operation.input.name !== 'hydrate-accounting' || proposal?.localOnly !== true)) {
          return retained(update(state, operation, { phase: 'conflict', reason: 'confirmed-refresh-must-be-read-only' }));
        }
        if (['hydrate-accounting', 'native-usage', 'legacy-accounting-caches'].includes(operation.input.name) && proposal?.localOnly === true && proposal.projection) {
          if (compaction.elideNoopHydrate === true && noopHydrate(state, operation, proposal)) {
            validateProjection(clone(proposal.projection), operation.owner);
            const next = clone(state);
            next.queue = next.queue.filter(item => item.id !== operation.id);
            save(next); Object.assign(state, next); elided.add(operation.id);
            if (attached(context)) apply(clone(proposal.projection), clone(state.committed));
            return { status: 'applied', id: operation.id, generation: state.generation, noop: true };
          }
          const generation = commitProjection(state, operation, proposal.projection, context, { phase: 'local-applied',
            authority: operation.input.name === 'native-usage' ? 'retained-native-result-and-coherent-read'
              : operation.input.name === 'legacy-accounting-caches' ? 'legacy-caches-on-server' : 'coherent-account-read',
            settledWrites: clone(proposal.settledWrites || {}), evidence: clone(proposal.evidence || null) });
          return { status: 'applied', id: operation.id, generation };
        }
        try { validProposal(proposal, raw, operation); validateLocal(clone(proposal.local), operation.owner, clone(operation)); }
        catch (error) { return retained(update(state, operation, { phase: 'conflict', reason: error.message, replannable: true })); }
        update(state, operation, { phase: 'sealed', proposal: clone(proposal), attempts: 0,
          localGeneration: state.generation, reason: null });
      }
      const proposal = operation.proposal;
      if (Object.values(proposal.patch).some(value => value?._csWrite?.protocol !== PROTOCOL)) {
        return retained(update(state, operation, { phase: 'unknown', reason: 'sealed-protocol-unproven' }));
      }
      // An accepted command already has its ACK; a fence written after it landed (a fallback that found its own write on
      // the server) only refuses re-sends, so it projects normally.
      if (operation.phase !== 'accepted' && raw.timeAckCancellations?.[operation.id] === true) {
        return retained(update(state, operation, { phase: 'conflict', reason: 'operation-fenced' }));
      }
      if (operation.phase !== 'accepted' && exact(raw, proposal.patch)) {
        update(state, operation, { phase: 'accepted', authority: 'all-authoritative-post-images', reason: null });
      }
      if (operation.phase !== 'accepted' && !exact(raw, proposal.before)) {
        const verdict = verdictFor(state, operation, raw, 'original-source-changed');
        if (verdict?.outcome === 'applied') {
          // Its own write is on the server: adopt it, but only after the exact original is archived and read back.
          const before = JSON.stringify(state);
          if (!await archivedOriginal(context.owner, operation) || !attached(context) || !envelopeIs(context.owner, before)) return retained(operation);
          update(state, operation, { phase: 'accepted', authority: 'operation-landed', reason: null });
        } else {
          return (await settleStale(state, operation, context, verdict))
            || (!verdict && await recoverStale(state, operation, context, raw, 'original-source-changed'))
            || retained(update(state, operation, { phase: 'unknown', reason: 'original-source-changed' }));
        }
      }
      if (operation.phase !== 'accepted') {
        update(state, operation, { phase: 'pending', attempts: operation.attempts + 1, reason: null });
        let response;
        try {
          if (!attached(context)) return { status: 'detached', id: operation.id, retained: true };
          response = await transport.patch(context.owner, clone(proposal.patch));
        } catch {
          return retained(update(state, operation, { phase: 'unknown', reason: 'write-unconfirmed' }));
        }
        const echo = response?.body;
        const acknowledged = response?.status === 200 && Object.entries(proposal.patch).every(([path, value]) => same(
          Object.hasOwn(echo || {}, path) ? echo[path] : pathValue(echo, path), value));
        if (!acknowledged) {
          update(state, operation, { phase: 'unknown', reason: 'write-unconfirmed', responseStatus: response?.status || null });
          // M2: a refused PATCH (e.g. the CAS lost a race, C1-5) is re-read and classified at once instead of waiting
          // for a later drain. Any read failure keeps the previous `write-unconfirmed` state.
          if (typeof classify !== 'function' || !response?.status || !attached(context)) return retained(operation);
          let after;
          try { after = await inspect(context); } catch { return retained(operation); }
          if (exact(after, proposal.patch) || exact(after, proposal.before)) return retained(operation);
          const verdict = verdictFor(state, operation, after, 'original-source-changed');
          if (verdict?.outcome === 'applied') return retained(operation);
          if (!verdict) return (await recoverStale(state, operation, context, after, 'original-source-changed')) || retained(operation);
          return (await settleStale(state, operation, context, verdict)) || retained(operation);
        }
        // Record ACK even if the initiating tab detached while the request was in flight.
        update(state, operation, { phase: 'accepted', authority: 'exact-server-ack', reason: null });
      }
      if (!attached(context)) return { status: 'detached', id: operation.id, retained: true };
      try { raw = await inspect(context); }
      catch { return retained(update(state, operation, { reason: 'accepted-readback-unconfirmed' })); }
      let projection;
      try { projection = project(clone(raw), clone(operation), clone(state.committed)); }
      catch (error) { return retained(update(state, operation, { reason: error.message })); }
      if (!projection) return retained(update(state, operation, { reason: 'local-projection-unconfirmed' }));
      if (!attached(context)) return { status: 'detached', id: operation.id, retained: true };
      // Review must-fix 3/5: coverage another client added between this command's plan and its ACK is detected on the
      // post-write read and kept with the receipt (durable and visible), never silently.
      let detected = null;
      if (typeof audit === 'function') { try { detected = audit(clone(raw), clone(operation)) || null; } catch { detected = null; } }
      // Projection, apply receipt and retirement are ONE local commit. Caches are derived afterward.
      const generation = commitProjection(state, operation, projection, context, { phase: 'local-applied', ...(detected ? { audit: clone(detected) } : {}) });
      return { status: 'applied', id: operation.id, generation };
    }
    function drain() {
      const context = clone(identity());
      if (!context) return Promise.resolve({ status: 'detached', retained: true });
      const partition = JSON.stringify(context);
      const active = drains.get(partition);
      if (active) { active.again = true; return active.promise; }
      const work = { again: true };
      work.promise = Promise.resolve().then(async () => {
        let result;
        do {
          work.again = false;
          result = await drainOnce(context);
        } while (work.again && attached(context));
        return result;
      }).then(result => {
        if (drains.get(partition) === work) drains.delete(partition);
        return work.again && attached(context) ? drain() : result;
      }, error => {
        if (drains.get(partition) === work) drains.delete(partition);
        throw error;
      });
      drains.set(partition, work);
      return work.promise;
    }
    // TASK-050: after a real quota failure the verified cut runs once on its own, under this same lock, and the drain
    // is retried once if it freed room. A cut that cannot run, or a save that fails, leaves the envelope unchanged.
    function relieveHistory(owner) {
      if (compaction.historyCut?.enabled !== true) return 0;
      try {
        const next = load(owner), dropped = cutHistory(next, { atQuota: true });
        if (dropped) save(next);
        return dropped;
      } catch { return 0; }
    }
    // TASK-120: a first download written by an earlier version carries a second copy of every server entry (some 1.7 million
    // characters at 4,000 entries): waiting in its own slot or in the queue, or already applied, in the history. For a device
    // that had no local time of its own that copy is only what the server sent. It is given back here, when the record is
    // full, and only after the complete original was read back byte for byte from the archive. Waiting: the same command
    // without the copy, which every version can apply. Applied: the digest form of storage-growth A1.
    async function lightenFirstDownload(context) {
      if (typeof lightInput !== 'function') return false;
      const owner = context.owner;
      let freed = false;
      try {
        // Reading the record takes long and this runs for every press on a full device: it is read once for all that is looked at
        // (`all`), and again only after a copy was archived, before it replaces anything.
        const first = op => op.input.name === 'hydrate-accounting' && !op.input.compacted && !op.proposal && !op.hold;
        const records = (state = load(owner)) => [...state.queue, ...state.sources || [], ...state.history,
          ...captures(owner).map(item => item.captured), ...[...failed.values()].map(item => item.record).filter(item => item.owner === owner)];
        const light = (op, all) => lightInput(clone(op), all.filter(item => item.id !== op.id));
        const alone = (id, all) => all.filter(item => item.id === id).length === 1;
        const slots = captures(owner).filter(({ captured }) => captured.phase === 'captured' && first(captured));
        let all = slots.length ? records() : null;
        for (const { slot, captured } of slots) {
          const input = alone(captured.id, all) ? light(captured, all) : null;
          if (!input) continue;
          const raw = readStored(slot);
          if (!await archived(owner, captured, 'original') || !attached(context) || readStored(slot) !== raw || !alone(captured.id, all = records())) continue;
          storage.setItem(slot, JSON.stringify({ ...captured, input }));
          freed = true; all = records();
        }
        const raw = readStored(key(owner));
        const found = load(owner);
        all = records(found);
        for (const op of [...found.queue, ...found.history].filter(first)) {
          const waiting = found.queue.includes(op);
          // A leftover intake slot of the same command is compared with this record when it is replayed: leave both alone.
          if (!alone(op.id, all) || !waiting && (op.phase !== 'local-applied' || dependedOn(found, op.id))) continue;
          const input = light(op, all);
          if (!input) continue;
          if (!await archived(owner, op, 'original') || !attached(context) || readStored(key(owner)) !== raw || !alone(op.id, records())) break;
          const next = load(owner), record = [...next.queue, ...next.history].find(item => item.id === op.id);
          record.input = waiting ? input : compactedHydrateInput(op);
          save(next); freed = true;
          break; // one device has one first download
        }
      } catch { /* the complete record stays as it is */ }
      return freed;
    }
    // What can be freed for the record, cheapest first; each step is tried once and the drain is retried if it freed room.
    const relief = [
      (owner, context) => lightenFirstDownload(context),
      owner => { try { return typeof release === 'function' && release(owner) === true; } catch { return false; } },
      owner => relieveHistory(owner) > 0,
      () => settleKeptRoom()
    ];
    // The last drain on this page that ended full: { owner, generation }. A first download too large for this device leaves a
    // small record with room in it, so only the drain itself knows (TASK-120 round 2). It is over once a drain finds nothing
    // left to do, or anything was applied since, in any tab; a drain without a connection says nothing about the room.
    let lastFull = null;
    // Only a note about the last try: a record that cannot be read here must not hide why that try ended (null = unreadable).
    const generationOf = owner => { try { return load(owner).generation; } catch { return null; } };
    function lastDrainFull(owner = identity()?.owner) {
      return !!owner && lastFull?.owner === owner && generationOf(owner) === lastFull.generation;
    }
    function drainOnce(context) {
      return lock(context.owner, async () => {
        const steps = [...relief];
        for (;;) {
          let result;
          try { result = await drainLocked(context); }
          catch (error) {
            if (!isQuotaError(error)) throw error;
            result = { status: 'storage-full', reason: 'local-storage-full', retained: true, stuck: pruneStuck() };
          }
          const full = result.status === 'storage-full' || result.status === 'capture-unconfirmed' && result.quota === true;
          if (full) lastFull = { owner: context.owner, generation: generationOf(context.owner) };
          else if (result.status === 'drained' && lastFull?.owner === context.owner) lastFull = null;
          if (!full) return result;
          let freed = false;
          while (!freed && steps.length && attached(context)) freed = await steps.shift()(context.owner, context);
          if (!freed) return result;
        }
      });
    }
    /** TASK-120 round 2: true when the record can grow by `chars`, after freeing what a drain would free. Keeps and sends nothing,
     *  so a change can be refused before it is kept: once kept it waits, and nothing pressed after it could be taken. */
    function makeRoom(chars) {
      const context = clone(identity());
      if (!room || !context) return Promise.resolve(true);
      return lock(context.owner, async () => {
        for (const step of relief) {
          if (recordRoom() >= chars) return true;
          if (!attached(context)) return false;
          await step(context.owner, context);
        }
        return recordRoom() >= chars;
      });
    }
    function drainLocked(context) {
      return (async () => {
        if (!attached(context)) return { status: 'detached', retained: true };
        recoverOrphanObservations(context);
        const state = load(context.owner);
        try { flushFailedCaptures(context); }
        catch (error) {
          const quota = isQuotaError(error);
          // Read-only recovery may observe a peer Stop while original facts cannot be stored.
          // It never sends, retires or gives a dependency receipt to those page-held facts.
          const refresh = [...state.queue, ...captures(context.owner).map(item => item.captured)]
            .find(item => readableNow(state, item));
          if (!refresh) throw error;
          const settled = state.history.find(item => item.id === refresh.id)
            || (Object.hasOwn(state.droppedIds || {}, refresh.id) ? { dropped: true } : null);
          if (settled?.dropped) { /* settled and dropped: never re-run */ } else if (settled) {
            // A read-only refresh already settled under an unreadable digest version is not re-run or thrown on.
            if (!unknownDigest(settled.input) && !sameInput(settled.input, refresh.input)) throw Error('Accounting capture identity changed');
          } else if (!state.queue.some(item => item.id === refresh.id)) { state.queue.push(refresh); save(state); }
          // The queue/history now durably owns this read; its intake cannot replay the receipt.
          storage.removeItem(prefix(context.owner) + refresh.id);
          if (!settled) await settleOne(state, refresh, context, { asConfirmed: true });
          return { status: 'capture-unconfirmed', reason: error.message, retained: true, ...(quota ? { quota } : {}) };
        }
        importCaptures(state); // receipt recheck is inside this same lock
        if (state.committed) { validateProjection(clone(state.committed.value), context.owner); apply(clone(state.committed.value), clone(state.committed)); }
        let rechecked = false;
        for (;;) {
          const live = state.queue.filter(item => !item.hold || superseding(item));
          if (!live.length) {
            if (!rechecked && await reclassifyHeld(state, context)) { rechecked = true; importCaptures(state); continue; }
            break;
          }
          let candidate = live[0];
          const dependencies = new Set();
          const originalDependency = id => {
            const aliases = new Set();
            id = resolveDropped(state, id);
            while (state.history.find(op => op.id === id)?.aliasOf) {
              if (aliases.has(id)) return null;
              aliases.add(id); id = resolveDropped(state, state.history.find(op => op.id === id).aliasOf);
            }
            return id;
          };
          let blockedBy = null;
          while (candidate.dependsOn && !state.history.some(op => op.id === originalDependency(candidate.dependsOn)
            && ['local-applied', 'fenced-reconciled'].includes(op.phase))) {
            if (dependencies.has(candidate.id)) return retained(update(state, candidate, { phase: 'conflict', reason: 'cyclic-command-dependency' }));
            dependencies.add(candidate.id);
            const parent = state.queue.find(op => op.id === originalDependency(candidate.dependsOn));
            if (!parent) return retained(update(state, candidate, { reason: 'predecessor-unconfirmed' }));
            // M2: a held ancestor blocks only a dependent that touches its paths (its prepare sees it as no writes).
            if (parent.hold && !superseding(parent)) { blockedBy = parent; break; }
            candidate = parent;
          }
          // TASK-128: a Start names no time of the press before it, so it is asked for itself: it goes on, or is kept with its known start.
          // The same for work that goes on after a break.
          // TASK-140: and for a change that was pressed on the confirmed session itself (a Switch, Away), not on what waits in front of it.
          const { timerGuard: guard, timerBefore: basis } = candidate.input;
          const onConfirmed = !!candidate.input.timer && !candidate.input.ordinary && !!guard && basis?.running === true
            && Object.keys(guard).every(field => same(guard[field] ?? null, basis[field] ?? null));
          const alone = blockedBy && typeof classify === 'function' && (candidate.input.ordinary?.kind === 'start' || candidate.input.name === 'break-end' || onConfirmed);
          if (blockedBy && !alone && !(typeof domain === 'function' && disjointDomains(domain(candidate), blockedBy.hold.domain || ['*']))) {
            const held = await holdOperation(state, candidate, context, { v: 1, outcome: 'held', reason: 'held-predecessor', proof: null,
              domain: typeof domain === 'function' ? domain(candidate) : ['*'], span: null });
            if (held?.status === 'held') { importCaptures(state); continue; }
            return held || retained(update(state, candidate, { reason: 'held-predecessor' }));
          }
          if (candidate !== state.queue[0]) {
            state.queue.splice(state.queue.indexOf(candidate), 1); state.queue.unshift(candidate); save(state);
          }
          const result = state.queue[0].phase === 'cancelling' && !superseding(state.queue[0])
            ? await settleCancellation(state, state.queue[0], context)
            : await settleOne(state, state.queue[0], context);
          if (result.status === 'fenced-reconciled' || result.status === 'held') { importCaptures(state); continue; }
          if (result.status !== 'applied') {
            // A confirmed server read may update the view while an immutable command remains held.
            // It cannot send a mutation, pass a causal dependency or retire that held command.
            const refresh = state.queue.find(item => item.id !== state.queue[0]?.id && readableNow(state, item));
            if (refresh && attached(context)) await settleOne(state, refresh, context, { asConfirmed: true });
            return result;
          }
          importCaptures(state);
        }
        if (pruneStuck().length) return { status: 'storage-full', reason: 'local-storage-full', retained: true, stuck: [...stuck.values()] };
        return { status: 'drained', generation: state.generation, retained: false };
      })();
    }
    function submit(input, options) {
      const operation = capture(input, options);
      options?.onCaptured?.(clone(operation));
      return drain().then(result => {
        const state = load(operation.owner);
        const ownApplied = state.history.some(item => item.id === operation.id && item.phase === 'local-applied');
        // An elided no-op hydrate settled without a history record; it is settled, not retained. Another tab
        // may have elided it: a hydrate that is nowhere (queue, history, intake, page-held) was settled.
        const nowhere = operation.input.name === 'hydrate-accounting'
          && ![...state.queue, ...state.history, ...state.sources || [], ...captures(operation.owner).map(item => item.captured)].some(item => item.id === operation.id)
          && !failed.has(operation.id);
        // TASK-065: a drain that continued past this caller's own command (held, or settled as superseded) did not apply it.
        const own = state.queue.find(item => item.id === operation.id);
        const settled = state.history.find(item => item.id === operation.id);
        const outcome = !ownApplied && own?.hold && !superseding(own) ? { status: 'held', reason: own.hold.reason, retained: true }
          : !ownApplied && settled && ['archive-unconfirmed-start', 'superseded-command'].includes(settled.resolution)
            ? { status: 'superseded', reason: settled.evidence?.classification?.reason || null, retained: true } : {};
        return { ...result, ...outcome, capturedId: operation.id, ownApplied, ownSettled: ownApplied || elided.has(operation.id) || nowhere };
      });
    }
    // Explicit only: retain the never-sent attempt before fencing or projecting peer state.
    function archiveSupersededStart(id, { projectPeer, retain }) {
      const context = clone(identity());
      if (!context) return Promise.resolve({ status: 'detached', retained: true });
      return lock(context.owner, async () => {
        const refuse = () => ({ status: 'start-archive-unconfirmed', retained: true });
        if (!attached(context)) return refuse();
        let state = load(context.owner), operation = state.queue[0];
        const resumed = operation?.resolution === 'archive-unconfirmed-start';
        const original = resumed ? operation.evidence?.originalOperation : operation;
        const observedAt = state.provisionalObserved?.[id] ?? original?.at;
        const eligible = () => attached(context) && operation?.id === id
          && operation.device === context.device && operation.uid === context.uid
          && original?.phase === 'conflict' && original.reason === 'ordinary-timer-source-changed'
          && original.replannable === true && original.input.ordinary?.kind === 'start'
          && original.input.ordinary.v === 1 && original.input.name === 'start-timer'
          && !original.dependsOn && !original.aliasOf && !original.proposal
          && !Object.hasOwn(original, 'attempts') && !original.authority && !original.source
          && !original.evidence && !original.resolution
          && !original.input.records?.length && !original.input.effects?.length
          && state.queue.length === 1 && !state.sources?.length && !state.effects?.length
          && !captures(context.owner).length && !failedCaptures(context.owner).length
          && !state.history.some(item => item.id === id || item.dependsOn === id || item.aliasOf === id
            || item.sourceId === id || item.source?.requestDependency === id || item.input?.sourceId === id)
          && !Object.hasOwn(state.droppedIds || {}, id)
          && Number.isSafeInteger(observedAt) && observedAt >= original.at
          // Observation keys of settled Starts stay pinned for ever (never pruned); they must not block a later
          // occurrence. Any key of a queued, intake or source operation still refuses.
          && Object.keys(state.provisionalObserved || {}).every(key => key === id || state.history.some(item => item.id === key
            && (item.phase === 'local-applied' || item.phase === 'fenced-reconciled')));
        if (!eligible() || transport.enforcesAccounting !== true || transport.enforcesCancellation !== true
          || typeof transport.cancel !== 'function') return refuse();
        const evidence = resumed ? clone(operation.evidence) : { originalOperation: clone(original), provisionalObservedAt: observedAt,
          disposition: 'archived-unconfirmed-attempt' };
        if (evidence.provisionalObservedAt !== observedAt) return refuse();
        if (resumed && !same(operation, { ...clone(original), evidence, resolution: 'archive-unconfirmed-start', replannable: false })) return refuse();
        const archived = { ...clone(original), evidence, resolution: 'archive-unconfirmed-start' };
        const before = clone(state);
        let raw = await inspect(context);
        let projection = await projectPeer(clone(raw), clone(original), clone(state.committed));
        validateProjection(clone(projection), context.owner);
        if (!await retain(context.owner, clone(archived))) return refuse();
        // Intake writers do not take this lock. Recheck all local facts after every async boundary.
        state = load(context.owner); operation = state.queue[0];
        if (!same(state, before) || !eligible()) return refuse();
        if (!resumed) update(state, operation, { resolution: 'archive-unconfirmed-start', evidence,
          replannable: false });
        const fencedState = clone(state), peerTimer = clone(raw.timer);
        try { await transport.cancel(context.owner, id); } catch { /* authoritative read decides */ }
        raw = await inspect(context);
        if (raw.timeAckCancellations?.[id] !== true || !same(raw.timer, peerTimer)) return refuse();
        projection = await projectPeer(clone(raw), clone(original), clone(state.committed));
        validateProjection(clone(projection), context.owner);
        state = load(context.owner); operation = state.queue[0];
        if (!same(state, fencedState) || !eligible()) return refuse();
        const generation = commitProjection(state, operation, projection, context, {
          phase: 'fenced-reconciled', deliverEffects: false, effectName: 'archive-unconfirmed-start',
          authority: 'permanent-operation-fence', settledWrites: {}, evidence,
        });
        return { status: 'start-archived', id, generation, retained: false };
      });
    }
    // T2 user resolution of a held command: 'archived-by-user', or 'logged-by-user' once the "Log this time" retro-log
    // (eventKey kept:<id>) is local-applied. Settles through the same superseded protocol; never sends the command.
    function resolveHeld(id, disposition) {
      const context = clone(identity());
      if (!context) return Promise.resolve({ status: 'detached', retained: true });
      return lock(context.owner, async () => {
        if (!attached(context)) return { status: 'detached', retained: true };
        const state = load(context.owner); importCaptures(state);
        const operation = state.queue.find(item => item.id === id && item.hold && !superseding(item));
        // The envelope is this browser's own storage for this account: a held command stays resolvable here after a
        // device-id change (same account), never from another account.
        if (!operation || operation.uid !== context.uid || operation.owner !== context.owner
          || !['archived-by-user', 'logged-by-user'].includes(disposition)) return { status: 'resolution-unavailable', retained: true };
        if (disposition === 'logged-by-user') return resolveLogged(state, operation, context);
        const settled = await settleSuperseded(state, operation, context, { v: 1, outcome: 'superseded', reason: disposition,
          proof: operation.hold.proof, disposition, automatic: false });
        return settled || { status: 'resolution-unavailable', reason: 'cancellation-fence-unproven', retained: true };
      });
    }
    function cancel(id) {
      const context = clone(identity());
      if (!context) return Promise.resolve({ status: 'detached', retained: true });
      return lock(context.owner, async () => {
        if (!attached(context)) return { status: 'detached', retained: true };
        const state = load(context.owner); importCaptures(state);
        const operation = state.queue[0];
        if (!operation || operation.id !== id) return { status: 'resolution-head-required', retained: true };
        if (operation.uid !== context.uid || operation.device !== context.device) return { status: 'detached', retained: true };
        // Review must-fix 6: eligibility is re-checked here, under the lock, for the command that is the head NOW.
        if (operation.hold || superseding(operation)) return { status: 'resolution-unavailable', reason: 'held-command', retained: true };
        if (typeof cancellable === 'function') {
          let allowed = false;
          try { allowed = cancellable(clone(operation)); } catch { allowed = false; }
          // MF6 fallback (owner, 2026-12-09): backed up first, only while still unclassified on a fresh read.
          if (allowed === 'backed-up') return keepServerBackedUp(state, operation, context);
          if (allowed !== true) return { status: 'resolution-unavailable', reason: 'keep-server-not-offered', retained: true };
        }
        update(state, operation, { phase: 'cancelling', resolution: 'keep-server', reason: null });
        return settleCancellation(state, operation, context);
      });
    }
    function runEffects(perform) {
      const context = clone(identity());
      if (!context) return Promise.resolve({ status: 'detached', retained: true });
      return lock(context.owner, async () => {
        if (!attached(context)) return { status: 'detached', retained: true };
        const state = load(context.owner);
        if (state.effects != null && !Array.isArray(state.effects)
          || state.effectReceipts != null && (typeof state.effectReceipts !== 'object' || Array.isArray(state.effectReceipts))) throw Error('Unreadable accounting effects');
        for (const effect of [...state.effects || []]) {
          if (effect.owner !== context.owner || effect.device !== context.device) return { status: 'effects-retained', reason: 'captured-owner-device', retained: true };
          let result;
          try { result = await perform(clone(effect), clone(state.committed?.value)); } catch { result = false; }
          if (!attached(context)) return { status: 'detached', retained: true };
          if (result === false) return { status: 'effects-retained', reason: 'effect-unconfirmed', retained: true };
          state.effectReceipts ||= {};
          state.effectReceipts[effect.id] = { v: 1, operationId: effect.operationId, outcome: clone(result ?? true) };
          state.effects = state.effects.filter(item => item.id !== effect.id);
          save(state, true);
        }
        return { status: 'effects-delivered', retained: false };
      });
    }
    function restore() {
      const context = identity();
      if (!context) return false;
      const state = load(context.owner);
      if (!state.committed) return false;
      validateProjection(clone(state.committed.value), context.owner);
      apply(clone(state.committed.value), clone(state.committed));
      return true;
    }
    function snapshot(owner = identity()?.owner) { return owner ? load(owner) : null; }
    // TASK-115: snapshot(), or null while no command of `owner` waits on this device. My Day asks this on every refresh, and the
    // envelope is large, so it is not parsed while its text is the one already read, validated and found with an empty queue.
    // Only the text is trusted, never the time or this page's own bookkeeping: it is read and compared on every call, so a change
    // by another tab, an import, a repair or damage is parsed (damage throws, as in load()). The other places where a command can
    // wait (the page, an intake slot) are looked at on every call, and before the envelope: an import saves it first and removes
    // the slot after. Any new place must be added here.
    function waitingSnapshot(owner = identity()?.owner) {
      if (!owner) return null;
      const elsewhere = failedCaptureCount(owner) > 0 || captures(owner).length > 0;
      const raw = readStored(key(owner));
      if (!elsewhere && raw != null && idleRaw.get(owner) === raw) return null;
      const state = load(owner);
      if (state.queue.length) return state;
      if (validatedRaw.get(owner) === raw) idleRaw.set(owner, validatedRaw.get(owner)); // the text load() accepted; the same string, not a second copy
      return elsewhere ? state : null;
    }
    function observeProvisional(sourceId, at = Date.now()) {
      const observation = capture({ name: 'ordinary-heartbeat', sourceId }, { at, provisionalObservation: true });
      return lock(observation.owner, () => {
        if (!attached(observation)) return false;
        const state = load(observation.owner); importCaptures(state); return true;
      });
    }
    return { capture, failedCaptureCount, failedCaptures, reserveSource: (input, options) => capture(input, { ...options, source: true }), completeSource,
      submit, drain, cancel, archiveSupersededStart, resolveHeld, runEffects, restore, snapshot, waitingSnapshot, observeProvisional, captures: owner => clone(captures(owner)),
      // undefined = not classified in this page yet; null = M2 could not classify it; else the last outcome.
      verdictOf: id => verdicts.has(id) ? verdicts.get(id) : undefined,
      stuckCaptures: () => pruneStuck().map(clone),
      /** TASK-120: characters the record may still grow by before its next command waits (null = no line). */
      recordRoom, makeRoom,
      /** TASK-120: the last drain of this account on this page ended because the device is full, and nothing was applied since. */
      lastDrainFull };
  }
  root.AccountingCommand = { VERSION, PROTOCOL, BASE, INTAKE, ROOM, ROOM_SLOT, storageUse, DIGEST_V, clone, pathValue, pathAllowed, createCoordinator,
    ANCESTOR_DIGEST, isAncestorDigest, resolveDropped, ancestorSame: (a, b) => ancestorSameWith(root.TimeAckCore.same, a, b),
    sha256Hex, inputDigest, unknownDigest, sameInput: (a, b) => sameInputWith(root.TimeAckCore.same, a, b), isQuotaError };
})(globalThis);
