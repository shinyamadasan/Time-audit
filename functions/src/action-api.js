// functions/src/action-api.js
//
// The Action API V1 request pipeline (docs/CHRONASENSE_ACTION_API_V1.md §2-§5), framework-free so every step
// is testable without Firebase. Order is load-bearing — each step runs only after every earlier one passed,
// and nothing touches the domain before all of them have:
//
//   1. service authentication (method, canonical path, headers, service, key, freshness, HMAC over raw body)
//   2. strict envelope (JSON, unknown fields, contractVersion, requestId == signed requestId, known kind)
//   3. identity binding (signed subject == an allowlisted subject -> its configured UID -> room uid_<uid>)
//   4. required scope present in the SIGNED scopes
//   5. replay nonce: atomic create-if-absent (duplicate fails closed)
//   6. the typed query, one guarded create (Brain Dump capture, plan item) or one guarded plan item mutation,
//      through user-scoped domain authority
//   7. TASK-067: after a plan command returned its result, a best-effort refresh of the caller's own partner-visible
//      plan (`uid_<uid>/shared/planUpdate`, partner-plan-update.js). It never changes the command's response.
//
// Responses never echo anything unauthenticated: requestId appears only once the HMAC has verified it.

import { getBrainDump } from './brain-dump-query.js';
import { createBrainDumpAction } from './brain-dump-action.js';
import { createPlanAction } from './plan-create-action.js';
import { mutatePlanAction } from './plan-mutation-action.js';
import { executionReviewAction } from './execution-review-action.js';
import { getExecutionReview, getExecutionReviews, getTaskReviewHistory } from './execution-review-query.js';
import { learningAction } from './learning-action.js';
import { getLearning, getLearningSession } from './learning-query.js';
import { PLAN_REFRESH_KINDS, REFRESH_BUDGET_MS, refreshPartnerPlanUpdateWithin } from './partner-plan-update.js';
import { withRequestTokenScope } from './user-scoped-rtdb.js';
import { getToday, getPlan, getItem, getIntelligence } from './read-queries.js';
import { ApiError, errorBody } from './errors.js';
import { bindIdentity, requireScope } from './identity.js';
import { COMMAND_KINDS, parseCreateEnvelope, parseQueryEnvelope } from './envelope.js';
import { MAX_BODY_BYTES, SERVICE_IDENTITY, verifyServiceRequest } from './service-auth.js';

export const CANONICAL_PATH = '/v1/query';
export const COMMAND_PATH = '/v1/command';
/** §5 "maximum 64 KiB" applies to every API body, responses included: inclusive, 65536 bytes is allowed. */
export const MAX_RESPONSE_BYTES = MAX_BODY_BYTES;

const QUERIES = Object.freeze({ get_brain_dump: getBrainDump, get_today: getToday, get_plan: getPlan,
  get_item: getItem, get_intelligence: getIntelligence,
  // TASK-076: the Execution Review Log reads (execution-review-query.js).
  get_execution_review: getExecutionReview, get_execution_reviews: getExecutionReviews, get_task_review_history: getTaskReviewHistory,
  // TASK-088: Learning Plans and learning sessions (learning-query.js).
  get_learning: getLearning, get_learning_session: getLearningSession });
/** Each command kind has its own write scope (COMMAND_KINDS) and its own guarded create or item mutation. */
const COMMANDS = Object.freeze({ brain_dump_add: createBrainDumpAction, plan_create: createPlanAction,
  plan_set_completion: mutatePlanAction, plan_edit: mutatePlanAction, plan_move: mutatePlanAction, plan_delete: mutatePlanAction,
  // TASK-076: the Execution Review Log writes (execution-review-action.js). Not plan commands: no partner refresh.
  execution_review_save: executionReviewAction, execution_review_correct: executionReviewAction,
  // TASK-088: Learning Plans and learning sessions (learning-action.js). A session attached to a plan item changes nothing a
  // partner sees (title, time, completion), so there is no partner refresh.
  learning_plan_upsert: learningAction, learning_session_prepare: learningAction, learning_session_record_outcome: learningAction });

const LEARNING_KINDS = Object.freeze([...Object.keys(QUERIES), ...Object.keys(COMMANDS)].filter(kind => kind.includes('learning')));

