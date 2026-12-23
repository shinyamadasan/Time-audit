// learning-outcome.js — TASK-102 (L4a, DECISIONS #71). Pure rules for the outcome of a Learning Session: no storage, no DOM.
//
// The app writes exactly the shape and limits of the Action API's `learning_session_record_outcome` (functions/src/envelope.js
// and learning-action.js; learning-outcome.test.js runs both against each other):
//   { gaps: [text], difficulties?: [text], evidence?: [text], summary?: text, recordedAt, recordedBy }
// Proof per objective is one evidence line, "<objective>: <proof>". An objective without proof is a gap, "Not shown yet: <objective>".
export const OUTCOME_LIMITS = Object.freeze({ entries: 20, text: 2048, bytes: 14 * 1024 });
/** What the boxes accept, so that one line plus its objective always fits one entry. */
export const FIELD_LIMITS = Object.freeze({ proof: 1800, text: 2000, label: 200 });
export const NOT_SHOWN = 'Not shown yet: ';

const labelOf = (objective, limit) => (objective.length <= limit ? objective : `${objective.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, '').trimEnd()}…`);
const linesOf = value => String(value ?? '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);

/** More entries than allowed are joined line by line into fewer. Nothing is dropped. */
function pack(entries) {
  if (entries.length <= OUTCOME_LIMITS.entries) return entries;
  const packed = [];
  for (const entry of entries) {
    const last = packed.at(-1);
    if (last !== undefined && last.length + 1 + entry.length <= OUTCOME_LIMITS.text) packed[packed.length - 1] = `${last}\n${entry}`;
    else packed.push(entry);
  }
  return packed;
}

/** The outcome for what the owner typed. `rows` is [{ objective, proof }]. An objective counts only with proof.
 *  Many long objectives can be too large on their own (non-Latin text takes three bytes a letter). Their labels are then shortened further; what the
 *  owner typed never is, and the session keeps the full objectives. */
export function buildOutcome(typed) {
  const sizes = [FIELD_LIMITS.label, 100, 50, 25];
  return sizes.map(size => outcomeWith(typed, size)).find(outcome => !outcomeProblem(outcome)) ?? outcomeWith(typed, FIELD_LIMITS.label);
}
function outcomeWith({ rows = [], hard = '', unclear = '' }, size) {
  const shown = rows.filter(row => row.proof?.trim()), open = rows.filter(row => !row.proof?.trim());
  const evidence = pack(shown.map(row => `${labelOf(row.objective, size)}: ${row.proof.trim()}`)), difficulties = pack(linesOf(hard));
  return { gaps: pack([...linesOf(unclear), ...open.map(row => NOT_SHOWN + labelOf(row.objective, size))]),
    ...(difficulties.length ? { difficulties } : {}), ...(evidence.length ? { evidence } : {}) };
}

/** Why this outcome cannot be saved, as a sentence for the owner, or null. The Action API refuses the same ones. */
export function outcomeProblem(outcome) {
  const lists = [outcome.gaps, outcome.difficulties, outcome.evidence].filter(Boolean);
  const bytes = new TextEncoder().encode(JSON.stringify(outcome)).length;
  if (bytes <= OUTCOME_LIMITS.bytes && lists.every(list => list.length <= OUTCOME_LIMITS.entries && list.every(entry => entry.length <= OUTCOME_LIMITS.text))) return null;
  return `This is too long to save (${Math.ceil(bytes / 1024)} KB, the limit is ${OUTCOME_LIMITS.bytes / 1024} KB). Shorten the text and save again.`;
}

const facts = outcome => JSON.stringify(Object.entries(outcome).filter(([key]) => key !== 'recordedAt' && key !== 'recordedBy').sort(([a], [b]) => (a < b ? -1 : 1)));
/** The final-once rule: the same facts again are the same outcome, whoever recorded them. */
export const sameOutcome = (a, b) => !!a && !!b && typeof a === 'object' && typeof b === 'object' && facts(a) === facts(b);

/** What the plan's latest recorded session left open: the same rule as the Action API's `carriedGaps`. */
export function previousGaps(session, sessions) {
  if (!session?.learningPlanId || session.outcome) return [];
  const at = other => { const value = other.outcome.recordedAt, ms = typeof value === 'string' ? Date.parse(value) : value; return Number.isFinite(ms) ? ms : 0; };
  const latest = sessions.filter(other => other.id !== session.id && other.outcome && other.learningPlanId === session.learningPlanId)
    .sort((a, b) => at(b) - at(a) || (a.id < b.id ? 1 : -1))[0];
  return Array.isArray(latest?.outcome.gaps) ? latest.outcome.gaps : [];
}
