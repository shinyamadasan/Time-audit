// learning-sync-model.js — TASK-084 (DECISIONS #62). Pure: no storage, no DOM, no network.
//
// The synced form of a device's Learning Plans or SOPs: a tree of last-writer-wins registers that merges the same way
// in any order on every device. The user-facing envelopes (learning-plan-repository.js, sop-repository.js) keep their
// format; this state sits beside them in a per-account checkpoint and in uid_<uid>/learning/{plans,sops,sessions}.
//
//   node     = { a?: position it was added at, f?: { field: register }, o?: register of child ids, k?: { id: node } }
//              or { d: 1 }, a permanent tombstone
//   register = [value, edits, writer]
//
// Same field edited on two devices: the higher edit count wins, then the greater writer id, then the greater JSON value.
// Clocks are never compared. A delete always wins, so stale data or a late import cannot bring an entity back.
// Children added at the end need no order register (they sort by position, then id), so an add never fights a reorder.
import { normalizeLearningSession } from './learning-session-model.js';
import { hydrateLearningPlan } from './learning-plan-model.js';
import { SOP_MAX_STEPS, emptySopState, validateSopState } from './sop-model.js';

export const LEARNING_SYNC_VERSION = 1;
/** Also enforced by the database rules (learningSizeBound). Far above what a device's localStorage can hold. */
export const LEARNING_SYNC_MAX_CHARS = 2_000_000;

export class LearningSyncStateError extends Error {
  constructor(code, message) { super(message); this.name = 'LearningSyncStateError'; this.code = code; }
}

