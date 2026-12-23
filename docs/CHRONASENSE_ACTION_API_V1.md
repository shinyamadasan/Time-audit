# ChronaSense Action API V1

**Status: PROPOSED / DESIGN.** Documentation only; no endpoint, Worker, Firebase configuration, or runtime code is implemented by this document.

## 1. Boundary and platform

ChronaSense is browser-first today. The browser authenticates with Firebase Auth and accesses RTDB directly in the private room `uid_<FirebaseUID>`; there is no production HTTP/backend API. V1 adds a ChronaSense-owned API on **Firebase Functions v2 HTTPS in `asia-southeast1`**. Firebase adjacency preserves the existing identity and RTDB rule model. Cloudflare remains the already-proven transport: ChatGPT Plugin → public HTTPS Worker → OAuth 2.1/CIMD/PKCE S256 → OAuth grant/token state; Cloudflare Access protects only `/authorize`, while `/mcp` is publicly reachable and OAuth-authenticated. MCP tools are forwarded to this backend. Do not change that transport absent new incompatibility evidence.

The Worker owns OAuth, MCP schemas, scope checks, transport validation and narrow forwarding. It does not own domain state, PlanAuthority, Brain Dump transitions, Firebase access, or duplicated business rules. The backend owns identity binding, API validation, receipts, adapter selection and domain authority invocation.

## 2. Identity and service authentication

V1 is single-owner. (TASK-029 amendment: an explicit allowlist of at most two subjects — the owner and one configured second subject, each mapped by the backend to its own configured Firebase UID and room. Every rule below applies per subject, and "owner" reads as "allowlisted subject".) The `/authorize` trust chain is mandatory: Cloudflare Access authenticates the owner; the Worker validates the Access JWT, extracts stable Access `sub`, and verifies it exactly matches the configured allowed owner subject. At OAuth grant creation, the Worker persists that verified subject and the normalized scopes actually granted as trusted grant metadata. Access and refresh tokens reference only that trusted grant state. Refresh/token rotation preserves the immutable owner binding and may retain or narrow properly granted scopes according to OAuth semantics; it cannot manufacture broader scopes. Later `/mcp` requests authenticate through the OAuth provider. The MCP execution context derives principal subject and granted scopes solely from authenticated Worker-held grant/token state. Missing, malformed, legacy-unbound grant metadata, stale/revoked token, owner mismatch, revoked/unlinked owner, or missing required scope fails closed before dispatch. Do not rely on undocumented package-specific OAuth internals: the invariant is that only validated grant state can establish this context.

Caller body subject != trusted subject. Caller body scopes != trusted scopes. MCP business parameters and arbitrary request headers cannot set or replace either value. No `sub`, UID, room ID, Firebase path, or effective scopes are accepted as MCP business parameters. The Worker constructs the signed backend envelope only from this trusted execution context. The backend compares signed subject to the configured owner subject, maps that subject to the one configured Firebase UID, and derives `roomId = "uid_" + firebaseUid`; neither UID, room ID, Firebase path, nor target path is accepted from the business payload. Missing, changed, or mismatched mapping fails closed. Rotation requires coordinated Worker/backend configuration change and verification before old mapping removal. Unlink disables the mapping and all calls; it does not delete Firebase data. Multi-user linking beyond the TASK-029 two-subject allowlist (owner + one second subject, each mapped to its own UID) is outside V1.

Worker-to-backend requests use a dedicated random HMAC-SHA-256 secret shared only by the Worker and backend, with a `keyId` for rotation. Do not reuse OAuth, Firebase, or deployment credentials. The Worker sends verified subject, sorted normalized granted scopes, a fresh request ID, UTC timestamp, HTTP method/path and exact request body. Headers carry service identity `chronasense-plugin-worker-v1`, key ID, request ID, timestamp, and hex HMAC. Canonical UTF-8 signing input is the newline-joined tuple:

```
chronasense-worker-auth-v1
<keyId>
<serviceIdentity>
<uppercaseMethod>
<canonicalPath>
<timestampSeconds>
<requestId>
<principalSubject>
<comma-joined lexically sorted scopes>
<lowercase hex SHA-256 of exact raw body bytes>
```

The HMAC authenticates “this trusted Worker asserts these values,” not “the caller supplied these values.” Backend verifies valid signature, exact configured Worker/service identity, signed subject equals configured owner subject, subject maps to configured Firebase UID, and required signed scope is present. Account/UID/room values in the business payload never influence identity. Any failed check is rejected before domain reads or writes. Reject noncanonical paths, malformed/duplicate headers, unknown key IDs, invalid signatures (constant-time compare), body-hash mismatch, unknown service identity, missing scopes, and timestamps more than **300 seconds** from backend time. Request IDs are UUIDv4 and unique per HTTP attempt. Backend atomically create-if-absent claims `serverRequestNonces/<service-or-owner>/<requestId>` after checking the timestamp is already within the freshness window; a duplicate fails closed. This is HMAC transport replay protection only, separate from domain `actionId` idempotency. Retain nonce claims for approximately 10 minutes (300-second freshness window plus clock-skew/safety margin), then clean them up. Nonce infrastructure is server-private and bounded; it is not retained indefinitely or treated as domain truth. Retries use a new request ID and timestamp but retain command `actionId`. Secrets never enter logs.

## 3. Firebase authority strategy

Use Admin SDK only for server infrastructure: validate configured UID, mint a Firebase custom token for that UID, and manage private receipts/request nonces. For domain RTDB reads/writes, exchange the custom token through Firebase Auth `accounts:signInWithCustomToken` for a short-lived Firebase ID token, then use authenticated RTDB REST requests with that ID token. The resulting `auth.uid` is the configured owner UID, so existing rules continue to enforce `uid_<auth.uid>` and domain constraints. Discard refresh tokens; obtain a new custom token/ID token when needed. Never send custom or ID tokens to the Worker or ChatGPT. Receipts, transport nonces, and applicable identity mapping/config are server infrastructure and may use privileged server access. Plans, Brain Dump records, and other existing user-owned domain data must use the user-scoped Firebase path so existing RTDB domain rules remain active. No helper may silently fall back from user-scoped domain access to Admin domain access: **STOP — AUTHORITY BOUNDARY VIOLATED**.

