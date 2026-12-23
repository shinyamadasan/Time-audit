# Learning tools release: runbook (TASK-099)

Status: **prepared, not executed.** Nothing here has been deployed. Reasoning and risks:
`D:/ChronaSenseResearch/DEPLOY_READINESS_FUNCTIONS_WORKER_20261223.md`. Decision: DECISIONS #70.

**What it releases.** The Function `chronasenseActionApi`, then the **learning-only** Worker: 16 tools, learning on,
Execution Review off (owner decision 2026-12-23). The Function also contains the Execution Review code. Nothing can reach
it, because no Worker offers those tools. No database rules deploy is needed, and `chronasenseCompletionApi` is not part of it.

**The owner runs every production step.** Stop at the first unexpected result.

**Two rules that protect the live settings**

- **Function: only the gcloud source-only update of section 3.** Never deploy it with the Firebase CLI: that asks for every
  setting by hand, and an empty or wrong answer replaces the live value.
- **Worker: only `npm run deploy -- <variant> --confirm`.** Never plain `wrangler deploy`: it removes settings.

## 1. Before you start

1. **Baseline check in ChatGPT.** Create one plan item and move it to another day, then delete it. If the move fails now,
   the cause is the rules released on 2026-12-23, not this release. Stop.
2. The release commit is on `main`, reviewed, with green CI. Below it is `<release commit>`.
3. Save a checkpoint. Export the database (Firebase console → Realtime Database → Export JSON) to a place outside the repository.
4. On the PC that deploys the Worker, `.deploy-vars.json` holds these **six** settings. Never print, share or commit the values:
   - `ACCESS_TEAM_DOMAIN`
   - `ACCESS_POLICY_AUD`
   - `CHRONASENSE_OWNER_SUBJECT`
   - `CHRONASENSE_SECOND_SUBJECT`
   - `CHRONASENSE_ACTION_API_URL`
   - `CHRONASENSE_WORKER_HMAC_KEY_ID`

   The seventh value, `CHRONASENSE_WORKER_HMAC_KEY_HEX`, is a Cloudflare secret. It stays there and never goes in this file.
5. Note the live Worker version: `npx wrangler deployments list` in the Worker folder. Expected:
   `b5152b9d-ca7f-4798-be39-405ba9d28c25` at 100%. If it differs, use the one shown and find out why.

## 2. Record the Function's rollback point and settings (read-only)

Use Google Cloud Shell in the browser and keep the same window for sections 2 to 4. Paste this once:

```bash
P="--region=asia-southeast1 --project=time-audit-3c3da"

# snap <file>: writes the live settings as names with short hashes. It never shows a value.
snap() {
  rm -f "$1" "$1.tmp"
  gcloud functions describe chronasenseActionApi --gen2 $P --format=json | python3 -c '
import hashlib, json, sys
c = json.load(sys.stdin)["serviceConfig"]
env = c.get("environmentVariables") or {}
def h(v): return hashlib.sha256(json.dumps(v, sort_keys=True).encode()).hexdigest()[:12]
for n in "OWNER_SUBJECT OWNER_FIREBASE_UID SECOND_SUBJECT SECOND_FIREBASE_UID RTDB_URL FIREBASE_WEB_API_KEY".split():
    if not env.get("CHRONASENSE_" + n): sys.exit("STOP: CHRONASENSE_" + n + " is missing or empty")
if not c.get("secretEnvironmentVariables"): sys.exit("STOP: the secret is missing")
for k in sorted(env): print("setting", k, h(env[k]))
for k in sorted(c):
    if k not in ("environmentVariables", "revision"): print("config", k, h(c[k]))
' > "$1.tmp" && mv "$1.tmp" "$1" && echo "Saved $(wc -l < "$1") lines to $1"
}

# same: compares the two files. Only SAME SETTINGS is a pass.
same() {
  if [ -s ~/before.txt ] && [ -s ~/after.txt ] && diff ~/before.txt ~/after.txt; then echo "SAME SETTINGS"
  else echo "STOP: the settings differ or were not read"; fi
}
```

Then:

```bash
gcloud run services describe chronasenseactionapi $P --format="yaml(status.traffic)"
snap ~/before.txt
cat ~/before.txt
```

- Write down the revision that serves 100%. Expected: `chronasenseactionapi-00012-rug`. Below it is `<old revision>`.
- `snap` must say `Saved`. If it prints `STOP` or an error, do not deploy.
- If the traffic is pinned to a revision after an earlier rollback, a new deploy will not receive it. See section 7.

## 3. Deploy the Function (gcloud, source only)

```bash
git clone https://github.com/shinyamadasan/Time-audit.git ~/ta && cd ~/ta
git checkout <release commit>
node scripts/functions-shared.mjs          # must say it matches
mkdir ~/fn && git archive HEAD functions | tar -x -C ~/fn
gcloud functions deploy chronasenseActionApi --gen2 $P --source ~/fn/functions
```

- **Add no other flag.** Flags that set or clear environment variables or secrets change the live settings.
- If gcloud asks for a runtime, trigger, entry point or any other setting, stop. Do not guess.
- If `mkdir` says the folder exists, use a new folder name, so that no old file is uploaded.

## 4. Verify the Function

1. **The live settings are unchanged:**
   ```bash
   snap ~/after.txt && same
   ```
   It must end with `SAME SETTINGS`. Anything else: roll back (section 7).
