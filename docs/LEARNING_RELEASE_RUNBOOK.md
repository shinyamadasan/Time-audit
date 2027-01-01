# Learning tools release: runbook (TASK-099)

Status: **prepared, not executed.** Nothing here has been deployed. Reasoning and risks:
`D:/ChronaSenseResearch/DEPLOY_READINESS_FUNCTIONS_WORKER_20261223.md`. Decision: DECISIONS #70. Short list for the owner:
`D:/ChronaSenseResearch/20261231-start-link/OWNER-STEPS.md`.

**Checked again on 2026-12-31 against `main` c7a203eb** (TASK-152). Function code changed since the first check only by TASK-105
(`partner-plan-update`, `plan-read`); the Worker only by TASK-099 itself. Tests there: Function 425 of 425, Worker 139 of 139, both
Worker variants compile. Live, read only: Worker `b5152b9d-ca7f-4798-be39-405ba9d28c25` at 100%, no learning permission offered; the Function answers an unsigned
request with 401. The live Function revision was not read (needs the owner's Google account): section 2 does that.

**Library updates (owner's yes of 2027-01-01, DECISIONS #97).** The Worker now uses `@modelcontextprotocol/server` 2.3.0 and `zod` 4.6.6 and
refuses a call with more than 4,096 input elements. Worker tests 149 of 149; the full, the forward-fix and the learning-only Worker compile. The
Function is unchanged. The steps below stay the same: `npm ci` installs these versions. `npm ci` and `npm audit` still name five packages (3 high, 2 moderate): all belong to
`wrangler`, the publishing tool, none runs in the Worker. That is expected and no reason to stop; do not run `npm audit fix` (DECISIONS #97).

**Learning permission at connect (owner's yes of 2026-12-31, DECISIONS #96).** The learning-only Worker offers `chronasense:read`, `chronasense:plan.write`
and `chronasense:learning.write` when a client connects; the forward-fix Worker offers the first two. Tested with the real OAuth library: an old connection
without the new permission keeps every tool it had and its refresh, and is refused only the three learning writes. Expected, not proven: today's Claude
asks for what is offered (seen in TASK-040). Section 6 shows it: if the permission page does not name learning plan changes, stop there.

**What it releases.** The Function `chronasenseActionApi`, then the **learning-only** Worker: 16 tools, learning on,
Execution Review off (owner decision 2026-12-23). The Function also contains the Execution Review code. Nothing can reach
it, because no Worker offers those tools. No database rules deploy is needed, and `chronasenseCompletionApi` is not part of it.

**The owner runs every production step.** Stop at the first unexpected result. One exception: when a check **after a deploy** fails, do not wait, roll back
as that section says.

**Two rules that protect the live settings**

- **Function: only the gcloud source-only update of section 3.** Never deploy it with the Firebase CLI: that asks for every
  setting by hand, and an empty or wrong answer replaces the live value.
- **Worker: only `npm run deploy -- <variant> --confirm`.** **Never run `npx wrangler deploy` yourself.** It drops all six
  settings, so both users are cut off at once, and it takes the full Worker instead of this one.

**How the blocks work.** Paste one block at a time and read its result before the next. A failed step prints `STOP`, runs
nothing after it and leaves the window open. After a `STOP`, do not paste the next block. Every run uses new folders, so
leftovers of an earlier release are never used.

## 1. Before you start

1. The owner's yes for this release **and** for its live tests. The release commit is on `main`, reviewed, with green CI. Below it is `<release commit>`:
   always the full 40 characters, copied from the approval.
2. Save a checkpoint. Export the database (Firebase console → Realtime Database → Export JSON) to a place outside the repository.
3. **Baseline check**, in the AI app that will be used afterwards. Ask for today's plan first: its target must be a calendar day (`cal1:YYYY-MM-DD`). An
   older plan format refuses new tasks; switching to calendar days cannot be undone and is not part of this release. Stop and ask. Then create one plan
   item, move it to another day and delete it. If the move fails now, the cause is the rules released on 2026-12-23, not this release. Stop. A deleted
   item disappears from the app, but a mark that it was deleted stays in the database.
4. On the PC that deploys the Worker, `.deploy-vars.json` holds these **six** settings. Never print, share or commit the values:
   - `ACCESS_TEAM_DOMAIN`
   - `ACCESS_POLICY_AUD`
   - `CHRONASENSE_OWNER_SUBJECT`
   - `CHRONASENSE_SECOND_SUBJECT`
   - `CHRONASENSE_ACTION_API_URL`
   - `CHRONASENSE_WORKER_HMAC_KEY_ID`

   The seventh value, `CHRONASENSE_WORKER_HMAC_KEY_HEX`, is a Cloudflare secret. It stays there and never goes in this file.

## 2. Record the Function's rollback point and settings (read-only)

Use Google Cloud Shell in the browser. Paste this once per window. It only defines the helpers:

```bash
P="--region=asia-southeast1 --project=time-audit-3c3da"
REPO=https://github.com/shinyamadasan/Time-audit.git
SRC= COMMIT= TA=
stop() { echo "STOP: $1"; return 1; }

# snap <file>: writes the live settings as names with short hashes. It never shows a value.
snap() {
  rm -f "$1" "$1.tmp"
  gcloud functions describe chronasenseActionApi $P --format="json(serviceConfig)" | python3 -c '
import hashlib, json, sys
c = json.load(sys.stdin)["serviceConfig"]
env = c.get("environmentVariables") or {}
def h(v): return hashlib.sha256(json.dumps(v, sort_keys=True).encode()).hexdigest()[:12]
for n in "OWNER_SUBJECT OWNER_FIREBASE_UID SECOND_SUBJECT SECOND_FIREBASE_UID RTDB_URL FIREBASE_WEB_API_KEY".split():
    if not env.get("CHRONASENSE_" + n): sys.exit("STOP: CHRONASENSE_" + n + " is missing or empty")
if not c.get("secretEnvironmentVariables"): sys.exit("STOP: the secret is missing")
for k in sorted(env): print("setting", k, h(env[k]))
for k in sorted(c):
    if k not in ("environmentVariables", "revision", "allTrafficOnLatestRevision"): print("config", k, h(c[k]))
' > "$1.tmp" && mv "$1.tmp" "$1" && echo "Saved $(wc -l < "$1") lines to $1" || stop "the live settings were not read"
}

# same: compares the two files. Only SAME SETTINGS is a pass.
same() {
  if [ -s ~/before.txt ] && [ -s ~/after.txt ] && diff ~/before.txt ~/after.txt; then echo "SAME SETTINGS"
  else stop "the settings differ or were not read"; fi
}

# serving: prints the one revision that serves 100%.
serving() {
  gcloud run services describe chronasenseactionapi $P --format="json(status.traffic)" | python3 -c '
import json, sys
t = [x for x in json.load(sys.stdin)["status"]["traffic"] if x.get("percent")]
if len(t) != 1 or t[0]["percent"] != 100: sys.exit("STOP: the traffic is split")
print(t[0]["revisionName"])'
}

# download <folder>: gets the source of the newest deploy into <folder>/live. It changes nothing.
download() {
  local zip
  zip=$(gcloud functions describe chronasenseActionApi $P --format="value[separator='/'](buildConfig.source.storageSource.bucket,buildConfig.source.storageSource.object)") &&
    [ -n "$zip" ] && gcloud storage cp "gs://$zip" "$1/live.archive" && python3 -c '
import sys, tarfile, zipfile
f, to = sys.argv[1:]
(zipfile.ZipFile(f) if zipfile.is_zipfile(f) else tarfile.open(f)).extractall(to)' "$1/live.archive" "$1/live" ||
    { stop "NOT READ: could not download the live source"; return 1; }
}

# record: the rollback point and the settings, before anything changes. It never replaces an earlier rollback point.
record() {
  [ ! -s ~/old-revision.txt ] || { stop "$(cat ~/old-revision.txt) is already recorded. Keep it for this release. Only for a NEW release: mv ~/old-revision.txt ~/older-revision.txt, then record"; return 1; }
  download "$(mktemp -d)" && snap ~/before.txt && serving > ~/old-revision.txt && [ -s ~/old-revision.txt ] || { stop "nothing recorded, do not deploy"; return 1; }
  cat ~/before.txt; echo "RECORDED. Old revision: $(cat ~/old-revision.txt)"
}

# prepare <full commit>: gets the approved source into a new folder. It deploys nothing.
prepare() {
  local d; SRC= COMMIT= TA=
  [[ "$1" =~ ^[0-9a-f]{40}$ ]] || { stop "give the full 40-character commit"; return 1; }
  d=$(mktemp -d) && git clone -q "$REPO" "$d/ta" && git -C "$d/ta" checkout -q --detach "$1" &&
    [ "$(git -C "$d/ta" rev-parse HEAD)" = "$1" ] || { stop "commit $1 was not checked out"; return 1; }
  git -C "$d/ta" merge-base --is-ancestor "$1" origin/main || { stop "this commit is not on main"; return 1; }
  (cd "$d/ta" && node scripts/functions-shared.mjs) || { stop "the shared files do not match"; return 1; }
  mkdir "$d/fn" && git -C "$d/ta" archive -o "$d/fn.tar" "$1" functions && tar -xf "$d/fn.tar" -C "$d/fn" ||
    { stop "the source was not unpacked"; return 1; }
  TA=$d/ta COMMIT=$1 SRC=$d/fn/functions
  git -C "$TA" log -1 --format='PREPARED %H%n  %cs %s'
}

# ready: proves that the folder to upload is the prepared commit, and that the live revision and settings are still the recorded ones.
ready() {
  [ -n "$SRC" ] && [ "$(git -C "$TA" rev-parse HEAD)" = "$COMMIT" ] && [ -z "$(git -C "$TA" status --porcelain --ignored)" ] &&
    [ -s "$SRC/index.js" ] && diff -rq "$TA/functions" "$SRC" || { stop "no proven source: run prepare again"; return 1; }
  [ -s ~/before.txt ] && [ -s ~/old-revision.txt ] || { stop "nothing recorded: run record first"; return 1; }
  [ "$(serving)" = "$(cat ~/old-revision.txt)" ] || { stop "$(cat ~/old-revision.txt) is recorded, but another revision serves: for a new release, run record first"; return 1; }
  snap ~/now.txt && diff ~/before.txt ~/now.txt || { stop "the live settings changed since record"; return 1; }
  echo "READY: uploading $COMMIT"
}

# live: downloads the source that is live and compares it with the prepared commit. It changes nothing.
live() {
  local d new now
  [ -n "$SRC" ] || { stop "run prepare first"; return 1; }
  d=$(mktemp -d) && now=$(serving) && new=$(gcloud functions describe chronasenseActionApi $P --format="value(serviceConfig.revision)") &&
    [ -n "$new" ] && download "$d" || { stop "NOT READ: could not read what is live"; return 1; }
  diff -rq "$SRC" "$d/live" || { stop "WRONG SOURCE: the newest deploy is not commit $COMMIT"; return 1; }
  [ "$now" = "$new" ] || { stop "NOT SERVING: $new has the right source, but $now serves"; return 1; }
  [ "$now" != "$(cat ~/old-revision.txt)" ] || { stop "NOT SERVING: the old revision still serves"; return 1; }
  echo "LIVE: $now serves 100% from commit $COMMIT"
}
```

Then:

```bash
record
```

- It must end with `RECORDED`. Otherwise do not deploy. `already recorded`: do what the message says.
- It also downloads the source that is live now, as a test. `NOT READ` here means that your account probably may not read the source
  bucket (`storage.objects.get`), so section 4 would fail too. Do not deploy; ask.
- Write down the old revision. Expected: `chronasenseactionapi-00012-rug`. If it differs, find out why first.
- If the traffic is pinned after an earlier rollback, a new deploy will not receive it. See section 7.

## 3. Deploy the Function (gcloud, source only)

**Prepare.** This deploys nothing:

```bash
prepare "<release commit>"
```

It must end with `PREPARED`, the full commit and its title. Compare both with the approval. It stops at a mistyped or short
commit, a commit that is not on `main`, a failed download and a source that fails its own check.

**Deploy.** Paste this only after `PREPARED` showed the approved commit:

```bash
ready && gcloud functions deploy chronasenseActionApi --gen2 $P --source "$SRC"
```

- `ready` checks the folder and the live settings once more. If it stops, nothing is uploaded.
- **Add no other flag.** Flags that set or clear environment variables or secrets change the live settings.
- If gcloud asks for a runtime, trigger, entry point or any other setting, stop. Do not guess.
- **If gcloud ends with `ERROR`,** skip section 4 and run `serving`. If it prints the old revision, nothing changed for the users:
  keep the error text and ask. If it prints another one, roll back (section 7).

## 4. Verify the Function

1. **The approved source is live:**
   ```bash
   live
   ```
   It must end with `LIVE:`, a new revision and the release commit. `WRONG SOURCE`: roll back (section 7). `NOT SERVING`: the
   new revision is there but another one serves. Do not roll back and do not start the Worker; ask (section 7 explains pinned traffic). `NOT READ`: run `live` again. If it still fails, leave the Function as it is,
   do not start the Worker, and ask.
2. **The live settings are unchanged:**
   ```bash
   snap ~/after.txt && same
   ```
   It must end with `SAME SETTINGS`. Anything else: roll back (section 7).
3. An unsigned request is refused:
   ```bash
   curl -s -w "\n%{http_code}\n" -X POST -H 'content-type: application/json' -d '{}' https://asia-southeast1-time-audit-3c3da.cloudfunctions.net/chronasenseActionApi/v1/query
   ```
   It must return `401`. That shows only that unsigned requests are refused: a missing setting gives the same answer, so check 4 is the one
   that finds it. Anything else than `401`: roll back.
4. In ChatGPT, on the existing connection, ask for today's plan. It must answer as before. The second user does the same
   from their own account.

In a new window, paste the helpers again and run `prepare "<release commit>"` before `live`.

You can stop here for a day. The old Worker works with the new Function. One change is active at once: after a plan change
from ChatGPT or Claude, the partner's view of today's plan is refreshed (TASK-067). While the new day is still empty, and only until noon,
that refresh keeps last night's plan on the partner's card (TASK-105). It needs a linked partner, the daily list shared in Settings › Partner, and a
plan change through an AI app by the person whose plan it is. It tries once and can miss; it updates the plan, never
the tracked progress. "Last update N d ago" on the card is the age of the latest shared information it can use; it does not say why there is nothing newer.

## 5. Deploy the learning-only Worker

Use **Git Bash** on the PC that has `.deploy-vars.json`. The Worker is built from a new copy of the approved commit, not from
a folder someone works in.

**5.1 Helpers.** Paste this once per window. It only defines them:

```bash
REPO=https://github.com/shinyamadasan/Time-audit.git
W= WCOMMIT= WVARIANT= VARS=
stop() { echo "STOP: $1"; return 1; }

# worker_here: goes to the prepared Worker folder.
worker_here() { [ -n "$W" ] && cd "$W" || { stop "run worker_prepare first"; return 1; }; }

# worker_prepare <full commit> <variant> <settings file>: gets, tests and compiles the approved Worker. It deploys nothing.
worker_prepare() {
  local d w; W= WCOMMIT= WVARIANT= VARS=
  [[ "$1" =~ ^[0-9a-f]{40}$ ]] || { stop "give the full 40-character commit"; return 1; }
  [ -s "$3" ] || { stop "give the variant and the settings file"; return 1; }
  d=$(mktemp -d) && git clone -q "$REPO" "$d/ta" && git -C "$d/ta" checkout -q --detach "$1" &&
    [ "$(git -C "$d/ta" rev-parse HEAD)" = "$1" ] || { stop "commit $1 was not checked out"; return 1; }
  git -C "$d/ta" merge-base --is-ancestor "$1" origin/main || { stop "this commit is not on main"; return 1; }
  w=$d/ta/workers/chronasense-conversational-bridge
  (cd "$w" && npm ci && npm test) || { stop "the install or the tests failed"; return 1; }
  (cd "$w" && npm run deploy -- "$2" --vars "$3" --dry-run) || { stop "the plan or the compile check failed"; return 1; }
  W=$w WCOMMIT=$1 WVARIANT=$2 VARS=$3
  git -C "$W" log -1 --format='PREPARED %H%n  %cs %s'
}

# worker_ready <variant>: the folder is still the approved commit, unchanged, and was prepared for this variant.
worker_ready() {
  worker_here || return 1
  [ "$1" = "$WVARIANT" ] || { stop "prepared for $WVARIANT, not $1"; return 1; }
  [ "$(git rev-parse HEAD)" = "$WCOMMIT" ] && [ -z "$(git status --porcelain)" ] || { stop "the folder changed: run worker_prepare again"; return 1; }
  echo "READY: $WVARIANT from $WCOMMIT"
}
```

**5.2 Prepare, test and compile.** This includes `npm run deploy -- --learning-only --dry-run`, which uploads nothing. Write the
settings file as a full path with forward slashes, such as `"C:/folder/.deploy-vars.json"`:

```bash
worker_prepare "<release commit>" --learning-only "<settings file>"
```

It must end with `PREPARED` and the approved commit.

**5.3 Note the live version.** This is the rollback target:

```bash
worker_here && npx wrangler deployments list
```

Expected: `b5152b9d-ca7f-4798-be39-405ba9d28c25` at 100%. If it differs, write down the one shown and find out why first.

**5.4 Read the plan.** It runs nothing:

```bash
worker_ready --learning-only && npm run deploy -- --learning-only --vars "$VARS"
```

It must start with `wrangler deploy src/learning-only.js`, list the six `--var` names and say
`Variant: LEARNING-ONLY Worker`. Otherwise stop.

**5.5 Deploy.** Paste this only after you have read the plan:

```bash
worker_ready --learning-only && npm run deploy -- --learning-only --vars "$VARS" --confirm
```

- There is no default Worker: `--confirm` without a variant is refused. `--full` turns Execution Review **on**; do not use it.
- Wrangler can print setting values. Do not paste its output anywhere.

**5.6 Verify before anyone reconnects:**

1. `worker_here && npx wrangler deployments list`: the version that the deploy printed is at 100%. Its message starts with
   `learning-only:`.
2. Cloudflare dashboard: 8 bindings (the six settings, the secret and `OAUTH_KV`).
3. The public answers. The first line and the second must contain `chronasense:learning.write` (the second is what is offered
   at connect: three permissions), the third must be `401`:
   ```bash
   B=https://chronasense-conversational-bridge.shinyamadasan.workers.dev
   curl -s $B/.well-known/oauth-authorization-server | grep -o '"scopes_supported":[^]]*]'
   curl -s $B/.well-known/oauth-protected-resource/mcp | grep -o '"scopes_supported":[^]]*]'
   curl -s -o /dev/null -w "%{http_code}\n" -X POST -H 'content-type: application/json' -d '{}' $B/mcp
   ```
4. In the AI app, on the old connection, the owner asks for today's plan and gets their own.
5. **The second user asks for today's plan too,** from their own account on their old connection, and gets **their own** plan. A mistyped
   `CHRONASENSE_SECOND_SUBJECT` passes the script and still shows 8 bindings, so **this is the only check that finds it**.

**Agree with the second user before 5.5.** If they cannot check right after it, do not deploy the Worker that day. **If check 4 or 5 fails: nobody
reconnects.** On a failure, roll back at once: section 7 says which block.
Block A only if you are sure that nobody has approved a new permission page; else block B. **Block B uses the settings file too: correct it first** if a
wrong setting, such as a mistyped second subject, can be the cause. Then have both users ask for today's plan again. Start again at 5.2 with a correct settings file.

## 6. Reconnect once, then test

Reconnect only after every check in section 5 passed, because **the first approval of a permission page changes the Worker rollback** (section 7).
It can also sign out an older connection of the same account, which then has to be connected again; a rollback does not bring it back.
On the permission page, check that it is the right account and that it names **both** the plan task changes and the learning plan and session changes.
If learning is missing, the reading in step 1 still works but nothing can be saved: do not go on (see the permission note at the top).
The page may also mention `chronasense:review.write`. It has no effect while the review tools are off.

1. "Show my learning plans." It only reads. The tool list has the five learning tools and no review tool.
2. The real flow, with a lesson the owner wants to keep, because the app cannot delete a session: "Create a Learning Plan for <course> with this lesson if I
   have none, add today's task for it, then prepare the session and attach it to that task. Show me everything and the links first." The tools:
   `learning_plan_upsert`, `get_learning` (`stepId`), `get_today` (the day), `plan_create` (item id, revision), `learning_session_prepare` with `planId`, `stepId`
   and `attach: { target: { store, id }, itemId, itemRevision }`. `target` without the `date` that `plan_create` returns, else it is refused.
3. "Read the session back and tell me its task and day." It must say `attached`, with that task and today. **Saved but not attached:** read the task again
   and ask; do not make a second session.
4. "Add a task 'deploy test' to tomorrow." Then "move it to the day after." One item, on the new day only. Then "delete it."
5. In the app, on My Day: the task is there once and shows the lesson, and the time entries look unchanged.

## 7. Rollback

If both parts must go back, do the Worker first. No data needs to be undone: saved learning plans and sessions stay valid.

| Part | When | What to do |
|---|---|---|
| Worker | **Before** anyone approved a new permission page | Block A: back to the version noted in 5.3 |
| Worker | **After** anyone approved one, also when connecting failed halfway, or when unsure | Block B: the forward-fix Worker |
| Function | Any time | Block C: traffic back to the old revision |

**Which Worker row applies.** "After" starts when **either** user has approved a permission page of the new Worker, from any app. If you are
not sure, use the "after" row: it is safe in both cases. The old Worker refuses every call from a connection that holds a
permission it does not know, so all tools of that connection would fail until another reconnect. The forward-fix Worker keeps the 11
original tools working without a reconnect. It hides the learning tools.

A permission page that is still open during a rollback does no harm: the old Worker refuses a page that the new one made, and the app says so.
Connect again from the app.

**Block A. Only before anyone approved a new permission page.** It needs no helpers, tests or settings file. Paste it in any
`workers/chronasense-conversational-bridge` folder where `npm ci` has run. Use the version noted in 5.3, expected `b5152b9d-ca7f-4798-be39-405ba9d28c25`:

```bash
npx wrangler rollback <old version> --name chronasense-conversational-bridge
```

**Block B.** In a new window, paste the helpers of 5.1 first. Three steps, each on its own. The settings file must be right,
also the second subject. First:

```bash
worker_prepare "<release commit>" --forward-fix "<settings file>"
```

After `PREPARED`, read the plan. It must say `Variant: FORWARD-FIX Worker`:

```bash
worker_ready --forward-fix && npm run deploy -- --forward-fix --vars "$VARS"
```

Then deploy:

```bash
worker_ready --forward-fix && npm run deploy -- --forward-fix --vars "$VARS" --confirm
```

After either Worker rollback, check the 8 bindings, and that an unsigned request is refused. This must print `401`:

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST -H 'content-type: application/json' -d '{}' https://chronasense-conversational-bridge.shinyamadasan.workers.dev/mcp
```

Then have **both** users ask for their own plan for today on their existing connection. Do not approve a new connection as a test. (`/authorize` opened by hand answers 400; that is normal.)

**Block C, the Function.** It moves traffic to the old revision, which keeps the code and settings it had. Nothing is
rebuilt. In a new Cloud Shell window, paste the helpers of section 2 first.

```bash
[ -s ~/old-revision.txt ] && gcloud run services update-traffic chronasenseactionapi $P --to-revisions="$(cat ~/old-revision.txt)=100"
```

1. Run `serving`. It must print the old revision.
2. Run `snap ~/after.txt && same`. This compares the newest stored settings with those from before the release. If a `setting`
   line differs or is missing, the release damaged that setting. The old revision still works with its own copy, but **do not
   deploy again** until the setting is restored: a source-only deploy copies the newest settings, not the old revision's.
3. Repeat checks 3 and 4 of section 4.

**Deploying a corrected Function afterwards.** The traffic stays pinned to the old revision, so the correction does not serve until you say so.

1. Follow section 3 with the corrected commit: `prepare`, then the deploy line. The recorded notes still apply; do not replace them.
2. Run `live`. It must stop with `NOT SERVING: <new revision> has the right source`. `WRONG SOURCE` or `NOT READ`: do not go on.
3. Run `snap ~/after.txt && same`. It must say `SAME SETTINGS`.
4. Let the newest revision serve, then check that it does:
   ```bash
   gcloud run services update-traffic chronasenseactionapi $P --to-latest && live
   ```
   It must end with `LIVE:`. Then do checks 3 and 4 of section 4.

**If the old revision is gone,** repeat sections 2 to 4 as a new release, with the commit it was built from. For `00012-rug` that is
`ce24092f4037cbacd9e2cf79a7465638bb8ef2ec`.

## 8. Turning Execution Review on later

It needs a new, explicit owner decision. Then follow `docs/EXECUTION_REVIEW_RELEASE_RUNBOOK.md`; its Worker variant is
`--full`. To turn it off again and keep learning, repeat section 5 with `--learning-only`.
Neither needs a reconnect for the tools that already work.