This is smaller than shipping browser Firebase compat objects into Functions and retains RTDB rule enforcement. Server code must verify all REST responses and preserve transaction/ETag semantics; a timeout is unknown, not absent. If a required Firebase operation cannot be expressed with user-authenticated RTDB REST transaction semantics, stop. Any alternative Admin domain write needs an explicitly reviewed equivalent enforcement layer covering UID/room binding, schema, fences, revisions, and all existing domain invariants; V1 does not assume Admin bypass is safe.

## 4. Domain adapter boundary

`ChronaSenseActionServiceV1` receives only a validated typed request and immutable `IdentityContext { principalSubject, firebaseUid, roomId, scopes }`. Flow: HTTP validation → identity binding → receipt claim/replay check → typed query/command → server adapter → existing pure domain model / PlanAuthority or Brain Dump authority → user-scoped RTDB → authoritative result → terminal receipt. The service never accepts arbitrary paths or generic writes.

Reusable candidates: `plan-authority.js` `createPlanAuthority(deps)` and its pure target/item rules; calendar/operational/legacy plan models and repositories; `brain-dump-model.js` validation/merge/state helpers; `brain-dump-promotion.js` orchestration; `brain-dump-repository.js` transactional state; and `coarse-life-evidence-model.js` only as relevant semantic reference, not an actual-log API. Preserve the Brain Dump remote claim → PlanAuthority destination → finalize/reconcile protocol, `claimEpoch`, revoke/presence/recovery and fenced item rules. External API adds authenticated actor/provenance, action ID, receipt and typed outward result; it is never another promotion state.

Production adapters currently depend on browser facilities and must be replaced/injected for server use: localStorage; `window`/DOM/render callbacks; global `currentUser` and `roomCode`; listener lifecycle; Firebase compat objects; device timezone fallback; and UI notification. Server adapters use explicit auth-scoped REST transactions/reads and explicit timezone. No model logic is copied into the Worker.

## 5. Envelope and response conventions

All API bodies use JSON, UTF-8, maximum **64 KiB**, reject unknown fields at envelope and tool-parameter levels, and declare `contractVersion: 1`. Account is never a parameter. Dates are Gregorian `YYYY-MM-DD`; instants are RFC 3339 UTC; IANA timezone identifiers must validate against the server tz database. Responses include `contractVersion`, `requestId`, typed `result`, and `authority` metadata. Authority metadata identifies source authority and store, factual target/date/timezone, authoritative record IDs, opaque revision/generation where available, and relevant provenance. No raw RTDB snapshots, arbitrary paths, sync internals, or recovery primitives are exposed.

### Query envelope

```json
{ "contractVersion": 1, "requestId": "<uuidv4>", "kind": "get_plan", "parameters": { "target": { "store": "calendar", "id": "cal1:2026-10-06" } } }
```

`requestId` is a per-attempt transport identifier, not conversational state or write idempotency. Query response records are typed projections, not raw Firebase objects. A query may return `authority`, `target`, `recordIds`, `revision`, `factualDate`, `timezone`, `provenance`, and typed domain fields. A read creates no life evidence and no command receipt.

### Command envelope

```json
{
  "contractVersion": 1,
  "actionId": "act1_<uuidv4>",
  "kind": "plan_update_same_target",
  "parameters": { "target": { "store": "calendar", "id": "cal1:2026-10-06" }, "itemId": "<stable-id>", "changes": { "title": "..." } },
  "expectedRevision": "rev1:<base64url-sha256>",
  "actionProvenance": { "version": 1, "sourceKind": "chatgpt_plugin", "actionId": "act1_<uuidv4>", "actorRef": "<backend-derived-opaque-principal-ref>", "capturedAt": "<RFC3339>" }
}
```

Exactly one user-intended mutation per command. `actionId` is generated in the trusted Worker/MCP layer, once, and retained across retries; never derive it from conversation order, message text, or a ChatGPT conversation identifier. Grammar is `^act1_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`. UUIDv4 provides global uniqueness; owner scoping additionally isolates receipt paths. Reusing an ID for any semantically changed command is a conflict. `actorRef` is a stable opaque reference computed by the trusted Worker and backend as `actor1:<base64url(SHA-256(UTF8("chronasense-action-actor-v1\n" + principalSubject)))>`; backend recomputes it from the signed subject and rejects mismatch. The backend verifies provenance action ID and source kind against the authenticated request.

For creates, derive the domain ID from the UUID suffix without randomness: Brain Dump capture ID `bdc1_<uuid>`; plan item ID `api1_<uuid>`. Brain Dump IDs must satisfy the existing `^[A-Za-z0-9_-]{3,64}$` grammar; `bdc1_` plus canonical lowercase UUID is deterministic and 41 characters. Plan item IDs have no equivalent grammar validator; this ASCII, 41-character encoding is stable, bounded, and excludes `|` (the promotion namespace delimiter), but each target store's actual key/path/rules compatibility must be verified before enabling that store. Each Action API-created record carries one immutable, server-managed `creationActionId` equal to the causing `actionId`, written atomically with the record. It is action provenance only, not life evidence. Store the assigned ID in the `started` receipt before mutation. If a current validator/store cannot accept these stable IDs or protect this marker, stop for a compatibility decision; do not fall back to a fresh random ID or an unattributed create on retry. A different record already occupying the deterministic ID is a conflict.

