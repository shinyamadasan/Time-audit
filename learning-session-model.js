// TASK-087, decision 64. Preparation is evidence, never authority for readiness.
const PHASES = ['learn', 'do', 'verify', 'teach'];
const LISTS = ['objectives', 'prerequisites', 'tools', 'exercises', 'verification', 'recall'];
const MAX_ITEMS = 64;
const MAX_TEXT = 2048;
const record = v => v && typeof v === 'object' && !Array.isArray(v);
const text = v => typeof v === 'string' ? v.trim().slice(0, MAX_TEXT) : '';
const identifier = v => typeof v === 'string' && v.trim() && v.length <= 256 ? v : null;
const marker = v => Number.isSafeInteger(v) && v >= 0 ? v : text(v) || null;

function list(values, normalize = text) {
  const result = [];
  if (Array.isArray(values)) for (const value of values) {
    const item = normalize(value);
    if (item) result.push(item);
    if (result.length === MAX_ITEMS) break;
  }
  return result;
}

function material(value) {
  if (!record(value) || !text(value.title)) return null;
  const access = value.access ?? 'open';
  if (!['open', 'login', 'offline'].includes(access)) return null;
  return { title: text(value.title), url: text(value.url), kind: text(value.kind), access,
    checkedAt: marker(value.checkedAt), reachable: value.reachable === true };
}

// References can be an item id or a compound reference. Never trim or truncate an id.
function reference(value) {
  if (!record(value)) return identifier(value);
  const fields = Object.entries(value).filter(([key, id]) => identifier(key) && identifier(id));
  return fields.length && fields.length <= MAX_ITEMS ? Object.fromEntries(fields) : null;
}

// Keep bounded outcome facts, including gaps[], without retaining arbitrary nested objects.
function outcomeDetails(value) {
  if (!record(value)) return text(value) || null;
  const fields = [];
  let remaining = MAX_ITEMS;
  for (const [key, raw] of Object.entries(value)) {
    if (!identifier(key)) continue;
    const part = Array.isArray(raw) ? list(raw).slice(0, remaining) : typeof raw === 'boolean' ? raw : marker(raw);
    if (part !== null) fields.push([key, part]);
    remaining -= Array.isArray(part) ? Math.max(1, part.length) : 1;
    if (!remaining) break;
  }
  return fields.length ? Object.fromEntries(fields) : null;
}

function content(input) {
  const timebox = {};
  for (const phase of PHASES) {
    const minutes = input?.timebox?.[phase];
    timebox[phase] = Number.isSafeInteger(minutes) && minutes > 0 ? minutes : 0;
  }
  return { ...Object.fromEntries(LISTS.map(name => [name, list(input?.[name])])),
    materials: list(input?.materials, material), timebox, expectedOutcome: text(input?.expectedOutcome) };
}

export function normalizeLearningSession(input) {
  if (!record(input) || !identifier(input.id)) return null;
  const { prep, progress } = input;
  const outcome = outcomeDetails(input.outcome);
  return Object.freeze({
    id: input.id, planItemRef: reference(input.planItemRef), learningPlanId: identifier(input.learningPlanId),
    stepId: identifier(input.stepId), ...content(input),
    prep: { status: ['preparing', 'ready', 'blocked'].includes(prep?.status) ? prep.status : 'not_prepared',
      reason: text(prep?.reason), preparedBy: text(prep?.preparedBy), preparedAt: marker(prep?.preparedAt) },
    progress: { phase: PHASES.includes(progress?.phase) ? progress.phase : null, resumeAt: marker(progress?.resumeAt) },
    ...(outcome === null ? {} : { outcome }),
  });
}

export function createLearningSession(input = {}, { idGenerator = () => globalThis.crypto.randomUUID() } = {}) {
  const session = normalizeLearningSession({ ...input, id: idGenerator() });
  if (!session) throw new TypeError('Invalid Learning Session id');
  return session;
}

export function computeLearningSessionReadiness(input, { durationMinutes } = {}) {
  const session = content(input);
  const minutes = Object.values(session.timebox).reduce((sum, value) => sum + value, 0);
  if (!minutes && !session.materials.length && !session.expectedOutcome && !LISTS.some(key => session[key].length)) {
    return { status: 'not_prepared', reasons: [] };
  }
  const reasons = [];
  if (!session.objectives.length) reasons.push('missing_objective');
  if (!session.exercises.length) reasons.push('missing_exercise');
  if (!session.verification.length) reasons.push('missing_verification');
  if (!minutes) reasons.push('missing_timebox');
  else if (durationMinutes != null && (!Number.isFinite(durationMinutes) || minutes > durationMinutes)) reasons.push('timebox_exceeds_duration');
  // A reachable login page or an offline resource cannot serve as its own fallback.
  if (!session.materials.some(item => item.access === 'open' && item.reachable)) reasons.push('missing_reachable_material');
  return { status: reasons.length ? 'blocked' : 'ready', reasons };
}
