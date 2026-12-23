# ChronaSense Conversational Actions Worker

This Worker preserves TASK-009's five read tools, TASK-010's Brain Dump create and TASK-011's `plan_create`, and adds the TASK-012 plan item mutation candidate (`plan_set_completion`, `plan_edit`, `plan_move`, `plan_delete`). It forwards fixed typed calls to the Firebase Functions `/v1/query` and `/v1/command` routes. Domain decisions stay in ChronaSense. Nothing in this directory deploys automatically.

## Routes and grants

- `/authorize` verifies a Cloudflare Access JWT (RS256, exact issuer/audience, `type=app`) and admits its `sub` only if it is on the explicit allowlist: `CHRONASENSE_OWNER_SUBJECT`, plus `CHRONASENSE_SECOND_SUBJECT` when set (TASK-029). Email is never an identity key. The grant's `userId` and `props.ownerSubject` (the subject that owns the grant) are both that verified `sub`. Every MCP call re-checks that they agree and are still allowlisted, then signs exactly that subject to the backend. Removing the second subject from config (and redeploying) therefore makes every `/mcp` call with that user's existing tokens fail. Since TASK-099 the deploy script refuses to deploy without that subject, so removing a user on purpose first needs a reviewed change to `scripts/deploy.mjs`; the Access policy, the `OAUTH_KV` records and the backend's own allowlist can be changed without it. This rejects the tokens but does not revoke them. Their grant and refresh token stay in `OAUTH_KV` (refresh TTL 14 days), and would work again if the same `sub` were re-allowlisted. When removing a user, also delete that subject's grant and token records from `OAUTH_KV`. List the keys first and check the prefix; never delete owner keys.
- `/authorize` consent POST reads at most 8,192 body bytes before parsing its form, using the same inclusive form bound as `/oauth/token`.
- `/mcp`, `/oauth/token`, and OAuth `.well-known` routes remain public to the OAuth protocol; the OAuth provider authenticates MCP bearer tokens. The connect-time challenge and protected-resource metadata name `chronasense:read` **and** `chronasense:plan.write` (`requiredScopes`, TASK-040), so clients that never step up, such as Claude, are offered plan write on connect. `/authorize` still grants exactly the scopes a client requests, so a client may still connect read only. Existing grants keep their stored scopes and keep working: a pre-change read-only grant stays read-only until its client reconnects, and a pre-change grant that already holds plan write keeps it. Every write still requires its own granted scope. Reads require `chronasense:read`; each create also requires explicit step-up to its own write scope (`brain_dump_add`: `chronasense:brain-dump.write`; `plan_create`: `chronasense:plan.write`). The Execution Review Log writes (`execution_review_save`, `execution_review_correct`; TASK-077) require step-up to `chronasense:review.write` the same way. It is advertised in `scopesSupported` but deliberately **not** in the connect-time `requiredScopes`, so an existing grant keeps working for reads and gets the standard `insufficient_scope` challenge on its first review write; the owner reconnects the connector once to add it (release runbook, `docs/EXECUTION_REVIEW_RELEASE_RUNBOOK.md`). A grant for one write scope never unlocks another. The Worker signs only the one required scope to the backend.
- CIMD is enabled. No dynamic client registration endpoint is configured. The provider enforces S256 PKCE for public authorization-code clients.
- Tools: `get_brain_dump`, `get_today`, `get_plan`, `get_item`, `get_intelligence`, `brain_dump_add`, `plan_create` (one new task on an exact calendar-day plan) and, under the same `chronasense:plan.write` scope, `plan_set_completion`, `plan_edit`, `plan_move` and `plan_delete` (`destructiveHint: true`). Each mutation names one existing item by `target` + `itemId` and passes the `expectedRevision` a read returned (`plan_move` also moves ChatGPT-created `api1_` tasks; Brain Dump tasks stay on their day); `STALE_REVISION` is definite and its text names the current revision. There is no generic write, patch or Firebase path input.
- Execution Review Log tools (TASK-077): `get_execution_review`, `get_execution_reviews`, `get_task_review_history` (`chronasense:read`) and `execution_review_save`, `execution_review_correct` (`chronasense:read` + `chronasense:review.write`). Every date is an explicit waking day in the account timezone (the owner's is Asia/Manila). A review write may be up to 60 KiB (`REVIEW_MAX_REQUEST_BODY_BYTES`) so one approved 30-task day is ONE call; every other tool keeps the 8 KiB cap and its 413. All input schemas are `strictObject` (no uid, room or path input). The success output schemas are `strictObject` too: an additive backend result field would turn a committed write into `outcome: unknown` (safe, the same-id retry replays), so ship backend result changes with the Worker schema change. There is no delete. Conversation rules: `docs/EXECUTION_REVIEW_CONVERSATION_PROTOCOL.md`.
- Learning tools (TASK-089, DECISIONS #67): `get_learning`, `get_learning_session` (`chronasense:read`) and `learning_plan_upsert`, `learning_session_prepare`, `learning_session_record_outcome` (`chronasense:read` + `chronasense:learning.write`; an `attach` also needs `chronasense:plan.write`). No parameter can state `reachable`, `checkedAt` or readiness. `learning_session_prepare` checks the links itself (`src/reachability.js`): the first 5 https links, `HEAD` and a 1 KiB ranged `GET` only if `HEAD` is refused, 3 redirects, 5 seconds a link, 8 seconds in all, no cache; the rest is stored as not reachable, and `linkChecks` gives the reason. On a replayed answer (the same action already saved, including the Worker's own automatic retry) `linkChecks` is `null`: read the stored session for its link results. These writes also get the 60 KiB body cap. They answer with a `message` a client can repeat; `outcome` is `unknown` (retry the same action), `unproven` or `earlier_attempt` (read first, never redo).
- A write with an unreadable response, timeout, or backend unknown status returns structured `outcome: unknown`, `mayHaveCommitted: true`, and exact retry arguments (`actionId`, `capturedAt`, `expectedRevision` for a mutation, the tool's own parameters, `newActionIdAllowed: false`). Definite backend rejections remain definite. The Function request is capped at 120 seconds; the Worker waits at most 130 seconds for its response. Reads retain their 10-second timeout.

## Deployment

**Current release:** follow `docs/LEARNING_RELEASE_RUNBOOK.md` (learning tools on, Execution Review off; DECISIONS #70). It deploys the Function first, then this Worker. `TASK_040_RELEASE.md` is history: that release is done, do not repeat it.

There is no default Worker. Every deploy names one variant:

| Variant | Tools | Entry point | Use |
| --- | --- | --- | --- |
| `--learning-only` | 16: learning on, Execution Review off | `src/learning-only.js` | The release choice (owner decision 2026-12-23) |
| `--forward-fix` | 11: learning and Execution Review off | `src/forward-fix.js` | The rollback after a ChatGPT reconnect |
| `--full` | 21: Execution Review **on** | `src/index.js` | Only after a new owner decision |

| Action | Command (from this directory) |
| --- | --- |
| Check the settings file only | `npm run deploy` |
| **1. Always first:** check the plan (redacted, runs nothing) | `npm run deploy -- --learning-only` (must print `Variant: LEARNING-ONLY Worker` and six `--var` names) |
| Compile only | `npm run deploy -- --learning-only --dry-run` |
| **2. Deploy** (owner-authorized production action) | `npm run deploy -- --learning-only --confirm`, copied exactly |
| **Roll back before the ChatGPT reconnect** | `npx wrangler rollback <old version id>` |
| **Roll back after the ChatGPT reconnect** | `npm run deploy -- --forward-fix --confirm` |

Deploy only with this script (`scripts/deploy.mjs`), never a plain `wrangler deploy`: during the TASK-011 rollout a plain deploy deleted the plaintext bindings below and `--keep-vars` did not restore them. The script reads six settings from an untracked `.deploy-vars.json` (gitignored): `ACCESS_TEAM_DOMAIN`, `ACCESS_POLICY_AUD`, `CHRONASENSE_OWNER_SUBJECT`, `CHRONASENSE_SECOND_SUBJECT`, `CHRONASENSE_ACTION_API_URL` and `CHRONASENSE_WORKER_HMAC_KEY_ID`. `deploy-vars.example.json` shows the shape with placeholders, without the second subject, so the example alone is refused. The script refuses a missing, malformed, unexpected or secret entry, passes all six explicitly as `--var`, and prints the plan with every value redacted. `--confirm` or `--dry-run` without a variant, and two variants together, are refused. `--dry-run` compiles (`wrangler deploy --dry-run`, nothing uploaded). Wrangler itself can print the values, so never share the output of `--dry-run` or `--confirm`. After a real deploy, verify the six bindings on the new version and that `/authorize` renders. `CHRONASENSE_WORKER_HMAC_KEY_HEX` stays a Cloudflare secret (`wrangler secret put`), never in the vars file.

### Learning-only Worker (Execution Review hidden; TASK-099)

The same Worker built from `src/learning-only.js`, which passes `LEARNING_ONLY` to `createWorker`. The five review tools are not registered, so `tools/list` omits them, `tools/call` answers them like any unknown tool, and a call to one of them never gets the 60 KiB body cap. The five learning tools and the 11 existing ones are defined exactly as on the full Worker; the three learning writes keep their 60 KiB cap, because one session may be 40 KiB. OAuth is unchanged: `chronasense:review.write` stays known and advertised, so the ChatGPT permission page may mention it, and a grant holding it keeps working. The version message is `learning-only: execution review tools hidden (DECISIONS 70)`. Tests: `test/forward-fix.test.js` (end), `test/learning.test.js`, `test/deploy-argv.test.js`.

### Forward-fix Worker (review and learning tools hidden; release runbook sec. 9.1)

The no-outage rollback for a review-only defect after the Execution Review release (owner decision R1). It is the same Worker built from a second entry point, `src/forward-fix.js`, which passes `REVIEW_TOOLS_HIDDEN` to `createWorker`. The five review tools (`execution_review_save`, `execution_review_correct`, `get_execution_review`, `get_execution_reviews`, `get_task_review_history`) are not registered, so `tools/list` omits them and `tools/call` answers them exactly like any unknown tool; no request gets the 60 KiB review body cap. The five learning tools (TASK-089) are hidden in the same way, so this Worker keeps exactly the 11 tools it was approved with. OAuth is unchanged: `chronasense:review.write` stays in `KNOWN_SCOPES` and `scopesSupported`, `/authorize` still accepts and renders it, and a grant holding it keeps working for every other tool, so nobody reconnects. Stored reviews are untouched.

The variant is chosen only at deploy time, by the entry point wrangler bundles. It reads no var or secret of its own: same `.deploy-vars.json`, same gate, same six bindings. `wrangler.jsonc` stays the full Worker, which the script deploys only with `--full`.

| Action | Command (from this directory) |
| --- | --- |
| **1. Always first:** check the plan (redacted, runs nothing) | `npm run deploy -- --forward-fix` (must print `Variant: FORWARD-FIX Worker`) |
| Compile only | `npm run deploy -- --forward-fix --dry-run` (or `npm run check:bundle:forward-fix`) |
| **2. Deploy the forward-fix** (owner-authorized production action) | `npm run deploy -- --forward-fix --confirm`, copied exactly |
| **Return to the learning tools** | `npm run deploy -- --learning-only --confirm` (from the release head or later) |
| **Return to the full Worker** (only if Execution Review was approved) | `npm run deploy -- --full --confirm` |

The forward-fix command is `npm run deploy -- --forward-fix --confirm`; `npm run deploy -- --confirm` alone is refused. Run the plan step first and copy the confirm command exactly: the `--` matters, because without it npm swallows the flags. The script accepts only `--vars <file>`, `--dry-run`, `--confirm`, `--learning-only`, `--forward-fix` and `--full`; any other argument (a typo such as `--forwardfix` or `--forward-fix=1`) and any flag npm swallowed is refused with exit 2 before the vars file is read or wrangler runs (`test/deploy-argv.test.js`).

`--forward-fix` adds the entry point `src/forward-fix.js` (overriding `main`) and the version message `forward-fix: execution review tools hidden (runbook 9.1)`, so `wrangler versions list` shows which variant is live. After a forward-fix deploy verify, as after any deploy, the bindings on the new version and that `/authorize` renders, and also that `tools/list` has no review or learning tool. After returning to the full Worker, verify the five review tools and the five learning tools are listed again. Tests: `test/forward-fix.test.js`.

## Deployment configuration

The `OAUTH_KV` binding uses the dedicated `chronasense-conversational-bridge-oauth` namespace ID already supplied in `wrangler.jsonc`. Configure these values in Cloudflare at deployment time; no production value is stored here:

| Name | Meaning |
| --- | --- |
| `ACCESS_TEAM_DOMAIN` | Exact HTTPS Cloudflare Access team issuer. |
| `ACCESS_POLICY_AUD` | Access application audience for `/authorize`. |
| `CHRONASENSE_OWNER_SUBJECT` | The **real verified Access JWT `sub`**, also configured as the Action API owner subject. Never derive it from email. |
| `CHRONASENSE_SECOND_SUBJECT` | The second user's real verified Access JWT `sub` (TASK-029). It must differ from the owner's and equal the backend's `CHRONASENSE_SECOND_SUBJECT`. The Worker runs without it (owner only), but a deploy without it would silently remove that user's access, so the script refuses it (TASK-099). It is deliberately absent from `deploy-vars.example.json`, so that a copied placeholder can never allowlist anyone. |
| `CHRONASENSE_ACTION_API_URL` | HTTPS Firebase Function URL ending exactly `/v1/query`; the command client derives the sibling `/v1/command` URL. |
| `CHRONASENSE_WORKER_HMAC_KEY_ID` | ID of a key in the backend's `CHRONASENSE_WORKER_HMAC_KEYS` map. |
| `CHRONASENSE_WORKER_HMAC_KEY_HEX` | Matching 32–128 random-byte lowercase hex key, stored as a secret. |

Cloudflare Access should protect `/authorize` only, with an Allow policy naming exactly the allowlisted people. Keep Cloudflare Managed OAuth **off**: this Worker is its own OAuth server. Do not place Access in front of `/mcp`, `/oauth/token`, or `.well-known` discovery. The matching backend owner Firebase UID and RTDB URL are configured in Firebase separately. Production owner-sub discovery, secret setup, Access policy and deployment are outside this local milestone.

## Local checks

Run `npm ci`, `npm test`, and `npm run check:bundle` in this directory. The bundle check is a Wrangler dry run; it compiles without uploading or deploying. Tests use explicit fixture subjects and keys, exercise MCP tool routing/scope and HMAC compatibility with the existing Action API, and make no external calls.

`get_intelligence` recomputes the shipped deterministic model from server-readable plan, entries, Brain Dump, appointment and broad-evidence records. Device-local routine completion and live timer state are reported as unevaluated; the read does not infer their absence or convert derived interpretation into canonical truth.

## ChatGPT OAuth renewal

This Worker advertises `offline_access` so ChatGPT can request refresh-token renewal in addition to the narrowly scoped ChronaSense permissions. The token endpoint, Cloudflare OAuth provider and dedicated `OAUTH_KV` remain unchanged: access tokens expire after 15 minutes, and refresh tokens after 14 days. `offline_access` grants **no** ChronaSense data-write permission; tool calls must still satisfy `chronasense:read` and the specific write scope when applicable.

After an **explicitly approved** Worker deployment, verify live `.well-known/oauth-authorization-server` metadata advertises `offline_access`, then validate the authorization-code response includes a refresh token, and test a `grant_type=refresh_token` exchange against `/oauth/token` using a test account. Never log token values. Recreate/reconnect the private ChatGPT connection if it cached old discovery metadata. Run a read-only tool call, allow the 15-minute access token to expire, and run another; confirm it succeeds without a new login. Custom MCP mobile support is not guaranteed, so test the mobile surface separately. Do not deploy as part of this documentation change.

## Grant coexistence

Every ChatGPT surface that connects gets its own grant: web, mobile, and each reconnect. A new authorization no longer revokes the subject's other grants (`revokeExistingGrants: false`). After `/authorize` creates the new grant, it revokes that subject's oldest live grants for the same client, redirect and resource. At most `MAX_GRANTS_PER_CLIENT` (5) stay live once the new code is exchanged. Pending grants (approved, code not yet exchanged) are not counted. They expire after 10 minutes. Approvals still pending at the same moment can each add one grant over the cap, and the next authorization trims back to 5. A stale (eventually consistent) KV listing can only miscount this one subject's grants. The cap is housekeeping, not an access boundary. A failed authorization never evicts a grant, and a pruning failure does not block the approval. The 15-minute access and 14-day refresh lifetimes are unchanged. A client's own revocation (RFC 7009 on `/oauth/token` with a refresh token) removes only that grant. Grants are listed and revoked only under the subject's own `grant:<sub>:` prefix, so one user's connections never affect the other's. To sign out every holder of a subject, delete all of that subject's `grant:<sub>:*` and `token:<sub>:*` keys from `OAUTH_KV`. List the keys first, and never touch the other subject's keys.