// Ids are arbitrary strings, so every id- or field-keyed map has no prototype ('__proto__' is an ordinary key).
const dict = entries => { const out = Object.create(null); for (const [key, value] of entries || []) out[key] = value; return out; };
const isMap = value => !!value && typeof value === 'object' && !Array.isArray(value);
const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const canonical = value => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (!isMap(value)) return JSON.stringify(value);
  return `{${Object.keys(value).sort(compareText).map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
};
const equal = (a, b) => canonical(a) === canonical(b);
const header = kind => `{"v":${LEARNING_SYNC_VERSION},"c":"${kind}","s":`;

// ── wire form ────────────────────────────────────────────────────────────────
export function encodeState(kind, state) {
  return `${header(kind)}${canonical(state || {})}}`;
}

function readRegister(value) {
  if (!Array.isArray(value) || value.length !== 3 || value[0] === undefined
    || !Number.isSafeInteger(value[1]) || value[1] < 0 || typeof value[2] !== 'string') throw new LearningSyncStateError('malformed', 'Malformed learning sync register');
  return value;
}

function readNode(value) {
  const bad = () => new LearningSyncStateError('malformed', 'Malformed learning sync entity');
  if (!isMap(value) || Object.keys(value).some(key => !['a', 'd', 'f', 'k', 'o'].includes(key))) throw bad();
  if (value.d !== undefined) { if (value.d !== 1) throw bad(); return { d: 1 }; }
  const node = {};
  if (value.a !== undefined) { if (!Number.isSafeInteger(value.a) || value.a < 0) throw bad(); node.a = value.a; }
  if (value.f !== undefined) { if (!isMap(value.f)) throw bad(); node.f = dict(Object.entries(value.f).map(([name, register]) => [name, readRegister(register)])); }
  if (value.o !== undefined) {
    node.o = readRegister(value.o);
    if (!Array.isArray(node.o[0]) || node.o[0].some(id => typeof id !== 'string')) throw bad();
  }
  if (value.k !== undefined) { if (!isMap(value.k)) throw bad(); node.k = dict(Object.entries(value.k).map(([id, child]) => [id, readNode(child)])); }
  return node;
}

/** The state in a stored document; null when nothing is stored. Throws `malformed` or `unsupported-version`. */
export function decodeState(kind, raw) {
  if (raw === null || raw === undefined) return null;
  let document;
  try { document = typeof raw === 'string' ? JSON.parse(raw) : null; } catch { document = null; }
  if (isMap(document) && Number.isSafeInteger(document.v) && document.v > LEARNING_SYNC_VERSION) throw new LearningSyncStateError('unsupported-version', 'Learning sync data was written by a newer version');
  if (!isMap(document) || document.v !== LEARNING_SYNC_VERSION || document.c !== kind) throw new LearningSyncStateError('malformed', 'Malformed learning sync data');
  return readNode(document.s);
}

// ── merge ────────────────────────────────────────────────────────────────────
function winner(a, b) {
  if (!a || !b) return a || b;
  const order = a[1] - b[1] || compareText(a[2], b[2]) || compareText(canonical(a[0]), canonical(b[0]));
  return order >= 0 ? a : b;
}
const mergeMaps = (a, b, pick) => dict([...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].map(key => [key, pick(a?.[key], b?.[key])]));

/** Commutative, associative and idempotent. Never mutates its inputs. */
export function mergeStates(a, b) {
  if (!a || !b) return a || b || null;
  if (a.d || b.d) return { d: 1 };
  const node = {};
  if (a.a !== undefined || b.a !== undefined) node.a = Math.min(a.a ?? Infinity, b.a ?? Infinity);
  if (a.f || b.f) node.f = mergeMaps(a.f, b.f, winner);
  if (a.o || b.o) node.o = winner(a.o, b.o);
  if (a.k || b.k) node.k = mergeMaps(a.k, b.k, mergeStates);
  return node;
}

// ── state -> what the user sees ──────────────────────────────────────────────
function childIds(node) {
  const alive = Object.keys(node?.k || {}).filter(id => !node.k[id].d);
  const listed = new Set((node?.o?.[0] || []).filter(id => node.k?.[id] && !node.k[id].d));
  const rest = alive.filter(id => !listed.has(id)).sort((x, y) => (node.k[x].a ?? 0) - (node.k[y].a ?? 0) || compareText(x, y));
  return [...listed, ...rest];
}
const childrenOf = node => childIds(node).map(id => [id, node.k[id]]);
const field = (node, name) => node?.f?.[name]?.[0] ?? null;
const runKey = (itemId, sopId, stepId) => `${itemId}/${sopId}/${stepId}`; // none of these ids can contain '/'

function materializePlans(state) {
  return childrenOf(state).filter(([, plan]) => field(plan, 'title') !== null).map(([planId, plan]) => {
    // Ids are unique within a plan. Only a foreign writer could break that; the first in display order is shown.
    const seen = new Set([planId]);
    const fresh = ([id]) => !seen.has(id) && !!seen.add(id);
    const description = field(plan, 'description');
    return {
      id: planId, title: field(plan, 'title'), ...(description === null ? {} : { description }),
      phases: childrenOf(plan).filter(fresh).map(([phaseId, phase]) => ({ id: phaseId, title: field(phase, 'title'),
        lessons: childrenOf(phase).filter(fresh).map(([lessonId, lesson]) => ({ id: lessonId, title: field(lesson, 'title'),
          steps: childrenOf(lesson).filter(fresh).map(([stepId, step]) => ({ id: stepId, title: field(step, 'title'), completed: field(step, 'done') !== null, completedAt: field(step, 'done') })) })) })),
      createdAt: field(plan, 'createdAt'), updatedAt: field(plan, 'updatedAt'),
    };
  });
}

function materializeSops(state) {
  const out = emptySopState();
  // Two devices can each remove the other's last steps, or together exceed the cap: an SOP is then hidden or shortened,
  // never shown in a form the app refuses.
  out.sops = childrenOf(state?.k?.sops).map(([id, sop]) => ({ id, title: field(sop, 'title'),
    steps: childrenOf(sop).slice(0, SOP_MAX_STEPS).map(([stepId, step]) => ({ id: stepId, text: field(step, 'text') })), updatedAt: field(sop, 'updatedAt') }))
    .filter(sop => sop.steps.length > 0);
  const live = new Set(out.sops.map(sop => sop.id));
  for (const [itemId, [link]] of Object.entries(state?.k?.links?.f || {})) {
    if (link && live.has(link[0])) out.links[itemId] = { sopId: link[0], linkedAt: link[1] };
  }
  for (const [key, [checkedAt]] of Object.entries(state?.k?.runs?.f || {})) {
    const [itemId, sopId, stepId] = key.split('/');
    if (checkedAt === null || out.links[itemId]?.sopId !== sopId) continue; // unticked, or a run of an earlier link
    (out.runs[itemId] ||= { sopId, checked: {} }).checked[stepId] = checkedAt;
  }
  return out;
}

function materializeSessions(state) {
  return childrenOf(state).map(([id, node]) => {
    const fields = Object.fromEntries(Object.keys(node.f || {}).map(key => [key, field(node, key)]));
    const session = normalizeLearningSession({ ...fields, id });
    if (!session) throw new LearningSyncStateError('malformed', 'Invalid Learning Session id');
    return session;
  });
}

/** The sessions array, plans array or SOP state this sync state stands for. Not validated: see validateLocal. */
export function materialize(kind, state) {
  if (kind === 'sessions') return materializeSessions(state);
  return kind === 'plans' ? materializePlans(state) : materializeSops(state);
}

/** Throws when a value is not something the app itself could have saved. */
export function validateLocal(kind, value) {
  if (kind === 'sessions') {
    if (!Array.isArray(value) || value.some(s => !normalizeLearningSession(s))) throw new LearningSyncStateError('malformed', 'Invalid Learning Sessions');
  } else if (kind === 'plans') value.forEach(hydrateLearningPlan); else validateSopState(value);
  return value;
}

// ── what the user did -> state ───────────────────────────────────────────────
// A "shape" is a local value in tree form: { f: { field: value }, k: [[id, shape], …] }.
const shape = (f, k = []) => ({ f: dict(Object.entries(f)), k });
const sessionShapes = sessions => shape({}, sessions.map(({ id, ...fields }) => [id, shape(fields)]));
const planShapes = plans => shape({}, plans.map(plan => [plan.id, shape(
  { title: plan.title, description: plan.description ?? null, createdAt: plan.createdAt, updatedAt: plan.updatedAt },
  plan.phases.map(phase => [phase.id, shape({ title: phase.title }, phase.lessons.map(lesson => [lesson.id, shape({ title: lesson.title },
    lesson.steps.map(step => [step.id, shape({ title: step.title, done: step.completed ? step.completedAt : null })]))]))]))]));
const sopShapes = state => shape({}, state.sops.map(sop => [sop.id, shape({ title: sop.title, updatedAt: sop.updatedAt }, sop.steps.map(step => [step.id, shape({ text: step.text })]))]));
const linkShapes = state => ({ f: dict(Object.entries(state.links).map(([itemId, link]) => [itemId, [link.sopId, link.linkedAt]])), k: [] });
const runShapes = state => ({ f: dict(Object.entries(state.runs).flatMap(([itemId, run]) => Object.entries(run.checked).map(([stepId, at]) => [runKey(itemId, run.sopId, stepId), at]))), k: [] });

/** `node` with every difference between what the device last showed (`shown`) and what it holds now (`local`) recorded. */
function stampNode(node, shown, local, writer) {
  if (node?.d) return node; // deleted: a stale copy cannot bring it back
  const created = !node;
  const next = { ...node };
  const names = [...new Set([...Object.keys(shown?.f || {}), ...Object.keys(local.f)])];
  const changed = names.filter(name => !equal(shown?.f[name] ?? null, local.f[name] ?? null));
  if (changed.length) {
    next.f = dict(Object.entries(next.f || {}));
    for (const name of changed) {
      // A completed step was open first, so its completion counts as one edit even when the step arrives completed.
      const edits = created ? (name === 'done' ? 1 : 0) : (next.f[name]?.[1] ?? 0) + 1;
      next.f[name] = [local.f[name] ?? null, edits, writer];
    }
  }
  const localIds = local.k.map(([id]) => id), kept = new Set(localIds), shownKids = new Map(shown?.k || []);
  const removed = [...shownKids.keys()].filter(id => !kept.has(id));
  if (removed.length || localIds.length) {
    next.k = dict(Object.entries(next.k || {}));
    for (const id of removed) next.k[id] = { d: 1 };
    let position = Math.max(-1, ...Object.values(next.k).map(child => child.a ?? -1));
    for (const [id, child] of local.k) {
      const known = next.k[id];
      next.k[id] = stampNode(known, shownKids.get(id), child, writer);
      if (!known) next.k[id].a = ++position;
    }
    const alive = localIds.filter(id => !next.k[id].d);
    if (!equal(childIds(next).filter(id => kept.has(id)), alive)) next.o = [alive, next.o ? next.o[1] + 1 : created ? 0 : 1, writer];
  }
  return next;
}

/** Records the user's local changes since `state` was last shown. With no state yet, this is the one-time import: every
 *  entity enters with its own id and edit count 0, below any edit made later on any device.
 *  @param {'plans'|'sops'|'sessions'} kind  @param {object|null} state  @param {object|Array} local a valid local value */
export function stampLocal(kind, state, local, writer) {
  if (kind === 'sessions') return stampNode(state, state && sessionShapes(materializeSessions(state)), sessionShapes(local), writer);
  if (kind === 'plans') return stampNode(state, state && planShapes(materializePlans(state)), planShapes(local), writer);
  // SOPs, then links, then runs: each compares against what is shown once the previous group changed, so a deleted SOP
  // does not also overwrite its links, and linking an SOP again clears the ticks of an earlier run.
  let next = { ...state, k: dict(Object.entries(state?.k || {})) };
  for (const [group, shapes] of [['sops', sopShapes], ['links', linkShapes], ['runs', runShapes]]) {
    const node = state?.k?.[group];
    const stamped = stampNode(node, node && shapes(materializeSops(next)), shapes(local), writer);
    if (Object.keys(stamped).length || node) next.k[group] = stamped;
  }
  return Object.keys(next.k).length || state ? next : {};
}

/** True when nothing was ever recorded, so there is nothing to upload. */
export const isEmptyState = state => !state || !Object.keys(state).length;