2. The new revision serves 100%: `gcloud run services describe chronasenseactionapi $P --format="yaml(status.traffic)"`.
3. An unsigned request is refused:
   ```bash
   curl -s -w "\n%{http_code}\n" -X POST -H 'content-type: application/json' -d '{}' https://asia-southeast1-time-audit-3c3da.cloudfunctions.net/chronasenseActionApi/v1/query
   ```
   It must return `401`, and the text must **not** contain `config-invalid`. That word means a setting is missing: roll back.
4. In ChatGPT, on the existing connection, ask for today's plan. It must answer as before. The second user does the same
   from their own account.

You can stop here for a day. The old Worker works with the new Function. One change is active at once: after a plan change
from ChatGPT, the partner's view of today's plan is refreshed (TASK-067).

## 5. Deploy the learning-only Worker

In `workers/chronasense-conversational-bridge`, on the same `<release commit>`:

```bash
npm ci && npm test
npm run deploy -- --learning-only             # plan only: runs nothing
npm run deploy -- --learning-only --confirm   # the deploy
```

- The plan must start with `wrangler deploy src/learning-only.js`, list the six `--var` names and say
  `Variant: LEARNING-ONLY Worker`. Otherwise stop.
- Copy the commands exactly. Without the `--` in the middle, the script refuses.
- There is no default Worker: `--confirm` without a variant is refused. `--full` turns Execution Review **on**; do not use it.
- Wrangler can print setting values. Do not paste its output anywhere.

Verify before anyone reconnects:

1. `npx wrangler deployments list`: the new version is at 100%. Its message starts with `learning-only:`.
2. Cloudflare dashboard: 8 bindings (the six settings, the secret and `OAUTH_KV`).
3. `<worker>/.well-known/oauth-authorization-server` lists `chronasense:learning.write`. `/mcp` without a login returns 401.
4. In ChatGPT, on the old connection, today's plan still works.

## 6. Reconnect ChatGPT once, then test

Reconnect only after every check in section 5 passed, because **the reconnect changes the Worker rollback** (section 7).
The permission page may also mention `chronasense:review.write`. It has no effect while the review tools are off.

1. "Show my learning plans." It only reads. The tool list has the five learning tools and no review tool.
2. "Prepare a learning session for the next step of <a real plan>, 25 minutes, with this link: <a public https page>. Do not
   attach it to a task." It asks first, then confirms the save and the link result. Use a session you want: the app cannot delete it.
3. "Add a task 'deploy test' to tomorrow." Then "move it to the day after." One item, on the new day only.
4. In the app: the session is there, the task appears once, and the time entries look unchanged.
5. "Delete the 'deploy test' task."

## 7. Rollback

If both parts must go back, do the Worker first. No data needs to be undone: saved learning plans and sessions stay valid.

| Part | When | Command |
|---|---|---|
| Worker | **Before** the ChatGPT reconnect | `npx wrangler rollback b5152b9d-ca7f-4798-be39-405ba9d28c25` (or the version noted in 1.5) |
| Worker | **After** the ChatGPT reconnect | `npm run deploy -- --forward-fix`, check that it says `Variant: FORWARD-FIX Worker`, then `npm run deploy -- --forward-fix --confirm` |
| Function | Any time | `gcloud run services update-traffic chronasenseactionapi $P --to-revisions=<old revision>=100` |

**Which Worker row applies.** "After" starts when **either** user has approved a permission page of the new Worker, from any app. If you are
not sure, use the "after" row: it is safe in both cases. The old Worker refuses every call from a connection that holds a
permission it does not know, so all ChatGPT tools would fail until another reconnect. The forward-fix Worker keeps the 11
original tools working without a reconnect. It hides the learning tools.

After a Worker rollback, check the 8 bindings, that `/authorize` opens, and that today's plan works for both users.

**Function rollback.** It moves traffic to the old revision, which keeps the code and settings it had. Nothing is rebuilt.

1. Keep `~/before.txt` from section 2. In a new Cloud Shell window, paste the first block of section 2 again.
2. Run the command from the table.
3. Run `snap ~/after.txt && same`. This compares the newest stored settings with those from before the release. The line
   `allTrafficOnLatestRevision` may differ, because the traffic is now pinned. If a `setting` line differs or is missing,
   the release damaged that setting. The old revision still works with its own copy, but **do not deploy again** until the
   setting is restored: a source-only deploy copies the newest settings, not the old revision's.
4. Repeat checks 2 to 4 of section 4, now with the old revision at 100%.

The traffic stays pinned, also for later deploys. Before the next deploy, and only when the newest revision is good, run
`gcloud run services update-traffic chronasenseactionapi $P --to-latest`. If the newest revision is the faulty one, deploy
the corrected source first (sections 2 to 4), then run `--to-latest` and check again.

If the old revision is gone, repeat sections 2 to 4 with the commit it was built from (`ce24092` for `00012-rug`).

## 8. Turning Execution Review on later

It needs a new, explicit owner decision. Then follow `docs/EXECUTION_REVIEW_RELEASE_RUNBOOK.md`; its Worker command is
`npm run deploy -- --full --confirm`. To turn it off again and keep learning: `npm run deploy -- --learning-only --confirm`.
Neither needs a reconnect for the tools that already work.