/**
 * @param {{keys:Map<string,Uint8Array>, owner:{ownerSubject:string, ownerFirebaseUid:string, secondSubject?:string, secondFirebaseUid?:string},
 *          nonces:ReturnType<import('./nonce-store.js').createNonceStore>,
 *          receipts?:ReturnType<import('./receipts.js').createReceiptStore>,
 *          domain:{readRoomCollection(identity:object, collection:string):Promise<unknown>,
 *            createCaptureIfAbsent?:Function, readCapture?:Function, createPlanItemIfAbsent?:Function, readPlanItem?:Function},
 *          now?:()=>number, log?:(entry:object)=>void, refreshBudgetMs?:number, tokenScope?:Function}} deps
 *          TASK-067: `refreshBudgetMs` is the partner refresh's whole budget (default REFRESH_BUDGET_MS; tests shorten
 *          it); `tokenScope` runs a plan command + refresh as one token scope (default withRequestTokenScope; the
 *          cost measurement passes `fn => fn()` to see the unscoped count)
 * @returns {(request:{method:string, path:string, rawHeaders:string[], rawBody:Uint8Array}) => Promise<{status:number, body:object, payload:string, reason:string}>}  `payload` is the exact JSON text to send
 */
export function createActionApiHandler({ keys, owner, nonces, receipts, domain, now = Date.now, log = () => {},
  refreshBudgetMs = REFRESH_BUDGET_MS, tokenScope = withRequestTokenScope }) {
  return async function handle(request) {
    let requestId = null;
    try {
      const nowMs = now();
      const isCommand = request.path === COMMAND_PATH;
      const assertion = verifyServiceRequest(request, { keys, nowSeconds: Math.floor(nowMs / 1000), canonicalPath: isCommand ? COMMAND_PATH : CANONICAL_PATH });
      requestId = assertion.requestId;
      const identity = bindIdentity(assertion, owner);
      const query = isCommand ? parseCreateEnvelope(request.rawBody, { requestId, subject: identity.principalSubject })
        : parseQueryEnvelope(request.rawBody, { requestId });
      requireScope(identity, isCommand ? COMMAND_KINDS[query.kind].scope : query.scope);
      await nonces.claim(SERVICE_IDENTITY, requestId, nowMs);
      // Bounded retention sweep; best-effort, it never decides the outcome of this request.
      nonces.sweepExpired(SERVICE_IDENTITY, nowMs).catch(() => log({ event: 'nonce-sweep-failed', requestId }));
      // TASK-067: a plan command and its partner refresh run as ONE token scope (user-scoped-rtdb.js
      // withRequestTokenScope), so the ordinary owner token is minted once for both, not once per read.
      const refreshes = isCommand && PLAN_REFRESH_KINDS.includes(query.kind);
      // TASK-088: a learning request makes several ordinary-owner reads, so it is one token scope as well.
      const oneTokenScope = refreshes || LEARNING_KINDS.includes(query.kind);
      const execute = async () => {
        const outcome = isCommand
          ? await COMMANDS[query.kind](identity, { command: query, domain, receipts, attemptId: requestId, nowMs })
          : await QUERIES[query.kind](identity, { domain, nowMs, parameters: query.parameters });
        if (refreshes) {
          try {
            // One deadline for the whole refresh (REFRESH_BUDGET_MS): past it the command answers; 'timeout' is logged.
            log({ event: 'partner-plan-update', outcome: await refreshPartnerPlanUpdateWithin(identity, { domain, now, budgetMs: refreshBudgetMs }), requestId });
          } catch (error) {
            // Codes only. The plan write already succeeded; the app's next publish carries the change regardless.
            log({ event: 'partner-plan-update-failed', reason: error?.reason || error?.name || 'error', requestId });
          }
        }
        return outcome;
      };
      const { result, authority } = oneTokenScope ? await tokenScope(execute) : await execute();
      const body = { contractVersion: 1, requestId, kind: query.kind, result, authority };
      const payload = JSON.stringify(body);
      // §5: every API body is at most 64 KiB, measured in UTF-8 bytes of exactly what is sent. A complete result
      // that does not fit is refused whole; a truncated list would present partial authoritative data as complete.
      if (Buffer.byteLength(payload, 'utf8') > MAX_RESPONSE_BYTES) {
        throw new ApiError('DOMAIN_LIMIT', 'The complete result exceeds the 64 KiB response limit; no partial result is returned.', { reason: 'response-too-large', details: { limitBytes: MAX_RESPONSE_BYTES } });
      }
      log({ event: 'ok', kind: query.kind, requestId });
      return { status: 200, reason: 'ok', body, payload };
    } catch (error) {
      // Anything untyped (including an AuthorityBoundaryViolation) is a server fault: fail closed, say nothing.
      const typed = error instanceof ApiError ? error : new ApiError('RETRYABLE_TRANSPORT', 'The request could not be completed.', { reason: error?.name === 'AuthorityBoundaryViolation' ? 'authority-boundary' : 'internal', status: 500 });
      log({ event: 'rejected', code: typed.code, reason: typed.reason, requestId });
      const body = errorBody(typed, requestId);
      return { status: typed.status, reason: typed.reason, body, payload: JSON.stringify(body) };
    }
  };
}