Canonical request hashing uses RFC 8785 JSON Canonicalization Scheme over the validated semantic command object (`contractVersion`, `actionId`, `kind`, normalized `parameters`, `expectedRevision` or explicit null, and normalized `actionProvenance`). Reject duplicate JSON keys, non-finite numbers and invalid Unicode. Hash UTF-8 canonical bytes with SHA-256. Object key order is immaterial; array order and all normalized values are material, except `reachable` and `checkedAt` of each material in `learning_session_prepare`, which the Worker re-probes on every attempt and the server leaves out of the hash (DECISIONS #66, TASK-092). Same owner + actionId + same hash returns the original result and marks `idempotentReplay: true`; same ID + different hash returns `CONFLICT/ACTION_ID_REUSE` and never executes.

## 6. Action receipts, failures and crash semantics

Persist receipts at `serverActionReceipts/<firebaseUid>/<actionId>` through Admin-only infrastructure access. Phase A must explicitly add these server-private nodes/denies in `scripts/firebase-rules-builder.mjs`, regenerate `firebase.rules.json`, pass the rules drift check, and add emulator proof that normal Firebase-authenticated owner clients cannot read or write receipts or `serverRequestNonces/<service-or-owner>/<requestId>`. Normal authenticated clients must have `.read = false` and `.write = false` at both locations, with no broader room wildcard granting receipt/nonce access. Verify infrastructure paths are accessible only through the chosen privileged server mechanism. Receipts are operational/audit linkage, not domain truth. Retain receipts indefinitely in V1; no TTL/expiry that could make an old retry execute twice. Fields: `contractVersion`, `actionId`, `requestHash`, `kind`, `state`, `authority`, `recordIds`, `effectiveTarget` (including factual date/timezone where relevant), `resultingRevision`/generation, `createdAt`, `appliedAt`, `updatedAt`, response-derived `idempotentReplay`, `retryability`, `resultCode`, `authorizationContext` (opaque principal reference, granted/required scopes and service identity), optional `interactionContextRef` (opaque UX confirmation reference, never authority), `actionProvenanceRefs`, and safe bounded result projection. Persist a deterministic planned record ID in the started receipt before a create mutation so a crash cannot regenerate a different ID.

State machine: `started` (claim persisted before execution), `pending_unknown` (outcome cannot yet be established), `applied`, `conflict`, `rejected`, or `needs_user_decision`. Terminal states are immutable except a reconciliation transition from `pending_unknown` to a proven terminal state. Claim is an atomic server-infrastructure transaction at `serverActionReceipts/<firebaseUid>/<actionId>`. Initial claim establishes at least `actionId`, `requestHash`, `kind`, `state=started`, unique `attemptId`, `leaseAcquiredAt`, `leaseExpiresAt`, `createdAt`, and `updatedAt`. ABSENT grants one executor ownership. Existing same action ID and same request hash enters replay/recovery; same ID with different hash conflicts and never executes. An active unexpired lease owned by another attempt forbids the second copy from executing. An expired lease may be atomically taken over only to run the operation-specific recovery protocol first. For create commands, takeover must enter the same authoritative atomic create-or-reconcile primitive as the original attempt; an absent read after timeout does not prove the prior write did nothing. Expiry alone never authorizes blind re-execution. The lease serializes active attempts; it does not provide exactly-once domain execution. An action receipt is authoritative only for what ChronaSense accepted/applied; never for what happened in real life.

Do not claim exactly-once execution. If death occurs after `started` but before mutation, a retry enters the same guarded operation-specific primitive, then safely reconciles or reports unknown. If mutation succeeds before terminal receipt, a retry must prove the mutation from durable action attribution and command-specific evidence before finishing the receipt; deterministic identity or matching business fields alone is insufficient. If proof is impossible, retain `pending_unknown`. A timed-out create followed by an absent read is not permission for a blind write; only the guarded create-or-reconcile transition can establish ownership. If the mutation result remains unobservable and authoritative state proves neither this action's attribution nor a conflict, retain `pending_unknown`. If response networking fails, caller retries same action ID and canonical body with a new transport request ID. Unknown is never reported as absent or failed, and is never retried under a new action ID merely to escape uncertainty.

The authoritative record's `creationActionId` is immutable after creation and is written atomically with the record. It equals the Action API `actionId`; the private receipt continues to bind that ID to the canonical `requestHash`. Recovery attribution requires all of: record marker equals receipt/action ID; receipt hash matches the retried canonical command; and the command's immutable creation invariants (including deterministic ID and exact physical authority/target) are compatible. Do not copy the complete canonical request into domain records. Matching title, text, classification, time, timestamps, or other mutable/business content without the matching marker is never proof. If durable attribution cannot be established, do not report applied: retain/return `pending_unknown` unless authoritative state proves conflict.

The marker is server-managed metadata, not an ordinary mutable domain field. Model validation and Firebase rules must reject its mutation after creation. Ordinary browser-authenticated clients must not be able to fabricate Action API attribution. Evaluate the smallest enforcement compatible with user-scoped Firebase access: mint the backend's Firebase custom token for a narrowly scoped Action API context carrying the exact trusted `actionId` as a custom claim; rules may permit initial marker creation only when it equals that claim, and must require later writes to preserve the existing marker. The Action API token remains backend-held and is not exposed to the Worker, ChatGPT, or browser. If this claim-and-rules design cannot be safely enforced at a command's authoritative path, that create command remains disabled and any ambiguous outcome remains `pending_unknown` until separately reviewed protection exists. Do not silently use Admin domain writes as a fallback.

The table below defines the recovery contract per V1 write. “Guarded mutation” means a Firebase client transaction or equivalent conditional primitive comparing authoritative state inside the same mutation. A read followed by an independent write is never a guard. No command may claim atomicity across multiple authoritative records unless the actual Firebase/domain primitive supplies it. Existing multi-record domain state machines remain intact; stable IDs, generations, and fences are recovery evidence. Receipt state follows/reconciles those authorities and never authorizes a compensating write.

| Command | Domain authority / affected authoritative records | Atomic mutation boundary and guard | Idempotency and recovery proof | Safe to re-execute after unknown? / remain `pending_unknown` | Conflict condition |
|---|---|---|---|---|---|
| `brain_dump_add` | Brain Dump capture authority; one capture at `rooms/<roomId>/brainDump/<captureId>` (subject to the current wire authority layout). | User-scoped atomic transaction/conditional create-or-reconcile at deterministic `bdc1_<uuid>` key. In the same authoritative mutation: absent → create capture with immutable `creationActionId`; present → inspect its attribution. Never `read absent → blind write`. | Existing record with `creationActionId == actionId` belongs to this action; reconcile only when receipt `requestHash` matches the canonical retried command and immutable creation invariants (ID, capture authority, owner/path and required creation fields) are compatible. Existing marker absent is not proof; different marker conflicts. Text/classification/timestamp matching alone is never proof. | Retry/takeover enters this same atomic primitive. If competing/late attempts race, one absent→create transition wins; the other observes the action-owned record or receives conditional conflict then rereads. If attribution remains unobservable, pending_unknown. | Deterministic ID occupied with no attribution or another action's marker is never reported applied; treat occupied foreign/malformed state as conflict (or pending_unknown only while authoritative state itself is unknown). |
| `brain_dump_triage` | Brain Dump capture authority; one capture record and its triage fields. | One guarded mutation of that authoritative capture; compare expected revision inside transaction/conditional write. | Exact prior revision permits guarded retry. Action-specific intended classification plus action attribution/proof, if the current schema can persist it, can reconcile applied; matching booleans alone are not proof. | Retry only from exact expected prior revision. If intended state is observed without proof this action produced it, remain pending_unknown. | Stale/incompatible revision, terminal disposition, claim/promotion/fence state forbidding triage. |
| `brain_dump_promote` | Existing remote capture claim, deterministic PlanAuthority destination (`bdp1|<captureId>`), finalization, `claimEpoch`, revoke, exact remote presence/recovery, location-bound fence. | Preserve the existing claim → destination write → finalize/reconcile/fence protocol; do not flatten into a transaction or new promotion algorithm. | Existing claim identity, epoch, target, deterministic destination identity, exact remote presence, and fence are the proof. Receipt reconciles from this protocol. | No fresh promotion retry until operation-specific recovery runs. Exact matching live/finalized state follows existing reconciliation; unknown destination presence remains pending_unknown. | Conflicting claim/epoch/target/fence; never silently retarget or use a new action ID to bypass uncertainty. |
| `brain_dump_disposition` | Brain Dump capture authority; one capture disposition/status and related fields. | One guarded capture-record mutation; expected revision comparison within same transaction/conditional write. | Exact prior revision permits guarded retry. Applied requires command-specific durable disposition proof attributable to this action; same status alone is insufficient. | Retry only from exact prior state. If authorship cannot be proven or record changes incompatibly, remain pending_unknown/conflict as indicated. | Promoted/claimed state that refuses disposition; incompatible disposition or revision. |
| `plan_create` | PlanAuthority-selected store and one target plan/item (calendar, operational, or legacy according to current routing authority). | User-scoped PlanAuthority/store atomic create-or-reconcile at deterministic `api1_<uuid>` item ID and exact physical target. The same authoritative guarded operation performs absent → insert item with immutable `creationActionId`, or present → inspect attribution. Preserve PlanAuthority routing, store semantics, tombstones and origin/fence rules. | Item with `creationActionId == actionId` belongs to this action; reconcile only when receipt `requestHash` matches the canonical command and immutable creation invariants (item ID, physical target/store and required creation facts) are compatible. Missing/different attribution is never applied, even when title/time match. | Retry/takeover enters the same atomic primitive; concurrent/late attempts allow at most one absent→create transition. Conditional conflict requires reread/reconcile. Unknown attribution/result remains pending_unknown. | ID occupied with absent/foreign marker, incompatible record, changed authority routing or target/path incompatibility; never infer applied from business fields. |
| `plan_update_same_target` | PlanAuthority-selected physical target and exact item, including tombstone/relocation/generation authority that governs it. | Single authoritative guarded mutation if store supports it; expected revision recomputed inside same transaction/ETag conditional write. No target move. | Exact prior revision permits guarded retry. Intended post-state alone is insufficient; reconcile only with action-specific durable proof, otherwise unknown stays pending_unknown. | Only from exact expected prior state and only if no other authoritative records are affected. Unprovable observed post-state remains pending_unknown. | Stale revision, changed physical target/authority, tombstone/relocation/fence conflict, or incompatible state. |
| `plan_complete` | PlanAuthority-selected exact target/item plus any existing history/carryover authority affected by completion semantics. | Single-record guard only if existing completion truly mutates one authoritative record; if history/carryover spans records, preserve its existing primitive/state machine and do not claim cross-record atomicity. | Exact prior revision allows guarded retry only when no other authority is affected. Reconcile via operation-specific durable completion/history proof; matching `done` alone is insufficient. | Only where existing authority provides safe guarded retry. Otherwise after unknown, or whenever completion/history effect cannot be attributed/proven, remain pending_unknown. | Stale revision, immutable historical target, conflicting completion/history/carryover state. |

For all commands, creates use deterministic domain IDs derived from action ID where compatible with actual store grammar and the immutable `creationActionId` marker; matching unrelated title/text/time is never idempotency proof. Updates require exact target/item and expected revision. Receipt state is not domain truth, and no command may infer action success from a prior read hash alone.

## 7. Opaque revision

`rev1:<base64url(sha256)>` is an application/API concurrency representation of canonical authoritative state. It is not a Firebase ETag, Firebase transaction version, or persisted domain truth. Reads return it; writes requiring optimistic concurrency present it. Inside the authenticated authoritative guarded mutation, reread and recompute before mutation. An implementation may use Firebase client transaction, RTDB REST ETag/If-Match, or equivalent conditional Firebase primitive, but it must compare against authoritative state within the same guarded mutation. Hashing a prior read alone is not atomicity. Missing, stale or uncomputable revisions fail closed; never substitute `updatedAt` alone. Command guard expectations: Brain Dump add and plan create use conditional create-if-absent at deterministic identity; triage and disposition use one-record transaction/conditional mutation; plan update uses same-target item mutation with condition on authoritative plan/item and applicable fence; completion uses a guarded single-record mutation only if actual completion authority is single-record, otherwise its existing multi-record state machine/primitive and pending-unknown policy; promotion uses its existing claim/fence/reconciliation protocol, not `rev1` as a substitute for those fences.

For plan items include store, physical target key, target date, timezone where it governs interpretation, stable item ID, all authoritative item fields, deletion/tombstone state, and any relocation/generation/origin state. For Brain Dump captures include capture ID, normalized semantic fields used by the command, status, classification/disposition, claim identity and `claimEpoch`, promotion identity, revoke/recovery state, reopen generation, and tombstone if present. Include target identity and fence generation so same-looking records in another store/date or a stale generation cannot share a token. Hash only canonical authoritative state relevant to that command, but document the exact field projection in implementation tests.

## 8. Action provenance and evidence boundary

See companion [Action Provenance V1](../contracts/CHRONASENSE_ACTION_PROVENANCE_V1.md). A command records controller intent, not performed activity. `creationActionId` proves only “ChronaSense record X was created by Action API action Y”; it does not prove a planned task happened, an activity occurred, ChatGPT observed the user's life, or a plan item is actual evidence. A plan is intention, not actual evidence. Provenance can point to evidence, and evidence may motivate an action, but transformed copies do not become independent evidence. No raw prompt storage, confidence probability, or life-evidence write is added. See [Evidence Contract V1](../contracts/CHRONASENSE_EVIDENCE_CONTRACT_V1.md), which remains semantic authority.

## 9. Time contract

Natural language time is resolved before the domain write. V1 writes accept explicit factual `date`, an exact PlanAuthority target returned by a read, `HH:MM`, integer `whenDayOffset`, positive `durationMinutes` when timed, and explicit target/item IANA timezone where time meaning depends on it. No implicit device timezone or server-local fallback. A target is a store plus exact stable ID/key; backend resolves it through PlanAuthority and verifies destination identity.

`whenDayOffset` is relative to the target's factual date; `HH:MM` is wall time in the explicit target timezone. Preserve current ChronaSense calendar semantics: an explicit structured wall time in a DST gap is rejected with no write and typed `NONEXISTENT_TIME`; a repeated fall-back wall time resolves deterministically to the EARLIER occurrence, matching `calendar-plan-model.js`, and is not a user-decision ambiguity in V1. Response and receipt preserve the explicit timezone, wall fields, offset/day ownership, and resolved UTC instant/offset (or equivalent sufficient data) for audit. Natural-language ambiguity must resolve to `NEEDS_USER_DECISION` before a structured domain intent reaches the write contract. Cross-midnight requires explicit day offset and duration and must remain within domain limits; no inferred overnight duration. Historical plan targets are immutable under existing PlanAuthority rules; completion cannot silently rewrite history. Preserve factual date, calendar-plan ownership, `when`, `whenDayOffset`, `durationMinutes`, frozen `whenTz`, cross-midnight ownership, and historical immutability. DST gap handling is distinct from generic unresolved interpretation.

## 10. V1 tools

All reads require `chronasense:read`:

| Tool | Typed result |
|---|---|
| `chronasense:get_today` | factual date/timezone, resolved PlanAuthority target, typed plan summary and authoritative IDs/revision |
| `chronasense:get_plan` | exact requested/resolved target and typed plan items, IDs, revision and provenance |
| `chronasense:get_brain_dump` | typed captures and allowed dispositions, revisions and IDs; no claims/fence internals |
| `chronasense:get_item` | exact typed item/capture by allowed store + stable record ID, authority and revision |

Do not expose raw Firebase, arbitrary target paths, sync internals, remote-presence or recovery tools. Defer `get_recent_actuals` until actual/evidence querying has a coherent authority contract.

Writes use the listed single-intent commands only:

| Tool | Required guard / outcome |
|---|---|
| `brain_dump_add` | `parameters.text` required; server assigns stable capture ID tied to actionId and creates the ordinary untriaged capture |
| `brain_dump_triage` | `captureId`, `expectedRevision`, and both explicit `important`/`urgent` booleans; one atomic classification |
| `brain_dump_promote` | `captureId`, `expectedRevision`, exact resolved target, and explicit promotion intent/time fields; existing claim/fence/finalize/reconcile path |
| `brain_dump_disposition` | `captureId`, `expectedRevision`, and one of archive/delegate/reopen; delegated disposition also requires explicit `delegatedTo`; promoted captures refuse this command |
| `plan_create` | explicit target/date/timezone, title, supported typed fields, and deterministic item identity tied to actionId |
| `plan_update_same_target` | exact target/item, expectedRevision, allowlisted changed fields, and physical target unchanged (implemented by TASK-012 as `plan_edit`) |
| `plan_complete` | exact target/item, expectedRevision, narrow completion only; existing history/carryover rules (implemented by TASK-012 as `plan_set_completion`, explicit desired state) |
| `plan_move` (TASK-012; legacy -> legacy TASK-038) | exact source target/item, expectedRevision, exact destination plan of the same store (calendar, or legacy for a never-activated account); same item id relocated, source tombstoned, one atomic write |
| `plan_delete` (TASK-012) | exact target/item, expectedRevision; the existing in-place tombstone |

No V1 calendar activation, Personal Day/boundary mutation, `actual_log`, arbitrary Firebase write, generic execute tool, or active Brain Dump edit. If active edit semantics are defined and reviewed later, add a separate command.

**Implemented so far (candidates, not a production claim):** `brain_dump_add` (TASK-010) and `plan_create` (TASK-011, DECISIONS #37). `plan_create` parameters are exactly `target` `{ store: 'calendar', id: 'cal1:YYYY-MM-DD' }`, `title` (1-200 characters after trim) and, together or not at all, `when` (`HH:MM`) + `whenTz` (canonical IANA) with optional `whenDayOffset` (0|1, default 0) and `durationMinutes` (1-720). The item `api1_<uuid>` lives at its keyed calendar fence child `calendarPlanFences/<planId>/api1_<uuid>` (never in the plan's `items` array), created with an action token whose claims bind action, kind (`plan_create`) and target. Only the calendar store is enabled; operational/legacy targets get `DOMAIN_LIMIT`. The result and receipt carry IDs, target, schedule and revision, never the title. TASK-012 (DECISIONS #38) adds `plan_set_completion`, `plan_edit`, `plan_move` and `plan_delete`, each with `expectedRevision` = the `rev1:` item revision `get_plan`/`get_item` returned, `target` (calendar only) and stable `itemId`; `plan_edit` takes only `title`, `time` `{ when, whenTz, whenDayOffset? }`, `durationMinutes` or `clearSchedule: true` (absence = unchanged); `plan_move` takes `destination` plus optional `time`/`durationMinutes`; it moves array items and ChatGPT-created `api1_` items (same id, next `relocationRevision`, source move tombstone) and refuses `bdp1|` items, recovered carry items and an `api1_` item returning to a day it left (`DOMAIN_LIMIT`). Writes are ordinary-owner-token compare-and-sets pinned to the item's one physical copy (fence child or plan record); an array move is one compare-and-set of the `calendarPlans` collection; an `api1_` move first takes a short server-timed move lock on the source with a PUT conditional on its exact content (ETag), under which the rules refuse every other write, then commits one atomic multi-path update of its two fence children with a `plan_move` token the rules bind to the item and both plans, accepted only under that lock. Receipts record a deterministic, action-specific intent before the first write; see DECISIONS #38 for the recovery rule. Results carry ids, targets, completion/deletion state, schedule and revisions, never the title. TASK-036 (DECISIONS #41): `plan_set_completion` alone also accepts the exact legacy target `{ store: 'legacy', id: 'YYYY-MM-DD' }` returned by `get_today`/`get_plan` for an account that has not cut over; it replaces only that one item in `plans/<date>` (or its `planFences/<date>/bdp1|…` child) by an ordinary-owner compare-and-set, refuses an ended or post-cutover legacy day (`PAST_TARGET_IMMUTABLE`), and returns `target.store: 'legacy'`. Every other mutation, and every operational target, remains `DOMAIN_LIMIT`. TASK-038 (DECISIONS #42): `plan_move` also moves a legacy array item legacy -> legacy (`target` and `destination` both `{ store: 'legacy', id: 'YYYY-MM-DD' }`; a mixed pair, `time` or `durationMinutes` is `DOMAIN_LIMIT` before any receipt): the same id goes live at the destination with the next `relocationRevision` and the source becomes a tombstone naming `movedToDayId`, both records in one ordinary-owner compare-and-set of the `plans` collection, each changed in place (the destination created as `{ items, updatedAt, updatedBy }` when absent). Both days must be ones Plan Authority still routes to the legacy record and not ended; a cutover ends both. Fenced Brain Dump items and recovered items are refused as on calendar (a pre-fence `bdp1|` array item moves, as in the app). Several tasks move as one call per explicitly approved task; Undo is a move back. Known limit: because the collection is rewritten, any stored legacy item the rules no longer accept anywhere in history refuses the move (CONFLICT `legacy-history-unwritable`, nothing written). `plan_edit`/`plan_delete`/`plan_create` and every operational target remain `DOMAIN_LIMIT`.

## 11. Scopes and authorization

Scopes are `chronasense:read`, `chronasense:brain-dump.write`, `chronasense:plan.write`, (Execution Review Log, §16) `chronasense:review.write` and (Learning, §17) `chronasense:learning.write`. Initial Plugin authorization requests read only. Each write invocation requires OAuth scope step-up for the matching write scope; Worker verifies token scope and backend independently verifies signed normalized grants. ChatGPT interactive confirmation is UX only. Backend relies on verified scope, exact identity binding, typed validation, revisions and domain rules, never `confirmed: true`.

## 12. Error contract

Responses have stable `code`, safe human-readable `message`, `retryability`, and optional `details` limited to typed fields. Map domain semantics as follows:

| Code | Meaning |
|---|---|
| `INVALID_INPUT` | malformed/unsupported envelope or typed parameters |
| `AUTH_REQUIRED` | missing/invalid OAuth or service authentication |
| `FORBIDDEN` | principal mismatch or insufficient scope |
| `NOT_FOUND` | authoritative absent target/record |
| `CONFLICT` | changed action body, identity collision, or incompatible state |
| `STALE_REVISION` | expected revision differs from authoritative state |
| `NEEDS_USER_DECISION` | underspecified target/action needing user choice |
| `NONEXISTENT_TIME` | explicit structured wall time falls in a DST gap and has no valid instant; reject before write |
| `PENDING_UNKNOWN` | remote/domain outcome cannot yet be established |
| `RETRYABLE_TRANSPORT` | transient failure with no known domain outcome |
| `ALREADY_APPLIED` | compatible prior result proven; normally returned as replayed receipt |
| `PAST_TARGET_IMMUTABLE` | existing PlanAuthority refuses historical mutation |
| `AMBIGUOUS_TIME` | interpretation has not produced one valid structured domain intent; not used for the deterministic repeated-time rule or explicit DST gaps |
| `DOMAIN_LIMIT` | valid shape exceeds existing model/domain constraints |

Map malformed wire records to `CONFLICT` or `PENDING_UNKNOWN` according to whether authoritative state is known. Never collapse timeout/unknown into not-found or rejection. Preserve PlanAuthority and Brain Dump refusal semantics; do not invent success.

## 13. Security requirements

No caller UID/room/path; exact configured subject mapping; signed Worker identity, body hash and freshness; replay nonce plus stable command idempotency; narrow scopes and step-up; 64 KiB body cap; per-principal and per-action rate limits; bounded concurrency; private receipts; no secrets or raw prompts in logs; domain validation and revision checks; explicit time resolution; fail closed on identity, revision or state uncertainty; no arbitrary Firebase access. Worker is transport only. Receipt storage is metadata only. Service-account/Admin paths are limited to documented infrastructure. Every backend domain call uses the configured user's scoped Firebase ID token.

## 14. Implementation phases

1. **A — backend/auth skeleton:** Functions v2, subject→UID config, HMAC verifier, scoped ID-token exchange, private receipts/nonces, typed errors and read-only queries. Update `scripts/firebase-rules-builder.mjs` with explicit server-private receipt and nonce nodes/denies; normal Firebase-authenticated clients have `.read = false` and `.write = false` there. Regenerate `firebase.rules.json`, pass the rules drift check, and emulator-test owner-client read/write denial. Verify only the chosen privileged server mechanism can access infrastructure paths; preserve user-scoped access for domain data.
2. **B — read-only MCP:** Worker tools and OAuth read scope; accept live typed reads; verify no raw data leakage.
3. **C — Brain Dump writes:** receipts/reconciliation, existing promotion authority, strict review, write-scope step-up. Before enabling `brain_dump_add`, implement and test durable immutable creation attribution, custom-claim/rules protection, and atomic create-or-reconcile. Tests cover first create; exact retry; changed body with same action ID; two concurrent same-action creates; timeout before response with eventual create; lease takeover while first write may still settle; deterministic ID occupied without attribution; deterministic ID occupied by a different action attribution; matching business contents with wrong/no attribution; marker mutation attempt; and ordinary browser fabrication attempt where rules distinguish Action API context.
4. **D — Plan writes:** create/update/complete, deterministic IDs and revisions, strict concurrency review, write-scope step-up. Before enabling `plan_create`, implement and test the same durable marker, claim/rules protection, and store-boundary atomic create-or-reconcile without weakening PlanAuthority routing or store semantics. Run the same create test cases required in Phase C against calendar, operational, and legacy stores that are enabled, including marker mutation and ordinary browser fabrication attempts wherever rules distinguish Action API context.
5. **E — actual/evidence:** only after a separate authority and evidence model is designed.

Each phase is separately reviewable and deployable; do not bundle into one implementation PR.

## 15. Stop conditions

Stop implementation if principal→UID binding is ambiguous; a caller controls room/path; domain writes require Admin bypass without reviewed equivalent enforcement; replay cannot be proven for a command; revision cannot be established; time target is ambiguous; a tool needs raw repository/Firebase mutation; browser-only authority cannot be safely adapted; or the API starts becoming a competing truth store. Stop on any unknown authoritative outcome until operation-specific reconciliation proves applied/absent/conflict.

## 16. Execution Review Log (TASK-074–078)

Local candidate (red zone, `approved` gate, not deployed). One approved review per **waking day** per user: what was
planned, what actually happened, the user's verbatim reasons, and an AI interpretation kept apart. Detailed parameter
and outcome tables: `functions/README.md` "Execution Review Log". Conversation rules for assistants:
`docs/EXECUTION_REVIEW_CONVERSATION_PROTOCOL.md`. Release: `docs/EXECUTION_REVIEW_RELEASE_RUNBOOK.md`. Rationale:
DECISIONS #56 (model), #57 (rules), #58 (API), #60 (the log as a whole).

**Placement.** `uid_<uid>/executionReviews/` (`days/<d>` head, `summaries/<d>`, immutable `revisions/<d>/r<n>`,
`taskIndex/<taskKey>/<d>`, `seriesIndex/<seriesKey>/<d>/<taskKey>`), a `$userNode` child **outside the room**: the
completion API and the app's startup listeners read whole room children, so review history never rides on them. The
app reads nothing from this node (no served file names it).

**Kinds.**

| Kind | Route / scope | Notes |
|---|---|---|
| `execution_review_save` | `/v1/command`, `chronasense:review.write` | `{ date, review: { facts, ai? }, approval }`, `expectedRevision: null`. First review of a day; identical content stored = `changed: false`; different content = `CONFLICT review-exists`. |
| `execution_review_correct` | `/v1/command`, `chronasense:review.write` | the same + `correctionNote`; `expectedRevision` = current `err1:<n>:<hash>`. Whole-day replacement; earlier revisions immutable; ≤ 20 revisions. |
| `get_execution_review` | `/v1/query`, `chronasense:read` | head with explicit nulls + `unknownFields`, optional revision list, app Day Review echoed read-only. |
| `get_execution_reviews` | `/v1/query`, `chronasense:read` | ≤ 31 days, every date named, `missingDates` / `incompleteDates` / `completeDates`. |
| `get_task_review_history` | `/v1/query`, `chronasense:read` | by `taskKey`, `itemId` (+ `target`) or `seriesKey`; ≤ 30 per page, newest first. |

**Write gating.** Only an ID token minted for the action (`chronasenseActionKind: 'execution_review'`, the action id,
the date as target) may write, and only on the owner's node; the app's ordinary token and partners cannot write (the
owner reads with any token, partners never). Every history write is therefore on the receipt-backed Action API path.

**Revision model (rules CAS).** One atomic multi-path PATCH writes head, summary, `r<n>` and index changes. REST PATCH
has no If-Match, so the rules are the compare-and-set: the head is accepted only as exactly the previous revision + 1,
linked to its `r<n>` copy, summary and index entries in the same update; nothing is deleted. Of two concurrent writes
from the same revision exactly one commits; the other is read back and answered `STALE_REVISION` (correct),
`CONFLICT` (save) or `changed: false` (identical content).

**Outcome proof.** The answer is always built from a readback. A lost or failed answer is `PENDING_UNKNOWN`; the same
action id (new request id) proves the outcome from the head or its immutable `r<n>` copy, and never writes twice. A
retry trusts a revision list only when it holds the `r<n>` copy the rules require; anything else stays
`PENDING_UNKNOWN`, never a definite refusal (TASK-076 re-review N5).

**Facts vs AI.** `facts` = only what the user stated or confirmed (statuses, verbatim `userReason`, confirmed root
causes, sleep, unplanned work, reflection); `ai` = interpretation and recommendations. The model refuses each in the
other. `unknown` is a statement; an unmentioned plan item is **unreviewed** (`coverage.unreviewedItemIds`), never
missed; `reviewState` is computed (`complete` only when declared complete and nothing is unreviewed).

**Occurrence refs** are narrowed to the day's authoritative plan (the target the date resolves to through Plan
Authority). Present, tombstoned and relocated items are snapshotted with their `planState`; anything not stored in
that day's plan is `NOT_FOUND`.

**Dates.** Explicit on every call; the account timezone (the owner's is Asia/Manila; never a request value); a waking
day D owns its wake and the bedtime that ends it, so a 01:20 bedtime on D+1 is D's; not after the local today; at
most 400 days back.

**MCP tools (Worker).** The five kinds above as tools of the same names. Reads need `chronasense:read`; writes need
`chronasense:read` + `chronasense:review.write` by step-up (an existing grant without it gets the standard
`insufficient_scope` challenge; the owner reconnects the connector once). A review write may be up to the raised
review body cap so one 30-task day is one call; the signed command stays under the backend's 64 KiB.
Output-schema coupling: the `execution_review_*` success output schemas are `strictObject`, so an additive field in a
future backend result turns a committed write into `outcome: unknown` (`mayHaveCommitted: true`) at the Worker (safe:
the same-id retry replays, but noisy). Ship any backend result change together with the matching Worker schema change.

**Privacy.** Logs, receipts and errors carry codes, ids and counts only. No delete via MCP (D4); no export to Life
Ledger or Obsidian.

## 17. Learning Plans and sessions (TASK-088)

Candidate, not a production claim. Commands `learning_plan_upsert`, `learning_session_prepare` and
`learning_session_record_outcome` need `chronasense:learning.write` (an `attach` also needs `chronasense:plan.write`); queries
`get_learning` and `get_learning_session` need `chronasense:read`. Parameters, results and errors: `functions/README.md`
"Learning Plans and sessions". Rationale and write model: DECISIONS #66.

- The backend changes the app's own sync document at `uid_<uid>/learning/{plans,sessions}` with a conditional PUT, using the app's
  merge code. Nothing existing is renamed, reordered, completed or deleted by a command.
- Readiness is computed by the server on every write and read. A caller cannot set it.
- An acknowledged write is recorded on the receipt and always answers applied, marked `deleted` or `superseded` if the record
  changed since. A lost reply that can no longer be proven is a final `CONFLICT` with `details.outcome: 'unproven'`.
- Recording an outcome completes no step and writes no Life Ledger event.
- Release order: rules, then Functions, then Worker.

### MCP tools (TASK-089, DECISIONS #67)

The Worker offers the two queries and three commands as tools of the same names. Input is strict, and nothing in it can state
`reachable`, `checkedAt` or readiness: such a call is refused before any request leaves the Worker.

**Link check.** `learning_session_prepare` requests the links in `materials` on every call and sends the result with the command.

| Rule | Value |
| --- | --- |
| Links checked per call | the first 5 that may be requested; the others are sent as not reachable (`link_limit`) |
| Address | https on port 443, a public name; no user info, IP address, single-label, local, private or metadata name, and not this Worker or the Action API |
| Redirects | 3, each checked against the same rules |
| Time | 5 s per link, 8 s for all |
| Method | `HEAD`; on 403, 405 or 501 a `GET` with `Range: bytes=0-1023`. The body is dropped unread |
| Sent | a fixed generic `User-Agent`, no-cache headers. No cookie, token or user data |
| Reachable | a final 2xx or 3xx |

Reasons in `linkChecks`: `no_url`, `invalid_url`, `not_https`, `credentials_in_url`, `port_not_allowed`, `ip_address`,
`private_host`, `link_limit`, `redirect_refused`, `too_many_redirects`, `timeout`, `network_error`, `http_<status>`.
`login` and `offline` materials are checked the same way.

**Answers.** A write answers with a `message` that is safe to repeat, and with the result it is based on.

| Backend result | What the tool says |
| --- | --- |
| applied | Saved. Attachment, readiness and link checks are stated separately |
| applied, replayed (`idempotentReplay: true`) | The stored answer of this action. `linkChecks` is `null`: read the session for its link results |
| applied, `superseded` | Saved, but changed since: read it again. `revision` is null, because that version was not read |
| applied, `deleted` | Saved, but deleted since. Do not recreate it unasked |
| `attachment.state: not_attached` | NOT attached, with code and reason. Read the plan item before another attach; a deleted session does not free it |
| `readiness: null` | Readiness is unknown, which is not "not ready" |
| `PENDING_UNKNOWN`, transport failure, unreadable answer | `outcome: unknown`. The Worker has already retried up to twice with a new request id. Retry the same action at most twice more, then "not known yet, try later" |
| `CONFLICT` with `outcome: unproven` | `outcome: unproven`. Neither saved nor not saved. Read and look for the change, the item link included, before any new action |
| `IDEMPOTENCY_CONFLICT` on a prepare | `outcome: earlier_attempt`. The parameters differ from the earlier attempt with this action id (new link results alone do not count). Wait two minutes, then read the session |
| `STALE_REVISION` and other refusals | The error. The current revision is not passed on: read it |
